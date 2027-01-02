import type { Metadata } from "next";
import { ProsePage } from "@/components/prose-page";
import { TERMS_HTML } from "@/content/legal";

export const metadata: Metadata = { title: "Terms of service" };

export default function Terms() {
  return (
    <ProsePage title="Terms of service">
      <div className="legal" dangerouslySetInnerHTML={{ __html: TERMS_HTML }} />
    </ProsePage>
  );
}
