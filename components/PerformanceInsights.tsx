"use client";

import { SpeedInsights } from "@vercel/speed-insights/next";

export function PerformanceInsights() {
  return <SpeedInsights beforeSend={(event) => ({ ...event, url: event.url.split(/[?#]/, 1)[0] })} />;
}
