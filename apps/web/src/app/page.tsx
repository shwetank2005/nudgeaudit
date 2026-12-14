import { ArrowRight, ArrowUpRight, Camera, Check, Clock, FileText, Lock, MonitorSmartphone, ScanSearch, ShieldCheck, Timer, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ScanDemo } from "@/components/scan-demo";
import { ScanForm } from "@/components/scan-form";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { DUTIES, PATTERNS, PLANS, site } from "@/lib/site";
import { cn } from "@/lib/utils";

export default function Home() {
  return (
    <>
      <Hero />
      <TrustBar />
      <HowItWorks />
      <Patterns />
      <Comparison />
      <SampleReport />
      <Pricing />
      <Partners />
      <Faq />
      <FinalCta />
    </>
  );
}

function SectionHead({ eyebrow, title, intro, center, dark }: { eyebrow: string; title: React.ReactNode; intro?: React.ReactNode; center?: boolean; dark?: boolean }) {
  return (
    <div className={cn("max-w-2xl", center && "mx-auto text-center")}>
      <p className={cn("mb-4 inline-flex items-center gap-2 font-mono text-[12px] uppercase tracking-[0.14em]", dark ? "text-accent-bright" : "text-accent")}>
        <span className={cn("h-px w-5", dark ? "bg-accent-bright/60" : "bg-accent/60")} />
        {eyebrow}
      </p>
      <h2 className={cn("text-balance text-[2rem] font-semibold leading-[1.1] tracking-[-0.025em] md:text-[2.75rem]", dark ? "text-white" : "text-ink")}>{title}</h2>
      {intro && <p className={cn("mt-5 text-pretty text-lg leading-relaxed", dark ? "text-white/60" : "text-ink-2/80")}>{intro}</p>}
    </div>
  );
}

function Hero() {
  return (
    <section id="scan" className="relative scroll-mt-24 overflow-hidden bg-ink-950 text-white">
      <div className="bg-grid mask-radial pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(46_196_166/0.22),transparent)] blur-2xl" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-32 md:pt-36 lg:grid-cols-[1.05fr_1fr] lg:pb-24">
        <div className="min-w-0 animate-fade-up">
          <Link
            href="/#faq"
            className="group mb-7 inline-flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pl-1 pr-3 text-[13px] text-white/75 transition-colors hover:border-white/20 hover:text-white"
          >
            <span className="shrink-0 rounded-full bg-accent-bright/15 px-2 py-0.5 font-medium text-accent-bright">New rule</span>
            <span className="truncate">Self-audit required from {site.ruleDate}</span>
            <ArrowRight className="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <h1 className="text-balance text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.035em] md:text-[4rem]">
            Find the dark patterns <span className="text-gradient">before your customers do.</span>
          </h1>
          <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-white/60">
            NudgeAudit walks your store like a shopper, checks it against all 13 patterns in India&apos;s 2023 Guidelines, and saves a dated screenshot for every finding.
          </p>
          <ScanForm dark className="mt-9 max-w-xl" />
          <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-white/50">
            <li className="flex items-center gap-1.5"><Clock className="size-3.5" />About two minutes</li>
            <li className="flex items-center gap-1.5"><Lock className="size-3.5" />Public pages only</li>
            <li className="flex items-center gap-1.5"><ShieldCheck className="size-3.5" />Never places an order</li>
          </ul>
        </div>
        <div className="min-w-0 animate-fade-up [animation-delay:120ms]">
          <ScanDemo />
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
    </section>
  );
}

