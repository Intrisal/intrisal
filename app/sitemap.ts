import type { MetadataRoute } from "next";
import { LEGAL_SITE } from "@/lib/legal";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/pricing", "/privacy", "/terms"].map(path => ({ url: LEGAL_SITE + path }));
}
