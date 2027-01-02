/**
 * 로그인 상태. 손님 쿠키에는 무작위 토큰만, Redis에는 토큰의 SHA-256만 둔다(저장소가 새어도 로그인할 수 없다).
 * 회원이 탈퇴하면 회원 기록이 없어져 남은 로그인도 함께 풀린다.
 */
import type { NextResponse } from "next/server";
import { getRedis } from "../store";
import { cookieOf } from "./http";
import { getMember, type Member } from "./members";
import { randomToken, sha256 } from "./secret";

export const SESSION_COOKIE = "saju_sid";
export const DEVICE_COOKIE = "saju_did";
const SESSION_TTL = 90 * 24 * 60 * 60;
/** 브라우저가 허용하는 가장 긴 쿠키 기간 */
export const DEVICE_TTL = 400 * 24 * 60 * 60;

const sessionKey = (token: string) => `session:${sha256(token)}`;
export const cookie = (maxAge: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge });

export async function createSession(userId: string): Promise<string> {
  const token = randomToken();
  await getRedis().set(sessionKey(token), { userId }, { ex: SESSION_TTL });
  return token;
}

/** 지금 로그인한 회원. 쿠키가 없거나 끝났거나 탈퇴했으면 null */
export async function readMember(request: Request): Promise<Member | null> {
  const token = cookieOf(request, SESSION_COOKIE);
  if (!token) return null;
  const s = await getRedis().get<{ userId?: string }>(sessionKey(token));
  return s?.userId ? getMember(s.userId) : null;
}

export async function endSession(request: Request, res: NextResponse): Promise<void> {
  const token = cookieOf(request, SESSION_COOKIE);
  if (token) await getRedis().del(sessionKey(token));
  res.cookies.set(SESSION_COOKIE, "", cookie(0));
}

/** 이 폰의 번호(무료 첫 답을 한 번만 들려주는 데 쓴다). 없으면 새로 만든다 */
export function deviceIdOf(request: Request): string {
  const id = cookieOf(request, DEVICE_COOKIE);
  return id && /^[A-Za-z0-9_-]{16,40}$/.test(id) ? id : randomToken(16);
}

export const setDeviceCookie = (res: NextResponse, deviceId: string): void => void res.cookies.set(DEVICE_COOKIE, deviceId, cookie(DEVICE_TTL));
export function setLoginCookies(res: NextResponse, token: string, deviceId: string): void {
  res.cookies.set(SESSION_COOKIE, token, cookie(SESSION_TTL));
  setDeviceCookie(res, deviceId);
}
