/**
 * 흔한 오타·표기 보정. 코드가 고치고, 감사가 남은 것을 치명으로 센다.
 */
const RIEUL_KKE = /([가-힣])께(?![가-힣])/g;

function endsWithRieul(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 === 8;
}

/** 감사용: 남아 있으면 치명인 오타 패턴 */
export const TYPO_AUDIT_RES: RegExp[] = [/낫아(?![가-힣])/g, /됬/g, /몇일/g, /어떻해/g, /(?<!어른)[갈걸날돌들말물발볼불살알얼열올울잘줄할]께(?![가-힣])/g]; // ("어른들께"의 께는 맞는 표기)

export function fixCommonTypos(markdown: string): string {
  return markdown
    .replace(/낫아(?![가-힣])/g, "나아")
    .replace(/됬/g, "됐")
    .replace(/구체해지/g, "구체화되")
    .replace(/몇일/g, "며칠")
    .replace(/어떻해/g, "어떡해")
    // "할께·만날께" 같은 ㄹ+께 → ㄹ+게 (문장 끝·띄어쓰기 앞 어미만)
    .replace(RIEUL_KKE, (m, ch: string) => (endsWithRieul(ch) ? `${ch}게` : m))
    // ("어른들께"의 께는 ㄹ+께 규칙의 대상이 아니라서 마지막에 되돌린다)
    .replace(/어른들게/g, "어른들께");
}

/** 📜 근거 줄의 한자 月은 한글 월로 (예: 辛巳月 → 辛巳월) */
export function fixEvidenceMonthHanja(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => (line.includes("📜") ? line.replace(/月/g, "월") : line))
    .join("\n");
}

/**
 * "~수 있었을 수도 있어"처럼 '수'가 겹치는 어미를 줄인다.
 * "갈 수 있었을 수도 있어" → "갈 수도 있었어", "할 수 있을 수도 있어" → "할 수도 있어"
 */
export function fixRedundantEndings(markdown: string): string {
  return markdown
    .replace(/수\s*있었을\s*수도\s*있었?어/g, "수도 있었어")
    .replace(/수\s*있을\s*수도\s*있어/g, "수도 있어");
}

/** 감사(참고)용: 고치기 전 형태 */
export const REDUNDANT_ENDING_RE = /수\s*있[었을]*\s*수도\s*있/g;

const DAY_WORD: Record<string, string> = { 목: "나무", 화: "불", 토: "흙", 금: "쇠", 수: "물" };

/** 일간(중심 글자) 오행을 한글 낱말로 (금 → 쇠) */
export function dayElementWord(element: string | undefined): string | undefined {
  return element ? (DAY_WORD[element] ?? element) : undefined;
}

/**
 * "같은 쇠 기운"은 타고난 중심 글자(나)와 같은 오행일 때만 맞는 말이다.
 * 일간과 다른 오행이면 "쇠 기운"으로 고친다(예: 일간이 물인데 "같은 쇠 기운인 庚申" → "쇠 기운인 庚申").
 */
export function fixSameElementWord(markdown: string, dayWord: string | undefined): string {
  if (!dayWord) return markdown;
  return markdown.replace(/같은\s*(나무|불|흙|쇠|물)(\s*기운)/g, (m, el: string, rest: string) => (el === dayWord ? m : `${el}${rest}`));
}

/** 감사용: 남아 있으면 치명인 "일간과 다른 오행을 같은 기운이라 부름" */
export function wrongSameElement(text: string, dayWord: string | undefined): string[] {
  if (!dayWord) return [];
  return [...text.matchAll(/같은\s*(나무|불|흙|쇠|물)\s*기운/g)].filter((m) => m[1] !== dayWord).map((m) => m[0]);
}

/** 대운 장에서 나이를 말로 어림한 표현(어릴 때부터 서른 후반까지 등). 나이는 코드가 준 ageRange 숫자만 쓴다 */
export const VAGUE_AGE_RE =
  /(?:어릴\s*때|젊은\s*시절|청년기|중년|노년|스물|서른|마흔|쉰|예순)\s*(?:초반|중반|후반)?\s*(?:까지|부터)|(?:스물|서른|마흔|쉰|예순)\s*(?:초|중|후)반|[1-9]0대\s*(?:초|중|후)반/;

/** 숫자형 나이 어림(서른 후반·20대 초반): 코드가 연도로 바꾼다. 남아 있으면 치명. "어릴 때부터" 같은 생애 단계 말은 참고로만 센다 */
export const VAGUE_AGE_NUMERIC_RE = /(?:스물|서른|마흔|쉰|예순)\s*(?:초반|중반|후반)?\s*(?:까지|부터)|(?:스물|서른|마흔|쉰|예순)\s*(?:초|중|후)반|[1-9]0대\s*(?:초|중|후)반/;

/** 대운 장: 말로 어림한 나이 표현이 든 문장을 지운다 */
export function stripVagueAgeSentences(markdown: string): string {
  const SENT = /[^.!?。…]+(?:[.!?。…]+|$)/g;
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.trim() || /^\s*(?:#|📜|✅|-\s|\*\*)/.test(line)) return line;
      const parts = line.match(SENT) ?? [line];
      const kept = parts.filter((p) => !VAGUE_AGE_RE.test(p));
      return kept.length === parts.length ? line : kept.join("").replace(/[ \t]{2,}/g, " ").trim();
    })
    .filter((l, i, arr) => !(l === "" && arr.length > 1 && i > 0 && arr[i - 1] === ""))
    .join("\n");
}
