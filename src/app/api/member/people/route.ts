import { withLock } from "@/lib/lock";
import { json, readPost, refuse } from "@/lib/member/api";
import { changePeople, parsePerson } from "@/lib/member/members";
import { memberLock } from "@/lib/member/pouch";
import { readMember } from "@/lib/member/session";
import { MAX_PEOPLE } from "@/lib/people";

/**
 * 사주 목록(혜안아씨 전체 사주를 보려고 등록한 사람들): add는 이 기기에 적어 둔 사람을 회원 정보로 옮길 때, remove는 지울 때.
 * 받을 수 없는 사람(만 14세 미만·없는 날짜)은 빼고 넣는다. 제자 상담소를 꺼 둔 동안에도 된다
 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 }, { evenOff: true });
  if ("res" in r) return r.res;
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const { add, remove } = r.body;
  const people = (Array.isArray(add) ? add.slice(0, MAX_PEOPLE) : []).flatMap((p) => parsePerson(p) ?? []);
  // 탈퇴하는 중이면 끝난 뒤에(탈퇴한 회원의 정보가 다시 남지 않게)
  const list = await withLock(memberLock(member.userId), 20, async () => (await changePeople(member.userId, people, typeof remove === "string" ? remove : undefined)) ?? false);
  if (list === null) return refuse("wait", 409);
  return list ? json({ ok: true, people: list }) : refuse("login", 401);
}
