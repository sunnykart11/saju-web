import { NextResponse } from "next/server";
import { setGuestCookie } from "@/lib/disciple/guest-cookie";
import { confirmOrder } from "@/lib/pay/orders";

/** 토스의 답이 늦어도(40초까지 기다린다) 도중에 꺼지지 않게 */
export const maxDuration = 90;

/**
 * 결제 승인(/pay/success가 부른다). 금액이 주문과 다르면 승인하지 않는다. 이미 처리된 주문은 승인을 다시 부르지 않고 리포트 주소를 준다.
 * 질문 하나 주문은 묻던 대화의 번호를 쿠키로 준다(결제 앱이 다른 브라우저로 돌아와도 답을 듣게, guest: true).
 * 복주머니 주문은 복주머니를 넣고 돌아갈 화면을 준다. 결제 앱이 다른 브라우저로 돌아와도 되도록 로그인은 확인하지 않는다(주문에 적힌 회원에게 넣는다).
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const paymentKey = typeof body.paymentKey === "string" ? body.paymentKey : "";
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  const amount = typeof body.amount === "number" ? body.amount : Number(body.amount);
  if (!paymentKey || !orderId || !Number.isFinite(amount)) return NextResponse.json({ error: "missing" }, { status: 400 });
  try {
    const r = await confirmOrder({ orderId, paymentKey, amount });
    if (r.ok) {
      const res = NextResponse.json({ ok: true, reportUrl: r.reportUrl, orderName: r.orderName, amount: r.amount, already: r.already ?? false, pouch: r.pouch ?? false, guest: Boolean(r.guest) });
      if (r.guest) setGuestCookie(res, r.guest);
      return res;
    }
    const status = r.reason === "not_found" ? 404 : r.reason === "busy" || r.reason === "checking" ? 409 : 400;
    return NextResponse.json({ ok: false, reason: r.reason, code: r.code ?? null }, { status });
  } catch (err) {
    console.error("pay confirm error", orderId, err instanceof Error ? err.message.slice(0, 80) : "unknown");
    return NextResponse.json({ ok: false, reason: "server" }, { status: 500 });
  }
}
