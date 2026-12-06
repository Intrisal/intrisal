import type { Metadata } from "next";
import { PricingPage } from "@/components/landing/PricingPage";

export const metadata: Metadata = {
  title: "Pricing | Intrisal",
  description: "Simple monthly ($5.99 USD) and yearly ($49.99 USD, save 30%) pricing with a 7-day no-card free trial.",
};

export default function PricingRoute() {
  return <PricingPage />;
}
