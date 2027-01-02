import { ArrowRight, Building2, Camera, Check, Clock, FileText, KeyRound, MonitorSmartphone, ReceiptText, ScanSearch, ShieldCheck, Timer, X } from "lucide-react";
import Link from "next/link";
import { DeadlineBox } from "@/components/deadline-box";
import { CountUp, Reveal } from "@/components/motion";
import { PatternPlayground } from "@/components/pattern-playground";
import { ReportPreview } from "@/components/report-preview";
import { PlanCards } from "@/components/plan-cards";
import { ScanForm } from "@/components/scan-form";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { DUTIES, PATTERNS, site } from "@/lib/site";
import { cn } from "@/lib/utils";

export default function Home() {
  return (
    <>
      <Hero />
      <CatchLoop />
      <BigFact />
      <TrustBar />
      <HowItWorks />
      <SeeIt />
      <Patterns />
      <SampleReport />
      <Comparison />
      <AfterYouPay />
      <Pricing />
      <Trust />
      <Partners />
      <Faq />
      <FinalCta />
    </>
  );
}

function SectionHead({ eyebrow, title, intro, center, dark }: { eyebrow: string; title: React.ReactNode; intro?: React.ReactNode; center?: boolean; dark?: boolean }) {
  return (
    <div className={cn("max-w-2xl", center && "mx-auto text-center")}>
      <p className={cn("mb-4 inline-flex items-center gap-2 font-mono text-[13px] font-medium uppercase tracking-[0.12em]", dark ? "text-accent-bright" : "text-[#0B7A6B]")}>
        <span className={cn("h-px w-5", dark ? "bg-accent-bright/60" : "bg-accent/60")} />
        {eyebrow}
      </p>
      <h2 className={cn("text-balance text-[2rem] font-semibold leading-[1.1] tracking-[-0.025em] md:text-[2.75rem]", dark ? "text-white" : "text-ink")}>{title}</h2>
      {intro && <p className={cn("mt-5 text-pretty text-lg leading-relaxed", dark ? "text-white/75" : "text-ink-2")}>{intro}</p>}
    </div>
  );
}

