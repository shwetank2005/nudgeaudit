import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/account", "/orders", "/login", "/auth", "/buy", "/v/"] },
    sitemap: "https://nudgeaudit.in/sitemap.xml",
  };
}
