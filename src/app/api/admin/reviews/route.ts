import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin-auth";
import { listReviews, setReviewStatus, type ReviewStatus } from "@/lib/reviews";

const guard = adminGuard;

/** 관리: 후기 전체(최근 것부터) */
export async function GET(request: Request) {
  const g = await guard(request);
  if (g) return g;
  const reviews = await listReviews(200);
  return NextResponse.json({ reviews }, { headers: { "Cache-Control": "no-store" } });
}

const STATUSES: ReviewStatus[] = ["pending", "approved", "hidden"];

/** 관리: 노출·숨김. 본인이 동의하지 않은 후기는 노출로 바꿀 수 없다 */
export async function POST(request: Request) {
  const g = await guard(request);
  if (g) return g;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (typeof body.orderId !== "string" || !STATUSES.includes(body.status as ReviewStatus)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const r = await setReviewStatus(body.orderId, body.status as ReviewStatus);
  if (!r) return NextResponse.json({ error: "not_allowed" }, { status: 409 });
  console.log("review status", r.who ?? body.orderId, r.status);
  return NextResponse.json({ ok: true, status: r.status });
}
