import type { Metadata } from "next";
import Link from "next/link";
import { ProsePage } from "@/components/prose-page";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "About us" };

export default function About() {
  const o = site.operator;
  return (
    <ProsePage title="About us">
      <p>
        NudgeAudit checks Indian online stores for dark patterns: the tricks, such as fake countdown timers, pre-ticked boxes and hidden fees, that
        the Central Consumer Protection Authority&apos;s Guidelines for Prevention and Regulation of Dark Patterns, 2023 prohibit. From{" "}
        {site.ruleDate}, the amended Consumer Protection (E-Commerce) Rules ask online sellers to self-audit for these patterns every year.
      </p>
      <h2>What we do</h2>
      <ul>
        <li>A free scan of a store&apos;s home and product pages, with a score and the top findings.</li>
        <li>
          A paid audit that walks a store up to the cart on desktop and mobile, and delivers an evidence report mapped to all 13 patterns, a self-audit
          statement, a certificate and a storefront badge.
        </li>
        <li>A re-scan after the store has made its fixes.</li>
      </ul>
      <p>
        See <Link href="/pricing">pricing</Link>, a <a href="/sample-report.pdf">sample report</a> and <Link href="/bot">how our scanner works</Link>.
      </p>
      <h2>Who we are</h2>
      <p>
        NudgeAudit is a brand of {o.name.replace(/^M\/s /, "")}, a {o.kind.toLowerCase()} based in Bengaluru, India.
        {site.showBusinessAddress && (
          <>
            {" "}
            Its legal name is {o.name}, GSTIN {o.gstin}, and its registered address is {o.address.join(", ")}, India.
          </>
        )}
      </p>
      <p>
        NudgeAudit helps you carry out your own self-audit. It is not legal advice and not a government certification, and it is not affiliated with
        the Central Consumer Protection Authority.
      </p>
      <h2>Contact</h2>
      <p>
        Email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>, or see our <Link href="/contact">contact and grievance details</Link>.
      </p>
    </ProsePage>
  );
}
