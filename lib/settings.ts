export const topics = {
  signals: "Watchlist signal changes",
  earnings: "Earnings reminders",
  filings: "New SEC filings",
  dividends: "Dividend announcements",
  weekly: "Weekly research digest",
};

export type Channels = Record<keyof typeof topics, { email: boolean; app: boolean }>;
export function channelsFor(saved: Partial<Channels> | null, digest: boolean): Channels {
  return Object.fromEntries(Object.keys(topics).map(key => {
    const setting = saved?.[key as keyof Channels];
    return [key, {
      email: key === "signals" ? digest : setting?.email === true,
      app: setting?.app ?? (key === "signals"),
    }];
  })) as Channels;
}

export type ProfileSettings = {
  provider: "google" | "password";
  created: string;
  name: string;
  email: string;
  avatar: string | null;
  twoFactor: boolean;
  channels: Channels;
  sessions: { device: string; started: string; current: boolean }[];
  notices: { message: string; created_at: string }[];
  ready: boolean;
};
