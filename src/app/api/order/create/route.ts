import { NextResponse } from "next/server";
import { parseBirthInput } from "@/lib/birth-input";
import { resolveAsOf } from "@/lib/dev-asof";
import { createPendingOrder } from "@/lib/pay/orders";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";

const isEmail = (v: unknown): v is string => typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) && v.trim().length <= 200;

/**
 * 결제 전 주문 만들기(status pending, 24시간 뒤 자동 삭제). 금액은 서버가 products.ts로 정한다.
 * 응답: 주문번호·금액·주문명·토스 클라이언트 키(공개 키). 같은 IP에서 분당 10회까지.
 */
export async function POST(request: Request) {
  if (!(await allowPerMinute("order", clientIp(request), 10))) {
    return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (body.agreed !== true) return NextResponse.json({ error: "agreement_required" }, { status: 400 });
  // 이메일은 결제 뒤(결제 완료 화면)에 받는다(2026-12-24). 예전 화면이 보내면 형식이 맞을 때만 쓴다
  const email = isEmail(body.email) ? body.email.trim() : undefined;
  const input = parseBirthInput(body, resolveAsOf);
  if (!input) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const clientKey = process.env.TOSS_CLIENT_KEY;
  if (!clientKey) return NextResponse.json({ error: "payment_not_configured" }, { status: 503 });
  try {
    const { order, orderName } = await createPendingOrder({ productId: typeof body.productId === "string" ? body.productId : "lifetime", input, email });
    console.log("order created", order.orderId);
    return NextResponse.json({ orderId: order.orderId, amount: order.amount, orderName, clientKey });
  } catch (err) {
    console.error("order create failed", err instanceof Error ? err.message.slice(0, 80) : "unknown");
    return NextResponse.json({ error: "order_create_failed" }, { status: 500 });
  }
}
