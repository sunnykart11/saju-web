import { getPouchPack } from "@/config/pouch";
import { json, readPost, refuse } from "@/lib/member/api";
import { safeBack } from "@/lib/member/http";
import { readMember } from "@/lib/member/session";
import { createPouchOrder } from "@/lib/pay/orders";

/** 복주머니 주문 만들기(로그인 필요). 금액은 서버의 가격표가 정한다. 응답은 결제창(PaySheet)이 쓰는 모양. 같은 IP 분당 10회(리포트 주문과 함께 센다) */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "order", max: 10 });
  if ("res" in r) return r.res;
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const pack = getPouchPack(r.body.pack);
  if (!pack) return refuse("invalid", 400);
  const clientKey = process.env.TOSS_CLIENT_KEY;
  if (!clientKey) return refuse("payment_not_configured", 503);
  const { order, orderName } = await createPouchOrder({ userId: member.userId, pack, back: safeBack(r.body.back, "/pouch") });
  console.log("pouch order created", order.orderId);
  return json({ ok: true, orderId: order.orderId, amount: order.amount, orderName, clientKey });
}
