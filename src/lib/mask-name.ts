/** 보여 줄 이름 기본값: 가운데 글자를 가린다(김희수→김*수, 김수→김*, 남궁민수→남**수) */
export function maskName(name: string): string {
  const c = [...name.trim()];
  if (c.length <= 1) return c.length ? "*" : "";
  if (c.length === 2) return `${c[0]}*`;
  return `${c[0]}${"*".repeat(c.length - 2)}${c[c.length - 1]}`;
}
