/** 보여 줄 이름 기본값: 가운데 글자를 가린다(김희수→김*수, 김수→김*, 남궁민수→남**수) */
export function maskName(name: string): string {
  const c = [...name.trim()];
  if (c.length <= 1) return c.length ? "*" : "";
  if (c.length === 2) return `${c[0]}*`;
  return `${c[0]}${"*".repeat(c.length - 2)}${c[c.length - 1]}`;
}

/** 화면에 다시 보여 줄 이메일: 아이디 첫 글자만 남긴다(name@gmail.com → n***@gmail.com) */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "";
  return `${email[0]}***${email.slice(at)}`;
}