function TrustBar() {
  const stats = [
    { k: "13", v: "patterns from the 2023 CCPA Guidelines" },
    { k: "+4", v: "duties from the 2026 amendment" },
    { k: "2", v: "devices, desktop and mobile" },
    { k: "1", v: "dated screenshot per finding" },
  ];
  return (
    <div className="border-b border-border bg-white">
      <div className="mx-auto grid max-w-6xl grid-cols-2 divide-border px-5 md:grid-cols-4 md:divide-x">
        {stats.map((s) => (
          <div key={s.v} className="px-2 py-8 md:px-6">
            <p className="text-3xl font-semibold tracking-tight text-ink">{s.k}</p>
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
        <div className="mt-14 grid gap-4 md:grid-cols-6">
          <Bento className="md:col-span-4" icon={ScanSearch} step="01" title="We visit like a shopper" body="Home, collection, product and cart pages, on desktop and an iPhone-sized screen. One item goes into the cart, and the bot stops before payment.">
            <div className="mt-6 flex flex-wrap gap-2">
              {["/", "/collections/all", "/products/…", "/cart", "checkout ✕"].map((p) => (
                <span
                  key={p}
                  className={cn(
                    "rounded-md border px-2.5 py-1 font-mono text-xs",
                    p.includes("✕") ? "border-dashed border-border-strong text-muted-foreground line-through" : "border-border bg-muted text-ink-2",
                  )}
                >
                  {p}
                </span>
              ))}
            </div>
          </Bento>
          <Bento className="md:col-span-2" icon={Timer} step="02" title="Timers are watched" body="We reload as a fresh visitor. A countdown that restarts is flagged as false urgency." />
          <Bento className="md:col-span-2" icon={Camera} step="03" title="Evidence, not opinions" body="Each finding is a dated, marked-up screenshot you can show a lawyer or marketplace." />
          <Bento className="md:col-span-4" icon={FileText} step="04" title="Fix, re-scan, publish" body="You get a plain-language fix list. After your changes we re-scan, and you publish a certificate page stating the date, scope, method and limits.">
            <div className="mt-6 flex items-center gap-3 text-sm">
              <ScoreChip n={62} tone="warn" />
              <ArrowRight className="size-4 text-muted-foreground" />
              <ScoreChip n={94} tone="ok" />
              <span className="text-muted-foreground">after fixes</span>
            </div>
          </Bento>
        </div>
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
      <span className="text-xs font-normal opacity-70">/100</span>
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
        <span className="font-mono text-xs text-muted-foreground">{step}</span>
      </div>
      <h3 className="mt-6 text-lg font-semibold tracking-tight text-ink">{title}</h3>
      <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-ink-2/80">{body}</p>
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
          <div className="flex shrink-0 flex-wrap gap-4 text-xs text-muted-foreground">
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
                <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className={cn("size-1.5 rounded-full", dot[p.publicScan])} />
                  {label[p.publicScan]}
                </span>
              </div>
              <p className="mt-3 font-semibold tracking-tight text-ink">{p.name}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-2/75">{p.description}</p>
              {p.note && <p className="mt-2 text-xs text-muted-foreground">{p.note}</p>}
            </div>
          ))}
          <div className="hidden flex-col justify-center bg-ink-950! p-6 text-white lg:flex lg:col-span-2">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-accent-bright">2026 amendment</p>
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
              {DUTIES.map((d) => (
                <div key={d.name}>
                  <p className="flex items-center gap-2 text-sm font-semibold"><Check className="size-4 text-accent-bright" />{d.name}</p>
                  <p className="mt-1 pl-6 text-xs leading-relaxed text-white/55">{d.description}</p>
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
    ["How it checks", "You answer yes/no questions", "A bot walks your real pages on desktop and mobile"],
    ["Evidence", "None", "Dated screenshot for each finding"],
    ["Other 1 January duties", "Partial", "Prior price, grievance officer, origin, business details"],
    ["Platforms", "Usually Shopify only", "Shopify, WooCommerce, custom, third-party checkouts"],
    ["Certificate", "Generic badge", "Public page with date, scope, method and limits"],
    ["After the fix", "Nothing", "Re-scan confirms the fix"],
  ];
  return (
    <section className="py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHead
          eyebrow="Why evidence matters"
          title="A badge says you looked. Evidence shows what you found and fixed."
          intro="If a customer complains or a marketplace asks, a screenshot trail is what you'll want to show."
        />
        <div className="mt-12 overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="w-1/4 px-6 py-4" />
                <th className="px-6 py-4 font-medium text-muted-foreground">Checklist badge apps</th>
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
      <div className="relative mx-auto grid max-w-6xl items-center gap-16 px-5 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <SectionHead
            eyebrow="Sample report"
            title="What you hand to your lawyer, your board or a marketplace"
            intro="A cover page with your score, a 17-row check table, and one page per finding with the screenshot, the rule it touches and how to fix it."
          />
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild variant="default" size="lg">
              <a href="/sample-report.pdf">
                Open the sample PDF <ArrowUpRight />
              </a>
            </Button>
            <p className="text-sm text-muted-foreground">Sample data, not a real store.</p>
          </div>
        </div>
        <a href="/sample-report.pdf" className="group relative mx-auto block h-[440px] w-full max-w-[520px] md:h-[520px]" aria-label="Open the sample report PDF">
          <div className="absolute left-[4%] top-6 w-[62%] -rotate-[5deg] overflow-hidden rounded-xl border border-border bg-white shadow-[0_30px_60px_-20px_rgb(11_31_51/0.35)] transition-transform duration-500 group-hover:-rotate-[7deg] group-hover:-translate-x-2">
            <Image src="/sample-report-page-1.jpg" alt="Sample report cover: score 72 out of 100, 3 issues to fix" width={1075} height={1520} className="w-full" sizes="320px" />
          </div>
          <div className="absolute right-[4%] top-0 w-[62%] rotate-[4deg] overflow-hidden rounded-xl border border-border bg-white shadow-[0_30px_60px_-20px_rgb(11_31_51/0.45)] transition-transform duration-500 group-hover:rotate-[6deg] group-hover:translate-x-2">
            <Image src="/sample-report-page-3.jpg" alt="Sample finding page: cart countdown timer resets on every reload, with screenshot and fix steps" width={1075} height={1520} className="w-full" sizes="320px" />
          </div>
        </a>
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
          intro={<>Launch offer: pay by {site.launchOfferEnds} and get Pro for the Self-audit price.</>}
        />
        <div className="mt-14 grid items-stretch gap-5 md:grid-cols-3">
          {PLANS.map((p) => (
            <div
              key={p.name}
              className={cn(
                "relative flex flex-col rounded-2xl p-7",
                p.highlight ? "border-gradient shadow-[0_24px_60px_-24px_rgb(14_143_126/0.45)] md:-my-3 md:py-10" : "border border-border bg-white",
              )}
            >
              {p.highlight && (
                <span className="absolute -top-3 left-7 rounded-full bg-ink px-3 py-1 text-xs font-medium text-white">Most stores</span>
              )}
              <p className="font-semibold text-ink">{p.name}</p>
              <p className="mt-1 text-sm text-muted-foreground">{p.audience}</p>
              <p className="mt-6 flex items-baseline gap-2">
                <span className="text-[2.75rem] font-semibold leading-none tracking-[-0.03em] text-ink">{p.price}</span>
                {p.period && <span className="text-sm text-muted-foreground">{p.period}</span>}
              </p>
              <Button asChild className="mt-7 w-full" size="lg" variant={p.highlight ? "accent" : "outline"}>
                <a href={p.cta.href === "mailto:" ? `mailto:${site.contactEmail}?subject=NudgeAudit%20Pro` : p.cta.href}>{p.cta.label}</a>
              </Button>
              <ul className="mt-7 flex-1 space-y-3 border-t border-border pt-7 text-sm text-ink-2">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-accent" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-8 text-center text-sm text-muted-foreground">Prices exclude 18% GST. Paid audits open on 22 December 2026 and are delivered within 48 hours.</p>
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
          title="Your clients are asking what to do by 1 January. Give them a report with your name on it."
          intro="You advise; we crawl. Order white-label audits, add your own advice, and set your own price."
        />
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 backdrop-blur">
          <p className="flex items-baseline gap-2">
            <span className="text-[2.75rem] font-semibold leading-none tracking-[-0.03em]">₹1,999</span>
            <span className="text-sm text-white/50">per audit + GST</span>
          </p>
          <p className="mt-2 text-sm text-white/50">In packs of 10</p>
          <ul className="mt-7 space-y-3 border-t border-white/10 pt-7 text-sm text-white/80">
            {["Report and certificate under your firm's name", "Order and track audits from one dashboard", "Re-scan after your client's fixes", "You set the price your client pays"].map((f) => (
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
      "The Consumer Protection (E-Commerce) Amendment Rules 2026 require every e-commerce entity to run a yearly self-audit for dark patterns and display a certificate, from 1 January 2027. Whether your business counts as an e-commerce entity is a legal question; if you sell online in India, ask your lawyer. Many of our partners can help.",
    ],
    [
      "Does NudgeAudit certify my store?",
      "No. The rules ask you to audit yourself; they don't name an auditor or a certificate format. NudgeAudit gives you the evidence for that self-audit and a certificate page that states exactly what was checked, when and how. It is not legal advice or a government certification.",
    ],
    [
      "Will your bot place orders or change anything on my store?",
      "No. It only reads public pages, adds one item to a cart in its own browser session, and is blocked in code from opening checkout or payment pages. It respects robots.txt and waits between page loads. Nothing it does is visible to your customers.",
    ],
    ["Which platforms do you support?", "Any public website. Shopify and WooCommerce stores get extra checks through their standard cart data. Custom builds and third-party checkouts such as GoKwik and Shiprocket are supported too."],
    [
      "Why are some patterns marked “not checked”?",
      "Some patterns, such as SaaS billing traps or cancellation flows, live behind a login, so a scan from outside can't see them. We say so in the report rather than marking them as passed. The paid audit covers more of these with your help.",
    ],
    ["How accurate is the scan?", "The free scan flags likely issues automatically and marks uncertain ones as “review”. In a paid audit, a person checks every finding against the live site before the report goes out."],
    ["What do you do with my email?", <>We use it to send your report and, only if you tick the box, occasional updates about the rules. See our <Link className="text-accent underline underline-offset-2" href="/privacy">privacy notice</Link>.</>],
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
          <p className="mt-4 text-lg text-white/60">Two minutes, free, and no sign-up to see your score.</p>
          <ScanForm dark idSuffix="cta" className="mx-auto mt-9 max-w-xl text-left" />
        </div>
      </div>
    </section>
  );
}
