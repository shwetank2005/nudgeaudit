import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanStore } from "../src/scan.js";
import type { ScanResult } from "../src/types.js";
import { startFixtureServer, type FixtureServer } from "./fixtures/server.js";

process.env.ALLOW_PRIVATE_HOSTS = "1";

describe("scanStore on a fixture store with known dark patterns", () => {
  let server: FixtureServer;
  let browser: Browser;
  let out: string;
  let r: ScanResult;

  beforeAll(async () => {
    server = await startFixtureServer();
    browser = await chromium.launch();
    out = await mkdtemp(join(tmpdir(), "na-"));
    r = await scanStore(server.url, { mode: "full", outDir: out, browser, minDelayMs: 50 });
  }, 180_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
    await rm(out, { recursive: true, force: true });
  });

  const status = (id: string) => r.checks.find((c) => c.check === id)?.status;

  it("visits all four page types on desktop and mobile", () => {
    expect(r.error).toBeUndefined();
    const ok = r.pages.filter((p) => p.ok).map((p) => `${p.viewport}:${p.kind}`);
    expect(ok).toEqual(expect.arrayContaining(["desktop:home", "desktop:collection", "desktop:product", "desktop:cart", "mobile:home", "mobile:product", "mobile:cart"]));
  });

  it("never requests checkout", () => {
    expect(server.hits.some((h) => h.includes("checkout"))).toBe(false);
  });

  it("flags the patterns planted in the fixture", () => {
    expect(status("false_urgency")).toBe("fix"); // viewer counter + resetting timer
    expect(status("confirm_shaming")).toBe("fix");
    expect(status("basket_sneaking")).toBe("fix"); // pre-ticked shipping protection
    expect(status("interface_interference")).toBe("review"); // pre-ticked WhatsApp consent
    expect(status("drip_pricing")).toBe("fix"); // convenience fee only in cart
    expect(status("prior_price")).toBe("review");
    expect(status("grievance_officer")).toBe("fix");
    expect(status("country_of_origin")).toBe("review");
    expect(status("bait_and_switch")).toBe("not_checked");
    expect(status("subscription_trap")).toBe("not_checked");
    expect(status("forced_action")).toBe("review"); // "Login to see prices"
    expect(status("nagging")).toBe("review"); // notification prompt on load
    expect(status("entity_details")).toBe("review"); // fixture has no legal name or address
    expect(r.score).toBeLessThan(50);
    expect(r.band).toBe("high_risk");
  });

  it("does not report a closed drawer, a declinable cookie banner or a pop-up with a decline button as having no way out", () => {
    const noClose = r.findings.filter((f) => /no way to close it|only closes with the Escape key/.test(f.title));
    // The 15% pop-up has a (guilt-tripping) decline button, so it is a confirm-shaming finding, not a trap.
    expect(noClose).toHaveLength(0);
  });

  it("catches the evergreen countdown", () => {
    expect(r.findings.some((f) => f.check === "false_urgency" && /restarts for each new visitor/.test(f.title))).toBe(true);
  });

  it("saves a screenshot for findings", async () => {
    const withShots = r.findings.filter((f) => f.screenshot);
    expect(withShots.length).toBeGreaterThan(r.findings.length / 2);
    const s = await stat(join(out, withShots[0]!.screenshot!));
    expect(s.size).toBeGreaterThan(1000);
  });
});
