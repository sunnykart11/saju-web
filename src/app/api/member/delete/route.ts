import { json, refuse } from "@/lib/member/api";
import { sameOrigin } from "@/lib/member/http";
import { kakaoDeps } from "@/lib/member/kakao";
import { deleteMember } from "@/lib/member/members";
import { open } from "@/lib/member/secret";
import { endSession, readMember } from "@/lib/member/session";

/** 탈퇴: 카카오 연결을 끊고 회원 정보·복주머니·대화를 바로 지운다. 제자 상담소를 꺼 둔 동안에도 된다 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return refuse("origin", 403);
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const number = member.via === "kakao" ? open<string>(member.contact) : null;
  const unlinked = number ? await kakaoDeps.unlink(number) : true;
  await deleteMember(member);
  console.log("member left", member.via);
  // unlinked가 false면 화면이 카카오에서 직접 끊는 방법을 알려 준다
  const res = json({ ok: true, unlinked });
  await endSession(request, res);
  return res;
}
