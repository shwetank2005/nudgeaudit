import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { devices, type Browser, type BrowserContext, type Page } from "playwright";
import {
  buildChecks,
  couldBeProductPath,
  dedupeKey,
  dripPricing,
  findingsFromSignals,
  GRIEVANCE_TEXT,
  GRIEVANCE_WEAK,
  looksLikeClosedStore,
  grievanceCandidates,
  entityFromText,
  htmlToText,
  isMarketingPopup,
  popupSignature,
  rankFindings,
  scoreChecks,
  partialCoverage,
  storeSubdomain,
  type DraftFinding,
} from "./analyze.js";
import { collectSignals, readMarkedText, type ModalSignal, type Signals } from "./detectors/signals.js";
import { isCheckoutUrl, isPaymentAsset, isPublicHost, normalizeStoreUrl } from "./guard.js";
import { BOT_NAME, loadRobots, type RobotsPolicy } from "./robots.js";
import { captureFinding } from "./screenshot.js";
import { judgeTimer, parseCountdownSeconds, timerReset, type TimerVerdict } from "./timer.js";
import type { Finding, PageKind, PageVisit, ScanMode, ScanResult, SweepKind, SweepSummary, Viewport } from "./types.js";
import { dedupeCategories, locsFrom, NOT_A_CATEGORY, planSweep, SOURCE_HINT, spreadPick, sweepKindsOf, SweepTally } from "./sweep.js";

export interface ScanOptions {
  mode: ScanMode;
  /** result.json and shots/ are written here. */
  outDir: string;
  browser: Browser;
  /** Minimum gap between page loads on one store, in ms. robots.txt Crawl-delay wins if larger. */
  minDelayMs?: number;
  /** Shown in the User-Agent so site owners can find out who we are. */
  botInfoUrl?: string;
  log?: (msg: string) => void;
  /** Max findings kept per check, so one noisy pattern does not flood the report. */
  maxPerCheck?: number;
  /** Aborting closes the open browser context; the scan then finishes with an error. */
  signal?: AbortSignal;
  /** Page load timeout in ms (one retry follows a timeout). Default 30 s, or NA_PAGE_TIMEOUT_MS. */
  pageTimeoutMs?: number;
  /** Paid audit: open up to this many product pages (spread over the catalogue) to count where each pattern appears. */
  sweep?: number;
  /** Time limit for the sweep, in ms. Default 15 minutes. */
  sweepBudgetMs?: number;
}

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const MAX_FINDINGS_PER_CHECK = 3;
const TIMER_RECHECK_MS = 2500;

/** Bot-protection and block pages. Scoring one of these would score the wall, not the store. */
const BLOCK_PAGE = /\b(access denied|access to this page has been denied|access from (bots|automated)|bots? (are|is) (not allowed|prohibited|not permitted)|(scrapers?|scraping|crawlers?|automated (tools|access|requests?|traffic))\b[^.]{0,80}\b(prohibited|not allowed|not permitted|blocked)|are you a (robot|human)|verify (that )?you are (a )?human|(your )?connection needs to be verified|checking (if the site connection is secure|your browser)|just a moment|attention required|request (blocked|rejected)|you have been blocked|unusual traffic|captcha|ddos protection)\b/i;

