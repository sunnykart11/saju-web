import { isDiscipleId } from "@/config/disciples";
import { attachOrder } from "@/lib/disciple/guest";
import { guestOf } from "@/lib/disciple/guest-cookie";
import { json, readPost, refuse } from "@/lib/member/api";
import { createAskOrder } from "@/lib/pay/orders";

/**
 * 맡아 둔 질문 하나를 바로 사는 주문(복주머니가 아니다). 값은 서버가 정한다. 응답은 결제창(PaySheet)이 쓰는 모양.
 * gone: 맡아 둔 질문이 없다(두 시간이 지났다) · paid: 이미 결제했다(답을 들으면 된다). 같은 IP 분당 10회(리포트·복주머니 주문과 함께 센다)
 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "order", max: 10 });
  if ("res" in r) return r.res;
  const { who } = r.body;
  if (!isDiscipleId(who)) return refuse("invalid", 400);
  const held = guestOf(request);
  if (!held) return refuse("gone", 404);
  const clientKey = process.env.TOSS_CLIENT_KEY;
  if (!clientKey) return refuse("payment_not_configured", 503);
  const { order, orderName } = await createAskOrder({ guest: held.id, who });
  const attached = await attachOrder(held.id, who, order.orderId);
  if (attached !== "ok") return refuse(attached, attached === "paid" ? 409 : 404);
  console.log("ask order created", order.orderId);
  return json({ ok: true, orderId: order.orderId, amount: order.amount, orderName, clientKey });
}
