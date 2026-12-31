/** 이메일 형식 확인(서버 isEmail과 같은 규칙) */
export function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

/**
 * 로그인에 쓰는 이메일은 더 좁게 받는다. 쉼표·따옴표·꺾쇠가 섞이면 메일 서비스가 주소 여러 개로 읽을 수 있고,
 * 그러면 남의 주소로 만든 인증번호가 다른 사람에게 간다.
 */
export function isLoginEmail(v: string): boolean {
  return v.length <= 200 && /^[a-z0-9_][a-z0-9._%+-]*@(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(v);
}

/** 이메일 형식이 틀린 이유(칸 바로 아래 표시). show가 false면(아직 안 건드림) 표시하지 않는다 */
export function emailProblem(raw: string, show: boolean): string | null {
  if (!show) return null;
  const v = raw.trim();
  if (!v) return "PDF 받을 이메일을 적어줘.";
  if (/\s/.test(v)) return "이메일에 띄어쓰기가 들어 있어. 빼고 적어 줘.";
  const at = (v.match(/@/g) ?? []).length;
  if (at === 0) return "'@'가 빠졌어. 예: name@gmail.com";
  if (at > 1) return "'@'는 한 번만 들어가야 해.";
  const [local, domain] = v.split("@");
  if (!local) return "'@' 앞에 아이디가 빠졌어. 예: name@gmail.com";
  if (!domain || !/\.[^.]+$/.test(domain) || domain.startsWith(".")) return "'@' 뒤 주소가 덜 적혔어. 예: gmail.com, naver.com";
  return isValidEmail(v) ? null : "이메일 형식이 맞지 않아. 예: name@gmail.com";
}
