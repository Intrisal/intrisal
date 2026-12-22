import pilot from "@/data/business-risk-score-pilot.json";
import type { MuseTag } from "@/lib/museDisruption";

const bandScores = { "very-low": 2, low: 4, med: 7, high: 9 } as const;
const scores: Readonly<Partial<Record<string, number>>> = pilot.scores;

export function businessRiskScore(ticker: string, level: MuseTag["exposure"], taggedDate: string) {
  if (level === "insufficient-data") return null;
  const score = scores[ticker];
  if (score !== undefined && taggedDate <= pilot.asOf) {
    const band = score <= 2 ? "very-low" : score <= 5 ? "low" : score <= 8 ? "med" : "high";
    if (band === level) return { value: score, estimated: false };
  }
  return { value: bandScores[level], estimated: true };
}
