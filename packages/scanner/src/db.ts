import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ScanResult } from "./types.js";

export type ScanStatus = "queued" | "running" | "done" | "failed";

export interface ScanRow {
  id: string;
  url: string;
  host: string;
  status: ScanStatus;
  created_at: string;
  finished_at: string | null;
  result_json: string | null;
  error: string | null;
  client_ip: string | null;
}

export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS scans (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        host TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        finished_at TEXT,
        result_json TEXT,
        error TEXT,
        client_ip TEXT
      );
      CREATE INDEX IF NOT EXISTS scans_host ON scans(host, created_at);
      CREATE TABLE IF NOT EXISTS leads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        scan_id TEXT NOT NULL REFERENCES scans(id),
        email TEXT NOT NULL,
        marketing_consent INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS leads_scan ON leads(scan_id);
    `);
  }

  createScan(id: string, url: string, host: string, clientIp: string | null) {
    this.db
      .prepare("INSERT INTO scans (id, url, host, status, created_at, client_ip) VALUES (?, ?, ?, 'queued', ?, ?)")
      .run(id, url, host, new Date().toISOString(), clientIp);
  }

  get(id: string): ScanRow | undefined {
    return this.db.prepare("SELECT * FROM scans WHERE id = ?").get(id) as ScanRow | undefined;
  }

  /** A finished, successful scan of the same host in the last `maxAgeMs`, to avoid re-crawling a store many times a day. */
  recentForHost(host: string, maxAgeMs: number): ScanRow | undefined {
    const since = new Date(Date.now() - maxAgeMs).toISOString();
    return this.db
      .prepare("SELECT * FROM scans WHERE host = ? AND created_at > ? AND status IN ('queued','running','done') ORDER BY created_at DESC LIMIT 1")
      .get(host, since) as ScanRow | undefined;
  }

  setRunning(id: string) {
    this.db.prepare("UPDATE scans SET status = 'running' WHERE id = ?").run(id);
  }

  finish(id: string, result: ScanResult) {
    this.db
      .prepare("UPDATE scans SET status = ?, finished_at = ?, result_json = ?, error = ? WHERE id = ?")
      .run(result.error ? "failed" : "done", new Date().toISOString(), JSON.stringify(result), result.error ?? null, id);
  }

  fail(id: string, error: string) {
    this.db.prepare("UPDATE scans SET status = 'failed', finished_at = ?, error = ? WHERE id = ?").run(new Date().toISOString(), error, id);
  }

  /** Scans left queued or running by a previous process, oldest first. */
  unfinished(): ScanRow[] {
    return this.db.prepare("SELECT * FROM scans WHERE status IN ('queued','running') ORDER BY created_at").all() as unknown as ScanRow[];
  }

  addLead(scanId: string, email: string, marketingConsent: boolean) {
    this.db
      .prepare("INSERT INTO leads (scan_id, email, marketing_consent, created_at) VALUES (?, ?, ?, ?)")
      .run(scanId, email, marketingConsent ? 1 : 0, new Date().toISOString());
  }

  hasLeadEmail(scanId: string, email: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM leads WHERE scan_id = ? AND email = ? LIMIT 1").get(scanId, email);
  }

  hasLead(scanId: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM leads WHERE scan_id = ? LIMIT 1").get(scanId);
  }
}
