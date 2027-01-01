import { json, readPost, refuse } from "@/lib/member/api";
import { packFor } from "@/lib/member/deal";
import { safeBack } from "@/lib/member/http";
import { readMember } from "@/lib/member/session";
import { createPouchOrder } from "@/lib/pay/orders";

/**
 * 복주머니 주문 만들기(로그인 필요). 금액은 서버의 가격표와 그 회원의 24시간 할인이 정한다. shown: 화면에 보이던 값.
 * 할인이 막 끝나 보이던 것보다 비싸졌으면 주문을 만들지 않고 알린다. 응답은 결제창(PaySheet)이 쓰는 모양. 같은 IP 분당 10회(리포트 주문과 함께 센다)
 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "order", max: 10 });
  if ("res" in r) return r.res;
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const pack = packFor(member, r.body.pack);
  if (!pack) return refuse("invalid", 400);
  if (typeof r.body.shown === "number" && r.body.shown < pack.price) return refuse("price", 409);
  const clientKey = process.env.TOSS_CLIENT_KEY;
  if (!clientKey) return refuse("payment_not_configured", 503);
  const { order, orderName } = await createPouchOrder({ userId: member.userId, pack, back: safeBack(r.body.back, "/pouch") });
  console.log("pouch order created", order.orderId);
  return json({ ok: true, orderId: order.orderId, amount: order.amount, orderName, clientKey });
}
