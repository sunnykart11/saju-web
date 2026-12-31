import { json, refuse } from "@/lib/member/api";
import { sameOrigin } from "@/lib/member/http";
import { endSession } from "@/lib/member/session";

/** 로그아웃. 제자 상담소를 꺼 둔 동안에도 된다 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return refuse("origin", 403);
  const res = json({ ok: true });
  await endSession(request, res);
  return res;
}
