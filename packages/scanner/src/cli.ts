#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Command } from "commander";
import { chromium } from "playwright";
import { readStoreList, runBatch, storeDirName, writeReports } from "./batch.js";
import { CHECK_BY_ID } from "./catalogue.js";
import { scanStore } from "./scan.js";
import { startServer } from "./server.js";
import type { ScanMode } from "./types.js";

const program = new Command().name("nudgeaudit").description("Dark-pattern scanner for public store pages");
const BOT_INFO_URL = process.env.BOT_INFO_URL;

program
  .command("scan")
  .argument("<url>", "store URL, e.g. brand.in")
  .option("-m, --mode <mode>", "quick (home + product, desktop) or full (all pages, desktop + mobile)", "full")
  .option("-o, --out <dir>", "output directory", "")
  .option("--headed", "show the browser")
  .action(async (url: string, o: { mode: ScanMode; out: string; headed?: boolean }) => {
    const out = resolve(o.out || join("results", "single", storeDirName(url)));
    const browser = await chromium.launch({ headless: !o.headed });
    try {
      const r = await scanStore(url, { mode: o.mode, outDir: out, browser, botInfoUrl: BOT_INFO_URL, log: (m) => console.error(m) });
      if (r.error) console.log(`\nError: ${r.error}`);
      console.log(`\n${r.host}  score ${r.score}/100 (${r.band})  ${Math.round(r.durationMs / 1000)}s  platform ${r.platform}`);
      for (const c of r.checks) console.log(`  ${c.status.padEnd(11)} ${c.name}${c.note ? `  (${c.note})` : ""}`);
      console.log(`\nFindings (${r.findings.length}):`);
      for (const f of r.findings) console.log(`  [${f.severity}] ${CHECK_BY_ID[f.check].name}: ${f.title}\n      "${f.evidence}"  ${f.screenshot ?? ""}`);
      console.log(`\nWrote ${join(out, "result.json")}`);
    } finally {
      await browser.close();
    }
  });

program
  .command("batch")
  .argument("<csv>", "CSV with a url (or website/domain) column; brand and priority columns are used if present")
  .option("-o, --out <dir>", "output directory (re-run with the same dir to resume)", "")
  .option("-c, --concurrency <n>", "stores scanned in parallel", "10")
  .option("-m, --mode <mode>", "quick or full", "full")
  .option("-t, --timeout <sec>", "per-store time limit", "300")
  .option("-n, --limit <n>", "only the first n stores (after sorting by priority)")
  .option("--retry-failed", "re-scan stores whose last result was an error")
  .action(async (csv: string, o: { out: string; concurrency: string; mode: ScanMode; timeout: string; limit?: string; retryFailed?: boolean }) => {
    let stores = readStoreList(await readFile(csv, "utf8"));
    if (o.limit) stores = stores.slice(0, Number(o.limit));
    const out = resolve(o.out || join("results", `batch-${new Date().toISOString().slice(0, 10)}`));
    console.log(`Scanning ${stores.length} stores, ${o.concurrency} at a time, into ${out}`);
    await runBatch({
      stores,
      outRoot: out,
      concurrency: Number(o.concurrency),
      mode: o.mode,
      timeoutMs: Number(o.timeout) * 1000,
      retryFailed: !!o.retryFailed,
      botInfoUrl: BOT_INFO_URL,
    });
  });

program
  .command("report")
  .argument("<dir>", "batch output directory")
  .description("rebuild summary.csv and review.html from results on disk")
  .action(async (dir: string) => {
    await writeReports(resolve(dir));
    console.log(`Wrote ${join(dir, "summary.csv")} and ${join(dir, "review.html")}`);
  });

program
  .command("serve")
  .description("run the free-scan API")
  .option("-p, --port <port>", "port", process.env.PORT ?? "8787")
  .action(async (o: { port: string }) => {
    if (!process.env.SCANNER_API_KEY) console.warn("SCANNER_API_KEY is not set: the API is open to anyone who can reach it.");
    await startServer({
      port: Number(o.port),
      host: process.env.HOST ?? "0.0.0.0",
      dataDir: resolve(process.env.DATA_DIR ?? "data"),
      concurrency: Number(process.env.SCAN_CONCURRENCY ?? 3),
      apiKey: process.env.SCANNER_API_KEY,
      corsOrigins: (process.env.CORS_ORIGINS ?? "").split(",").filter(Boolean),
      botInfoUrl: BOT_INFO_URL,
      reuseMs: Number(process.env.REUSE_HOURS ?? 24) * 3600_000,
      scanTimeoutMs: Number(process.env.SCAN_TIMEOUT_SEC ?? 150) * 1000,
    });
  });

program.parseAsync().catch((e) => {
  console.error(e);
  process.exit(1);
});
