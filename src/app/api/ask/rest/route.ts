import { isDiscipleId } from "@/config/disciples";
import { tellRest } from "@/lib/disciple/guest";
import { guestOf } from "@/lib/disciple/guest-cookie";
import { json, readPost, refuse } from "@/lib/member/api";
import { readMember } from "@/lib/member/session";

/** 아직 쓰는 중인 답을 기다릴 시간 */
export const maxDuration = 120;

/** 가입하기 전에 앞부분만 들은 답을 마저 듣는다(복주머니 1개. 이미 결제한 질문이면 쓰지 않는다). 어느 답인지는 쿠키의 번호로만 안다. 번호는 지우지 않는다: 받다가 끊겨 다시 불러도 같은 답을 준다 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "ask", max: 10 });
  if ("res" in r) return r.res;
  const { who } = r.body;
  if (!isDiscipleId(who)) return refuse("invalid", 400);
  const member = await readMember(request);
  if (!member) return refuse("login", 401);
  const held = guestOf(request);
  if (!held) return refuse("gone", 404);
  const rest = await tellRest({ userId: member.userId, who, ...held });
  return rest.ok ? json(rest) : refuse(rest.reason, { gone: 404, login: 401, busy: 409, pouch: 402 }[rest.reason]);
}
