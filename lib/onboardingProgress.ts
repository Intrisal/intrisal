/** First-run quick setup progress. Null means the account has finished setup. */

export const ONBOARDING_PHASES = [
  "appearance",
  "experience",
  "help",
  "holdings",
  "choose",
  "walkthrough-quick",
  "walkthrough-full",
  "welcome",
] as const;

export type OnboardingProgress = (typeof ONBOARDING_PHASES)[number];

const PHASE_RANK: Record<OnboardingProgress, number> = {
  appearance: 0,
  experience: 1,
  help: 2,
  holdings: 3,
  choose: 4,
  "walkthrough-quick": 5,
  "walkthrough-full": 5,
  welcome: 6,
};

export function isOnboardingProgress(value: unknown): value is OnboardingProgress {
  return typeof value === "string" && (ONBOARDING_PHASES as readonly string[]).includes(value);
}

export function furthestOnboardingProgress(
  ...values: Array<OnboardingProgress | null | undefined>
): OnboardingProgress | null {
  let furthest: OnboardingProgress | null = null;
  for (const value of values) {
    if (!value) continue;
    if (!furthest || PHASE_RANK[value] > PHASE_RANK[furthest]) furthest = value;
  }
  return furthest;
}

export function onboardingStorageKey(userId: string) {
  return "intrisal-onboarding:" + userId;
}

export function readLocalOnboardingProgress(userId: string): OnboardingProgress | "done" | null {
  try {
    const saved = localStorage.getItem(onboardingStorageKey(userId));
    if (saved === "done") return "done";
    return isOnboardingProgress(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function writeLocalOnboardingProgress(userId: string, progress: OnboardingProgress | "done") {
  try {
    localStorage.setItem(onboardingStorageKey(userId), progress);
  } catch {
    /* Session-only if storage is blocked. */
  }
}

export function isMissingOnboardingProgress(detail: string) {
  return /onboarding_progress/i.test(detail) && /column|schema cache|Could not find|does not exist/i.test(detail);
}
