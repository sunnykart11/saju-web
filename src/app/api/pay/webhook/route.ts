import { NextResponse } from "next/server";
import { syncCancelled } from "@/lib/pay/orders";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";

/**
 * 토스페이먼츠 웹훅(PAYMENT_STATUS_CHANGED): 상점관리자에서 결제를 취소하면 바로 온다. 토스 개발자센터의 웹훅에 이 주소를 등록해야 온다.
 * 누구나 부를 수 있는 주소라 내용은 믿지 않는다: 우리 주문이면 토스에 그 결제를 다시 물어보고, 정말 취소된 것만 반영한다(syncCancelled).
 * 토스에 물어보지 못하면 500을 돌려준다(토스가 나중에 다시 보낸다). 등록하지 않아도 10분마다 도는 감시 작업이 같은 일을 한다
 */
export async function POST(request: Request) {
  if (!(await allowPerMinute("hook", clientIp(request), 60))) return NextResponse.json({ ok: false }, { status: 429 });
  const body = (await request.json().catch(() => null)) as { eventType?: unknown; data?: { orderId?: unknown; status?: unknown } } | null;
  const { orderId, status } = body?.data ?? {};
  const cancelled = body?.eventType === "PAYMENT_STATUS_CHANGED" && status !== "DONE";
  if (!cancelled || typeof orderId !== "string" || !/^[opq]_[A-Za-z0-9_-]{10,40}$/.test(orderId)) return NextResponse.json({ ok: true });
  try {
    await syncCancelled(orderId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("toss webhook check failed", orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
