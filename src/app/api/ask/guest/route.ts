import { isDiscipleId } from "@/config/disciples";
import { isCrisis } from "@/lib/chat/topics";
import { guestView, startGuestAsk, type GuestView } from "@/lib/disciple/guest";
import { guestOf, setGuestCookie } from "@/lib/disciple/guest-cookie";
import { ASK_CRISIS } from "@/lib/disciple/lines";
import { isBlank, questionOf } from "@/lib/disciple/question";
import { streamText } from "@/lib/disciple/stream";
import { json, readPost, refuse } from "@/lib/member/api";
import { parseMemberBirth } from "@/lib/member/members";
import { deviceIdOf, setDeviceCookie } from "@/lib/member/session";
import { clientIp } from "@/lib/rate-limit";

/** 앞부분을 보낸 뒤에도 답을 끝까지 받아 맡아 둘 시간(AI를 두 번까지, 한 번에 50초) */
export const maxDuration = 120;

/** mine: 이 브라우저에서 나눈 대화인가 */
export type GuestInfo = { view: GuestView | null; mine: boolean };

/** 가입하지 않은 손님이 이 제자와 나눈 대화와 남은 질문. 어느 대화인지는 쿠키의 번호로만 안다 */
export async function GET(request: Request) {
  const who = new URL(request.url).searchParams.get("who");
  if (!isDiscipleId(who)) return refuse("invalid", 400);
  const held = guestOf(request);
  return json({ view: held ? await guestView(held.id, who) : null, mine: held?.mine ?? false } satisfies GuestInfo);
}

/**
 * 가입하지 않고 묻기. 첫 답은 끝까지 흘려보내고(text/plain), 그다음부터는 앞 말풍선 2개까지 보낸 뒤 표시(ASK_MORE_MARK)를 붙인다.
 * 앞부분도 들려줄 수 없으면 {ok:false, reason:"pay"}(질문은 맡아 둔다). 상담 전화를 안내할 때는 /api/ask와 같다.
 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 });
  if ("res" in r) return r.res;
  const { who } = r.body;
  const question = questionOf(r.body.question);
  if (!isDiscipleId(who) || !question) return refuse("invalid", 400);
  if (isCrisis(question)) return json({ ok: true, kind: "crisis", text: ASK_CRISIS });
  const held = guestOf(request);
  const view = held && (await guestView(held.id, who));
  if (isBlank(question, Boolean(view?.turns.length))) return refuse("blank", 400);
  const birth = parseMemberBirth(r.body.birth);
  if (!birth.ok) return refuse(birth.reason === "age" ? "age" : "birth", 400);

  const deviceId = deviceIdOf(request);
  const start = await startGuestAsk({ held: held?.id ?? null, who, question, birth: birth.birth, deviceId, ip: clientIp(request) });
  if (start.mode === "busy") return refuse("busy", 409);
  const res = start.mode === "pay" ? refuse("pay", 402) : streamText((push, close) => start.tell(push, close).catch((e) => console.error("ask guest not kept", who, e instanceof Error ? e.message.slice(0, 60) : "unknown")));
  setGuestCookie(res, start.id);
  setDeviceCookie(res, deviceId);
  return res;
}
