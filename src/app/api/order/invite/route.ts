import { NextResponse } from "next/server";
import { parseBirthInput } from "@/lib/birth-input";
import { resolveAsOf } from "@/lib/dev-asof";
import { createInviteOrder } from "@/lib/invite";
import { recordMetric } from "@/lib/metrics";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";

const isEmail = (v: unknown): v is string => typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) && v.trim().length <= 200;

/**
 * 초대 링크로 리포트 받기(결제 없음). 결제 주문 만들기와 같은 입력·동의를 받고, 코드를 한 번 써서 0원 주문을 만들고 생성을 시작한다.
 * 응답: 리포트 주소. 같은 IP에서 분당 5회까지.
 */
export async function POST(request: Request) {
  if (!(await allowPerMinute("invite", clientIp(request), 5))) return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (body.agreed !== true) return NextResponse.json({ error: "agreement_required" }, { status: 400 });
  // 이메일은 결제 뒤(결제 완료 화면)에 받는다(2026-12-24). 예전 화면이 보내면 형식이 맞을 때만 쓴다
  const email = isEmail(body.email) ? body.email.trim() : undefined;
  if (typeof body.invite !== "string" || !body.invite) return NextResponse.json({ error: "invite_required" }, { status: 400 });
  const input = parseBirthInput(body, resolveAsOf);
  if (!input) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  try {
    const r = await createInviteOrder({ code: body.invite, productId: typeof body.productId === "string" ? body.productId : "lifetime", input, email });
    if (!r.ok) return NextResponse.json({ error: r.reason === "failed" ? "invite_failed" : "invite_invalid" }, { status: r.reason === "failed" ? 500 : 409 });
    await recordMetric("invite_start", "code");
    return NextResponse.json({ reportUrl: r.reportUrl });
  } catch (err) {
    console.error("invite order failed", err instanceof Error ? err.message.slice(0, 80) : "unknown");
    return NextResponse.json({ error: "invite_failed" }, { status: 500 });
  }
}
