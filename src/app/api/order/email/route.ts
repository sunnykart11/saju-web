import { NextResponse } from "next/server";
import { maskEmail } from "@/lib/mask-name";
import { enqueueSend } from "@/lib/queue";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";
import { getOrder, getOrderEmail, setOrderEmail } from "@/lib/store";

const isEmail = (v: unknown): v is string => typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) && v.trim().length <= 200;

/**
 * 결제 뒤 이메일 받기(결제 완료·리포트 화면, 2026-12-24). 주소의 열람 토큰이 맞아야 한다. 같은 IP 분당 10회.
 * 완성 전이면 저장만 한다(생성이 끝나면 send 작업이 보낸다). 완성(ready) 뒤면 바로 send 작업을 건다.
 * 메일을 이미 보낸 주문은 이메일을 바꾸지 않는다(한 번만 보낸다). 로그에는 주문번호·단계만.
 * 응답: { ok, state: "saved" | "sending" | "sent", email(가린 주소) }
 */
export async function POST(request: Request) {
  if (!(await allowPerMinute("email", clientIp(request), 10))) return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  const token = typeof body.t === "string" ? body.t : "";
  if (!orderId || !token) return NextResponse.json({ error: "missing" }, { status: 400 });
  const order = await getOrder(orderId);
  if (!order || order.viewToken !== token) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (order.status === "sent") {
    return NextResponse.json({ ok: true, state: "sent", email: maskEmail(await getOrderEmail(order)) });
  }
  if (order.status === "pending" || order.status === "refunded" || order.status === "failed") {
    return NextResponse.json({ error: "not_available" }, { status: 409 });
  }
  if (!isEmail(body.email)) return NextResponse.json({ error: "invalid_email" }, { status: 400 });
  const email = body.email.trim();
  try {
    await setOrderEmail(orderId, email);
    // 저장한 뒤 상태를 다시 읽는다: 그사이 완성(ready)됐으면 여기서 보내고, 아직이면 생성 끝의 send 작업이 새 이메일을 읽는다
    const now = await getOrder(orderId);
    if (now?.status === "ready") {
      await enqueueSend(orderId);
      console.log("order email saved, send queued", orderId);
      return NextResponse.json({ ok: true, state: "sending", email: maskEmail(email) });
    }
    console.log("order email saved", orderId, now?.status ?? "");
    return NextResponse.json({ ok: true, state: now?.status === "sent" ? "sent" : "saved", email: maskEmail(email) });
  } catch (err) {
    console.error("order email failed", orderId, err instanceof Error ? err.message.slice(0, 80) : "unknown");
    return NextResponse.json({ error: "server" }, { status: 500 });
  }
}
