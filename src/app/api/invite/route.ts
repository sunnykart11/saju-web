import { NextResponse } from "next/server";
import { inviteState } from "@/lib/invite";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";

/** 초대 코드가 아직 쓸 수 있는지(결제 전 화면이 '초대받아 무료로 받기' 버튼을 보일지). 남은 횟수는 알려 주지 않는다 */
export async function GET(request: Request) {
  if (!(await allowPerMinute("invite", clientIp(request), 20))) return NextResponse.json({ ok: false }, { status: 429 });
  const code = new URL(request.url).searchParams.get("code") ?? "";
  const s = await inviteState(code);
  return NextResponse.json({ ok: s.ok, ...(s.ok ? {} : { reason: s.reason }) }, { headers: { "Cache-Control": "no-store" } });
}
