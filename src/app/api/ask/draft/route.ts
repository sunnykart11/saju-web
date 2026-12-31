import { isDiscipleId } from "@/config/disciples";
import { json, readPost, refuse } from "@/lib/member/api";
import { DRAFT_COOKIE, DRAFT_TTL, saveDraft, takeDraft } from "@/lib/member/draft";
import { cookieOf } from "@/lib/member/http";
import { parseMemberBirth } from "@/lib/member/members";
import { cookie } from "@/lib/member/session";

/** 카카오로 넘어가기 직전: 고른 제자·생일·질문을 맡긴다. 번호는 쿠키로만 돌려준다 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 });
  if ("res" in r) return r.res;
  const question = typeof r.body.question === "string" ? r.body.question.trim().slice(0, 100) : "";
  if (!isDiscipleId(r.body.who) || !question) return refuse("invalid", 400);
  const birth = r.body.birth ? parseMemberBirth(r.body.birth) : null;
  if (birth && !birth.ok) return refuse(birth.reason, 400);
  const res = json({ ok: true });
  res.cookies.set(DRAFT_COOKIE, await saveDraft({ who: r.body.who, birth: birth?.birth ?? null, question }), cookie(DRAFT_TTL));
  return res;
}

/** 돌아온 뒤 한 번만 꺼낸다(꺼내면 지운다) */
export async function GET(request: Request) {
  const id = cookieOf(request, DRAFT_COOKIE);
  const res = json({ draft: id ? await takeDraft(id) : null });
  if (id) res.cookies.set(DRAFT_COOKIE, "", cookie(0));
  return res;
}
