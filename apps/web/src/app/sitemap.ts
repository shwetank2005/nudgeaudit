import type { MetadataRoute } from "next";

const PAGES = ["", "/pricing", "/about", "/bot", "/contact", "/delivery", "/refund", "/privacy", "/terms"];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((p) => ({ url: `https://nudgeaudit.in${p}`, changeFrequency: p === "" ? "weekly" : "monthly", priority: p === "" ? 1 : 0.5 }));
}
