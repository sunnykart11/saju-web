/**
 * 이메일 인증번호(6자리, 10분). 번호는 확인값(HMAC)만 저장하고 다섯 번 틀리면 버린다.
 * 리포트 메일과 같은 Resend 한도를 쓰므로 하루 상한을 둔다. 넘으면 그날은 새로 가입하는 메일을 보내지 않는다. 로그에 이메일·번호를 남기지 않는다.
 */
import { randomInt } from "node:crypto";
import { sendViaResend } from "../mail/send";
import { getRedis } from "../store";
import { seoulDay } from "./http";
import { isMember } from "./members";
import { hmac, sameSecret } from "./secret";

const CODE_TTL = 10 * 60;
const MAX_TRIES = 5;
/** 다시 보내기까지 */
export const RESEND_WAIT_SECONDS = 30;
const MAILS_PER_IP_PER_DAY = 20;
/** 하루 상한이 차도 이미 가입한 회원에게는 이만큼 더 보낸다(산 복주머니를 쓰거나 환불받으러 들어올 수 있게) */
const MEMBER_EXTRA = 20;
const TWO_DAYS = 2 * 24 * 60 * 60;

/** +이름표를 붙여도 같은 메일함인 곳. 지메일은 점도 무시한다 */
const PLUS_ALIAS = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "icloud.com", "me.com", "proton.me", "protonmail.com"]);

/** 같은 메일함이면 같은 회원이 되게 한 모양(가입·로그인 확인용. 메일은 손님이 적은 주소로 보낸다) */
export function emailIdentity(raw: string): string {
  const email = raw.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  let [id, domain] = [email.slice(0, at), email.slice(at + 1)];
  if (PLUS_ALIAS.has(domain)) id = id.split("+")[0];
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") id = id.replaceAll(".", "");
  return `${id}@${domain}`;
}

export function loginMailMax(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.LOGIN_MAIL_DAILY);
  return Number.isInteger(n) && n > 0 ? n : 70;
}
const mailCountKey = (now: Date) => `login:mail:${seoulDay(now)}`;
const codeKey = (identity: string) => `login:code:${hmac("login:email", identity)}`;
const codeHash = (key: string, code: string) => hmac("login:code", `${key}\n${code}`);

/** 이메일 칸을 보일 준비가 됐는가. 하루 상한이 찬 것은 보낼 때 알려 준다(회원은 그때도 들어올 수 있다) */
export const emailConfigured = (env: Record<string, string | undefined> = process.env): boolean => Boolean(env.RESEND_API_KEY && env.MAIL_FROM);

async function countUp(key: string): Promise<number> {
  const n = await getRedis().incr(key);
  if (n === 1) await getRedis().expire(key, TWO_DAYS);
  return n;
}

export type SendCodeResult = { ok: true } | { ok: false; reason: "wait" | "limit" | "mail" };

export async function sendLoginCode(args: { email: string; ip: string; now?: Date; fetchImpl?: typeof fetch }): Promise<SendCodeResult> {
  const { email, ip, now = new Date(), fetchImpl } = args;
  const redis = getRedis();
  const identity = emailIdentity(email);
  const key = codeKey(identity);
  const last = await redis.get<{ at: number }>(key);
  if (last && now.getTime() - last.at < RESEND_WAIT_SECONDS * 1000) return { ok: false, reason: "wait" };
  if ((await countUp(`rl:loginday:${ip}:${seoulDay(now).replace(/-/g, "")}`)) > MAILS_PER_IP_PER_DAY) return { ok: false, reason: "limit" };
  const max = loginMailMax() + ((await isMember("email", identity)) ? MEMBER_EXTRA : 0);
  if ((await countUp(mailCountKey(now))) > max) {
    // 보내지 않은 것은 세지 않는다(회원 몫까지 차 버리지 않게)
    await redis.decr(mailCountKey(now));
    return { ok: false, reason: "limit" };
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await redis.set(key, { h: codeHash(key, code), at: now.getTime() }, { ex: CODE_TTL });
  await redis.del(`${key}:try`);
  try {
    await sendViaResend({ to: email.trim(), ...codeMail(code), attachments: [], idempotencyKey: `login-${key.slice(-16)}-${now.getTime()}` }, fetchImpl);
    return { ok: true };
  } catch (e) {
    console.error("login mail failed", e instanceof Error ? e.message.slice(0, 60) : "unknown");
    await redis.del(key);
    await redis.decr(mailCountKey(now));
    return { ok: false, reason: "mail" };
  }
}

export type CheckCodeResult = "ok" | "wrong" | "expired";

/** 번호 확인. 맞으면 바로 버려 두 번 쓰지 못하게 하고, 다섯 번 틀리면 새 번호를 받게 한다 */
export async function checkLoginCode(email: string, code: string): Promise<CheckCodeResult> {
  const redis = getRedis();
  const key = codeKey(emailIdentity(email));
  const saved = await redis.get<{ h: string }>(key);
  if (!saved) return "expired";
  const tries = await redis.incr(`${key}:try`);
  if (tries === 1) await redis.expire(`${key}:try`, CODE_TTL);
  if (tries > MAX_TRIES) {
    await redis.del(key);
    return "expired";
  }
  if (!sameSecret(saved.h, codeHash(key, code))) return "wrong";
  await redis.del(key, `${key}:try`);
  return "ok";
}

function codeMail(code: string): { subject: string; html: string; text: string } {
  const text = `혜안아씨 인증번호는 ${code} 이에요.\n10분 안에 화면에 넣어 주세요.\n\n요청한 적이 없으면 이 메일은 지워도 돼요. 번호를 다른 사람에게 알려 주지 마세요.`;
  return {
    subject: `[혜안아씨] 인증번호 ${code}`,
    text,
    html: [
      '<div style="margin:0;padding:24px 12px;background:#f3ede0">',
      '<div style="max-width:420px;margin:0 auto;padding:28px 24px;background:#ffffff;border-radius:16px;font-family:-apple-system,\'Apple SD Gothic Neo\',\'Malgun Gothic\',sans-serif;color:#2b1e3f;text-align:center">',
      '<p style="margin:0;font-size:15px">혜안아씨 인증번호</p>',
      `<p style="margin:14px 0;font-size:34px;font-weight:700;letter-spacing:8px">${code}</p>`,
      '<p style="margin:0;font-size:14px;line-height:1.7">10분 안에 화면에 넣어 주세요.</p>',
      '<p style="margin:18px 0 0;font-size:12px;line-height:1.7;color:#7a7088">요청한 적이 없으면 이 메일은 지워도 돼요.<br>번호를 다른 사람에게 알려 주지 마세요.</p>',
      "</div></div>",
    ].join(""),
  };
}
