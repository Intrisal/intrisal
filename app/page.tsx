import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";
import { SITE_ORIGIN } from "@/lib/site";

const homepage = `${SITE_ORIGIN}/`;

export const metadata: Metadata = {
  title: "Intrisal | Stock Research & Portfolio Tracking",
  description: "Research stocks with rule-based signals, valuation charts, and company fundamentals. Build a watchlist, track your holdings, and simulate a portfolio.",
  alternates: { canonical: homepage },
};

const website = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Intrisal",
  url: homepage,
};

/** Public entry — landing / login. Product dashboard lives at /home. */
export default function RootPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website) }} />
      <LandingPage />
    </>
  );
}
