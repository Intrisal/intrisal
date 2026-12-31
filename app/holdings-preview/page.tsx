import { notFound } from "next/navigation";
import Preview from "./Preview";

export default async function HoldingsPreviewPage({ searchParams }: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const raw = await searchParams;
  const view = Array.isArray(raw.view) ? raw.view[0] : raw.view;
  const initial = view === "new" ? "setup" : view === "portfolio" ? "portfolio" : "picker";
  return <Preview initialView={initial} />;
}
