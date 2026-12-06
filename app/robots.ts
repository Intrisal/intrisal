import type { MetadataRoute } from "next";
import { LEGAL_SITE } from "@/lib/legal";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${LEGAL_SITE}/sitemap.xml`,
  };
}
