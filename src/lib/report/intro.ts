/**
 * 첫마디 형태 고정 — 코드가 지키는 부분.
 * - 이직 시기는 "가장 좋은 때" 한 문장만. 차선 달·조심할 달·두 해 정리·미리보기 문구는 금지.
 * - 마지막 문장은 다음 장(사주명식풀이)으로 넘기는 문장.
 */

const SENTENCE_RE = sentRe();

/** 다음 장으로 넘기는 문장: 사주/명식을 풀어 보겠다는 말 */
export const INTRO_HANDOFF_RE =
  /사주\s*명식\s*풀이|(?:사주|명식|팔자)[^.!?。…]{0,24}(?:풀어|볼게|보자|열어|펼쳐|들여다|짚어|살펴)|(?:풀어|넘어가|들어가|펼쳐|열어)[^.!?。…]{0,16}(?:사주|명식|팔자)/;

export const INTRO_HANDOFF_SENTENCE = "이제 네 사주를 하나씩 풀어 볼게.";

export function isHandoffSentence(sentence: string): boolean {
  return INTRO_HANDOFF_RE.test(sentence);
}

const FORBIDDEN_INTRO_RE = /차선|조심할\s*달|쉬어\s*가는\s*달|다지기\s*달|두\s*해(?!\s*동안)/;

function normalizeKey(s: string): string {
  return s.replace(/[\s.,!?…·"'‘’“”「」()]/g, "");
}

/** 미리보기 문구(일주 hookLines)와 같은 문장인가(앞 12자가 같거나 포함 관계) */
export function isHookSentence(sentence: string, hookLines: readonly string[]): boolean {
  const k = normalizeKey(sentence);
  if (k.length < 8) return false;
  return hookLines.some((h) => {
    const hk = normalizeKey(h);
    if (hk.length < 8) return false;
    return k.includes(hk.slice(0, 12)) || hk.includes(k.slice(0, 12));
  });
}

export type IntroRules = {
  mainYear: number;
  reviewYear: number;
  hookLines: readonly string[];
  /** 코드가 정한 최적 달. 첫마디에는 이 달 외의 월 이야기를 쓰지 않는다 */
  best?: { year: number; month: number } | null;
};

/** 첫마디에서 금지된 문장인가: 차선·조심할 달·두 해 정리·두 해를 한 문장에 나열·미리보기 문구 */
export function isForbiddenIntroSentence(sentence: string, rules: IntroRules): boolean {
  const s = sentence.replace(/「[^」\n]*」/g, "");
  if (FORBIDDEN_INTRO_RE.test(s)) return true;
  if (s.includes(`${rules.reviewYear}년`) && s.includes(`${rules.mainYear}년`)) return true;
  if (rules.best) {
    for (const m of s.matchAll(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월/g)) {
      if (Number(m[2]) !== rules.best.month || (m[1] && Number(m[1]) !== rules.best.year)) return true;
    }
  }
  return isHookSentence(sentence, rules.hookLines);
}

/** 금지 문장을 지우고, 마지막 문장이 넘김 문장이 아니면 넘김 문장을 덧붙인다 */
export function shapeIntro(markdown: string, rules: IntroRules): string {
  const out: string[] = [];
  for (const line of markdown.split("\n")) {
    if (!line.trim() || /^\s*#{1,6}\s/.test(line) || /^\s*[📜✅]/.test(line)) {
      out.push(line);
      continue;
    }
    const parts = line.match(SENTENCE_RE) ?? [line];
    const kept = parts.filter((p) => !isForbiddenIntroSentence(p, rules));
    if (kept.length === parts.length) {
      out.push(line);
      continue;
    }
    const rebuilt = kept.join("").replace(/[ \t]{2,}/g, " ").trim();
    if (rebuilt) out.push(rebuilt);
  }
  let text = out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
  const last = lastSentence(text);
  // 마지막 문단이 이미 다음 장(사주명식풀이)으로 넘기고 있으면 코드 이음말을 또 붙이지 않는다
  const lastPara = text.split("\n").filter((l) => l.trim()).pop() ?? "";
  if ((!last || !isHandoffSentence(last)) && !/사주\s*명식\s*풀이|명식\s*풀이/.test(lastPara)) text = `${text}\n\n${INTRO_HANDOFF_SENTENCE}`;
  return text;
}

/** 본문(제목 제외)의 마지막 문장 */
export function lastSentence(markdown: string): string {
  const lines = markdown
    .split("\n")
    .filter((l) => l.trim() && !/^\s*#{1,6}\s/.test(l) && !/^\s*[📜✅]/.test(l));
  const lastLine = lines[lines.length - 1] ?? "";
  const parts = (lastLine.match(SENTENCE_RE) ?? [lastLine]).map((p) => p.trim()).filter(Boolean);
  return parts[parts.length - 1] ?? "";
}import { sentRe } from "../ai/sentence-src";

