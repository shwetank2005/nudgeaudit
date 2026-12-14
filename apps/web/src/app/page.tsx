import { Camera, Check, FileText, Minus, MonitorSmartphone, ScanSearch, ShieldCheck, X } from "lucide-react";
import Image from "next/image";
import { ScanForm } from "@/components/scan-form";
import { StatusPill } from "@/components/status-pill";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DUTIES, PATTERNS, PLANS, site } from "@/lib/site";
import { cn } from "@/lib/utils";

export default function Home() {
  return (
    <>
      <Hero />
      <ProofStrip />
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

function Section({ id, eyebrow, title, intro, children, className }: { id?: string; eyebrow?: string; title: string; intro?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={cn("scroll-mt-20 py-20 md:py-24", className)}>
      <div className="mx-auto max-w-6xl px-5">
        <div className="max-w-2xl">
          {eyebrow && <p className="mb-3 text-xs font-bold uppercase tracking-[0.12em] text-accent">{eyebrow}</p>}
          <h2 className="text-3xl font-bold tracking-tight md:text-4xl">{title}</h2>
          {intro && <p className="mt-4 text-lg leading-relaxed text-ink-2">{intro}</p>}
        </div>
        <div className="mt-12">{children}</div>
      </div>
    </section>
  );
}

function Hero() {
  return (
    <section id="scan" className="relative scroll-mt-20 overflow-hidden bg-ink text-white">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 py-20 md:grid-cols-[1.1fr_1fr] md:py-28">
        <div>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white/80">
            <span className="size-1.5 rounded-full bg-accent-bright" />
            Self-audit rule in force from {site.ruleDate}
          </p>
          <h1 className="text-4xl font-bold leading-[1.08] tracking-tight md:text-[3.4rem]">
            Your dark-pattern self-audit, <span className="text-accent-bright">with evidence.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/75">
            Every online store in India must now audit itself for dark patterns each year and display a certificate. NudgeAudit walks your real
            home, product and cart pages like a shopper and gives you a dated screenshot for every finding, mapped to the 13 patterns in the 2023
            Guidelines.
          </p>
          <ScanForm dark className="mt-8 max-w-xl" />
          <p className="mt-3 text-sm text-white/55">Free. About two minutes. Public pages only, and we never place an order.</p>
        </div>
        <ScoreCardPreview />
      </div>
    </section>
  );
}

/** A static preview of what a scan result looks like, built from the sample report. */
function ScoreCardPreview() {
  const rows = [
    { name: "False urgency", status: "fix" as const, note: "Cart timer resets on reload" },
    { name: "Basket sneaking", status: "fix" as const, note: "Order protection pre-ticked" },
    { name: "Drip pricing", status: "review" as const, note: "Convenience fee in cart" },
    { name: "Confirm shaming", status: "pass" as const, note: "" },
    { name: "Nagging", status: "pass" as const, note: "" },
  ];
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 shadow-2xl shadow-black/30" aria-label="Example scan result">
      <div className="flex items-center justify-between text-xs text-white/50">
        <span>examplestore.in</span>
        <span className="rounded-full bg-warning-soft px-2 py-0.5 font-bold uppercase tracking-wider text-warning">Sample</span>
      </div>
      <div className="mt-5 flex items-end gap-6">
        <div>
          <p className="text-6xl font-extrabold leading-none tracking-tight">72</p>
          <p className="mt-1 text-sm text-white/55">out of 100</p>
        </div>
        <div className="grid flex-1 grid-cols-3 gap-3 pb-1 text-sm">
          <Count n={3} label="Fix now" color="border-danger" />
          <Count n={3} label="Review" color="border-[#F2A33A]" />
          <Count n={8} label="Passed" color="border-accent-bright" />
        </div>
      </div>
      <ul className="mt-6 divide-y divide-white/10 border-t border-white/10 text-sm">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center justify-between gap-4 py-3">
            <div>
              <p className="font-medium">{r.name}</p>
              {r.note && <p className="text-xs text-white/50">{r.note}</p>}
            </div>
            <StatusPill status={r.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Count({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <div className={cn("border-l-2 pl-3", color)}>
      <p className="text-2xl font-bold leading-tight">{n}</p>
      <p className="text-xs text-white/60">{label}</p>
    </div>
  );
}

function ProofStrip() {
  const items = [
    { icon: ShieldCheck, text: "Mapped to the CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023" },
    { icon: MonitorSmartphone, text: "Desktop and mobile, on Shopify, WooCommerce and custom stores" },
    { icon: Camera, text: "A dated screenshot for every finding, checked by a person before your report ships" },
  ];
  return (
    <div className="border-b border-border bg-muted">
      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-8 md:grid-cols-3">
        {items.map(({ icon: Icon, text }) => (
          <div key={text} className="flex items-start gap-3 text-sm text-ink-2">
            <Icon className="mt-0.5 size-5 shrink-0 text-accent" />
            <span>{text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function HowItWorks() {
  const steps = [
    { icon: ScanSearch, title: "We visit your store like a shopper", body: "Our bot opens your home, collection, product and cart pages on desktop and mobile, adds one item to the cart, and stops before payment." },
    { icon: Camera, title: "Every finding gets evidence", body: "Timers are watched to see whether they reset, pre-ticked boxes and cart add-ons are recorded, and each finding is saved as a dated, marked-up screenshot." },
    { icon: FileText, title: "You fix, re-scan and publish", body: "You get a plain-language fix list. After your changes we re-scan, and you publish a certificate page that states the audit date, scope, method and limits." },
  ];
  return (
    <Section id="how" eyebrow="How it works" title="Evidence a checklist can't give you" intro="A yes/no questionnaire records what you believe about your store. NudgeAudit records what a shopper actually sees.">
      <div className="grid gap-6 md:grid-cols-3">
        {steps.map(({ icon: Icon, title, body }, i) => (
          <Card key={title} className="p-0">
            <CardHeader>
              <div className="mb-3 flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-lg bg-accent-soft text-accent">
                  <Icon className="size-5" />
                </span>
                <span className="text-sm font-semibold text-muted-foreground">Step {i + 1}</span>
              </div>
              <CardTitle>{title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed text-ink-2">{body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </Section>
  );
}

function Patterns() {
  const label = { yes: "Free scan", partial: "Partly", paid: "Paid audit", no: "Not from outside" } as const;
  const variant = { yes: "pass", partial: "review", paid: "outline", no: "na" } as const;
  return (
    <Section
      id="patterns"
      eyebrow="What we check"
      title="All 13 dark patterns, plus four more 1 January duties"
      intro="We tell you plainly what a scan from outside your store can and can't see, so your certificate never claims more than was tested."
      className="bg-muted"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PATTERNS.map((p, i) => (
          <div key={p.name} className="rounded-xl border border-border bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold">
                <span className="mr-2 text-muted-foreground tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                {p.name}
              </p>
              <Badge variant={variant[p.publicScan]}>{label[p.publicScan]}</Badge>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{p.description}</p>
            {p.note && <p className="mt-2 text-xs text-muted-foreground">{p.note}</p>}
          </div>
        ))}
      </div>
      <h3 className="mt-14 text-lg font-semibold">Other duties under the 2026 amendment</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {DUTIES.map((d) => (
          <div key={d.name} className="rounded-xl border border-dashed border-border bg-white p-5">
            <p className="font-semibold">{d.name}</p>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{d.description}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Comparison() {
  const rows: [string, string, string][] = [
    ["How it checks", "Store answers yes/no questions", "Bot walks the real home, product and cart pages on desktop and mobile"],
    ["Evidence", "None", "Dated screenshots for each finding, mapped to the 13 patterns"],
    ["Other 1 January duties", "Partial", "30-day prior price, grievance officer, country of origin, business details"],
    ["Platforms", "Usually Shopify only", "Any site: Shopify, WooCommerce, custom builds, third-party checkouts"],
    ["Certificate", "Generic badge", "Public page stating audit date, scope, method and limits"],
    ["After the fix", "Nothing", "Re-scan confirms the fix"],
  ];
  return (
    <Section eyebrow="Why evidence matters" title="A badge says you looked. Evidence shows what you found and fixed." intro="If a customer complains or a marketplace asks, a screenshot trail is what you'll want to show.">
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-muted text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-semibold" />
              <th className="px-5 py-3 font-semibold">Checklist badge apps</th>
              <th className="px-5 py-3 font-semibold text-accent">NudgeAudit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map(([k, a, b]) => (
              <tr key={k}>
                <th scope="row" className="px-5 py-4 font-semibold">{k}</th>
                <td className="px-5 py-4 text-ink-2">
                  <span className="inline-flex items-start gap-2">
                    {a === "None" || a === "Nothing" ? <X className="mt-0.5 size-4 text-danger" /> : <Minus className="mt-0.5 size-4 text-muted-foreground" />}
                    {a}
                  </span>
                </td>
                <td className="px-5 py-4">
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
    </Section>
  );
}

function SampleReport() {
  return (
    <Section
      id="sample"
      eyebrow="Sample report"
      title="What you hand to your lawyer, your board or a marketplace"
      intro="A cover page with your score, a 17-row check table, and one page per finding with the marked-up screenshot, the rule it touches, and how to fix it."
      className="bg-muted"
    >
      <div className="grid items-start gap-8 md:grid-cols-2">
        {[
          { src: "/sample-report-page-1.jpg", alt: "Sample report cover: score 72 out of 100, 3 issues to fix" },
          { src: "/sample-report-page-3.jpg", alt: "Sample finding page: cart countdown timer resets on every reload, with screenshot and fix steps" },
        ].map((img) => (
          <a key={img.src} href="/sample-report.pdf" className="block h-[420px] overflow-hidden rounded-xl border border-border bg-white shadow-lg md:h-[560px]">
            <Image src={img.src} alt={img.alt} width={1075} height={1520} className="w-full" sizes="(min-width: 768px) 540px, 100vw" />
          </a>
        ))}
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Button asChild variant="outline">
          <a href="/sample-report.pdf">Download the sample PDF</a>
        </Button>
        <p className="text-sm text-muted-foreground">Sample data. Your report uses your store&apos;s own pages.</p>
      </div>
    </Section>
  );
}

function Pricing() {
  return (
    <Section id="pricing" eyebrow="Pricing" title="Priced for a founder, not a legal budget" intro={<>Launch offer: pay by {site.launchOfferEnds} and get Pro for the Self-audit price.</>}>
      <div className="grid gap-6 md:grid-cols-3">
        {PLANS.map((p) => (
          <Card key={p.name} className={cn("flex flex-col p-0", p.highlight && "border-2 border-accent shadow-lg")}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{p.name}</CardTitle>
                {p.highlight && <Badge variant="pass">Most stores</Badge>}
              </div>
              <CardDescription>{p.audience}</CardDescription>
              <p className="mt-3">
                <span className="text-4xl font-bold tracking-tight">{p.price}</span>
                {p.period && <span className="ml-2 text-sm text-muted-foreground">{p.period}</span>}
              </p>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col">
              <ul className="flex-1 space-y-3 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-accent" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Button asChild className="mt-8 w-full" variant={p.highlight ? "accent" : "outline"}>
                <a href={p.cta.href === "mailto:" ? `mailto:${site.contactEmail}?subject=NudgeAudit%20Pro` : p.cta.href}>{p.cta.label}</a>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted-foreground">Prices exclude 18% GST. Paid audits open on 22 December 2026 and are delivered within 48 hours.</p>
    </Section>
  );
}

function Partners() {
  return (
    <section id="partners" className="scroll-mt-20 bg-ink text-white">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 md:grid-cols-2 md:py-24">
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.12em] text-accent-bright">For lawyers, CAs and Shopify agencies</p>
          <h2 className="text-3xl font-bold tracking-tight md:text-4xl">Your clients are asking what to do by 1 January. Give them a report with your name on it.</h2>
          <p className="mt-5 text-lg leading-relaxed text-white/70">
            You advise; we crawl. Order white-label audits for your clients, add your own advice, and set your own price.
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-8">
          <p className="text-4xl font-bold tracking-tight">₹1,999</p>
          <p className="mt-1 text-sm text-white/60">per audit + GST, in packs of 10</p>
          <ul className="mt-6 space-y-3 text-sm text-white/85">
            {["Report and certificate under your firm's name and logo", "Order and track audits from one simple dashboard", "Re-scan after your client's fixes", "You set the price your client pays"].map((f) => (
              <li key={f} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-accent-bright" />
                {f}
              </li>
            ))}
          </ul>
          <Button asChild variant="accent" className="mt-8 w-full">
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
    ["What do you do with my email?", <>We use it to send your report and, only if you tick the box, occasional updates about the rules. See our <a className="text-accent underline" href="/privacy">privacy notice</a>.</>],
  ];
  return (
    <Section id="faq" eyebrow="FAQ" title="Questions founders ask us" className="bg-muted">
      <Accordion type="single" collapsible className="max-w-3xl rounded-xl border border-border bg-white px-6">
        {faqs.map(([q, a], i) => (
          <AccordionItem key={q} value={`q${i}`} className={i === faqs.length - 1 ? "border-b-0" : undefined}>
            <AccordionTrigger>{q}</AccordionTrigger>
            <AccordionContent>{a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  );
}

function FinalCta() {
  return (
    <section className="py-20 md:py-24">
      <div className="mx-auto max-w-3xl px-5 text-center">
        <h2 className="text-3xl font-bold tracking-tight md:text-4xl">See what a shopper sees on your store</h2>
        <p className="mt-4 text-lg text-ink-2">Two minutes, free, and no sign-up to see your score.</p>
        <ScanForm className="mx-auto mt-8 max-w-xl" />
      </div>
    </section>
  );
}
