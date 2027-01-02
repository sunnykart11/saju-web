import { isDiscipleId } from "@/config/disciples";
import { startDelivery } from "@/lib/disciple/guest";
import { guestOf } from "@/lib/disciple/guest-cookie";
import { streamText } from "@/lib/disciple/stream";
import { json, readPost, refuse } from "@/lib/member/api";

/** 써 둔 답이 없으면 지금 쓸 시간(AI를 두 번까지, 한 번에 50초) */
export const maxDuration = 120;

/**
 * 결제한 질문의 답. 써 둔 답이면 JSON {ok:true, answer, next, at}, 지금 쓰면 /api/ask처럼 흘려보낸다(못 쓰면 바로 결제를 취소하고 끝에 표시를 붙인다).
 * busy: 아직 쓰는 중 · unpaid: 결제가 확인되지 않음 · refunded: 취소한 결제 · gone: 들려줄 것이 없다
 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 });
  if ("res" in r) return r.res;
  const { who, orderId } = r.body;
  if (!isDiscipleId(who)) return refuse("invalid", 400);
  const held = guestOf(request);
  if (!held) return refuse("gone", 404);
  const d = await startDelivery({ id: held.id, who, orderId: typeof orderId === "string" && /^q_[\w-]{1,62}$/.test(orderId) ? orderId : undefined });
  if (d.kind === "refuse") return refuse(d.reason, { busy: 409, unpaid: 402, refunded: 410, gone: 404 }[d.reason]);
  if (d.kind === "said") return json({ ok: true, answer: d.answer, next: d.next, at: d.at });
  return streamText((push) => d.run(push).catch((e) => console.error("ask guest not told", who, e instanceof Error ? e.message.slice(0, 60) : "unknown")));
}
