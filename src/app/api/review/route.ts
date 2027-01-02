import { NextResponse } from "next/server";
import { getReview, parseReviewInput, saveReview } from "@/lib/reviews";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";
import { getOrder, isReleased } from "@/lib/store";

/** 보기 토큰이 맞고 리포트가 화면에 공개된(ready·sent) 주문만 후기를 쓴다 */
async function orderFor(orderId: unknown, token: unknown) {
  if (typeof orderId !== "string" || typeof token !== "string" || !orderId || !token) return null;
  const order = await getOrder(orderId);
  return order && order.viewToken === token && isReleased(order.status) ? order : null;
}

/** 이 주문의 후기(다시 쓰기용). 없으면 null */
export async function GET(request: Request) {
  const u = new URL(request.url);
  const order = await orderFor(u.searchParams.get("orderId"), u.searchParams.get("t"));
  if (!order) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const r = await getReview(order.orderId);
  return NextResponse.json({ review: r ? { rating: r.rating, name: r.name, text: r.text, consent: r.consent, status: r.status } : null }, { headers: { "Cache-Control": "no-store" } });
}

/** 쓰기·고치기. 본인이 동의했으면 바로 사이트에 보인다. 같은 IP에서 분당 10회까지 */
export async function POST(request: Request) {
  if (!(await allowPerMinute("review", clientIp(request), 10))) return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const order = await orderFor(body.orderId, body.t);
  if (!order) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const input = parseReviewInput(body);
  if (!input) return NextResponse.json({ error: "invalid_review" }, { status: 400 });
  const r = await saveReview(order, input);
  console.log("review saved", order.orderId);
  return NextResponse.json({ ok: true, status: r.status });
}
