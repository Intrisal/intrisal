import { notFound } from "next/navigation";
import Preview from "./Preview";

export default async function HoldingsPreviewPage({ searchParams }: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { view } = await searchParams;
  return <Preview initialView={view === "new" ? "setup" : "picker"} />;
}
