import type { MetadataRoute } from "next";

const SITE_ORIGIN = "https://alfamvies.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_ORIGIN },
    { url: SITE_ORIGIN + "/credits" }
  ];
}
