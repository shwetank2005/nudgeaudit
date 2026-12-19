import type { Metadata } from "next";
import { ProsePage } from "@/components/prose-page";
import { PRIVACY_HTML } from "@/content/legal";

export const metadata: Metadata = { title: "Privacy policy" };

export default function Privacy() {
  return (
    <ProsePage title="Privacy policy">
      <div className="legal" dangerouslySetInnerHTML={{ __html: PRIVACY_HTML }} />
    </ProsePage>
  );
}
