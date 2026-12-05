import Link from "next/link";
import { RESEARCH_DISCLAIMER } from "@/lib/legal";

/** Short no-advice notice for signal surfaces and checkout/billing UI. */
export function ResearchDisclaimer({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <p className={className ?? "research-disclaimer"}>
      {compact ? "Educational research signals only. Not investment advice." : RESEARCH_DISCLAIMER}{" "}
      <Link href="/terms">Terms</Link>
      {" · "}
      <Link href="/privacy">Privacy</Link>
    </p>
  );
}