function Hero() {
  return (
    <section id="scan" className="relative scroll-mt-24 overflow-hidden bg-[#FBFAF7] text-ink">
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-28 md:pt-32 lg:grid-cols-[0.95fr_1.15fr] lg:pb-20">
        <div className="min-w-0 animate-fade-up">
          <DeadlineBox />
          <p className="mt-8 font-mono text-[13px] font-medium uppercase tracking-[0.12em] text-[#0B7A6B]">Evidence for your self-audit</p>
          <h1 className="mt-3 text-balance text-[2.6rem] font-bold leading-[1.02] tracking-[-0.035em] md:text-[4rem]">
            See your store the way <span className="text-accent">the rules will.</span>
          </h1>
          <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-ink-2">
            We open your store like a shopper, on a laptop and a phone, check it against all 13 dark patterns across up to 100 products, and give you a dated screenshot for every finding.
          </p>
          {site.freeScanOpen ? <ScanForm className="mt-9 max-w-xl" /> : <HeroActions />}
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-ink-2">
            {["Never places an order", "Stops at the cart", "GST invoice"].map((t) => (
              <li key={t} className="flex items-center gap-1.5"><Check className="size-4 text-accent" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 animate-fade-up [animation-delay:120ms]">
          <ReportCard />
        </div>
      </div>
    </section>
  );
}

/** A sample finding page, as it appears in the paid report. Made-up store. */
function ReportCard() {
  return (
    <div className="relative mx-auto max-w-[560px] rounded-md border border-[#e3e6ea] bg-white px-6 pb-14 pt-6 shadow-[0_30px_60px_-30px_rgb(11_31_51/0.35),0_2px_6px_rgb(11_31_51/0.06)] lg:rotate-[1.2deg]">
      <div className="flex flex-wrap justify-between gap-2 border-b border-[#eef0f2] pb-3 font-mono text-xs text-muted-foreground">
        <span>Finding 2 of 5</span>
        <span>saanjhweaves.in (sample store) · 28 Dec 2026</span>
      </div>
      <span className="mt-4 inline-block rounded-full bg-[#FDECE8] px-2 py-0.5 font-mono text-[11px] text-[#B23A26]">Fix</span>
      <h3 className="mt-2 text-2xl font-semibold tracking-[-0.01em]">Countdown restarts for each visitor</h3>
      <p className="mt-1.5 text-[15px] text-ink-2">Opened as two new visitors, minutes apart. The “sale ends” clock showed 14:59 both times.</p>
      <div className="mt-4 grid grid-cols-[110px_minmax(0,1fr)] gap-4 rounded-xl border border-[#e3e6ea] p-4 sm:grid-cols-[170px_minmax(0,1fr)]">
        <div className="self-start rounded-lg bg-[#F3EFE6] p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/sample/kurta.svg" alt="Indigo cotton kurta" className="h-auto w-full" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Saanjh Weaves · Kurtas</p>
          <p className="text-lg font-bold">Cotton kurta, indigo</p>
          <p className="mt-0.5"><s className="text-muted-foreground">₹1,999</s> <b>₹1,299</b></p>
          <p className="relative mt-2 rounded-md border-2 border-[#D9462F] px-2 py-1.5 text-sm font-semibold">Sale ends in 00:14:59<span className="absolute -right-2 -top-2.5 rounded bg-[#D9462F] px-1.5 text-[10px] text-white">1</span></p>
          <p className="relative mt-2 rounded-md border-2 border-[#E8A13A] px-2 py-1.5 text-sm font-semibold">Only 3 left<span className="absolute -right-2 -top-2.5 rounded bg-[#E8A13A] px-1.5 text-[10px] text-white">2</span></p>
          <p className="mt-2.5 grid h-10 place-items-center rounded-lg bg-ink text-sm font-semibold text-white">Add to cart</p>
        </div>
      </div>
      <p className="mt-3 font-mono text-[11px] text-muted-foreground">CCPA Dark Patterns Guidelines 2023 · Annexure 1, item 1 · False urgency</p>
      <p className="absolute bottom-[-22px] right-6 -rotate-[8deg] rounded-md border-[3px] border-accent bg-[#FBFAF7] px-3 py-1.5 text-center font-mono text-[13px] font-bold leading-snug text-accent">RE-SCANNED<br />FIXED ✓</p>
    </div>
  );
}

/** Four steps of catching a fake deadline. Animated with CSS; still under reduced motion. */
function CatchLoop() {
  const steps = [
    { n: "1 · Visitor one, 10:40", t: "Sale ends in 14:59" },
    { n: "2 · Visitor two, 10:46", t: "Sale ends in 14:59" },
    { n: "3 · Flagged", t: "Sale ends in 14:59", flag: true },
    { n: "4 · After your fix", t: "Sale ends 31 Dec, 11:59 PM", fixed: true },
  ];
  return (
    <section className="bg-[#FBFAF7] pb-16">
      <div className="mx-auto max-w-6xl px-5">
        <p className="font-mono text-[13px] font-medium uppercase tracking-[0.12em] text-[#0B7A6B]">How a fake deadline gets caught</p>
        <ol className="catch mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {steps.map((s) => (
            <li key={s.n} className="rounded-xl border border-[#e7e4dc] bg-white p-3.5">
              <p className="font-mono text-xs text-muted-foreground">{s.n}</p>
              <div className="relative mt-2.5 min-h-24 rounded-lg bg-[#F3EFE6] p-2.5 md:p-3.5">
                <p className={cn("rounded-md px-2 py-2 text-center text-[13px] font-semibold md:text-sm", s.fixed ? "bg-[#e9eef2] text-ink" : "bg-ink text-white", s.flag && "catch-ring outline outline-[3px] outline-offset-[3px] outline-[#D9462F]")}>{s.t}</p>
                {s.flag && <p className="mt-2 text-xs font-semibold text-[#B23A26]">Restarts for every visitor: false urgency</p>}
                {s.fixed && <span className="catch-stamp absolute bottom-2 right-2.5 -rotate-[8deg] rounded border-2 border-accent px-2 py-0.5 font-mono text-xs font-bold text-accent">FIXED ✓</span>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** One bold fact from our December scans. */
function BigFact() {
  return (
    <section className="bg-ink px-5 py-16 text-center text-white md:py-20">
      <p className="mx-auto max-w-4xl text-balance text-[1.9rem] font-semibold leading-[1.12] tracking-[-0.03em] md:text-[2.9rem]">
        About <b className="font-extrabold text-accent-bright">half</b> of the <b className="font-extrabold text-accent-bright">1,531</b> Indian stores we scored in December need attention.
      </p>
      <p className="mt-4 text-[17px] text-white/75">Most often: no grievance officer named on the site.</p>
      <p className="mt-2 text-sm text-white/55">From our automatic scans of public pages. A scan flags what needs checking; it is not a legal finding.</p>
    </section>
  );
}

/** Shown in the hero while the free scan is paused: buy the audit, or look at the sample first. */
function HeroActions({ dark = false }: { dark?: boolean }) {
  const buy = site.onlinePayment ? "/buy?plan=self_audit" : `mailto:${site.contactEmail}?subject=${encodeURIComponent("Book a NudgeAudit self-audit")}`;
  return (
    <div className="mt-9 max-w-xl">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button asChild variant="accent" size="lg" className="h-12 px-6 text-[15px]">
          <a href={buy}>
            Get your audit, ₹4,999 + GST <ArrowRight />
          </a>
        </Button>
        <Button asChild size="lg" className={cn("h-12 border px-6 text-[15px]", dark ? "border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]" : "border-border-strong bg-white text-ink hover:bg-muted")}>
          <Link href="/#sample">See a sample report</Link>
        </Button>
      </div>
      <p className={cn("mt-4 text-[15px]", dark ? "text-white/75" : "text-ink-2")}>
        Got our email? The findings in it are yours to keep, free.
      </p>
    </div>
  );
}

/** What a buyer gets, step by step, after paying. */
function AfterYouPay() {
  const steps = [
    { t: "Pay online", d: "₹5,898.82 including GST, by UPI, card or net banking. A GST invoice follows by email." },
    { t: "Add your store", d: "Sign in with the same email, add your store's address and answer a short questionnaire." },
    { t: "We audit it", d: "Home, collections and cart on desktop and mobile, plus up to 100 product pages across up to 30 categories." },
    { t: "Fix and certify", d: "Within 48 hours you get the evidence report and fix list. After your fixes we re-scan and issue the certificate and badge." },
  ];
  return (
    <section id="after" className="scroll-mt-24 border-b border-border bg-muted/60 py-20 md:py-24">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead eyebrow="After you pay" title="Four steps from today to a signed self-audit." />
        <ol className="mt-12 grid gap-4 md:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.t} className="rounded-2xl border border-border bg-white p-6 shadow-[0_1px_2px_rgb(5_11_20/0.04)]">
              <p className="font-mono text-sm font-semibold text-accent">0{i + 1}</p>
              <p className="mt-3 text-lg font-semibold text-ink">{s.t}</p>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{s.d}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <Button asChild variant="accent" size="lg" className="h-12 px-6 text-[15px]">
            <a href={site.onlinePayment ? "/buy?plan=self_audit" : `mailto:${site.contactEmail}?subject=${encodeURIComponent("Book a NudgeAudit self-audit")}`}>Get your audit <ArrowRight /></a>
          </Button>
          <p className="text-[15px] text-ink-2">Can&apos;t audit your site for technical reasons? Full refund within 7 days.</p>
        </div>
      </div>
    </section>
  );
}

function TrustBar() {
  const stats = [
    { n: 48, p: "", s: " hours", v: "from adding your store to your report" },
    { n: 100, p: "Up to ", s: "", v: "product pages, across up to 30 categories" },
    { n: 13, p: "", s: " + 4", v: "dark patterns and 2026 duties checked" },
    { n: 2, p: "", s: "", v: "devices, desktop and mobile" },
  ];
  return (
    <div className="border-b border-border bg-white">
      <div className="mx-auto grid max-w-6xl grid-cols-2 divide-border px-5 md:grid-cols-4 md:divide-x">
        {stats.map((s) => (
          <div key={s.v} className="px-2 py-8 md:px-6">
            <CountUp to={s.n} prefix={s.p} suffix={s.s} className="block text-3xl font-semibold tracking-tight text-ink" />
            <p className="mt-1 text-sm text-muted-foreground">{s.v}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-24 py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead
          eyebrow="How it works"
          title={<>A checklist records what you believe. <span className="text-muted-foreground">We record what a shopper sees.</span></>}
        />
        <Reveal className="mt-14 grid gap-4 md:grid-cols-6">
          <Bento
            className="md:col-span-4"
            icon={ScanSearch}
            step="01"
            title="We visit like a shopper"
            body="We open your store on a laptop and on a phone screen, add one item to the cart, and stop there. Checkout and payment are never opened, and no order is ever placed."
          >
            <ol className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-2.5 text-[15px] font-medium">
              {["Home page", "Collection", "Product page", "Cart, 1 item"].map((p, i) => (
                <li key={p} className="flex items-center gap-2">
                  {i > 0 && <ArrowRight className="size-4 text-muted-foreground" aria-hidden />}
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-accent/25 bg-accent-soft px-3 py-1.5 text-ink">
                    <Check className="size-4 text-accent" /> {p}
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-3 inline-flex items-center gap-2 rounded-lg border border-dashed border-border-strong px-3 py-1.5 text-[15px] font-medium text-muted-foreground">
              <X className="size-4 shrink-0" /> Stops at the cart. Checkout and payment are never opened.
            </p>
          </Bento>
          <Bento className="md:col-span-2" icon={Timer} step="02" title="Timers are watched" body="In the paid audit we come back as a fresh visitor. A countdown that restarts is flagged as false urgency.">
            <div className="mt-5 grid gap-2 text-sm">
              <p className="flex items-center justify-between rounded-lg bg-muted px-3 py-2"><span className="text-ink-2">Visit 1</span><span className="font-mono font-semibold text-ink">14:59 left</span></p>
              <p className="flex items-center justify-between rounded-lg bg-muted px-3 py-2"><span className="text-ink-2">Visit 2, minutes later</span><span className="font-mono font-semibold text-ink">14:59 left</span></p>
              <p className="flex items-center gap-1.5 font-semibold text-danger"><X className="size-4" /> Restarts for everyone: a fake deadline</p>
            </div>
          </Bento>
          <Bento className="md:col-span-2" icon={Camera} step="03" title="Evidence, not opinions" body="Each finding is a dated, marked-up screenshot you can show a lawyer or marketplace." />
          <Bento className="md:col-span-4" icon={FileText} step="04" title="Fix, re-scan, publish" body="You get a plain-language fix list. After your changes we re-scan, and you get a certificate PDF and storefront badge stating the date, scope, method and limits.">
            <div className="mt-6 flex items-center gap-3 text-sm">
              <ScoreChip n={62} tone="warn" />
              <ArrowRight className="size-4 text-muted-foreground" />
              <ScoreChip n={94} tone="ok" />
              <span className="text-muted-foreground">after fixes</span>
            </div>
          </Bento>
        </Reveal>
      </div>
    </section>
  );
}

function SeeIt() {
  return (
    <section id="see" className="relative scroll-mt-24 overflow-hidden border-t border-border bg-[linear-gradient(180deg,#f6f8fa,#ffffff)] py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <Reveal>
          <SectionHead
            eyebrow="See it in action"
            title={<>What the bot flags, <span className="text-muted-foreground">and what a fix looks like.</span></>}
            intro="Pick a pattern, then switch between the flagged version and the fixed one. These are the most common findings on Indian D2C stores."
          />
        </Reveal>
        <Reveal className="mt-12" delay={100}>
          <PatternPlayground />
        </Reveal>
      </div>
    </section>
  );
}

function ScoreChip({ n, tone }: { n: number; tone: "warn" | "ok" }) {
  return (
    <span
      className={cn(
        "inline-flex items-baseline gap-1 rounded-lg px-3 py-1.5 font-semibold tabular-nums",
        tone === "ok" ? "bg-accent-soft text-accent" : "bg-warning-soft text-warning",
      )}
    >
      {n}
      <span className="text-sm font-medium opacity-80">/100</span>
    </span>
  );
}

function Bento({ className, icon: Icon, step, title, body, children }: { className?: string; icon: React.ComponentType<{ className?: string }>; step: string; title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className={cn("group relative overflow-hidden rounded-2xl border border-border bg-white p-7 transition-shadow duration-300 hover:shadow-[0_12px_40px_-16px_rgb(11_31_51/0.18)]", className)}>
      <div className="flex items-center justify-between">
        <span className="grid size-10 place-items-center rounded-xl border border-border bg-muted text-accent transition-colors group-hover:border-accent/30 group-hover:bg-accent-soft">
          <Icon className="size-5" />
        </span>
        <span className="font-mono text-sm font-semibold text-accent">{step}</span>
      </div>
      <h3 className="mt-6 text-lg font-semibold tracking-tight text-ink">{title}</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{body}</p>
      {children}
    </div>
  );
}

function Patterns() {
  const label = { yes: "Free scan", partial: "Partly", paid: "Paid audit", no: "Not from outside" } as const;
  const dot = { yes: "bg-accent-bright", partial: "bg-warning-bright", paid: "bg-ink-2/40", no: "bg-border-strong" } as const;
  return (
    <section id="patterns" className="scroll-mt-24 border-y border-border bg-muted/60 py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
          <SectionHead
            eyebrow="Coverage"
            title="All 13 dark patterns, plus four more duties"
            intro="We say plainly what a scan from outside can and can't see, so your certificate never claims more than was tested."
          />
          <div className="flex shrink-0 flex-wrap gap-4 text-sm text-ink-2">
            {(Object.keys(label) as (keyof typeof label)[]).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", dot[k])} />
                {label[k]}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-12 grid overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3 [&>*]:bg-white" style={{ gap: 1 }}>
          {PATTERNS.map((p, i) => (
            <div key={p.name} className="p-6 transition-colors hover:bg-muted/40">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-sm text-ink-2/70">{String(i + 1).padStart(2, "0")}</span>
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-2">
                  <span className={cn("size-2 rounded-full", dot[p.publicScan])} />
                  {label[p.publicScan]}
                </span>
              </div>
              <p className="mt-3 font-semibold tracking-tight text-ink">{p.name}</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{p.description}</p>
              {p.note && <p className="mt-2 text-sm text-ink-2/80">{p.note}</p>}
            </div>
          ))}
          <div className="hidden flex-col justify-center bg-ink-950! p-6 text-white lg:flex lg:col-span-2">
            <p className="font-mono text-[13px] uppercase tracking-[0.12em] text-accent-bright">2026 amendment</p>
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
              {DUTIES.map((d) => (
                <div key={d.name}>
                  <p className="flex items-center gap-2 text-sm font-semibold"><Check className="size-4 text-accent-bright" />{d.name}</p>
                  <p className="mt-1 pl-6 text-sm leading-relaxed text-white/75">{d.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:hidden">
          {DUTIES.map((d) => (
            <div key={d.name} className="rounded-2xl border border-border bg-white p-5">
              <p className="flex items-center gap-2 font-semibold"><Check className="size-4 text-accent" />{d.name}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-2/75">{d.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Comparison() {
  const rows: [string, string, string][] = [
    ["How it checks", "You answer questions about your own store", "A bot walks your real pages on desktop and mobile"],
    ["Evidence", "Your own answers", "Dated screenshot for each finding"],
    ["Other 1 January duties", "Only if the questions cover them", "Prior price, grievance officer, origin, business details"],
    ["What it sees", "What you remember to check", "What a shopper sees, up to the cart"],
    ["Certificate", "Depends on the provider", "Certificate PDF with date, scope, method and limits"],
    ["After the fix", "You tick the box again", "Re-scan confirms the fix"],
  ];
  return (
    <section className="py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead
          eyebrow="Why evidence matters"
          title="A badge says you looked. Evidence shows what you found and fixed."
          intro="If a customer complains or a marketplace asks, a screenshot trail is what you'll want to show."
        />
        {/* Phones: one card per row, NudgeAudit first, so our column is never hidden off-screen. */}
        <div className="mt-10 grid gap-3 md:hidden">
          {rows.map(([k, a, b]) => (
            <div key={k} className="rounded-xl border border-border p-4">
              <p className="text-sm font-semibold text-ink">{k}</p>
              <p className="mt-2 flex items-start gap-2 text-[15px] text-ink">
                <Check className="mt-0.5 size-4 shrink-0 text-accent" />
                <span><span className="font-semibold text-accent">NudgeAudit: </span>{b}</span>
              </p>
              <p className="mt-1.5 flex items-start gap-2 text-sm text-muted-foreground">
                <X className="mt-0.5 size-4 shrink-0 text-border-strong" />
                <span>A yes/no checklist: {a}</span>
              </p>
            </div>
          ))}
        </div>
        <div className="mt-12 hidden overflow-x-auto rounded-2xl border border-border md:block">
          <table className="w-full min-w-[680px] text-left text-[15px]">
            <thead>
              <tr className="border-b border-border">
                <th className="w-1/4 px-6 py-4" />
                <th className="px-6 py-4 font-medium text-muted-foreground">A yes/no checklist</th>
                <th className="bg-accent-soft/50 px-6 py-4 font-semibold text-accent">NudgeAudit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(([k, a, b]) => (
                <tr key={k}>
                  <th scope="row" className="px-6 py-4 font-medium text-ink">{k}</th>
                  <td className="px-6 py-4 text-muted-foreground">
                    <span className="inline-flex items-start gap-2">
                      <X className="mt-0.5 size-4 shrink-0 text-border-strong" />
                      {a}
                    </span>
                  </td>
                  <td className="bg-accent-soft/30 px-6 py-4 text-ink">
                    <span className="inline-flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-accent" />
                      {b}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function SampleReport() {
  return (
    <section id="sample" className="relative scroll-mt-24 overflow-hidden border-y border-border bg-muted/60 py-24 md:py-32">
      <div className="bg-grid-light mask-radial pointer-events-none absolute inset-0" />
      <div className="relative mx-auto max-w-6xl px-5">
        <Reveal>
          <SectionHead
            eyebrow="Sample report"
            title="What you hand to your lawyer, your board or a marketplace"
            intro="A cover with your score, all 17 checks in one table, one page per finding with the screenshot and the rule, and a statement you sign."
          />
        </Reveal>
        <Reveal className="mt-12" delay={100}>
          <ReportPreview />
        </Reveal>
      </div>
    </section>
  );
}

function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-24 py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead
          center
          eyebrow="Pricing"
          title="Priced for a founder, not a legal budget"
        />
        <PlanCards className="mt-14" />
      </div>
    </section>
  );
}

function Trust() {
  const cards = [
    { icon: Building2, title: "A registered Indian business", body: "NudgeAudit is a brand of Intellipath, based in Bengaluru." },
    { icon: ReceiptText, title: "Proper GST invoices", body: "Every paid audit comes with a GST tax invoice, so you can claim input tax credit." },
    { icon: ShieldCheck, title: "A bot that can't buy", body: "It reads public pages and stops at the cart. It is blocked in code from opening checkout or payment pages." },
    { icon: KeyRound, title: "Test logins kept locked", body: "If you share a test login for the paid audit, it is encrypted, every use is logged, and it is deleted when we deliver." },
  ];
  const timeline = [
    { when: "Nov 2023", what: "CCPA notifies the Dark Patterns Guidelines, naming 13 patterns." },
    { when: "Jun 2025", what: "CCPA advisory asks e-commerce platforms to self-audit for dark patterns." },
    { when: "2026", what: "E-Commerce Amendment Rules add a yearly self-audit and four more duties." },
    { when: "1 Jan 2027", what: "The yearly self-audit applies. Your first statement should be ready.", now: true },
  ];
  return (
    <section id="trust" className="scroll-mt-24 border-y border-border bg-muted/60 py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <Reveal>
          <SectionHead
            eyebrow="Trust and compliance"
            title="Built in India, for the Indian rules"
            intro="Every check is mapped to the official text of the Guidelines and Rules. We say plainly what we test, how, and what we can't see."
          />
        </Reveal>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c, i) => (
            <Reveal key={c.title} delay={i * 80} className="rounded-2xl border border-border bg-white p-6">
              <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                <c.icon className="size-5" />
              </span>
              <p className="mt-5 font-semibold tracking-tight text-ink">{c.title}</p>
              <p className="mt-2 text-sm leading-relaxed text-ink-2/80">{c.body}</p>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-6 rounded-2xl border border-border bg-white p-6 md:p-8" delay={120}>
          <p className="font-mono text-[13px] uppercase tracking-[0.12em] text-ink-2">How we got here</p>
          <ol className="relative mt-6 grid gap-6 md:grid-cols-4 md:gap-4">
            <span aria-hidden className="absolute left-[7px] top-2 bottom-2 w-px bg-border md:left-0 md:right-0 md:top-[7px] md:bottom-auto md:h-px md:w-auto" />
            {timeline.map((t) => (
              <li key={t.when} className="relative pl-7 md:pl-0 md:pt-7">
                <span className={cn("absolute left-0 top-1 size-[15px] rounded-full border-2 md:top-0", t.now ? "animate-pulse-ring border-accent-bright bg-accent" : "border-border-strong bg-white")} />
                <p className={cn("text-sm font-semibold", t.now ? "text-accent" : "text-ink")}>{t.when}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-2/80">{t.what}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 border-t border-border pt-5 text-sm leading-relaxed text-ink-2">
            NudgeAudit helps you carry out your own self-audit. It is not legal advice and not a government certification, and it is not affiliated with the Central Consumer Protection Authority. See our{" "}
            <Link href="/terms" className="underline underline-offset-2">terms</Link>, <Link href="/privacy" className="underline underline-offset-2">privacy policy</Link> and{" "}
            <Link href="/contact" className="underline underline-offset-2">contact and grievance details</Link>.
          </p>
        </Reveal>
      </div>
    </section>
  );
}

function Partners() {
  return (
    <section id="partners" className="relative scroll-mt-24 overflow-hidden bg-ink-950 text-white">
      <div className="bg-grid mask-radial pointer-events-none absolute inset-0 opacity-60" />
      <div className="pointer-events-none absolute -right-40 top-1/2 h-[480px] w-[480px] -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(46_196_166/0.18),transparent)] blur-2xl" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 py-24 md:grid-cols-[1.2fr_1fr] md:py-32">
        <SectionHead
          dark
          eyebrow="For lawyers, CAs and agencies"
          title="Your clients need a yearly self-audit from 1 January 2027. Give them one they can act on."
          intro="You advise; we crawl. Order audits for your clients in packs, add your own advice, and set your own price."
        />
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 backdrop-blur">
          <p className="flex items-baseline gap-2">
            <span className="text-[2.75rem] font-semibold leading-none tracking-[-0.03em]">₹1,999</span>
            <span className="text-sm text-white/75">per audit + GST</span>
          </p>
          <p className="mt-2 text-sm text-white/75">In packs of 10</p>
          <ul className="mt-7 space-y-3 border-t border-white/10 pt-7 text-sm text-white/80">
            {["Evidence report and certificate for each client store", "All your client stores in one account", "Re-scan after your client's fixes", "You set the price your client pays"].map((f) => (
              <li key={f} className="flex gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-accent-bright" />
                {f}
              </li>
            ))}
          </ul>
          <Button asChild variant="accent" size="lg" className="mt-8 w-full">
            <a href={`mailto:${site.contactEmail}?subject=NudgeAudit%20partner%20programme`}>Become a partner</a>
          </Button>
        </div>
      </div>
    </section>
  );
}

function Faq() {
  const faqs: [string, React.ReactNode][] = [
    [
      "Do I really need a dark-pattern self-audit?",
      "The Consumer Protection (E-Commerce) Amendment Rules 2026 require every e-commerce entity to run a yearly self-audit for dark patterns and display a certificate, from 1 January 2027. Whether your business counts as an e-commerce entity is a legal question; if you sell online in India, ask your lawyer.",
    ],
    [
      "Does NudgeAudit certify my store?",
      "No. The rules ask you to audit yourself; they don't name an auditor or a certificate format. NudgeAudit gives you the evidence for that self-audit and a certificate PDF that states exactly what was checked, when and how. It is not legal advice or a government certification.",
    ],
    [
      "Will your bot place orders or change anything on my store?",
      "No. It only reads public pages, adds one item to a cart in its own browser session, and is blocked in code from opening checkout or payment pages. It respects robots.txt and waits between page loads. Nothing it does is visible to your customers.",
    ],
    ["Which platforms do you support?", "Any public website. Shopify and WooCommerce stores get extra checks through their standard cart data, including stores that use GoKwik or Shiprocket checkout. We check every page up to the cart; we never enter checkout or payment, so those steps are not tested. Coverage on custom-built sites varies."],
    [
      "Why are some patterns marked “not checked”?",
      "Some patterns, such as SaaS billing traps or cancellation flows, live behind a login, so a scan from outside can't see them. We say so in the report rather than marking them as passed. The paid audit covers more of these with your help.",
    ],
    ["How accurate is the scan?", "The free scan flags likely issues automatically and marks uncertain ones as “review”. In a paid audit, every finding is checked again against its saved screenshot before the report goes out, and you can question any finding: tell us within 15 days and we review it free."],
    ["What do you do with my email?", <>We use it to unlock and send your full results and, only if you tick the box, occasional updates about the rules. See our <Link className="text-accent underline underline-offset-2" href="/privacy">privacy notice</Link>.</>],
  ];
  return (
    <section id="faq" className="scroll-mt-24 border-b border-border py-24 md:py-32">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 lg:grid-cols-[1fr_1.6fr]">
        <div>
          <SectionHead eyebrow="FAQ" title="Questions founders ask us" />
          <p className="mt-5 text-ink-2/80">
            Something else? Write to{" "}
            <a className="font-medium text-accent underline underline-offset-2" href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
          </p>
        </div>
        <Accordion type="single" collapsible className="border-t border-border">
          {faqs.map(([q, a], i) => (
            <AccordionItem key={q} value={`q${i}`}>
              <AccordionTrigger className="py-5 text-[15px]">{q}</AccordionTrigger>
              <AccordionContent className="text-[15px] leading-relaxed text-ink-2/80">{a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="px-4 py-20 md:py-28">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-ink-950 px-6 py-16 text-center text-white md:py-24">
        <div className="bg-grid mask-radial pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute -bottom-48 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(46_196_166/0.28),transparent)] blur-2xl" />
        <div className="relative mx-auto max-w-2xl">
          <MonitorSmartphone className="mx-auto size-8 text-accent-bright" />
          <h2 className="mt-6 text-balance text-[2rem] font-semibold leading-[1.1] tracking-[-0.025em] md:text-[2.75rem]">See what a shopper sees on your store</h2>
          <p className="mt-4 text-lg text-white/75">{site.freeScanOpen ? "Two minutes, free, and no sign-up to see your score." : "The yearly self-audit applies from 1 January 2027. Your report arrives within 48 hours of adding your store."}</p>
          {site.freeScanOpen ? (
            <ScanForm dark idSuffix="cta" className="mx-auto mt-9 max-w-xl text-left" />
          ) : (
            <div className="mx-auto mt-9 flex max-w-xl justify-center text-left"><HeroActions dark /></div>
          )}
        </div>
      </div>
    </section>
  );
}
