import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { site } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: "NudgeAudit: dark-pattern self-audit for Indian online stores",
    template: "%s · NudgeAudit",
  },
  description:
    "From 1 January 2027 every e-commerce entity in India must self-audit for dark patterns each year. NudgeAudit checks your real store pages for all 13 patterns and gives you dated screenshot evidence.",
  icons: { icon: "/brand/nudgeaudit-mark.svg" },
  openGraph: {
    title: "NudgeAudit: dark-pattern self-audit, with evidence",
    description: "Free scan of your store against the 13 dark patterns in India's 2023 Guidelines.",
    images: ["/sample-report-page-1.jpg"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN">
      <body className="min-h-screen bg-background">
        <SiteHeader />
        <main>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
