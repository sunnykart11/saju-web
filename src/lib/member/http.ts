/** 회원 API 공용: 쿠키 읽기, 같은 사이트에서 온 요청인지, 사이트 주소, 서울 날짜 */

export function cookieOf(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

const hostOf = (request: Request): string => (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host).split(",")[0].trim();

/** 다른 사이트가 손님의 로그인 쿠키로 우리 API를 부르지 못하게(쿠키를 쓰는 POST에서 확인). Origin이 없으면 SameSite=Lax 쿠키에 맡긴다 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === hostOf(request);
  } catch {
    return false;
  }
}

/** 손님이 보고 있는 사이트 주소(https://www.hyeanassi.kr). 카카오에 등록한 주소와 한 글자도 다르면 안 된다 */
export function siteOrigin(request: Request): string {
  const proto = (request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "")).split(",")[0].trim();
  return `${proto}://${hostOf(request)}`;
}

/** 로그인·결제 뒤 돌아갈 곳: 정해 둔 우리 화면만(다른 사이트로 보내지 못하게). 아니면 fallback */
export function safeBack(raw: unknown, fallback = "/me"): string {
  return typeof raw === "string" && /^\/(ask\/(hong|daon|baek)|pouch|me)?$/.test(raw) ? raw : fallback;
}

export const seoulDay = (at: Date): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
