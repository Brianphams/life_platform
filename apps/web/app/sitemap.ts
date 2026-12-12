import type { MetadataRoute } from "next";
import { companies, jobs } from "../lib/data";
import { site } from "../lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const config = site();
  if (!config.indexable) return [];

  const entries: MetadataRoute.Sitemap = [
    {
      url: `${config.origin}/`,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${config.origin}/jobs`,
      changeFrequency: "hourly",
      priority: 0.9,
    },
  ];

  const firstJobs = await jobs(
    new URLSearchParams({ page: "1", limit: "100" }),
  );
  for (const item of firstJobs.items) {
    entries.push({
      url: `${config.origin}/jobs/${encodeURIComponent(item.id)}`,
      lastModified: item.publishedAt || undefined,
      changeFrequency: "daily",
      priority: 0.8,
    });
  }
  for (let page = 2; page <= firstJobs.pagination.totalPages; page++) {
    const nextJobs = await jobs(
      new URLSearchParams({ page: String(page), limit: "100" }),
    );
    for (const item of nextJobs.items) {
      entries.push({
        url: `${config.origin}/jobs/${encodeURIComponent(item.id)}`,
        lastModified: item.publishedAt || undefined,
        changeFrequency: "daily",
        priority: 0.8,
      });
    }
  }

  const firstCompanies = await companies(1);
  for (const item of firstCompanies.items) {
    entries.push({
      url: `${config.origin}/company/${encodeURIComponent(item.id)}`,
      changeFrequency: "weekly",
      priority: 0.6,
    });
  }
  for (let page = 2; page <= firstCompanies.pagination.totalPages; page++) {
    const nextCompanies = await companies(page);
    for (const item of nextCompanies.items) {
      entries.push({
        url: `${config.origin}/company/${encodeURIComponent(item.id)}`,
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }
  }

  return entries;
}
