import { NextResponse } from "next/server";
import { discipleMode } from "@/config/disciples";
import { DRAFT_COOKIE, isDraftId } from "@/lib/member/draft";
import { cookieOf, safeBack, siteOrigin } from "@/lib/member/http";
import { KAKAO_CALLBACK, KAKAO_COOKIE, kakaoAuthorizeUrl, kakaoConfigured, packState } from "@/lib/member/kakao";
import { randomToken } from "@/lib/member/secret";
import { cookie } from "@/lib/member/session";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";

/** 카카오 로그인 화면으로 보낸다. 돌아올 화면과 맡겨 둔 질문 번호는 state에 넣어 함께 보낸다(다른 브라우저로 돌아와도 이어 가게) */
export async function GET(request: Request) {
  const origin = siteOrigin(request);
  const back = safeBack(new URL(request.url).searchParams.get("back"));
  if (discipleMode() === "off" || !kakaoConfigured() || !(await allowPerMinute("login", clientIp(request), 20))) {
    return NextResponse.redirect(new URL(`${back}?login=fail`, origin));
  }
  const nonce = randomToken(16);
  const draft = cookieOf(request, DRAFT_COOKIE);
  const res = NextResponse.redirect(kakaoAuthorizeUrl(`${origin}${KAKAO_CALLBACK}`, packState({ nonce, back, draft: isDraftId(draft) ? draft : "" })));
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set(KAKAO_COOKIE, nonce, cookie(10 * 60));
  return res;
}
