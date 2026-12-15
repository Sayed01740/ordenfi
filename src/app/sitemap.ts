import type { MetadataRoute } from "next";

const BASE_URL = "https://ordenfi.xyz";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${BASE_URL}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${BASE_URL}/app`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE_URL}/analytics`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE_URL}/docs`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE_URL}/bridge-diagnostics`, lastModified: now, changeFrequency: "weekly", priority: 0.5 },
    { url: `${BASE_URL}/welcome`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
  ];
}
