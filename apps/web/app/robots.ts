import type { MetadataRoute } from "next";
import { site } from "../lib/seo";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const config = site();
  if (!config.indexable) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/jobs", "/company/", "/u/"],
        disallow: [
          "/api/",
          "/admin",
          "/messages",
          "/settings",
          "/notifications",
          "/onboarding",
          "/cv-builder",
          "/saved-jobs",
          "/applications",
          "/goals",
          "/recruiter/",
          "/legacy/",
        ],
      },
    ],
    sitemap: `${config.origin}/sitemap.xml`,
    host: config.origin,
  };
}
