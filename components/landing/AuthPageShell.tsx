import type { ReactNode } from "react";
import { PublicPageShell } from "./PublicPageShell";
import "./public-auth.css";

export function AuthPageShell({ title, children }: { title: string; children: ReactNode }) {
  const [first, ...rest] = title.split(" ");
  return (
    <PublicPageShell className="public-auth">
      <main className="auth-page-inner">
        <h1 className="public-title">{first} <em>{rest.join(" ")}</em></h1>
        {children}
      </main>
    </PublicPageShell>
  );
}
