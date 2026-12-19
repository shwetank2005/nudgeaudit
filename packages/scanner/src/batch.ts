import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Browser } from "playwright";
import { partialCoverage } from "./analyze.js";
import { CHECK_BY_ID } from "./catalogue.js";
import { parseCsv, toCsv } from "./csv.js";
import { normalizeStoreUrl } from "./guard.js";
import { scanStore } from "./scan.js";
import type { ScanMode, ScanResult } from "./types.js";

export interface StoreRow {
  url: string;
  brand?: string;
  priority?: string;
  /** Every column from the input, so the summary can be joined back to the tracker. */
  extra: Record<string, string>;
}

/** Reads a CSV with a url/website/domain column (or URLs in the first column). Sorted by priority A, B, C… when present. */
export function readStoreList(text: string): StoreRow[] {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const urlCol = header.findIndex((h) => ["url", "website", "domain", "store", "store_url", "site"].includes(h));
  const hasHeader = urlCol >= 0 || !/[.]/.test(rows[0]![0] ?? "");
  const col = urlCol >= 0 ? urlCol : 0;
  const body = hasHeader ? rows.slice(1) : rows;
  const names = hasHeader ? header : rows[0]!.map((_, i) => `col${i}`);
  const brandCol = names.findIndex((h) => ["brand", "name", "store_name", "company"].includes(h));
  const prioCol = names.indexOf("priority");
  const seen = new Set<string>();
  const out: StoreRow[] = [];
  for (const r of body) {
    const raw = (r[col] ?? "").trim();
    if (!raw) continue;
    let key: string;
    try {
      key = normalizeStoreUrl(raw).host.replace(/^www\./, "");
    } catch {
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    const extra: Record<string, string> = {};
    names.forEach((n, i) => (extra[n] = r[i] ?? ""));
    out.push({
      url: raw,
      ...(brandCol >= 0 && r[brandCol] ? { brand: r[brandCol]!.trim() } : {}),
      ...(prioCol >= 0 && r[prioCol] ? { priority: r[prioCol]!.trim() } : {}),
      extra,
    });
  }
  if (prioCol >= 0) out.sort((a, b) => (a.priority ?? "Z").localeCompare(b.priority ?? "Z"));
  return out;
}

export function storeDirName(url: string): string {
  return normalizeStoreUrl(url).host.replace(/^www\./, "").replace(/[^a-z0-9.-]/gi, "_");
}

export interface BatchOptions {
  stores: StoreRow[];
  outRoot: string;
  concurrency: number;
  mode: ScanMode;
  /** Per-store budget; the scan is stopped after this. */
  timeoutMs: number;
  /** Re-scan stores whose previous result has an error. Successful results are always kept (resume). */
  retryFailed?: boolean;
  minDelayMs?: number;
  botInfoUrl?: string;
  log?: (msg: string) => void;
}

/**
 * Scans many stores, N at a time, sharing one Chromium. Safe to stop and re-run:
 * stores with a result.json are skipped. Writes summary.csv and review.html at the end.
 */
export async function runBatch(opts: BatchOptions): Promise<void> {
  const log = opts.log ?? console.log;
  await mkdir(join(opts.outRoot, "stores"), { recursive: true });
  await writeFile(join(opts.outRoot, "stores.json"), JSON.stringify(opts.stores, null, 2));

  let browser: Browser | null = null;
  let launching: Promise<Browser> | null = null;
  const getBrowser = async (): Promise<Browser> => {
    if (browser?.isConnected()) return browser;
    launching ??= chromium
      .launch({ args: ["--disable-dev-shm-usage", "--no-sandbox"] })
      .then((b) => {
        browser = b;
        launching = null;
        return b;
      });
    return launching;
  };

  const queue = [...opts.stores];
  const total = queue.length;
  let done = 0;
  const started = Date.now();

  const worker = async (w: number) => {
    for (let store = queue.shift(); store; store = queue.shift()) {
      let dir: string;
      try {
        dir = join(opts.outRoot, "stores", storeDirName(store.url));
      } catch {
        log(`skip ${store.url}: invalid URL`);
        continue;
      }
      const prev = await readResult(dir);
      if (prev && (!prev.error || !opts.retryFailed)) {
        done++;
        continue;
      }
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), opts.timeoutMs);
      try {
        const res = await scanStore(store.url, {
          mode: opts.mode,
          outDir: dir,
          browser: await getBrowser(),
          minDelayMs: opts.minDelayMs,
          botInfoUrl: opts.botInfoUrl,
          signal: ac.signal,
        });
        done++;
        const eta = ((Date.now() - started) / done) * (total - done);
        log(
          `[${done}/${total}] w${w} ${res.host}: ${res.error ? `ERROR ${res.error}` : `score ${res.score}, ${res.counts.fix} fix, ${res.counts.review} review`} (${Math.round(res.durationMs / 1000)}s, ETA ${Math.round(eta / 60000)} min)`,
        );
      } catch (e) {
        done++;
        log(`[${done}/${total}] w${w} ${store.url}: crashed ${e instanceof Error ? e.message : e}`);
      } finally {
        clearTimeout(timer);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency) }, (_, i) => worker(i + 1)));
  const b = browser as Browser | null;
  await b?.close().catch(() => undefined);
  await writeReports(opts.outRoot);
  log(`Finished ${total} stores in ${Math.round((Date.now() - started) / 60000)} min. See ${join(opts.outRoot, "summary.csv")} and review.html`);
}

