import { Building2, Mail, MessageSquareWarning, ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import { ProsePage } from "@/components/prose-page";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Contact" };

export default function Contact() {
  const o = site.operator;
  const rows = [
    { icon: Mail, title: "Email", body: <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>, note: "Sales, partners, support and data requests. We reply within one working day." },
    { icon: MessageSquareWarning, title: "Grievances", body: <a href={`mailto:${site.contactEmail}?subject=Grievance`}>{site.contactEmail}</a>, note: "Write “Grievance” in the subject. We acknowledge within 48 hours and aim to resolve within one month." },
    {
      icon: Building2,
      title: "Business",
      body: site.showBusinessAddress ? `${o.name} (${o.kind.toLowerCase()})` : "NudgeAudit is a brand of Intellipath.",
      note: site.showBusinessAddress ? `NudgeAudit is a brand of Intellipath. ${o.address.join(", ")}, India.` : "Based in Bengaluru, India.",
    },
    ...(site.showBusinessAddress ? [{ icon: ReceiptText, title: "GSTIN", body: o.gstin, note: "Shown on every tax invoice." }] : []),
  ];
  return (
    <ProsePage title="Contact us">
      <div className="not-prose grid gap-4 sm:grid-cols-2">
        {rows.map(({ icon: Icon, title, body, note }) => (
          <div key={title} className="rounded-2xl border border-border bg-white p-6">
            <Icon className="size-5 text-accent" />
            <p className="mt-4 font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">{title}</p>
            <p className="mt-1 font-semibold text-ink">{body}</p>
            <p className="mt-2 text-sm text-ink-2/80">{note}</p>
          </div>
        ))}
      </div>
    </ProsePage>
  );
}
