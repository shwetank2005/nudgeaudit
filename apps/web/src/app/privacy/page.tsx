import type { Metadata } from "next";
import { ProsePage } from "@/components/prose-page";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy" };

// TODO: have the consumer-law advocate review this before launch.
export default function Privacy() {
  return (
    <ProsePage title="Privacy notice">
      <p>This notice explains what NudgeAudit collects when you use the free scan and how we use it.</p>
      <h2>What we collect</h2>
      <ul>
        <li>The store address you ask us to scan, and the public pages and screenshots our bot collects from it.</li>
        <li>Your email address, if you enter it to see your full results, and whether you ticked the box for updates.</li>
        <li>Your IP address, kept with the scan to stop abuse of the free scanner.</li>
      </ul>
      <h2>How we use it</h2>
      <ul>
        <li>To run the scan and show you the results.</li>
        <li>To email you about your scan. We send rule updates only if you ticked the box, and every email has an unsubscribe link.</li>
        <li>We do not sell your data, and we never publish a named store&apos;s findings.</li>
      </ul>
      <h2>How long we keep it</h2>
      <p>Scan results and screenshots are kept for 12 months so that re-scans can be compared. Ask us to delete them sooner at any time.</p>
      <h2>Contact</h2>
      <p>
        Email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> to see, correct or delete your data.
      </p>
    </ProsePage>
  );
}