async function readResult(dir: string): Promise<ScanResult | null> {
  const p = join(dir, "result.json");
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(await readFile(p, "utf8")) as ScanResult;
  } catch {
    return null;
  }
}

/** Rebuilds summary.csv and review.html from every result.json under outRoot/stores. */
export async function writeReports(outRoot: string): Promise<void> {
  const storesFile = join(outRoot, "stores.json");
  const stores: StoreRow[] = existsSync(storesFile) ? JSON.parse(await readFile(storesFile, "utf8")) : [];
  const byDir = new Map(stores.map((s) => [safeDir(s.url), s]));
  const dirs = existsSync(join(outRoot, "stores")) ? await readdir(join(outRoot, "stores")) : [];
  const rows: { store: StoreRow; dir: string; result: ScanResult | null }[] = [];
  for (const s of stores) rows.push({ store: s, dir: safeDir(s.url), result: await readResult(join(outRoot, "stores", safeDir(s.url))) });
  for (const d of dirs) if (!byDir.has(d)) rows.push({ store: { url: d, extra: {} }, dir: d, result: await readResult(join(outRoot, "stores", d)) });

  const header = [
    "brand", "url", "priority", "status", "platform", "score", "band", "fix_count", "review_count", "not_checked_pages",
    "top_finding", "top_finding_pattern", "top_screenshot", "error", "scanned_at",
  ];
  const lines: (string | number | null | undefined)[][] = [header];
  for (const { store, dir, result: r } of rows) {
    const top = r?.findings[0];
    lines.push([
      store.brand, store.url, store.priority,
      !r ? "not_scanned" : r.error ? "error" : partialCoverage(r) ? "partial" : "ok",
      r?.platform, r?.error ? null : r?.score, r?.error ? null : r?.band,
      r?.error ? null : r?.counts.fix, r?.error ? null : r?.counts.review, r ? partialCoverage(r)?.missing.join("+") : null,
      top?.title, top ? CHECK_BY_ID[top.check].name : null,
      top?.screenshot ? `stores/${dir}/${top.screenshot}` : null,
      r?.error, r?.finishedAt,
    ]);
  }
  await writeFile(join(outRoot, "summary.csv"), toCsv(lines));
  await writeFile(join(outRoot, "review.html"), reviewHtml(rows));
}

