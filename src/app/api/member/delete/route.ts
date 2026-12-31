import { takeLock } from "@/lib/lock";
import { json, refuse } from "@/lib/member/api";
import { sameOrigin } from "@/lib/member/http";
import { kakaoDeps } from "@/lib/member/kakao";
import { deleteMember } from "@/lib/member/members";
import { memberLock } from "@/lib/member/pouch";
import { open } from "@/lib/member/secret";
import { endSession, readMember } from "@/lib/member/session";

/** 탈퇴: 카카오 연결을 끊고 회원 정보·복주머니·대화를 바로 지운다. 제자 상담소를 꺼 둔 동안에도 된다 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return refuse("origin", 403);
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  // 답을 받거나 환불하는 중이면 끝난 뒤에 지운다(지운 다음에 대화나 복주머니가 다시 저장되지 않게)
  const release = await takeLock(memberLock(member.userId), 60);
  if (!release) return refuse("busy", 409);
  const number = member.via === "kakao" ? open<string>(member.contact) : null;
  const unlinked = number ? await kakaoDeps.unlink(number) : true;
  await deleteMember(member);
  await release();
  console.log("member left", member.via);
  // unlinked가 false면 화면이 카카오에서 직접 끊는 방법을 알려 준다
  const res = json({ ok: true, unlinked });
  await endSession(request, res);
  return res;
}
