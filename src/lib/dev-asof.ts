/**
 * 개발용 결제 시각(asOf) 입력. 운영 빌드(NODE_ENV=production)에서는 입력칸도 없고, 서버도 클라이언트가 보낸 asOf를 받지 않는다.
 */
import { devNowOverride } from "./now";

export function isDevAsOfAllowed(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV !== "production";
}

/** datetime-local 값("2027-03-15T12:00", 한국 시각)을 ISO 문자열(+09:00)로. 잘못된 값이면 null */
export function devAsOfLocalToIso(local: string | undefined | null): string | null {
  const v = (local ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(v);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/**
 * 서버가 쓰는 결제 시각. 개발: DEV_NOW → 클라이언트 값 → 현재. 운영: 항상 서버 현재 시각(클라이언트 값 무시).
 */
export function resolveAsOf(clientAsOf: unknown, env: Record<string, string | undefined> = process.env, now: Date = new Date()): string {
  const devNow = devNowOverride(env);
  if (devNow) return devNow.toISOString();
  if (isDevAsOfAllowed(env) && typeof clientAsOf === "string" && !Number.isNaN(Date.parse(clientAsOf))) return clientAsOf;
  return now.toISOString();
}
