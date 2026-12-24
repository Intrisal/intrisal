import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";
import { LEGAL_SITE } from "@/lib/legal";

const homepage = `${LEGAL_SITE}/`;

export const metadata: Metadata = {
  title: "Intrisal | See the signal. Know the stock.",
  description: "Buy, Hold, and Sell signals, with the valuation and risk behind each one.",
  alternates: { canonical: homepage },
  openGraph: {
    title: "Intrisal | See the signal. Know the stock.",
    description: "Buy, Hold, and Sell signals, with the valuation and risk behind each one.",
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
