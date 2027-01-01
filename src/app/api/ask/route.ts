import { isDiscipleId } from "@/config/disciples";
import { isCrisis } from "@/lib/chat/topics";
import { startAsk } from "@/lib/disciple/ask";
import { ASK_CRISIS } from "@/lib/disciple/lines";
import { questionOf } from "@/lib/disciple/question";
import { streamText } from "@/lib/disciple/stream";
import { json, readPost, refuse } from "@/lib/member/api";
import { parseMemberBirth } from "@/lib/member/members";
import { readMember } from "@/lib/member/session";

/** AI를 두 번까지 부르고(한 번에 50초) 저장까지 마칠 시간 */
export const maxDuration = 120;

/**
 * 제자에게 묻기(복주머니 1개). 답은 글 그대로 흘려보내고(text/plain, 한 줄이 말풍선 하나), 남은 복주머니 수는 X-Pouch-Left, 물은 시각은 X-Ask-At으로 알린다.
 * 답이 없는 경우는 JSON: {ok:false, reason} · 상담 전화를 안내할 때는 {ok:true, kind:"crisis", text}(가입·복주머니를 따지지 않는다).
 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 });
  if ("res" in r) return r.res;
  const { who } = r.body;
  const question = questionOf(r.body.question);
  if (!isDiscipleId(who) || !question) return refuse("invalid", 400);
  if (isCrisis(question)) return json({ ok: true, kind: "crisis", text: ASK_CRISIS });
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const typed = r.body.birth ? parseMemberBirth(r.body.birth) : null;
  if (typed && !typed.ok) return refuse(typed.reason === "age" ? "age" : "birth", 400);

  const start = await startAsk({ userId: member.userId, who, question, birth: typed?.birth });
  if (!start.ok) return refuse(start.reason, { busy: 409, login: 401, birth: 400, blank: 400, tired: 429, pouch: 402 }[start.reason]);
  return streamText((push) => start.answer(push).catch((e) => console.error("ask not settled", who, e instanceof Error ? e.message.slice(0, 60) : "unknown")), {
    "X-Pouch-Left": String(start.left),
    "X-Ask-At": start.at,
  });
}
