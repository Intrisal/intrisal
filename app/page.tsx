import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";
import { LEGAL_SITE } from "@/lib/legal";

const homepage = `${LEGAL_SITE}/`;

export const metadata: Metadata = {
  title: "Intrisal | See the signal. Know the stock.",
  description: "Research stocks with rule-based signals, valuation charts, and company fundamentals. Build a watchlist, track your holdings, and simulate a portfolio.",
  alternates: { canonical: homepage },
  openGraph: {
    title: "Intrisal | See the signal. Know the stock.",
    description: "Research stocks with rule-based signals, valuation charts, and company fundamentals. Build a watchlist, track your holdings, and simulate a portfolio.",
    url: homepage,
    siteName: "Intrisal",
    type: "website",
  },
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
