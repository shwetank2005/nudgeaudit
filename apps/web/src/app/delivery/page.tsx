import type { Metadata } from "next";
import Link from "next/link";
import { ProsePage } from "@/components/prose-page";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Shipping and delivery policy" };

export default function Delivery() {
  return (
    <ProsePage title="Shipping and delivery policy">
      <p>
        <strong>Last updated:</strong> 18 December 2026
      </p>
      <p>
        NudgeAudit is an online service. We do not ship any physical goods, so there are no shipping charges. Everything you buy is delivered
        electronically, as described below.
      </p>
      <h2>How we deliver</h2>
      <ul>
        <li>Your report, self-audit statement, certificate and badge are delivered as downloads in your account at {site.url.replace(/^https?:\/\//, "")}/account.</li>
        <li>We also email you when they are ready, at the email address you used to buy.</li>
        <li>Your GST tax invoice is emailed to you after payment.</li>
      </ul>
      <h2>When we deliver</h2>
      <ul>
        <li>Your account is ready as soon as your payment is confirmed.</li>
        <li>
          The audit starts when you have done your two steps in your account: proving you own the website, and answering the short questionnaire.
        </li>
        <li>We deliver the report within 48 hours of you completing those steps, and in any case within 7 days.</li>
        <li>A re-scan after your fixes, where your plan includes one, is delivered within 48 hours of you asking for it.</li>
        <li>The free scan shows its result on screen within a few minutes.</li>
      </ul>
      <p>
        If we don&apos;t deliver within 7 days of you completing your steps, you can ask for a full refund under our{" "}
        <Link href="/refund">refund and cancellation policy</Link>.
      </p>
      <h2>Questions</h2>
      <p>
        Write to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>. We reply within one working day.
      </p>
    </ProsePage>
  );
}
