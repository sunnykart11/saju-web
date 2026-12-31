import { isLoginEmail } from "@/lib/email-check";
import { json, readPost, refuse } from "@/lib/member/api";
import { emailConfigured, RESEND_WAIT_SECONDS, sendLoginCode } from "@/lib/member/email-code";
import { clientIp } from "@/lib/rate-limit";

/** 이메일로 인증번호 보내기. 필수 동의를 마친 화면만 부른다(agreed). 상담소를 꺼 둔 동안에도 된다: 가입한 주소인지는 번호를 확인한 뒤에만 알려 준다 */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "login", max: 20 }, { evenOff: true });
  if ("res" in r) return r.res;
  if (r.body.agreed !== true) return refuse("agreement", 400);
  const email = typeof r.body.email === "string" ? r.body.email.trim() : "";
  if (!isLoginEmail(email)) return refuse("email", 400);
  if (!emailConfigured()) return refuse("mail", 503);
  const sent = await sendLoginCode({ email, ip: clientIp(request) });
  if (sent.ok) return json({ ok: true, wait: RESEND_WAIT_SECONDS });
  return refuse(sent.reason, sent.reason === "mail" ? 502 : 429);
}
