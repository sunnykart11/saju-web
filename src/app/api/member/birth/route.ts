import { withLock } from "@/lib/lock";
import { json, readPost, refuse } from "@/lib/member/api";
import { changeBirth, fixPersonBirth, getMember, parseMemberBirth } from "@/lib/member/members";
import { memberLock } from "@/lib/member/pouch";
import { readMember } from "@/lib/member/session";

/**
 * 제자들이 보는 생일을 저장한다(처음 넣기·고치기). person을 주면 사주 목록에 있는 그 사람의 생일을 고친다.
 * 가입하기 전에는 받지 않는다: 그때 적은 생일은 손님 브라우저에만 있다
 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 });
  if ("res" in r) return r.res;
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const birth = parseMemberBirth(r.body.birth);
  if (!birth.ok) return refuse(birth.reason, 400);
  // 답하는 중이거나 탈퇴하는 중이면 끝난 뒤에(탈퇴한 회원의 생일이 다시 남지 않게)
  const { person } = r.body;
  const saved = await withLock(memberLock(member.userId), 20, async () => {
    const now = await getMember(member.userId);
    if (!now) return false;
    if (typeof person === "string") return (await fixPersonBirth(now, person, birth.birth)) || "gone";
    await changeBirth(now, birth.birth);
    return true;
  });
  if (saved === null) return refuse("wait", 409);
  if (saved === "gone") return refuse("gone", 404);
  return saved ? json({ ok: true }) : refuse("login", 401);
}
