import type { Metadata } from "next";
import { ProsePage } from "@/components/prose-page";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "About NudgeAuditBot" };

export default function Bot() {
  return (
    <ProsePage title="About NudgeAuditBot">
      <p>
        If you saw <code>NudgeAuditBot</code> in your server logs, it was our scanner checking public pages of your store for dark patterns, usually
        because someone asked for a scan of your store.
      </p>
      <h2>What it does</h2>
      <ul>
        <li>Opens your home, collection, product and cart pages in a normal browser, on desktop and mobile.</li>
        <li>Adds one item to its own cart session to see what the cart shows. It is blocked in code from opening checkout or payment pages, and it never places an order or submits a form.</li>
        <li>Waits between page loads and visits a handful of pages per scan.</li>
      </ul>
      <h2>How to opt out</h2>
      <p>The bot obeys robots.txt. To block it, add this to your robots.txt:</p>
      <pre className="overflow-x-auto rounded-lg bg-muted p-4 text-sm text-ink">{`User-agent: NudgeAuditBot\nDisallow: /`}</pre>
      <p>
        Questions: <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
      </p>
    </ProsePage>
  );
}