function safeDir(url: string): string {
  try {
    return storeDirName(url);
  } catch {
    return url.replace(/[^a-z0-9.-]/gi, "_");
  }
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * A local page for the "confirm every finding by eye" step before outreach.
 * Ticks are kept in localStorage and can be exported as CSV.
 */
function reviewHtml(rows: { store: StoreRow; dir: string; result: ScanResult | null }[]): string {
  const cards = rows
    .filter((r) => r.result && !r.result.error && r.result.findings.length)
    .sort((a, b) => a.result!.score - b.result!.score)
    .map(({ store, dir, result: r }) => {
      const fs = r!.findings.slice(0, 3);
      return `<section class="store" data-host="${esc(r!.host)}">
  <header><h2>${esc(store.brand ?? r!.host)}</h2><a href="${esc(r!.finalUrl)}" target="_blank" rel="noreferrer">${esc(r!.host)}</a>
  <span class="score band-${esc(r!.band)}">${r!.score}/100</span>${partialCoverage(r!) ? `<span class="score" style="background:#EEF1F4;color:#33475b">Partial: ${esc(partialCoverage(r!)!.missing.join(" + "))} not checked</span>` : ""}<span class="muted">${r!.counts.fix} fix · ${r!.counts.review} review · ${esc(r!.platform)}</span></header>
  <div class="findings">${fs
    .map(
      (f) => `<article class="finding sev-${f.severity}">
    ${f.screenshot ? `<a href="stores/${esc(dir)}/${esc(f.screenshot)}" target="_blank"><img loading="lazy" src="stores/${esc(dir)}/${esc(f.screenshot)}" alt=""></a>` : `<div class="noshot">No screenshot</div>`}
    <p class="pill">${esc(f.severity)} · ${esc(CHECK_BY_ID[f.check].name)} · ${esc(f.page)} · ${esc(f.viewport)}</p>
    <p><b>${esc(f.title)}</b></p><p class="ev">${esc(f.evidence)}</p>
    <p><a href="${esc(f.url)}" target="_blank" rel="noreferrer">Open page</a></p>
    <label><input type="checkbox" data-key="${esc(r!.host)}|${esc(f.id)}" data-title="${esc(f.title)}" data-url="${esc(r!.finalUrl)}" data-brand="${esc(store.brand ?? "")}" data-shot="stores/${esc(dir)}/${esc(f.screenshot ?? "")}"> Confirmed by eye</label>
  </article>`,
    )
    .join("\n")}</div>
</section>`;
    })
    .join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>NudgeAudit batch review</title>
<style>
body{font-family:Inter,system-ui,sans-serif;color:#0B1F33;margin:24px;background:#F3F6F8}
h1{margin:0 0 4px}.muted{color:#5B6B78;font-size:13px}
.bar{position:sticky;top:0;background:#F3F6F8;padding:8px 0 12px;display:flex;gap:12px;align-items:center;z-index:2}
button{background:#0B1F33;color:#fff;border:0;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer}
.store{background:#fff;border:1px solid #D5DDE3;border-radius:12px;padding:16px;margin:16px 0}
.store header{display:flex;gap:12px;align-items:baseline;flex-wrap:wrap}.store h2{margin:0;font-size:18px}
.score{font-weight:700;padding:2px 8px;border-radius:10px}.band-high_risk{background:#FDECEA;color:#B42318}.band-needs_attention{background:#FEF3E2;color:#B45309}.band-low_risk{background:#E3F5F1;color:#0E8F7E}
.findings{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px;margin-top:12px}
.finding{border:1px solid #D5DDE3;border-radius:10px;padding:10px;font-size:14px}.finding img{width:100%;border-radius:6px;border:1px solid #D5DDE3}
.noshot{height:120px;display:grid;place-items:center;background:#F3F6F8;color:#5B6B78;border-radius:6px}
.pill{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#5B6B78;margin:8px 0 4px}.sev-fix .pill{color:#B42318}.sev-review .pill{color:#B45309}
.ev{color:#33475B;font-size:13px}
</style></head><body>
<h1>Batch review</h1><p class="muted">Lowest scores first. Open each top finding, check it on the live site, and tick it. Only send findings you have confirmed.</p>
<div class="bar"><button id="export">Export confirmed findings (CSV)</button><span id="count" class="muted"></span></div>
${cards || "<p>No findings yet.</p>"}
<script>
const KEY="nudgeaudit-review";const state=JSON.parse(localStorage.getItem(KEY)||"{}");
const boxes=[...document.querySelectorAll("input[data-key]")];
function count(){document.getElementById("count").textContent=Object.keys(state).length+" confirmed";}
boxes.forEach(b=>{b.checked=!!state[b.dataset.key];b.addEventListener("change",()=>{if(b.checked)state[b.dataset.key]={brand:b.dataset.brand,url:b.dataset.url,title:b.dataset.title,shot:b.dataset.shot};else delete state[b.dataset.key];localStorage.setItem(KEY,JSON.stringify(state));count();});});
count();
document.getElementById("export").onclick=()=>{const q=s=>'"'+String(s).replace(/"/g,'""')+'"';const rows=[["brand","url","finding","screenshot"]].concat(Object.values(state).map(v=>[v.brand,v.url,v.title,v.shot]));
const blob=new Blob([rows.map(r=>r.map(q).join(",")).join("\\n")],{type:"text/csv"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="confirmed-findings.csv";a.click();};
</script></body></html>`;
}
