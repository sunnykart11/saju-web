import { NextResponse } from "next/server";
import { carryGuestCookie, guestOf, isGuestId } from "@/lib/disciple/guest-cookie";
import { carriedDraft, DRAFT_COOKIE, DRAFT_TTL, isDraftId } from "@/lib/member/draft";
import { cookieOf, safeBack, siteOrigin } from "@/lib/member/http";
import { KAKAO_CALLBACK, KAKAO_COOKIE, kakaoDeps, readState } from "@/lib/member/kakao";
import { finishLogin } from "@/lib/member/login";
import { sameSecret } from "@/lib/member/secret";
import { cookie } from "@/lib/member/session";
import { allowPerMinute, clientIp } from "@/lib/rate-limit";

/**
 * 카카오에서 돌아오는 곳. 결과는 ?login= 으로 알린다: new(가입) · ok(로그인) · none(꺼 둔 동안 새로 온 사람) · cancel · fail · again.
 * 카카오톡 앱을 거치면 떠난 브라우저와 다른 브라우저로 돌아올 수 있다. 그때는 받은 코드를 쓰지 않고(남의 로그인에 묶일 수 있다)
 * 맡겨 둔 질문과 가입하지 않고 나눈 대화만 이어받아 "여기서 이어서 하기"를 보여 준다(again). 이 주소는 누구나 만들 수 있으므로 이어받은 질문에는 표시를 붙인다.
 */
export async function GET(request: Request) {
  const origin = siteOrigin(request);
  const query = new URL(request.url).searchParams;
  const state = readState(query.get("state"));
  const go = (login: "new" | "ok" | "none" | "cancel" | "fail" | "again") => {
    const res = NextResponse.redirect(new URL(`${safeBack(state?.back)}?login=${login}`, origin));
    res.headers.set("Cache-Control", "no-store");
    res.cookies.set(KAKAO_COOKIE, "", cookie(0));
    if (login === "again" && isDraftId(state?.draft)) res.cookies.set(DRAFT_COOKIE, carriedDraft(state.draft), cookie(DRAFT_TTL));
    // 가입하지 않고 나눈 대화도 이어받는다(가입을 마치면 회원의 대화로 옮긴다). 이 브라우저에서 나눈 대화가 있으면 그것을 둔다
    if (login === "again" && isGuestId(state?.guest) && !guestOf(request)) carryGuestCookie(res, state.guest);
    return res;
  };
  if (query.get("error")) return go(query.get("error") === "access_denied" ? "cancel" : "fail");
  const nonce = cookieOf(request, KAKAO_COOKIE);
  if (!state || !nonce || !sameSecret(nonce, state.nonce)) return go("again");
  const code = query.get("code");
  if (!code || !(await allowPerMinute("login", clientIp(request), 20))) return go("fail");
  try {
    const number = await kakaoDeps.memberNumber({ code, redirectUri: `${origin}${KAKAO_CALLBACK}` });
    const done = await finishLogin({ via: "kakao", identity: number, contact: number, request });
    if (!done) return go("none");
    const res = go(done.created ? "new" : "ok");
    done.setCookies(res);
    return res;
  } catch (e) {
    console.error("kakao login failed", e instanceof Error ? e.message.slice(0, 60) : "unknown");
    return go("fail");
  }
}
