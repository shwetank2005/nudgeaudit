#!/usr/bin/env node
// Watcher for nudgeaudit.in, run by cron on the VPS with scanner.env loaded.
//   node watch.mjs check    every 10 minutes: emails ALERT_EMAIL when the site or scanner stops answering, and again when it is back
//   node watch.mjs digest   daily: yesterday's visitors, payment orders (paid, unpaid, failed) and health in one short email
import { DatabaseSync } from "node:sqlite";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DATA = process.env.DATA_DIR ?? "/var/lib/nudgeaudit";
const TO = process.env.ALERT_EMAIL ?? "hello@nudgeaudit.in";
const LOG = process.env.ACCESS_LOG ?? "/var/log/caddy/nudgeaudit-access.log";
const STATE = join(DATA, "watch-state.json");

async function mail(subject, text) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return console.log(`[no mail key] ${subject}\n${text}`);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.MAIL_FROM ?? "NudgeAudit <hello@nudgeaudit.in>", to: [TO], subject, text }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) console.error(`mail failed: ${res.status}`);
}

async function up(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "manual" });
    return r.status < 500;
  } catch {
    return false;
  }
}

async function health() {
  const checks = { scanner: "http://127.0.0.1:8787/healthz", website: "http://127.0.0.1:3000/", "public site": "https://nudgeaudit.in/" };
  const out = {};
  for (const [k, u] of Object.entries(checks)) out[k] = await up(u);
  return out;
}

async function check() {
  const h = await health();
  const down = Object.entries(h).filter(([, ok]) => !ok).map(([k]) => k);
  const prev = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { down: [], fails: 0 };
  // Two failed checks in a row (about 10 minutes) before alerting, so a restart during a deploy stays quiet.
  const fails = down.length ? prev.fails + 1 : 0;
  if (down.length && fails === 2) await mail(`[NudgeAudit] DOWN: ${down.join(", ")}`, `These stopped answering for about 10 minutes: ${down.join(", ")}.\nChecked ${new Date().toISOString()}.\nOn the server: systemctl status nudgeaudit-scanner nudgeaudit-web caddy`);
  if (!down.length && prev.fails >= 2) await mail("[NudgeAudit] Back up", `Everything answers again (${new Date().toISOString()}).`);
  writeFileSync(STATE, JSON.stringify({ down, fails }));
}

const IST = 330 * 60_000;
const istDay = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
const istTime = (ms) => new Date(ms + IST).toISOString().slice(11, 16);

const BOT = /bot|crawl|spider|slurp|preview|scanner|monitor|curl|wget|python|go-http|java|headless|playwright|facebookexternalhit|whatsapp|safelinks|proofpoint|mimecast|barracuda|google-read-aloud/i;

function visits(day) {
  const own = (process.env.WATCH_OWN_IPS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const people = new Set();
  const loadedAssets = new Set();
  const seen = [];
  const bots = new Set();
  const pages = {};
  let fromEmail = 0;
  let first = Infinity;
  if (!existsSync(LOG)) return null;
  for (const line of readFileSync(LOG, "utf8").split("\n")) {
    if (!line) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.ts * 1000 < first) first = e.ts * 1000;
    if (istDay(e.ts * 1000) !== day) continue;
    const r = e.request ?? {};
    const ip = r.client_ip ?? r.remote_ip ?? "";
    const ua = (r.headers?.["User-Agent"] ?? [""])[0];
    const uri = r.uri ?? "";
    if (uri.startsWith("/_next/static") && !BOT.test(ua)) loadedAssets.add(ip + ua);
    if (own.includes(ip) || uri.startsWith("/_next") || uri.startsWith("/api/") || /\.(png|jpe?g|svg|ico|css|js|txt|xml|webp|woff2?)(\?|$)/.test(uri)) continue;
    if (BOT.test(ua)) {
      bots.add(ip + ua);
      continue;
    }
    seen.push([ip + ua, uri]);
  }
  // A real browser also loads the page's style and script files; silent checkers and probes don't.
  for (const [who, uri] of seen) {
    if (!loadedAssets.has(who)) {
      bots.add(who);
      continue;
    }
    people.add(who);
    const path = uri.split("?")[0];
    pages[path] = (pages[path] ?? 0) + 1;
    if (/[?&]from=email/.test(uri)) fromEmail++;
  }
  const top = Object.entries(pages).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p, n]) => `${p} ${n}`).join(", ");
  return { people: people.size, bots: bots.size, fromEmail, top, first };
}

async function digest() {
  const y = istDay(Date.now() - 86_400_000);
  const start = Date.parse(`${y}T00:00:00+05:30`);
  const from = new Date(start).toISOString();
  const to = new Date(start + 86_400_000).toISOString();
  const lines = [`NudgeAudit, ${y} (India time, midnight to midnight)`];
  const v = visits(y);
  let partial = "";
  if (!v || v.first >= start + 86_400_000) {
    partial = "not counted";
    lines.push("Visitors: not counted. Visit counting had not started on this day.");
  } else {
    if (v.first > start) partial = `from ${istTime(v.first)}`;
    lines.push(`Visitors${partial ? ` (counting started at ${istTime(v.first)} India time, so only part of the day)` : ""}: ${v.people} likely people, ${v.bots} bots, probes or link checkers. From email links: ${v.fromEmail}. Pages: ${v.top || "none"}`);
  }
  const db = new DatabaseSync(join(DATA, "nudgeaudit.db"), { readOnly: true });
  const q = (sql, ...a) => {
    try {
      return db.prepare(sql).get(...a)?.n ?? 0;
    } catch {
      return 0;
    }
  };
  const started = q("SELECT COUNT(*) n FROM payments WHERE created_at >= ? AND created_at < ?", from, to);
  const paid = q("SELECT COUNT(*) n FROM payments WHERE status='paid' AND paid_at >= ? AND paid_at < ?", from, to);
  const unpaid = q("SELECT COUNT(*) n FROM payments WHERE status!='paid' AND created_at >= ? AND created_at < ?", from, to);
  lines.push(`Payments: ${started} started, ${paid} paid, ${unpaid} not paid (a buyer who gave up or whose payment failed; Razorpay dashboard shows why).`);
  lines.push(`Sign-in links: ${q("SELECT COUNT(*) n FROM login_links WHERE created_at >= ? AND created_at < ?", from, to)}. Stores added: ${q("SELECT COUNT(*) n FROM stores WHERE created_at >= ? AND created_at < ?", from, to)}. Free scans: ${q("SELECT COUNT(*) n FROM scans WHERE created_at >= ? AND created_at < ?", from, to)}.`);
  const h = await health();
  lines.push(`Health now: ${Object.entries(h).map(([k, ok]) => `${k} ${ok ? "ok" : "DOWN"}`).join(", ")}.`);
  await mail(`[NudgeAudit] Daily ${y}: ${partial === "not counted" ? "visits not counted" : `${v.people} visitors${partial ? ` (${partial})` : ""}`}, ${paid} paid, ${unpaid} unpaid`, lines.join("\n"));
}

const mode = process.argv[2];
if (mode === "check") await check();
else if (mode === "digest") await digest();
else console.log("usage: watch.mjs check|digest");
