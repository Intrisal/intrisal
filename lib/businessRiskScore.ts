import pilot from "@/data/business-risk-score-pilot.json";
import { businessRiskBand, type MuseTag } from "@/lib/museDisruption";

const scores: Readonly<Partial<Record<string, number>>> = pilot.scores;

export function businessRiskScore(ticker: string, level: MuseTag["exposure"], taggedDate: string, reported?: number) {
  if (level === "insufficient-data") return null;
  const score = reported ?? (taggedDate <= pilot.asOf ? scores[ticker] : undefined);
  if (score === undefined) return null;
  const band = businessRiskBand(score);
  return band ? { value: score, band, mismatch: band !== level } : null;
}
