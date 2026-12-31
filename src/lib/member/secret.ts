/**
 * 회원 정보의 암호·확인값. 열쇠는 PAYLOAD_ENCRYPTION_KEY 하나를 쓴다(바꾸면 기존 회원을 찾거나 풀 수 없다).
 *  - hmac: 카카오 회원번호·이메일·인증번호를 원문 없이 찾고 견주는 값
 *  - seal/open: 생일 정보·연락처·대화를 암호화해 저장
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { decryptPayload, encryptPayload } from "../crypto";

function secret(): string {
  const key = process.env.PAYLOAD_ENCRYPTION_KEY;
  if (!key) throw new Error("PAYLOAD_ENCRYPTION_KEY missing");
  return key;
}

/** label은 쓰임마다 다르게(같은 값이라도 쓰임이 다르면 다른 확인값이 나온다) */
export const hmac = (label: string, value: string): string => createHmac("sha256", secret()).update(`${label}\n${value}`).digest("base64url");
export const sha256 = (value: string): string => createHash("sha256").update(value).digest("base64url");
export const randomToken = (bytes = 32): string => randomBytes(bytes).toString("base64url");

export function sameSecret(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

export const seal = (value: unknown): string => encryptPayload(JSON.stringify(value), secret());
export function open<T>(sealed: string | null | undefined): T | null {
  if (typeof sealed !== "string" || !sealed) return null;
  try {
    return JSON.parse(decryptPayload(sealed, secret())) as T;
  } catch {
    return null;
  }
}
