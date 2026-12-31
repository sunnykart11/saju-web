import { settleAsk } from "@/lib/disciple/ask";
import { json, readPost, refuse } from "@/lib/member/api";
import { readMember } from "@/lib/member/session";
import { refundPouchOrder } from "@/lib/pay/pouch-orders";

export const maxDuration = 60;

/** 손님이 직접 누르는 복주머니 환불: 자기 주문, 산 지 7일 안, 안 쓴 만큼. 상담소를 꺼 둔 동안에도 된다 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 }, { evenOff: true });
  if ("res" in r) return r.res;
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const orderId = typeof r.body.orderId === "string" ? r.body.orderId : "";
  if (!/^p_[A-Za-z0-9_-]{10,60}$/.test(orderId)) return refuse("invalid", 400);
  // 답이 끊긴 질문은 쓴 것으로 치지 않는다
  await settleAsk(member.userId);
  const done = await refundPouchOrder(orderId, "CUSTOMER_REQUEST", { userId: member.userId });
  if (done.ok) return json({ ok: true, amount: done.amount });
  return refuse(done.reason, done.reason === "not_found" ? 404 : done.reason === "busy" ? 409 : 400);
}
