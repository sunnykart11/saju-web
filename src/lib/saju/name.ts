/**
 * 한국어 이름 호칭: 받침 있으면 '아', 없으면 '야'.
 * 예: 민준아, 지수야.
 */
export function hasBatchim(char: string): boolean {
  if (!char) return false;
  const code = char.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
}

/** 이름 끝 글자 받침에 따라 아/야를 붙인다. */
export function nameWithAYa(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return name;
  const last = trimmed[trimmed.length - 1]!;
  return hasBatchim(last) ? `${trimmed}아` : `${trimmed}야`;
}
