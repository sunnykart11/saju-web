import { isDiscipleId } from "@/config/disciples";
import { recentTalk } from "@/lib/disciple/talk";
import { withLock } from "@/lib/lock";
import { json, readPost, refuse } from "@/lib/member/api";
import { getMember } from "@/lib/member/members";
import { memberLock } from "@/lib/member/pouch";
import { readMember } from "@/lib/member/session";
import { memberReviewed, parseLineReview, saveLineReview } from "@/lib/reviews";

/** 이 회원에게 후기를 청해도 되는가(아직 남기지 않은 회원) */
export async function GET(request: Request) {
  const member = await readMember(request);
  return json({ ask: member !== null && !(await memberReviewed(member.userId)) });
}

/** 제자와의 첫 상담을 마친 회원이 남기는 한 줄 후기. 실제로 그 제자의 답을 들은 회원만, 한 사람에 하나. 운영자가 확인한 뒤에만 첫 화면에 보인다 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "review", max: 10 });
  if ("res" in r) return r.res;
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const { who } = r.body;
  const input = parseLineReview(r.body);
  if (!isDiscipleId(who) || !input) return refuse("invalid", 400);
  if (!(await recentTalk(member.userId, who, 1)).length) return refuse("talk", 403);
  // 탈퇴하는 중이면 끝난 뒤에(탈퇴한 회원의 후기가 다시 남지 않게)
  const saved = await withLock(memberLock(member.userId), 20, async () => ((await getMember(member.userId)) ? saveLineReview(member.userId, who, input) : null));
  if (saved === null) return refuse("wait", 409);
  if (!saved) return refuse("done", 409);
  console.log("line review saved", who);
  return json({ ok: true });
}
