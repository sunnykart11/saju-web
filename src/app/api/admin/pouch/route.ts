import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin-auth";
import { settleAsk } from "@/lib/disciple/ask";
import { pouchOrderRows, refundPouchOrder } from "@/lib/pay/pouch-orders";
import { getOrder } from "@/lib/store";

export const maxDuration = 60;

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** 관리: 복주머니 결제 목록(최근 50건). 이메일은 가운데를 가린다 */
export async function GET(request: Request) {
  const g = await adminGuard(request);
  if (g) return g;
  return json({ orders: await pouchOrderRows() });
}

/** 관리: 고객센터 이메일로 신청받은 환불. 안 쓴 만큼, full이면 전액(미성년자 결제 취소 등) */
export async function POST(request: Request) {
  const g = await adminGuard(request);
  if (g) return g;
  const body = (await request.json().catch(() => null)) as { orderId?: unknown; full?: unknown } | null;
  const orderId = typeof body?.orderId === "string" ? body.orderId : "";
  const order = /^p_[A-Za-z0-9_-]{10,60}$/.test(orderId) ? await getOrder(orderId) : null;
  if (!order?.pouch) return json({ ok: false, reason: "not_found" }, 404);
  // 답이 끊긴 질문은 쓴 것으로 치지 않는다
  await settleAsk(order.pouch.userId);
  const r = await refundPouchOrder(orderId, "CUSTOMER_REQUEST", { full: body?.full === true });
  return json(r, r.ok ? 200 : 409);
}
