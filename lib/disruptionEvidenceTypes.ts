export type DisruptionEvidence = {
  category: "exposure" | "pressure";
  ticker: string;
  product: string;
  quote: string;
  reason: string;
  source: string;
  filed_on: string;
};
