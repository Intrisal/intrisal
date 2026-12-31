import type { NextConfig } from "next";

const productionCsp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://va.vercel-scripts.com",
  "worker-src 'self' blob: https://cdn.jsdelivr.net",
  "connect-src 'self' https://cdn.jsdelivr.net https://vitals.vercel-insights.com https://va.vercel-scripts.com",
  "img-src 'self' data: blob: https://cdn.brandfetch.io",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "media-src 'self'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  agentRules: false,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async redirects() {
    return [
      ...["/strong-buys", "/signalscreener"].map(source => ({
        source, destination: "/research", permanent: true,
      })),
      { source: "/mystocks", destination: "/watchlist", permanent: true },
      { source: "/mystocks/watchlist", destination: "/watchlist", permanent: true },
      { source: "/mystocks/holdings", destination: "/holdings", permanent: true },
    ];
  },
  async headers() {
    // Observe a proposed script policy before enabling it for authenticated pages.
    const reportOnly = process.env.INTRISAL_CSP_REPORT_ONLY?.trim().replace(/[\r\n]/g, "");
    const production = process.env.NODE_ENV === "production";
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        { key: "X-DNS-Prefetch-Control", value: "off" },
        ...(production ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
        ...(reportOnly ? [{ key: "Content-Security-Policy-Report-Only", value: reportOnly }] : []),
        { key: "Content-Security-Policy", value: production
          ? productionCsp
          : "base-uri 'self'; frame-ancestors 'none'; object-src 'none'" },
      ],
    }];
  },
};

export default nextConfig;
