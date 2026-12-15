import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { adminData } from "@/lib/adminData";
import { parseMuseDelivery } from "@/lib/museDisruption";
import { readBoundedJson, RequestBodyError } from "@/lib/requestGuards";

export async function POST(request: Request) {
  const secret = process.env.MUSE_DISRUPTION_IMPORT_SECRET?.trim();
  if (!secret || secret.length < 32) return NextResponse.json({ error: "Import unavailable" }, { status: 503 });
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const delivery = parseMuseDelivery(await readBoundedJson(request, 2_000_000));
    if (!delivery) return NextResponse.json({ error: "Invalid Muse delivery" }, { status: 400 });
    if (new URL(request.url).searchParams.get("dry_run") === "1") {
      const counts: Record<string, number> = {};
      const cyclicalityCounts: Record<string, number> = {};
      for (const tag of delivery.tags) {
        counts[tag.exposure] = (counts[tag.exposure] ?? 0) + 1;
        cyclicalityCounts[tag.cyclicality] = (cyclicalityCounts[tag.cyclicality] ?? 0) + 1;
      }
      return NextResponse.json({
        result: "validated",
        run_id: delivery.run_id,
        rubric_version: delivery.rubric_version,
        active_tickers: delivery.tags.length,
        counts,
        cyclicality_counts: cyclicalityCounts,
        cyclicality_evidence_tickers: delivery.tags.filter(tag => tag.cyclicality_evidence).length,
        watch_flags: delivery.tags.filter(tag => tag.flag === "watch").length,
      });
    }
    const result = await adminData<string>("rpc/publish_muse_disruption", { body: {
      p_run_id: delivery.run_id, p_as_of: delivery.as_of, p_rubric: delivery.rubric_version,
      p_kind: delivery.kind, p_tags: delivery.tags,
    } });
    return NextResponse.json({ result }, { status: result === "published" || result === "duplicate" ? 200 : 409 });
  } catch (error) {
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Unable to publish Muse delivery" }, { status: 503 });
  }
}
