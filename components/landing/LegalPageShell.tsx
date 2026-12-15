import Link from "next/link";
import type { ReactNode } from "react";
import { PublicPageShell } from "./PublicPageShell";

export function LegalPageShell({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  const [first, ...rest] = title.split(" ");
  return (
    <PublicPageShell className="legal-page">
      <main key={title} className="legal-page-inner">
        <header className="legal-page-header">
          <h1 className="public-title">{first} <em>{rest.join(" ")}</em></h1>
          <p>Last updated {updated}</p>
        </header>
        <article className="legal-prose">{children}</article>
        <nav className="legal-page-nav" aria-label="Legal">
          <Link prefetch={false} href="/privacy" aria-current={title === "Privacy Policy" ? "page" : undefined}>Privacy Policy</Link>
          <Link prefetch={false} href="/terms" aria-current={title === "Terms of Service" ? "page" : undefined}>Terms of Service</Link>
        </nav>
      </main>
    </PublicPageShell>
  );
}
