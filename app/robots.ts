import type { MetadataRoute } from "next";

const SITE_ORIGIN = "https://alfamvies.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/"
    },
    sitemap: SITE_ORIGIN + "/sitemap.xml"
  };
}