export function looksLikeBlockPage(title: string, text: string): boolean {
  return text.length < 2500 && (BLOCK_PAGE.test(title) || BLOCK_PAGE.test(text));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class StoreScan {
  private findings: Finding[] = [];
  private keys = new Set<string>();
  private pages: PageVisit[] = [];
  private lastNavAt = 0;
  private robots!: RobotsPolicy;
  private origin!: string;
  private platform: ScanResult["platform"] = "unknown";
  private grievanceFound = false;
  private grievanceWeak = false;
  private countryOfOriginFound = false;
  private entity = { legalName: false, address: false, contact: false };
  private addedToCart = false;
  private modalsSeen = 0;
  private productUrl: string | null = null;
  private productText: string | null = null;
  private sweep: SweepSummary | undefined;
  /** First countdown reading per page kind, to spot timers that restart for each new visitor. */
  private timerFirstSeen = new Map<PageKind, { seconds: number; at: number }>();
  private readonly userAgentTag: string;
  private openContext: BrowserContext | null = null;

  constructor(
    private readonly input: string,
    private readonly opts: ScanOptions,
  ) {
    this.userAgentTag = `${BOT_NAME}/0.1${opts.botInfoUrl ? ` (+${opts.botInfoUrl})` : ""}`;
  }

  private log(msg: string) {
    this.opts.log?.(`[${new URL(this.origin ?? "https://unknown").host}] ${msg}`);
  }

  async run(): Promise<ScanResult> {
    const startedAt = new Date();
    const url = normalizeStoreUrl(this.input);
    this.origin = url.origin;
    await mkdir(join(this.opts.outDir, "shots"), { recursive: true });

    let error: string | undefined;
    const onAbort = () => void this.openContext?.close().catch(() => undefined);
    this.opts.signal?.addEventListener("abort", onAbort);
    try {
      if (!(await isPublicHost(url.hostname))) throw new Error("This address does not resolve to a public website.");
      this.robots = await loadRobots(this.origin, `${DESKTOP_UA} ${this.userAgentTag}`);
      if (!this.robots.isAllowed(url.toString())) throw new Error("The site's robots.txt does not allow us to scan its home page.");

      await this.walk("desktop", url.toString());
      if (this.opts.mode === "full") await this.walk("mobile", this.origin + "/");
      if (this.opts.sweep && this.opts.sweep > 0) {
        // A failed sweep never fails the audit: the main scan already stands on its own.
        await this.sweepCatalogue(this.opts.sweep).catch((e) => this.log(`sweep failed: ${e instanceof Error ? e.message : e}`));
      }
    } catch (e) {
      error = this.opts.signal?.aborted ? "The scan took too long and was stopped." : e instanceof Error ? e.message : String(e);
      this.log(`failed: ${error}`);
    } finally {
      this.opts.signal?.removeEventListener("abort", onAbort);
    }

    const finishedAt = new Date();
    const visited = new Set(this.pages.filter((p) => p.ok).map((p) => p.kind));
    if (!visited.has("home") && !error) error = "The home page could not be loaded.";
    // A page we found but could not load (rate limit, server error, timeout) leaves checks
    // unanswered, and unanswered checks cost no points. Give no score rather than a flattering one.
    if (!error) {
      const failed = this.pages.find((p) => p.viewport === "desktop" && p.kind !== "home" && !p.ok && !p.skippedByRobots && !visited.has(p.kind));
      if (failed) error = `Incomplete scan: the ${failed.kind} page could not be loaded (${failed.error ?? "unknown error"}). No score is given; try again later.`;
    }
    // A countdown was seen but the second-visitor check (mobile) could not load that page,
    // so we cannot tell whether it restarts. Same treatment: no score until a retry.
    // Paid audits (sweep on) keep their report: the countdown check shows as "not covered" and the reviewer
    // checks it by hand, which keeps the certificate a draft until then.
    if (!error && this.opts.mode === "full" && !this.opts.sweep) {
      const missed = [...this.timerFirstSeen.keys()].find(
        // Failed, or never reached because an earlier mobile page failed. Only robots.txt is a fair reason to skip it.
        (k) => !this.pages.some((p) => p.viewport === "mobile" && p.kind === k && (p.ok || p.skippedByRobots)),
      );
      if (missed) error = `Incomplete scan: a countdown on the ${missed} page could not be re-checked because the repeat visit failed. No score is given; try again later.`;
    }
    const checks = buildChecks(this.findings, {
      pages: visited,
      grievanceFound: this.grievanceFound,
      grievanceWeak: this.grievanceWeak,
      countryOfOriginFound: this.countryOfOriginFound,
      entity: this.entity,
      addedToCart: this.addedToCart,
      modalsSeen: this.modalsSeen,
      timerRepeatMissed:
        this.opts.mode === "full" &&
        [...this.timerFirstSeen.keys()].some((k) => !this.pages.some((p) => p.viewport === "mobile" && p.kind === k && p.ok)),
    });
    // Say on each countdown finding whether the second-visitor re-check ran.
    if (this.opts.mode === "full") {
      for (const f of this.findings) {
        if (f.check !== "false_urgency" || !/countdown/i.test(f.title) || /restarts/i.test(f.title)) continue;
        const rechecked = this.pages.some((p) => p.viewport === "mobile" && p.kind === f.page && p.ok);
        f.evidence += rechecked
          ? " (Re-checked as a second visitor: no restart was seen.)"
          : " (The re-check as a second visitor was blocked by the store, so whether it restarts is not covered.)";
      }
    }
    const scored = scoreChecks(checks);
    const result: ScanResult = {
      version: 1,
      inputUrl: this.input,
      finalUrl: this.origin,
      host: new URL(this.origin).host,
      platform: this.platform,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      mode: this.opts.mode,
      ...scored,
      checks,
      findings: rankFindings(this.findings),
      pages: this.pages,
      ...(error ? { error } : {}),
      ...(this.sweep && !error ? { sweep: this.sweep } : {}),
    };
    const partial = partialCoverage(result);
    if (partial) result.partial = partial;
    await writeFile(join(this.opts.outDir, "result.json"), JSON.stringify(result, null, 2));
    return result;
  }

  // ---------------------------------------------------------------------------

  private async newContext(viewport: Viewport): Promise<BrowserContext> {
    const base =
      viewport === "mobile"
        ? { ...devices["iPhone 13"], userAgent: `${devices["iPhone 13"]!.userAgent} ${this.userAgentTag}` }
        : { viewport: { width: 1366, height: 900 }, userAgent: `${DESKTOP_UA} ${this.userAgentTag}` };
    const ctx = await this.opts.browser.newContext({
      ...base,
      locale: "en-IN",
      timezoneId: "Asia/Kolkata",
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    ctx.setDefaultTimeout(15_000);
    // Count notification-permission prompts the page fires on its own (nagging). Always answer "default".
    // Checkout widgets (GoKwik's side cart) draw inside shadow DOM. Keep every shadow root
    // open so the detectors can read it like the rest of the page.
    await ctx.addInitScript(() => {
      const orig = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (init: ShadowRootInit) {
        return orig.call(this, { ...init, mode: "open" });
      };
    });
    await ctx.addInitScript(() => {
      const w = window as unknown as { __naNotificationRequests?: number; Notification?: { requestPermission?: unknown } };
      w.__naNotificationRequests = 0;
      if (w.Notification) {
        w.Notification.requestPermission = () => {
          w.__naNotificationRequests = (w.__naNotificationRequests ?? 0) + 1;
          return Promise.resolve("default");
        };
      }
    });
    await ctx.route("**/*", async (route) => {
      const req = route.request();
      const u = req.url();
      if (u.startsWith("data:") || u.startsWith("blob:")) return route.continue();
      // Checkout widgets (GoKwik, Shiprocket) load their scripts from payment hosts; the side cart
      // and pop-ups they draw are in scope. Pages, frames and any POST to those hosts stay blocked.
      if (isCheckoutUrl(u) && !isPaymentAsset(u, req.method(), req.resourceType())) return route.abort("blockedbyclient");
      if (req.resourceType() === "media") return route.abort("blockedbyclient");
      let host: string;
      try {
        host = new URL(u).hostname;
      } catch {
        return route.abort("blockedbyclient");
      }
      if (!(await isPublicHost(host))) return route.abort("blockedbyclient");
      return route.continue();
    });
    // Close any new tab or window a page opens.
    ctx.on("page", (p) => {
      void p.opener().then((op) => (op ? p.close() : undefined)).catch(() => undefined);
    });
    return ctx;
  }

  private async politeWait() {
    const gap = Math.max(this.opts.minDelayMs ?? 1500, this.robots.crawlDelayMs ?? 0);
    const wait = this.lastNavAt + gap + Math.random() * 500 - Date.now();
    if (wait > 0) await sleep(wait);
    this.lastNavAt = Date.now();
  }

  private async visit(page: Page, kind: PageKind, viewport: Viewport, url: string, firstInContext: boolean): Promise<boolean> {
    if (!this.robots.isAllowed(url)) {
      this.pages.push({ kind, viewport, url, ok: false, skippedByRobots: true });
      this.log(`${viewport} ${kind}: skipped by robots.txt`);
      return false;
    }
    await this.politeWait();
    try {
      let res = await this.gotoWithRetry(page, url);
      // "Slow down": wait well over a minute and try once more before giving up on the page.
      // Paid audits only: a free scan has a short time limit and should fail fast instead.
      if (res && res.status() === 429 && this.opts.sweep) {
        this.log(`${viewport} ${kind}: HTTP 429, waiting 90 s`);
        await sleep(90_000);
        this.lastNavAt = Date.now();
        res = await this.gotoWithRetry(page, url);
      }
      if (res && res.status() >= 400) throw new Error(`HTTP ${res.status()}`);
      await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => undefined);
      // Pop-ups and timers usually start a few seconds after load.
      await sleep(firstInContext ? 4000 : 2500);
      await this.nudgeLazyContent(page);
      // A bot-protection challenge (e.g. Cloudflare's) can load with HTTP 200: that page was blocked, not checked.
      if (kind !== "home") {
        const h = await page.evaluate(() => ({ title: document.title, text: (document.body?.innerText ?? "").replace(/\s+/g, " ").trim() })).catch(() => ({ title: "", text: "" }));
        if (/[?&]__cf_chl|\/cdn-cgi\/challenge-platform/.test(page.url()) || looksLikeBlockPage(h.title, h.text)) throw new Error("bot-protection page");
      }
      this.pages.push({ kind, viewport, url: page.url(), ok: true });
      this.log(`${viewport} ${kind}: ${page.url()}`);
      return true;
    } catch (e) {
      const msg = (e instanceof Error ? e.message.split("\n")[0]! : String(e)).replace(/^page\.goto: /, "").trim() || "Navigation failed";
      this.pages.push({ kind, viewport, url, ok: false, error: msg });
      this.log(`${viewport} ${kind}: failed ${msg}`);
      return false;
    }
  }

  /**
   * One retry, after a pause, for rate limits (429), server hiccups (5xx) and timeouts.
   * Shopify rate-limits bursts, and a second try a few seconds later usually works.
   */
  private async gotoWithRetry(page: Page, url: string) {
    const timeout = this.opts.pageTimeoutMs ?? (Number(process.env.NA_PAGE_TIMEOUT_MS) || 30_000);
    const go = () => page.goto(url, { waitUntil: "domcontentloaded", timeout });
    let res: Awaited<ReturnType<Page["goto"]>> = null;
    try {
      res = await go();
      const st = res?.status() ?? 200;
      if (st !== 429 && st < 500) return res;
      const ra = Number(res?.headers()["retry-after"]);
      const waitMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 20_000) : 8000;
      this.log(`HTTP ${st} on ${url}, retrying in ${Math.round(waitMs / 1000)}s`);
      await sleep(waitMs);
    } catch (e) {
      if (this.opts.signal?.aborted || !/timeout|ERR_|net::|interrupted/i.test(String(e))) throw e;
      this.log(`${String(e).split("\n")[0]} on ${url}, retrying once`);
      await sleep(4000);
    }
    this.lastNavAt = Date.now();
    const second = await go();
    if (second?.status() !== 429) return second;
    // Shopify often rate-limits a second burst too. One longer pause, then give up.
    this.log(`HTTP 429 again on ${url}, waiting 25s`);
    await sleep(25_000);
    this.lastNavAt = Date.now();
    return go();
  }

  /** Scrolls down and back up so lazy sections and footers render. */
  private async nudgeLazyContent(page: Page) {
    await page
      .evaluate(async () => {
        const step = window.innerHeight;
        const max = Math.min(document.body.scrollHeight, step * 12);
        for (let y = 0; y < max; y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 120));
        }
        window.scrollTo(0, document.body.scrollHeight);
        await new Promise((r) => setTimeout(r, 400));
        window.scrollTo(0, 0);
      })
      .catch(() => undefined);
    await sleep(300);
  }

  private async walk(viewport: Viewport, homeUrl: string) {
    if (this.opts.signal?.aborted) throw new Error("aborted");
    const ctx = await this.newContext(viewport);
    this.openContext = ctx;
    const dismissed = new Set<string>();
    try {
      const page = await ctx.newPage();

      // Home
      if (!(await this.visit(page, "home", viewport, homeUrl, true))) {
        if (viewport === "desktop") throw new Error(this.pages.at(-1)?.error ?? "The home page could not be loaded.");
        return;
      }
      if (viewport === "desktop") {
        // Follow redirects such as brand.in -> www.brand.in.
        this.origin = new URL(page.url()).origin;
      }
      if (viewport === "desktop") {
        const head = await page
          .evaluate(() => ({ title: document.title, text: (document.body?.innerText ?? "").replace(/\s+/g, " ").trim() }))
          .catch(() => ({ title: "", text: "" }));
        if (looksLikeBlockPage(head.title, head.text)) throw new Error("The site showed a bot-protection or block page, so it was not scanned.");
        if (looksLikeClosedStore(page.url(), head.title, head.text))
          throw new Error("The store is not open yet (it shows a coming-soon or password page), so no score is given.");
      }
      let home = await this.processPage(page, "home", viewport, dismissed);
      if (viewport === "desktop") {
        const shop = storeSubdomain(home.links, home.siblingLinks);
        if (shop) {
          // brand.in is only a landing page; the store lives on shop.brand.in.
          this.log(`landing page links to ${shop}; scanning the store there`);
          const prev = this.robots;
          this.robots = await loadRobots(new URL(shop).origin, `${DESKTOP_UA} ${this.userAgentTag}`);
          if (this.robots.isAllowed(shop) && (await this.visit(page, "home", viewport, shop, false))) {
            this.origin = new URL(page.url()).origin;
            home = await this.processPage(page, "home", viewport, dismissed);
          } else {
            this.robots = prev;
          }
        }
        this.platform = await this.detectPlatform(page, home);
      }
      if (viewport === "desktop") await this.lookForDisclosures(page, home);

      // Collection (full mode, desktop) or as a stepping stone to find a product.
      let productUrl = this.productUrl ?? (await this.findProductUrl(page, home));
      // Mobile is the second visitor: it opens the collection page again only to re-check a countdown seen there.
      const recheckCollection = viewport === "mobile" && this.timerFirstSeen.has("collection");
      if ((viewport === "desktop" && (this.opts.mode === "full" || !productUrl)) || recheckCollection) {
        const collectionUrl = this.findCollectionUrl(home);
        if (collectionUrl && (await this.visit(page, "collection", viewport, collectionUrl, false))) {
          const col = await this.processPage(page, "collection", viewport, dismissed);
          productUrl ??= await this.findProductUrl(page, col);
        }
      }

      // Product
      if (!productUrl) {
        this.log(`${viewport}: no product page found`);
        return;
      }
      this.productUrl = productUrl;
      if (!(await this.visit(page, "product", viewport, productUrl, false))) return;
      const prod = await this.processPage(page, "product", viewport, dismissed);
      if (prod.countryOfOrigin.found) this.countryOfOriginFound = true;
      this.productText ??= prod.bodyTextSample;

      if (this.opts.mode === "quick") return;

      // Add one item, then look at the cart. Never goes further than the cart page.
      const added = await this.addToCart(page);
      if (added.ok) this.addedToCart = true;
      const cartUrl = this.findCartUrl(prod);
      if (!(await this.visit(page, "cart", viewport, cartUrl, false))) return;
      await this.processPage(page, "cart", viewport, dismissed, async (cart) => {
        const drafts = dripPricing(cart.fees, this.productText);
        if (added.ok && added.variantId != null) drafts.push(...(await this.shopifyCartExtras(page, added.variantId)));
        return drafts;
      });
    } finally {
      this.openContext = null;
      await ctx.close().catch(() => undefined);
    }
    if (this.opts.signal?.aborted) throw new Error("aborted");
  }

  /**
   * Collects signals, turns them into findings, captures screenshots, and dismisses pop-ups.
   * `extra` adds page-specific findings that need the signals (e.g. cart fees).
   */
  private async processPage(
    page: Page,
    kind: PageKind,
    viewport: Viewport,
    dismissed: Set<string>,
    extra?: (sig: Signals) => Promise<DraftFinding[]>,
  ): Promise<Signals> {
    const sig = await collectSignals(page, kind);
    if (sig.entity) {
      this.entity.legalName ||= sig.entity.legalName;
      this.entity.address ||= sig.entity.address;
      this.entity.contact ||= sig.entity.contact;
    }
    if (sig.grievance.found) this.grievanceFound = true;

    // Re-read timers to see which ones tick.
    const verdicts: Record<string, TimerVerdict> = {};
    if (sig.timers.length) {
      const t0 = Date.now();
      await sleep(TIMER_RECHECK_MS);
      const again = await readMarkedText(page, sig.timers.map((t) => t.mark)).catch(() => ({}) as Record<string, string | null>);
      for (const t of sig.timers) verdicts[t.mark] = judgeTimer(t.text, again[t.mark] ?? null, Date.now() - t0);
    }

    const drafts = findingsFromSignals(sig, { page: kind, viewport, url: page.url() }, verdicts);
    drafts.push(...this.timerResetDrafts(sig, kind, verdicts));

    // Nagging: a marketing pop-up we already closed in this visit came back.
    for (const m of sig.modals) {
      this.modalsSeen++;
      if (m.blocksCenter && isMarketingPopup(m.text) && dismissed.has(popupSignature(m.text))) {
        drafts.push({
          check: "nagging",
          severity: "fix",
          title: `A pop-up that was closed comes back on the ${kind === "home" ? "home page" : `${kind} page`}`,
          evidence: m.text.slice(0, 140),
          confidence: 0.7,
          mark: m.mark,
          modal: true,
        });
      }
    }
    if (extra) drafts.push(...(await extra(sig)));

    const fresh = drafts.filter((d) => this.accept(d));
    // Pop-up findings first, while the pop-up is still on screen.
    for (const d of fresh.filter((d) => d.modal)) {
      const f = await this.record(page, d, kind, viewport);
      if (d.escapeTest && (await this.closesWithEscape(page, d.escapeTest))) {
        f.severity = "review";
        f.confidence = 0.4;
        f.title = `A pop-up on the ${kind === "home" ? "home page" : `${kind} page`} has no close button; it only closes with the Escape key, which phone users do not have`;
      }
    }
    await this.dismissPopups(page, sig.modals, dismissed);
    for (const d of fresh.filter((d) => !d.modal)) await this.record(page, d, kind, viewport);
    return sig;
  }

  private timerResetDrafts(sig: Signals, kind: PageKind, verdicts: Record<string, TimerVerdict>): DraftFinding[] {
    const out: DraftFinding[] = [];
    for (const t of sig.timers) {
      if (parseCountdownSeconds(t.text) === 0) continue; // an expired timer is not urging anyone
      // A frozen "20:00 left" that shows the same value to every new visitor also counts.
      if (verdicts[t.mark] !== "ticking" && verdicts[t.mark] !== "static") continue;
      const seconds = parseCountdownSeconds(t.text);
      if (seconds == null) continue;
      const now = { seconds, at: Date.now() };
      const first = this.timerFirstSeen.get(kind);
      if (!first) {
        this.timerFirstSeen.set(kind, now);
      } else if (timerReset(first, now)) {
        out.push({
          check: "false_urgency",
          severity: "fix",
          title: `The countdown on the ${kind} page restarts for each new visitor, so the deadline is not real`,
          evidence: `First visitor saw ${fmt(first.seconds)} left; a new visitor ${Math.round((now.at - first.at) / 1000)}s later saw ${fmt(seconds)} left`,
          confidence: 0.95,
          mark: t.mark,
        });
      }
      break;
    }
    return out;
  }

  private accept(d: DraftFinding): boolean {
    const key = dedupeKey(d);
    if (this.keys.has(key)) return false;
    // Review-level findings are capped per check; "fix" findings get extra room so a strong one is never crowded out.
    const max = this.opts.maxPerCheck ?? MAX_FINDINGS_PER_CHECK;
    const same = this.findings.filter((f) => f.check === d.check);
    if (d.severity === "review" && same.length >= max) return false;
    if (d.severity === "fix" && same.filter((f) => f.severity === "fix").length >= max) return false;
    this.keys.add(key);
    return true;
  }

  /** Presses Escape and reports whether the marked pop-up went away. */
  private async closesWithEscape(page: Page, mark: string): Promise<boolean> {
    await page.keyboard.press("Escape").catch(() => undefined);
    await sleep(600);
    return page
      .evaluate((m) => {
        const find = (root: Document | ShadowRoot): HTMLElement | null => {
          const hit = root.querySelector(`[data-na-mark="${m}"]`) as HTMLElement | null;
          if (hit) return hit;
          for (const e of Array.from(root.querySelectorAll("*"))) if (e.shadowRoot) { const h = find(e.shadowRoot); if (h) return h; }
          return null;
        };
        const el = find(document);
        if (!el) return true;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return r.width < 2 || r.height < 2 || st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity) < 0.1;
      }, mark)
      .catch(() => false);
  }

  private async record(page: Page, d: DraftFinding, kind: PageKind, viewport: Viewport): Promise<Finding> {
    const n = this.findings.length + 1;
    const id = `f${String(n).padStart(2, "0")}`;
    const rel = `shots/${id}.jpg`;
    // Findings are re-ranked later, so the marker carries no number.
    const ok = await captureFinding(page, d.mark, "", join(this.opts.outDir, rel));
    this.findings.push({
      id,
      check: d.check,
      severity: d.severity,
      title: d.title,
      evidence: d.evidence,
      page: kind,
      viewport,
      url: page.url(),
      confidence: d.confidence,
      ...(ok ? { screenshot: rel } : {}),
    });
    return this.findings.at(-1)!;
  }

  private async dismissPopups(page: Page, modals: ModalSignal[], dismissed: Set<string>) {
    for (const m of modals) {
      if (isMarketingPopup(m.text)) dismissed.add(popupSignature(m.text));
      if (m.closeMark) {
        await page
          .locator(`[data-na-mark="${m.closeMark}"]`)
          .first()
          .click({ timeout: 2000 })
          .catch(() => undefined);
      } else {
        await page.keyboard.press("Escape").catch(() => undefined);
      }
    }
    if (!modals.length) return;
    await sleep(600);
    // Whatever is still open gets hidden locally so it does not cover later screenshots.
    await page
      .evaluate((marks) => {
        for (const mk of marks) {
          const el = document.querySelector(`[data-na-mark="${mk}"]`) as HTMLElement | null;
          if (el && el.getBoundingClientRect().height > 0) el.style.setProperty("display", "none", "important");
        }
        document.documentElement.style.overflow = "auto";
        document.body.style.overflow = "auto";
      }, modals.map((m) => m.mark))
      .catch(() => undefined);
  }

  // ---- Discovery ------------------------------------------------------------

  private async detectPlatform(page: Page, home: Signals): Promise<ScanResult["platform"]> {
    if (home.platform !== "unknown") return home.platform;
    const isShopify = await page
      .evaluate(async () => {
        try {
          const r = await fetch("/products.json?limit=1", { headers: { accept: "application/json" } });
          return r.ok && Array.isArray((await r.json()).products);
        } catch {
          return false;
        }
      })
      .catch(() => false);
    return isShopify ? "shopify" : "unknown";
  }

  private async findProductUrl(page: Page, sig: Signals): Promise<string | null> {
    if (this.platform === "shopify") {
      const handle = await page
        .evaluate(async () => {
          try {
            const r = await fetch("/products.json?limit=20", { headers: { accept: "application/json" } });
            const j = (await r.json()) as { products: { handle: string; variants: { available?: boolean; price?: string }[] }[] };
            // Gift cards have no country of origin, fees or add-ons worth checking.
            // Free gifts (₹0) are not what shoppers buy either.
            const real = j.products.filter((x) => !/gift[-_ ]?card|e-?gift|voucher/i.test(x.handle) && x.variants.some((v) => Number(v.price ?? 1) > 0));
            const p = real.find((x) => x.variants.some((v) => v.available !== false)) ?? real[0] ?? j.products[0];
            return p?.handle ?? null;
          } catch {
            return null;
          }
        })
        .catch(() => null);
      if (handle) return `${this.origin}/products/${handle}`;
    }
    const links = sig.links.filter((l) => !isCheckoutUrl(l) && this.sameSite(l));
    const patterns = [
      /\/products\/[^/?#]+\/?$/i,
      /\/product\/[^/?#]+\/?$/i,
      /\/p\/[^/?#]+/i,
      /\/(item|dp|buy)\/[^/?#]+/i,
      /-p-?\d+(\.html)?$/i,
      /\/[^/?#]+\.html$/i,
    ];
    for (const re of patterns) {
      const hit = links.find((l) => re.test(new URL(l).pathname) && couldBeProductPath(new URL(l).pathname) && !/gift[-_ ]?card|e-?gift|voucher/i.test(l));
      if (hit) return hit;
    }
    return null;
  }

  private findCollectionUrl(sig: Signals): string | null {
    if (this.platform === "shopify") {
      const c = sig.links.find((l) => /\/collections\/(?!all\/?$)[^/?#]+\/?$/i.test(new URL(l).pathname));
      return c ?? `${this.origin}/collections/all`;
    }
    const patterns = [/\/collections?\/[^/?#]+/i, /\/product-category\/[^/?#]+/i, /\/(category|categories|c)\/[^/?#]+/i, /\/shop\/?$/i];
    for (const re of patterns) {
      const hit = sig.links.find((l) => this.sameSite(l) && re.test(new URL(l).pathname));
      if (hit) return hit;
    }
    return null;
  }

  private findCartUrl(sig: Signals): string {
    if (this.platform === "shopify") return `${this.origin}/cart`;
    if (this.platform === "woocommerce") return `${this.origin}/cart/`;
    const hit = sig.links.find((l) => this.sameSite(l) && /\/(cart|bag|basket)(\/|$|\?)/i.test(new URL(l).pathname) && !isCheckoutUrl(l));
    return hit ?? `${this.origin}/cart`;
  }

  private sameSite(u: string): boolean {
    try {
      const a = new URL(u).hostname.replace(/^www\./, "");
      const b = new URL(this.origin).hostname.replace(/^www\./, "");
      return a === b;
    } catch {
      return false;
    }
  }

  /**
   * Grievance officer and Rule 4(2) entity details often sit on the contact, privacy,
   * terms or about page rather than the footer. Reads those pages (no browser) until both are found.
   */
  private async lookForDisclosures(page: Page, home: Signals) {
    const entityDone = () => this.entity.legalName && this.entity.address && this.entity.contact;
    for (const url of grievanceCandidates(home.links, 8)) {
      if (this.grievanceFound && entityDone()) return;
      if (!this.robots.isAllowed(url)) continue;
      await this.politeWait();
      const text = await page.context().request
        .get(url, { timeout: 15_000, maxRedirects: 3 })
        .then(async (r) => (r.ok() ? htmlToText(await r.text()) : ""))
        .catch(() => "");
      if (!text) continue;
      const flat = text.replace(/\s+/g, " ");
      if (GRIEVANCE_TEXT.test(flat)) this.grievanceFound = true;
      else if (GRIEVANCE_WEAK.test(flat)) this.grievanceWeak = true;
      const e = entityFromText(text);
      this.entity.legalName ||= e.legalName;
      this.entity.address ||= e.address;
      this.entity.contact ||= e.contact;
    }
  }

  // ---- Catalogue sweep (paid audit) ------------------------------------------

  /**
   * Opens up to `max` product pages spread over the whole catalogue, on desktop, and counts
   * where each pattern appears. New kinds of finding get a screenshot like any other finding.
   * Stays on product pages: never adds to cart, never opens checkout.
   */
  private async sweepCatalogue(max: number) {
    const ctx = await this.newContext("desktop");
    this.openContext = ctx;
    const tally = new SweepTally();
    let stopped: string | undefined;
    try {
      const { urls, total, atLeast, catPicks, categoryTotal } = await this.listProducts(ctx, max);
      const ok = (u: string) => this.sameSite(u) && !isCheckoutUrl(u);
      const picks = planSweep(catPicks.filter((c) => ok(c.url)), urls.filter(ok), max);
      this.log(`sweep: ${picks.length} of ${total ?? "?"} products, ${categoryTotal} categories`);
      const page = await ctx.newPage();
      const dismissed = new Set<string>();
      // A store that slows us down must not hold a paid audit for an hour: stop and say so.
      const deadline = Date.now() + (this.opts.sweepBudgetMs ?? 15 * 60_000);
      for (const { url, category } of picks) {
        if (this.opts.signal?.aborted) break;
        if (Date.now() > deadline) {
          stopped = `We stopped after ${tally.checked} product pages to keep the scan within its time limit.`;
          break;
        }
        if (!this.robots.isAllowed(url)) continue;
        await this.politeWait();
        let status = 0;
        try {
          const res = await this.gotoWithRetry(page, url);
          status = res?.status() ?? 0;
        } catch {
          tally.failed++;
          continue;
        }
        if (status === 429 || status === 403) {
          stopped = status === 429 ? "The store asked us to slow down, so we stopped early." : "The store started refusing our visits, so we stopped early.";
          break;
        }
        if (status >= 400) {
          tally.failed++;
          continue;
        }
        await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => undefined);
        await sleep(2500);
        const head = await page.evaluate(() => ({ title: document.title, text: (document.body?.innerText ?? "").replace(/\s+/g, " ").trim() })).catch(() => ({ title: "", text: "" }));
        if (looksLikeBlockPage(head.title, head.text)) {
          stopped = "The store showed a bot-protection page, so we stopped early.";
          break;
        }
        const sig = await collectSignals(page, "product").catch(() => null);
        if (!sig) {
          tally.failed++;
          continue;
        }
        const found = sweepKindsOf(sig);
        const sources = await this.sourcesFor(page, found);
        tally.add(page.url(), found, sources, category, head.title.split(/\s+[–|-]\s+/)[0]?.trim());
        // Anything not yet in the report becomes a finding with its own screenshot.
        const drafts = findingsFromSignals(sig, { page: "product", viewport: "desktop", url: page.url() }).filter((d) => !d.modal && this.accept(d));
        if (drafts.length) {
          await this.dismissPopups(page, sig.modals, dismissed);
          for (const d of drafts) await this.record(page, d, "product", "desktop");
        }
      }
      this.sweep = tally.summary(total, atLeast, stopped, categoryTotal || undefined);
    } finally {
      this.openContext = null;
      await ctx.close().catch(() => undefined);
    }
  }

  /** Every product address the store lists: Shopify's public product list, else the sitemap. */
  private async listProducts(
    ctx: BrowserContext,
    max: number,
  ): Promise<{ urls: string[]; total: number | null; atLeast: boolean; catPicks: { url: string; category: string }[]; categoryTotal: number }> {
    const get = async (u: string) => {
      if (!this.robots.isAllowed(u)) return null;
      await this.politeWait();
      return ctx.request
        .get(u, { timeout: 20_000, maxRedirects: 3 })
        .then(async (r) => (r.ok() ? r.text() : null))
        .catch(() => null);
    };
    if (this.platform === "shopify") {
      const handles: string[] = [];
      let full = false;
      for (let p = 1; p <= 4; p++) {
        const body = await get(`${this.origin}/products.json?limit=250&page=${p}`);
        if (!body) break;
        let list: { handle: string }[] = [];
        try {
          list = (JSON.parse(body) as { products: { handle: string }[] }).products ?? [];
        } catch {
          break;
        }
        handles.push(...list.map((x) => x.handle).filter((h) => !/gift[-_ ]?card|e-?gift|voucher/i.test(h)));
        full = list.length === 250;
        if (!full) break;
      }
      if (handles.length) {
        // One product from each category (collection), so the report can speak for every category.
        const catPicks: { url: string; category: string }[] = [];
        let categoryTotal = 0;
        const cbody = await get(`${this.origin}/collections.json?limit=250`);
        let cols: { handle: string; title: string; products_count?: number }[] = [];
        try {
          cols = cbody ? ((JSON.parse(cbody) as { collections: typeof cols }).collections ?? []) : [];
        } catch {
          cols = [];
        }
        cols = dedupeCategories(cols.filter((c) => !NOT_A_CATEGORY.test(c.handle) && c.products_count !== 0));
        categoryTotal = cols.length;
        const taken = new Set<string>();
        // Categories spread over the whole list (not just A to F), leaving room for products spread over the catalogue.
        for (const c of spreadPick(cols, Math.min(30, Math.ceil(max * 0.6)))) {
          const body = await get(`${this.origin}/collections/${c.handle}/products.json?limit=5`);
          if (!body) continue;
          try {
            const ps = (JSON.parse(body) as { products: { handle: string }[] }).products ?? [];
            const pick = ps.find((p) => !taken.has(p.handle) && !/gift[-_ ]?card|e-?gift|voucher/i.test(p.handle));
            if (pick) {
              taken.add(pick.handle);
              catPicks.push({ url: `${this.origin}/products/${pick.handle}`, category: c.title || c.handle });
            }
          } catch {
            /* skip this category */
          }
        }
        return { urls: handles.map((h) => `${this.origin}/products/${h}`), total: handles.length, atLeast: full, catPicks, categoryTotal };
      }
    }
    const index = await get(`${this.origin}/sitemap.xml`);
    if (!index) return { urls: [], total: null, atLeast: false, catPicks: [], categoryTotal: 0 };
    let locs = locsFrom(index);
    const children = locs.filter((l) => /sitemap/i.test(l) && /product/i.test(l)).slice(0, 6);
    if (children.length) {
      locs = [];
      for (const c of children) locs.push(...locsFrom((await get(c)) ?? ""));
    }
    const products = [...new Set(locs.filter((l) => /\/products?\/|-p-?\d+|\/p\//i.test(new URL(l, this.origin).pathname)))];
    return { urls: products, total: products.length || null, atLeast: false, catPicks: [], categoryTotal: 0 };
  }

  /** Class names, ids and app-script names around each marked element: the likely app or theme feature behind it. */
  private async sourcesFor(page: Page, found: { kind: SweepKind; mark?: string }[]): Promise<Partial<Record<SweepKind, string[]>>> {
    const marked = found.filter((f) => f.mark);
    if (!marked.length) return {};
    const raw = await page
      .evaluate(
        ({ marks, hint }) => {
          const re = new RegExp(hint, "i");
          const apps = [...document.querySelectorAll("script[src]")]
            .map((s) => (s as HTMLScriptElement).src)
            .map((u) => /\/extensions\/[^/]+\/([a-z0-9-]+?)-\d+\//i.exec(u)?.[1] ?? null)
            .filter((x): x is string => !!x);
          const rel = [...new Set(apps.filter((a) => re.test(a)))].slice(0, 2);
          const out: Record<string, string[]> = {};
          for (const m of marks) out[m] = rel.map((a) => `Shopify app: ${a}`);
          return out;
        },
        { marks: marked.map((f) => f.mark!), hint: SOURCE_HINT.source },
      )
      .catch(() => ({}) as Record<string, string[]>);
    const res: Partial<Record<SweepKind, string[]>> = {};
    for (const f of marked) res[f.kind] = raw[f.mark!] ?? [];
    return res;
  }

  // ---- Cart -----------------------------------------------------------------

  private async addToCart(page: Page): Promise<{ ok: boolean; variantId: number | null }> {
    if (this.platform === "shopify") {
      const res = await page
        .evaluate(async () => {
          try {
            const path = location.pathname.replace(/\/$/, "");
            const p = (await (await fetch(`${path}.js`, { headers: { accept: "application/json" } })).json()) as {
              variants: { id: number; available: boolean }[];
            };
            const v = p.variants.find((x) => x.available) ?? p.variants[0];
            if (!v) return { ok: false, variantId: null };
            const r = await fetch("/cart/add.js", {
              method: "POST",
              headers: { "content-type": "application/json", accept: "application/json" },
              body: JSON.stringify({ items: [{ id: v.id, quantity: 1 }] }),
            });
            return { ok: r.ok, variantId: v.id };
          } catch {
            return { ok: false, variantId: null };
          }
        })
        .catch(() => ({ ok: false, variantId: null }));
      this.log(`add to cart (shopify api): ${res.ok ? "ok" : "failed"}`);
      if (res.ok) return res;
    }
    // Generic: click the add-to-cart button. "Buy now" is avoided on purpose.
    const button = page
      .locator('button, input[type="submit"], a[role="button"], [role="button"]')
      .filter({ hasText: /add\s+to\s+(cart|bag|basket)/i })
      .filter({ hasNotText: /buy\s+(it\s+)?now/i });
    const woo = page.locator("button.single_add_to_cart_button, button[name='add-to-cart']");
    for (const loc of [woo, button]) {
      const el = loc.first();
      if ((await el.count().catch(() => 0)) === 0) continue;
      try {
        await el.scrollIntoViewIfNeeded({ timeout: 3000 });
        await el.click({ timeout: 5000 });
        await sleep(2500);
        this.log("add to cart (button): clicked");
        return { ok: true, variantId: null };
      } catch {
        /* try the next one */
      }
    }
    this.log("add to cart: no button found");
    return { ok: false, variantId: null };
  }

  /** Shopify: anything in /cart.js other than the one variant we added was sneaked in. */
  private async shopifyCartExtras(page: Page, variantId: number): Promise<DraftFinding[]> {
    const cart = await page
      .evaluate(async () => {
        try {
          const r = await fetch("/cart.js", { headers: { accept: "application/json" } });
          return (await r.json()) as { items: { variant_id: number; quantity: number; title: string; final_line_price: number }[] };
        } catch {
          return null;
        }
      })
      .catch(() => null);
    if (!cart) return [];
    const out: DraftFinding[] = [];
    for (const item of cart.items) {
      // A free gift (₹0) added by an offer costs the shopper nothing; not basket sneaking.
      if (item.variant_id !== variantId && item.final_line_price === 0) continue;
      const extra = item.variant_id !== variantId;
      const moreQty = item.variant_id === variantId && item.quantity > 1;
      if (!extra && !moreQty) continue;
      const mark = await markByText(page, item.title);
      out.push({
        check: "basket_sneaking",
        severity: "fix",
        title: extra
          ? `The cart contains "${item.title}", which was not added by the shopper`
          : `The cart raised the quantity of "${item.title}" to ${item.quantity}`,
        evidence: `${item.title} × ${item.quantity}, ₹${(item.final_line_price / 100).toFixed(2)}`,
        confidence: 0.9,
        ...(mark ? { mark } : {}),
      });
    }
    return out;
  }
}

async function markByText(page: Page, text: string): Promise<string | null> {
  return page
    .evaluate((needle) => {
      const all = Array.from(document.querySelectorAll("body *")) as HTMLElement[];
      const lower = needle.toLowerCase();
      const hit = all
        .filter((el) => (el.innerText || "").toLowerCase().includes(lower) && el.getBoundingClientRect().height > 0)
        .sort((a, b) => (a.innerText || "").length - (b.innerText || "").length)[0];
      if (!hit) return null;
      const id = `cartitem-${Math.random().toString(36).slice(2, 8)}`;
      hit.setAttribute("data-na-mark", id);
      return id;
    }, text)
    .catch(() => null);
}

function fmt(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}h ${String(m).padStart(2, "0")}m ${String(sec).padStart(2, "0")}s`;
}

/** Scans one store and writes result.json plus screenshots into opts.outDir. Never throws for site problems; check result.error. */
export async function scanStore(input: string, opts: ScanOptions): Promise<ScanResult> {
  return new StoreScan(input, opts).run();
}
