/** 가입하지 않은 손님의 대화 번호 쿠키(disciple/guest.ts). 브라우저를 닫으면 사라지게 기간을 두지 않는다 */
import type { NextResponse } from "next/server";
import { cookieOf } from "../member/http";

export const GUEST_COOKIE = "saju_guest";
export const isGuestId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{22}$/.test(v);

/** 다른 브라우저에서 이어받은 번호에 붙이는 표시(member/draft.ts와 같다). 주소에 실려 온 것이라 남의 대화일 수도 있다 */
const CARRIED = "c.";

/** 이 브라우저가 들고 있는 대화. mine: 이 브라우저에서 나눈 대화인가 */
export function guestOf(request: Request): { id: string; mine: boolean } | null {
  const v = cookieOf(request, GUEST_COOKIE) ?? "";
  const mine = !v.startsWith(CARRIED);
  const id = mine ? v : v.slice(CARRIED.length);
  return isGuestId(id) ? { id, mine } : null;
}

const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
export const setGuestCookie = (res: NextResponse, id: string): void => void res.cookies.set(GUEST_COOKIE, id, options);
export const carryGuestCookie = (res: NextResponse, id: string): void => void res.cookies.set(GUEST_COOKIE, CARRIED + id, options);
