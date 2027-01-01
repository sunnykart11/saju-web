import { isDiscipleId } from "@/config/disciples";
import { isCrisis } from "@/lib/chat/topics";
import { ASK_CRISIS } from "@/lib/disciple/lines";
import { startPreview } from "@/lib/disciple/preview";
import { isBlank, questionOf } from "@/lib/disciple/question";
import { streamText } from "@/lib/disciple/stream";
import { json, readPost, refuse } from "@/lib/member/api";
import { DRAFT_COOKIE, DRAFT_TTL } from "@/lib/member/draft";
import { parseMemberBirth } from "@/lib/member/members";
import { cookie, deviceIdOf } from "@/lib/member/session";
import { clientIp } from "@/lib/rate-limit";

/** 앞부분을 보낸 뒤에도 답을 끝까지 받아 맡아 둘 시간(AI를 두 번까지, 한 번에 50초) */
export const maxDuration = 120;

/**
 * 가입 전 미리 듣기: 답의 앞 말풍선 3개만 흘려보내고(text/plain) 끝에 표시(ASK_MORE_MARK)를 붙인다. 나머지를 찾는 번호는 쿠키로 준다.
 * 지금은 가입부터 받아야 하면 {ok:false, reason:"join"}. 상담 전화를 안내할 때는 /api/ask와 같다.
 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 });
  if ("res" in r) return r.res;
  const { who } = r.body;
  const question = questionOf(r.body.question);
  if (!isDiscipleId(who) || !question) return refuse("invalid", 400);
  if (isCrisis(question)) return json({ ok: true, kind: "crisis", text: ASK_CRISIS });
  if (isBlank(question, false)) return refuse("blank", 400);
  const birth = parseMemberBirth(r.body.birth);
  if (!birth.ok) return refuse(birth.reason === "age" ? "age" : "birth", 400);

  const start = await startPreview({ who, question, birth: birth.birth, deviceId: deviceIdOf(request), ip: clientIp(request) });
  if (!start) return refuse("join", 403);
  const res = streamText((push, close) => start.tell(push, close).catch((e) => console.error("ask preview not kept", who, e instanceof Error ? e.message.slice(0, 60) : "unknown")));
  res.cookies.set(DRAFT_COOKIE, start.id, cookie(DRAFT_TTL));
  return res;
}
