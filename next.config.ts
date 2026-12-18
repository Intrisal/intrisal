import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  agentRules: false,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async redirects() {
    return ["/strong-buys", "/signalscreener"].map(source => ({
      source, destination: "/research", permanent: true,
    }));
  },
  async headers() {
    // Observe a proposed script policy before enabling it for authenticated pages.
    const reportOnly = process.env.INTRISAL_CSP_REPORT_ONLY?.trim().replace(/[\r\n]/g, "");
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        ...(reportOnly ? [{ key: "Content-Security-Policy-Report-Only", value: reportOnly }] : []),
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Content-Security-Policy", value: "base-uri 'self'; frame-ancestors 'none'; object-src 'none'" },
      ],
    }];
  },
};

export default nextConfig;
