import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const ALGO = "aes-256-gcm";
const IV_LEN = 12;

/** 열쇠 만들기(scrypt)는 한 번에 수십 ms라, 같은 비밀값은 한 번만 계산해 둔다(대화 기록을 읽을 때 여러 번 푼다) */
const keys = new Map<string, Buffer>();
function keyBytes(secret: string): Buffer {
  let key = keys.get(secret);
  if (!key) {
    key = scryptSync(secret, "saju-web-payload", 32);
    keys.set(secret, key);
  }
  return key;
}

export function encryptPayload(plain: string, secret: string): string {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, keyBytes(secret), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString("base64url");
}

export function decryptPayload(token: string, secret: string): string {
  const raw = Buffer.from(token, "base64url");
  const iv = raw.subarray(0, IV_LEN);
  const tag = raw.subarray(IV_LEN, IV_LEN + 16);
  const data = raw.subarray(IV_LEN + 16);
  const decipher = createDecipheriv(ALGO, keyBytes(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
