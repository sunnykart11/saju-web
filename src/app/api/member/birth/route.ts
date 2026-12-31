import { withLock } from "@/lib/lock";
import { json, readPost, refuse } from "@/lib/member/api";
import { getMember, parseMemberBirth, saveBirth } from "@/lib/member/members";
import { memberLock } from "@/lib/member/pouch";
import { readMember } from "@/lib/member/session";

/** 회원의 생일 정보를 저장한다(처음 넣기·고치기). 가입하기 전에는 받지 않는다: 그때 적은 생일은 손님 브라우저에만 있다 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 });
  if ("res" in r) return r.res;
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const birth = parseMemberBirth(r.body.birth);
  if (!birth.ok) return refuse(birth.reason, 400);
  // 답하는 중이거나 탈퇴하는 중이면 끝난 뒤에(탈퇴한 회원의 생일이 다시 남지 않게)
  const saved = await withLock(memberLock(member.userId), 20, async () => {
    if (!(await getMember(member.userId))) return false;
    await saveBirth(member.userId, birth.birth);
    return true;
  });
  if (saved === null) return refuse("wait", 409);
  return saved ? json({ ok: true }) : refuse("login", 401);
}
