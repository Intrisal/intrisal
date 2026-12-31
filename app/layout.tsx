import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { HoldingsSessionProvider } from "@/components/HoldingsSession";
import { PerformanceInsights } from "@/components/PerformanceInsights";
import { SiteTooltip } from "@/components/SiteTooltip";
import { PageScrollbar } from "@/components/PageScrollbar";
import { ROUTE_BOOT_SCRIPT } from "@/lib/routeTransition";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "intrisal.com",
  icons: {
    icon: [
      { url: "/brand/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/brand/intrisal-icon-signal-256.png", sizes: "256x256", type: "image/png" },
    ],
    apple: [{ url: "/brand/intrisal-icon-signal-256.png", sizes: "256x256", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" data-scroll-behavior="smooth" className={outfit.variable} suppressHydrationWarning>
      <body>
        {/* Blocking: Next queues beforeInteractive scripts until after the shell can paint. */}
        <script dangerouslySetInnerHTML={{ __html: ROUTE_BOOT_SCRIPT }} />
        <HoldingsSessionProvider>{children}</HoldingsSessionProvider>
        <PageScrollbar />
        <SiteTooltip />
        <Analytics />
        {process.env.VERCEL_ENV === "production" && <PerformanceInsights />}
      </body>
    </html>
  );
}
