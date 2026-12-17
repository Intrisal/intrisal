export type ImportBroker = "wealthsimple" | "questrade" | "generic" | "custom";
export type ImportSource = "csv" | "paste" | "screenshot";
export type ImportCurrency = "USD" | "CAD";
export type OcrConfidence = "high" | "medium" | "low";

export type ImportField =
  | "ticker"
  | "shares"
  | "avgCost"
  | "currency"
  | "account"
  | "marketPrice"
  | "marketValue"
  | "ignore";

export type ColumnMapping = Partial<Record<ImportField, string>>;

export type RawImportRow = Record<string, string>;

export type NormalizedImportRow = {
  line: number;
  ticker: string;
  shares: number;
  avgCost: number | null;
  currency: ImportCurrency | null;
  account: string;
  marketPrice: number | null;
  marketValue: number | null;
  warnings: string[];
  unsupported: boolean;
  listingHint: "us" | "tsx" | "cdr" | "other";
  /** Present for screenshot OCR rows. */
  confidence?: OcrConfidence;
  ocrSource?: string;
};

export type ImportPreviewRow = NormalizedImportRow & {
  selected: boolean;
  duplicateInFile: boolean;
  identicalExisting: boolean;
};

export type DetectedFormat = {
  broker: ImportBroker;
  mapping: ColumnMapping;
  confidence: "fingerprint" | "generic" | "custom";
};

export type ImportSummary = {
  total: number;
  imported: number;
  skipped: number;
  warned: number;
  unsupported: number;
};
