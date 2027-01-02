import type { Metadata } from "next";
import { ProsePage } from "@/components/prose-page";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Refund and cancellation policy" };

const ROWS: [string, string][] = [
  ["Before the audit starts (ownership check or questionnaire not done)", "Full refund on request."],
  ["Within 7 days of payment, if we can't audit your website for technical reasons (for example, it blocks automated visits)", "Full refund."],
  ["If we don't deliver within 7 days of you completing your steps", "Full refund on request."],
  ["After the report has been delivered", "No refund. If you think a finding is wrong, tell us within 15 days and we'll review it free and correct the report if we agree."],
];

export default function Refund() {
  return (
    <ProsePage title="Refund and cancellation policy">
      <p>
        <strong>Last updated:</strong> 18 December 2026
      </p>
      <p>This policy applies to paid NudgeAudit plans (Self-audit, Pro and Partner packs). It forms part of our <a href="/terms">Terms of service</a>.</p>
      <h2>When you get a refund</h2>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[15px]">
          <thead>
            <tr className="border-b border-border text-left text-ink">
              <th className="py-2 pr-4 font-semibold">When</th>
              <th className="py-2 font-semibold">Refund</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([when, what]) => (
              <tr key={when} className="border-b border-border align-top">
                <td className="py-3 pr-4">{when}</td>
                <td className="py-3">{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>How to ask</h2>
      <p>
        Write to <a href={`mailto:${site.contactEmail}?subject=Refund`}>{site.contactEmail}</a> with “Refund” in the subject and your invoice number. We reply within 2 working days.
      </p>
      <p>Approved refunds are paid to the account or payment method you paid from, within 7 working days of approval. GST is refunded or adjusted as the law allows.</p>
      <h2>Cancellation</h2>
      <p>You can cancel any time before your audit starts, for a full refund. Plans run for one year and are never renewed automatically; we will ask before charging you again.</p>
    </ProsePage>
  );
}
