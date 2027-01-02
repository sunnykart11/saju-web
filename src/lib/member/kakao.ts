/**
 * 카카오 로그인(REST, 새 라이브러리 없음). 동의항목 없이 회원번호만 받는다. 이름·이메일·전화번호는 요청하지 않는다.
 * 토큰은 회원번호를 읽는 데만 쓰고 저장하지 않는다. 키는 환경변수에서만 읽고 로그에는 카카오 오류 코드만 남긴다.
 */
const TIMEOUT_MS = 8000;
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
const FORM = { "content-type": "application/x-www-form-urlencoded;charset=utf-8" };

export const KAKAO_CALLBACK = "/api/auth/kakao/callback";
/** 카카오로 보낸 브라우저가 돌아온 브라우저와 같은지 확인하는 값 */
export const KAKAO_COOKIE = "saju_kakao";

/** 카카오 버튼을 보일 준비가 됐는가. 새 앱은 시크릿이 켜져 있어 없으면 로그인이 되지 않고, 탈퇴할 때 연결을 끊으려면(카카오 규칙) 어드민 키도 있어야 한다 */
export function kakaoConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return [env.KAKAO_REST_API_KEY, env.KAKAO_CLIENT_SECRET, env.KAKAO_ADMIN_KEY].every((v) => v?.trim());
}

export function kakaoAuthorizeUrl(redirectUri: string, state: string): string {
  return `https://kauth.kakao.com/oauth/authorize?${form({ response_type: "code", client_id: process.env.KAKAO_REST_API_KEY!.trim(), redirect_uri: redirectUri, state })}`;
}

/** 받은 코드 → 토큰 → 회원번호 */
export async function kakaoMemberNumber(args: { code: string; redirectUri: string }, fetchImpl: typeof fetch = fetch): Promise<string> {
  const secret = process.env.KAKAO_CLIENT_SECRET?.trim();
  const res = await fetchImpl("https://kauth.kakao.com/oauth/token", {
    method: "POST",
    headers: FORM,
    body: form({ grant_type: "authorization_code", client_id: process.env.KAKAO_REST_API_KEY!.trim(), redirect_uri: args.redirectUri, code: args.code, ...(secret ? { client_secret: secret } : {}) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const token = (await res.json().catch(() => ({}))) as { access_token?: string; error_code?: string };
  if (!res.ok || !token.access_token) throw new Error(`kakao token ${res.status} ${token.error_code ?? ""}`.trim());
  const me = await fetchImpl("https://kapi.kakao.com/v2/user/me", { headers: { authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const user = (await me.json().catch(() => ({}))) as { id?: number };
  if (!me.ok || !Number.isSafeInteger(user.id)) throw new Error(`kakao user ${me.status}`);
  return String(user.id);
}

/** 탈퇴할 때 카카오 쪽 연결도 끊는다. 못 끊어도 회원 정보는 지우고, 화면이 직접 끊는 방법을 알려 준다 */
export async function kakaoUnlink(memberNumber: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const admin = process.env.KAKAO_ADMIN_KEY?.trim();
  if (!admin) return false;
  try {
    const res = await fetchImpl("https://kapi.kakao.com/v1/user/unlink", {
      method: "POST",
      headers: { ...FORM, authorization: `KakaoAK ${admin}` },
      body: form({ target_id_type: "user_id", target_id: memberNumber }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error("kakao unlink failed", res.status);
    return res.ok;
  } catch {
    console.error("kakao unlink failed", "network");
    return false;
  }
}

/** 테스트에서 카카오 호출을 바꿔 끼운다 */
export const kakaoDeps = { memberNumber: kakaoMemberNumber, unlink: kakaoUnlink };

/** 카카오에 다녀오는 동안 함께 보내는 값: 확인용 무작위 값·돌아갈 화면·맡겨 둔 질문·가입하지 않고 나눈 대화 번호 */
export type KakaoState = { nonce: string; back: string; draft: string; guest: string };
export const packState = (s: KakaoState): string => Buffer.from(JSON.stringify([s.nonce, s.back, s.draft, s.guest])).toString("base64url");
export function readState(raw: string | null): KakaoState | null {
  try {
    const [nonce, back, draft, guest] = JSON.parse(Buffer.from(raw ?? "", "base64url").toString("utf8")) as unknown[];
    return typeof nonce === "string" && nonce && typeof back === "string" && typeof draft === "string" ? { nonce, back, draft, guest: typeof guest === "string" ? guest : "" } : null;
  } catch {
    return null;
  }
}
