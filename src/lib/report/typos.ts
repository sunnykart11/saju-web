/**
 * 흔한 오타·표기 보정. 코드가 고치고, 감사가 남은 것을 치명으로 센다.
 */
const RIEUL_KKE = /([가-힣])께(?![가-힣])/g;

function endsWithRieul(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 === 8;
}

/** 감사용: 남아 있으면 치명인 오타 패턴 */
export const TYPO_AUDIT_RES: RegExp[] = [/낫아(?![가-힣])/g, /됬/g, /몇일/g, /어떻해/g, /[갈걸날돌들말물발볼불살알얼열올울잘줄할]께(?![가-힣])/g];

export function fixCommonTypos(markdown: string): string {
  return markdown
    .replace(/낫아(?![가-힣])/g, "나아")
    .replace(/됬/g, "됐")
    .replace(/몇일/g, "며칠")
    .replace(/어떻해/g, "어떡해")
    // "할께·만날께" 같은 ㄹ+께 → ㄹ+게 (문장 끝·띄어쓰기 앞 어미만)
    .replace(RIEUL_KKE, (m, ch: string) => (endsWithRieul(ch) ? `${ch}게` : m));
}

/** 📜 근거 줄의 한자 月은 한글 월로 (예: 辛巳月 → 辛巳월) */
export function fixEvidenceMonthHanja(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => (line.includes("📜") ? line.replace(/月/g, "월") : line))
    .join("\n");
}
