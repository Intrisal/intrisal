export const filingFilters = {
  all: "All filings",
  earnings: "Earnings",
  insider: "Insider trades",
  updates: "Company updates",
  proxy: "Proxy statements",
  ownership: "Ownership",
} as const;

export type FilingFilter = keyof typeof filingFilters;

export type Filing = {
  accession: string;
  form: string;
  date: string;
  url: string;
  earningsRelease?: boolean;
  reportDate?: string;
  document?: string;
};

export type FilingSummaries = Record<string, string | null>;

export type EarningsInfo = { latest: Filing | null; dates: string[] };

export type FilingFeed = {
  checkedAt: string | null;
  filings: Filing[];
  latestEarnings?: Filing | null;
  earningsDates?: string[];
  categories?: Record<Exclude<FilingFilter, "all">, Filing[]>;
  noIssuer?: boolean;
  stale?: boolean;
};
