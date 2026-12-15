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
    const delivery = parseMuseDelivery(await readBoundedJson(request, 1_500_000));
    if (!delivery) return NextResponse.json({ error: "Invalid Muse delivery" }, { status: 400 });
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
