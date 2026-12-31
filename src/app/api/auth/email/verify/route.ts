import { isLoginEmail } from "@/lib/email-check";
import { json, readPost, refuse } from "@/lib/member/api";
import { checkLoginCode, emailIdentity } from "@/lib/member/email-code";
import { finishLogin } from "@/lib/member/login";

/** 인증번호 확인 → 가입 또는 로그인. 맞으면 로그인 쿠키를 심는다. 상담소를 꺼 둔 동안에는 전에 가입한 회원만(아니면 none) */
export async function POST(request: Request) {
  const r = await readPost(request, { scope: "login", max: 20 }, { evenOff: true });
  if ("res" in r) return r.res;
  const email = typeof r.body.email === "string" ? r.body.email.trim() : "";
  const code = typeof r.body.code === "string" ? r.body.code.replace(/\D/g, "") : "";
  if (!isLoginEmail(email)) return refuse("email", 400);
  if (code.length !== 6) return refuse("wrong", 400);
  const checked = await checkLoginCode(email, code);
  if (checked !== "ok") return refuse(checked, 400);
  const done = await finishLogin({ via: "email", identity: emailIdentity(email), contact: email, request });
  if (!done) return refuse("none", 403);
  const res = json({ ok: true, created: done.created });
  done.setCookies(res);
  return res;
}
