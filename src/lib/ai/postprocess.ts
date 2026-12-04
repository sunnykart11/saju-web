import { sentRe } from "./sentence-src";
import { YEAR_TONE_PHRASE_RE } from "../report/year-tone";
import { parseQuestionIntent } from "../report/question-intent";
import { fixDaewoonStartYears, fixYearAgePairs, ensureNoQuestionOpener, type AgeYearMap, type CountFixFacts, type YearClause, ensureYearClauses, fixCountClaims, fixLetterSameYear, fixLetterPastHardship, fixMissingSentenceSpace, plainMoneyWordForThreeYears, stripChipQuotes, replaceMaterialWord, replaceScoreIdioms, stripProcessLeaks, neutralizeGenderedKin, neutralizeSpouseTerms, replacePromptTerms, stripBeyondDaewoonList, stripMarriedNewPeople, fixNowMonth, stripSuperlativeOnPlainMonths, convertDecadeAgesToYears, dropAdjacentSimilarSentences, fixBrokenYearLead, genderPointerSentence, stripInventedQuestionQuotes, stripGenderSentences, stripPastMonthFutureSentences, convertDaewoonAgesToYears, dropConsecutiveDuplicateSentences, fixDoubleParens, fixNeoGa, fixSpouseSelfCorrection } from "./code-fixes";
import {
  findBodyJargon,
  D_DAY_LEAK,
  DEFINITIVE_FUTURE,
  ELEMENT_HANJA,
  ENGINE_LEAK,
  EVIDENCE_JARGON,
  findDefinitiveReviewMatches,
  HONORIFIC_LEAK,
  INTERNAL_NAME_LEAK,
  META_RULE_LEAK,
  META_SECTION_POINTER,
  SCORE_LEAK,
  type StyleIssue,
} from "./forbidden-phrases";
import { mapJobSegments, stripBalanceForJob, stripDisallowedMarkers, stripEvidenceForJob } from "./section-split";
import { parseBestYm, stripConflictingBestMonth } from "../report/timing";
import { normalizeNameUsage, repairOrphanParticles } from "../report/name-usage";
import { shapeIntro } from "../report/intro";
import { dropPrunedFragments } from "../report/fragments";
import { fixThreeYearsMonthBlocks } from "../report/three-years";
import { fixCommonTypos, fixEvidenceMonthHanja, fixRedundantEndings, fixSameElementWord, stripVagueAgeSentences } from "../report/typos";
import { getSectionJob } from "./sections";
import { nameWithAYa } from "../saju/name";
import { SECTION_ORDER, sectionTitle } from "../saju/preview";
import { adjustParticle, ALTERNATING_PARTICLES, replaceTermWithJosa } from "../ko-particle";
import { getReportYears } from "../years";
import { ensureTerminalPunctuation, renumberOrdinals } from "../report/broken-sentence";
import type { GaewoonFacts } from "../saju/gaewoon";

const FORBIDDEN = [/반드시\s*일어난다/g, /100%/g, /무조건\s*된다/g];

/** 후처리에서 제거할 내부 자료·필드 이름 (내부 장 이름은 교정기에서 자연스럽게 바꿈) */
const STRIP_INTERNAL_NAME_RE =
  /\b(?:CORE|CHART|ILJU|PREVIEW|FIXED_MONTHS|ChartFacts|CoreInsight|elementCount)(?:\.[a-zA-Z0-9_]+)?\b[ \t]*/g;

function seoulYearOf(asOfDate: Date): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
  }).formatToParts(asOfDate);
  return Number(parts.find((p) => p.type === "year")!.value);
}

/**
 * 이미 생긴 "2026년는 / 2026년가 / 2026년를 / 2026년와 / 2026년로" 같은 깨진 조사를 정리한다.
 * 「...」 안의 고객 질문 원문은 건드리지 않는다.
 */
export function fixBrokenYearParticles(markdown: string): string {
  const quoted: string[] = [];
  const text = markdown.replace(/「[^」\n]*」/g, (m) => {
    const idx = quoted.push(m) - 1;
    return `\u0000QUOTE_${idx}\u0000`;
  });
  const alt = ALTERNATING_PARTICLES.join("|");
  // "2026년는"·"2026년가"처럼 받침과 안 맞는 조사만 고친다 (뒤가 단어 경계일 때)
  const fixed = text.replace(
    new RegExp(`(\\d{4}년)(${alt})(?![가-힣])`, "g"),
    (_m, y: string, particle: string) => y + adjustParticle(y, particle),
  );
  return fixed.replace(/\u0000QUOTE_(\d+)\u0000/g, (_, i) => quoted[Number(i)] ?? "");
}

/**
 * "올해/내년/작년"을 연도로 바꾸고 조사를 받침에 맞춘다 (조사 없는 단독 표현도 바꾼다).
 * 예: 올해는 → 2026년은, 내년에 → 2027년에, 올해로 → 2026년으로, 작년 → 2025년
 */
function replaceRelativeWord(text: string, word: string, yearNum: number): string {
  const y = `${yearNum}년`;
  const alt = ALTERNATING_PARTICLES.join("|");
  // 받침에 따라 바뀌는 조사는 단어 경계(뒤에 한글이 이어지지 않음)일 때만 조사로 본다. 그 밖의 말은 그대로 둔다.
  const re = new RegExp(`${word}(?:(${alt})(?![가-힣]))?`, "g");
  return text.replace(re, (_m, particle: string | undefined) =>
    particle ? y + adjustParticle(y, particle) : y,
  );
}

const REL_WORDS = "올해|내년|작년";
const REL_LINKER = "(?:인|이라는|이란|이라고|,)?";

/**
 * "내년인 2027년"·"올해(2026년)"·"2027년(내년)"·"2027년인 내년은"처럼 연도가 바로 옆에 있는 상대 표현은
 * 연도를 남기고 상대 표현만 지운다. 뒤에 남는 조사는 fixBrokenYearParticles가 받침에 맞춘다.
 */
export function dropRelativeNextToYear(text: string): string {
  // 상대 표현 뒤에 연도: "내년인 2027년", "올해 2026년", "작년(2025년)"
  let out = text.replace(
    new RegExp(`(?:${REL_WORDS})\\s*(?:\\(\\s*(\\d{4}년)\\s*\\)|${REL_LINKER}\\s*(\\d{4}년))`, "g"),
    (_m, a: string | undefined, b: string | undefined) => a ?? b ?? "",
  );
  // 연도 뒤에 상대 표현: "2027년(내년)", "2027년인 내년", "2026년 올해"
  out = out.replace(
    new RegExp(`(\\d{4}년)\\s*(?:\\(\\s*(?:${REL_WORDS})\\s*\\)|(?:인|이라는|이란|이라고)?\\s*(?:${REL_WORDS}))`, "g"),
    "$1",
  );
  return out;
}

/**
 * 결제일(asOf) 기준 "올해/내년/작년"을 실제 연도로 치환한다 (AI 없이 코드 처리).
 * - 조사는 조사 함수(ko-particle)로 받침에 맞춘다. 조사 없는 단독 표현도 연도로 바꾼다.
 * - "올해(2026년)", "내년 2027년"처럼 이미 연도가 붙어 있으면 중복 없이 한 번만 남긴다.
 * - 사용자 질문 인용부호 「...」 안의 원문은 보존한다.
 */
export function replaceRelativeYears(markdown: string, asOfIso: string): string {
  const at = new Date(asOfIso);
  if (Number.isNaN(at.getTime())) return fixBrokenYearParticles(markdown);
  const years = getReportYears(at);
  const payYear = seoulYearOf(at);
  // 7~12월: review===payYear, main===payYear+1 / 1~6월: main===payYear, review===payYear-1
  const thisYear = payYear === years.review ? years.review : years.main;
  const nextYear = payYear === years.review ? years.main : years.main + 1;
  const lastYear = payYear === years.main ? years.review : years.review - 1;
  return replaceRelativeYearsCore(markdown, thisYear, nextYear, lastYear);
}

/**
 * 기준 연도(올해)를 직접 정해 치환한다. 복기·신년운 JSON 필드는 필드마다 기준이 다르다:
 * 복기 필드의 "올해"는 결제 연도(복기 해), 신년·열두 달 필드의 "올해"는 신년 해다.
 */
export function replaceRelativeYearsWithBase(markdown: string, thisYear: number): string {
  return replaceRelativeYearsCore(markdown, thisYear, thisYear + 1, thisYear - 1);
}

function replaceRelativeYearsCore(markdown: string, thisYear: number, nextYear: number, lastYear: number): string {
  // 「...」 사용자 질문 원문 인용은 보호
  const quoted: string[] = [];
  let text = markdown.replace(/「[^」\n]*」/g, (m) => {
    const idx = quoted.push(m) - 1;
    return `\u0000QUOTE_${idx}\u0000`;
  });

  // 바로 옆에 연도가 이미 있으면 치환하지 않고 상대 표현만 지운다 (연도가 겹쳐 "2027년인 2027년"이 되는 것 방지)
  text = dropRelativeNextToYear(text);

  // 코드 치환은 그 문장에 다른 연도가 없을 때만 한다. 다른 연도가 있으면 올해·내년·작년이 가리키는 해를 코드가
  // 확신할 수 없으므로 그대로 두고 Haiku 교정(결제일·신년·복기 해를 같이 줌)으로 넘긴다.
  text = text
    .split("\n")
    .map((line) =>
      (line.match(/[^.!?。…]+[.!?。…]*/g) ?? [line])
        .map((part) => {
          if (/\d{4}년/.test(part)) return part;
          let p = replaceRelativeWord(part, "내년", nextYear);
          p = replaceRelativeWord(p, "올해", thisYear);
          return replaceRelativeWord(p, "작년", lastYear);
        })
        .join(""),
    )
    .join("\n");

  // "'올해'는 2026년이고" 같은 정의 문장이 "2026년은 2026년이고"로 겹치면 한 번만 남긴다
  text = text.replace(/(\d{4}년)(?:은|는)\s*\1(?=이|\s|,|\.|$)/g, "$1");
  text = text.replace(/\u0000QUOTE_(\d+)\u0000/g, (_, i) => quoted[Number(i)] ?? "");
  return fixBrokenYearParticles(text);
}

/** "올해/내년"을 조사 없이 연도로 바꾼 뒤 바로 동사구가 오는 형태("2026년 정리한")를 가리키는 동사구 */
const BARE_YEAR_ACTION =
  "(?:서두르기보다|쓸|벌|모을|쌓을|갚을|낼|받을|늘릴|줄일|정리한|정리하|점검한|점검하|얻은|쌓인|쌓은|쌓아\\s*온|굳힌|지킨|옮긴|준비한|시작한|마무리한|겪은|세운|내린|배운|벌인|맺은|이룬|이어\\s*온|다진|정한)";

/** "2026년 정리한 기준" → "2026년에 정리한 기준" (연도 뒤에 동사구가 바로 오면 '에'를 붙인다) */
export function addEoToBareYear(markdown: string): string {
  return markdown.replace(new RegExp(`(\\d{4}년)\\s+(?=${BARE_YEAR_ACTION})`, "g"), "$1에 ");
}

/**
 * 두 통의 편지는 결제 연도보다 이른 연도를 쓰지 않는다. 예전 저장본에 "작년"이 "2025년"으로 잘못 치환돼 남아 있으면
 * (편지 시점 기준 작년 = 결제 연도) 결제 연도로 되돌린다.
 */
export function fixLetterEarlyYears(markdown: string, asOfIso: string): string {
  const at = new Date(asOfIso);
  if (Number.isNaN(at.getTime())) return markdown;
  const payYear = seoulYearOf(at);
  return markdown.replace(/(?<![0-9])(\d{4})년/g, (m, y: string) => (Number(y) < payYear ? `${payYear}년` : m));
}

/** 문장 삭제 규칙을 적용하고, 삭제로 한두 문장만 남은 문단(말이 끊긴 조각)은 문단째 지운다 */
function pruneAfter(text: string, fn: (t: string) => string): string {
  return dropPrunedFragments(text, fn(text));
}

/**
 * 삭제형 후처리 안전망: 재생성 뒤에도 치명이 남은 장에만 쓴다(최적 달 충돌 문장, 대운 나이 어림말 문장, 작성 지시 문장 삭제).
 * 달 정책(배정 밖 달 문장 삭제)은 report/month-policy.ts의 stripDisallowedMonths가 맡는다.
 */
export function applyLegacyDeletions(markdown: string, opts: { jobId: string; questionTiming?: string }): string {
  let text = pruneAfter(markdown, (t) => stripConflictingBestMonth(t, opts.questionTiming));
  if (opts.jobId === "daewoon") text = pruneAfter(text, stripVagueAgeSentences);
  return pruneAfter(text, stripMetaRuleSentences);
}

/** 문단 맨 앞의 "📜 근거로 보면" 같은 섞인 표시는 이모지와 '근거로 보면'을 지운다. */
export function cleanInlineScrollPrefix(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) =>
      line.replace(/^(\s*)📜\s*근거로\s*보(?:면|자면|니)\s*,?\s*/, "$1"),
    )
    .join("\n");
}

/** 고객용 달 이름 통일: 본문의 "주의 달" → "조심할 달", "휴식 달" → "쉬어 가는 달" */
export function normalizeMonthLabels(markdown: string): string {
  return markdown
    .replace(/주의\s*달/g, "조심할 달")
    .replace(/휴식\s*달/g, "쉬어 가는 달")
    // 월 태그명(기회·귀인·재물·연애)은 고객용 이름 "좋은 달"로 통일
    .replace(/(?:기회|귀인|재물|연애)\s*달/g, "좋은 달")
    .replace(/좋은\s+좋은\s+달/g, "좋은 달");
}

const ELEMENT_HANJA_KO: Record<string, string> = {
  木: "나무",
  火: "불",
  土: "흙",
  金: "쇠",
  水: "물",
  목: "나무",
  화: "불",
  토: "흙",
  금: "쇠",
  수: "물",
};

/**
 * 오행 한자를 AI 교정에 맡기지 않고 코드로 치환한다.
 * - "庚金" → "庚(쇠)", "辰土" → "辰(흙)", "巳火" → "巳(불)"
 * - 단독 木火土金水 → 나무·불·흙·쇠·물
 */
export function normalizeElementHanja(markdown: string): string {
  // 바로 붙은 조사는 바뀐 한글 말의 받침에 맞춘다 ("水가" → "물이", "木과 水는" → "나무와 물은")
  const alt = ALTERNATING_PARTICLES.join("|");
  const josa = (word: string, particle: string | undefined) =>
    particle ? adjustParticle(word, particle) : "";
  return markdown
    .replace(
      new RegExp(`([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])([木火土金水])(?:(${alt})(?![가-힣]))?`, "g"),
      (_, gz: string, el: string, p?: string) => {
        const ko = ELEMENT_HANJA_KO[el] ?? el;
        return `${gz}(${ko})${josa(ko, p)}`;
      },
    )
    .replace(
      new RegExp(`([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])([목화토금수])(?![가-힣])`, "g"),
      (_, gz: string, el: string) => `${gz}(${ELEMENT_HANJA_KO[el] ?? el})`,
    )
    .replace(new RegExp(`([木火土金水])(?:(${alt})(?![가-힣]))?`, "g"), (_, ch: string, p?: string) => {
      const ko = ELEMENT_HANJA_KO[ch] ?? ch;
      return `${ko}${josa(ko, p)}`;
    })
    // "흙(흙)"처럼 같은 말을 괄호로 되풀이한 것은 한 번만
    .replace(/(나무|불|흙|쇠|물)\(\1\)/g, "$1");
}

export const EVIDENCE_TEN_GOD_MAP: Record<string, string> = {
  비견: "나와 같은 기운",
  겁재: "나와 같은 기운",
  식신: "표현·재능 기운",
  상관: "표현·재능 기운",
  편재: "재물 기운",
  정재: "재물 기운",
  편관: "책임·자리 기운",
  정관: "책임·자리 기운",
  편인: "도움·배움 기운",
  정인: "도움·배움 기운",
};

const TEN_GOD_TOKEN = "(?:비견|겁재|식신|상관|편재|정재|편관|정관|편인|정인)";
const TEN_GOD_PAIR_RE = new RegExp(
  `(${TEN_GOD_TOKEN})\\s*(?:·|,|/|과|와)\\s*(${TEN_GOD_TOKEN})`,
  "g",
);
const TEN_GOD_SINGLE_RE = new RegExp(TEN_GOD_TOKEN, "g");

/**
 * 📜 근거 줄에서 십신 이름을 고객용 쉬운 말로 코드 치환한다.
 * 예: "📜 근거: 辛丑월, 겁재·정인" → "📜 근거: 辛丑월, 나와 같은 기운과 도움·배움 기운"
 */
export function rewriteEvidenceTenGods(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      const idx = line.indexOf("📜");
      if (idx < 0) return line;
      const before = line.slice(0, idx);
      let ev = line.slice(idx);
      ev = ev.replace(TEN_GOD_PAIR_RE, (_, a: string, b: string) => {
        const ma = EVIDENCE_TEN_GOD_MAP[a] ?? a;
        const mb = EVIDENCE_TEN_GOD_MAP[b] ?? b;
        return ma === mb ? ma : `${ma}과 ${mb}`;
      });
      ev = ev.replace(TEN_GOD_SINGLE_RE, (t) => EVIDENCE_TEN_GOD_MAP[t] ?? t);
      return before + ev;
    })
    .join("\n");
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 본문과 같은 줄에 붙어 나온 📜 근거를 다음 줄로 분리한다. */
export function splitInlineEvidence(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      const idx = line.indexOf("📜");
      if (idx <= 0) return line;
      const before = line.slice(0, idx).trimEnd();
      if (!before) return line.trimStart();
      const after = line.slice(idx);
      return `${before}\n${after}`;
    })
    .join("\n");
}

/** 출력에 남은 내부 이름(CORE, CHART 등)을 본문·근거 줄 모두에서 제거한다. */
export function stripInternalNames(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) =>
      line
        .replace(STRIP_INTERNAL_NAME_RE, "")
        .replace(/([,(])\s+/g, "$1 ")
        .replace(/\s+([,.)])/g, "$1")
        .replace(/[ \t]{2,}/g, " ")
        .trimEnd(),
    )
    .join("\n");
}

function lineHasMetaRule(text: string, list: readonly RegExp[] = META_RULE_LEAK): boolean {
  return list.some((re) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

/** "~로 읽어 줘" 같은 규칙 설명 문장은 고치지 말고 통째로 삭제한다. */
/** "이때는·그때는·이 해를·그 해에"처럼 지운 문장의 해를 가리키던 말을 그 연도로 바꾼다 */
export function anchorDemonstrative(sentence: string, year: string): string {
  const J: Record<string, string> = { 는: "은", 를: "을", 가: "이", 에: "에", 에는: "에는", 의: "의", 도: "도", 으로: "으로" };
  return sentence
    .replace(/(^|\s)(?:이때|그때)(에는|는|에|도)?/g, (_m, pre: string, j: string | undefined) => `${pre}${year}년${j ? (J[j] ?? j) : ""}`)
    .replace(/(^|\s)(?:이|그)\s*해(에는|를|는|가|에|의|도|로)?/g, (_m, pre: string, j: string | undefined) => `${pre}${year}년${j ? (J[j] ?? (j === "로" ? "으로" : j)) : ""}`);
}

export function stripMetaRuleSentences(markdown: string, list: readonly RegExp[] = META_RULE_LEAK): string {
  const sentenceRe = sentRe();
  const out: string[] = [];
  for (const line of markdown.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || /^\s*📜/.test(line) || /^\s*#{1,6}\s/.test(line)) {
      out.push(line);
      continue;
    }
    const scrollIdx = line.indexOf("📜");
    const bodyPart = scrollIdx >= 0 ? line.slice(0, scrollIdx) : line;
    const evPart = scrollIdx >= 0 ? line.slice(scrollIdx) : "";
    if (!lineHasMetaRule(bodyPart, list)) {
      out.push(line);
      continue;
    }
    const parts = bodyPart.match(sentenceRe) ?? [bodyPart];
    // 연도가 든 문장을 지우면 뒤따르는 "이때는…·이 해를 향해…"가 가리킬 연도가 사라진다 → 지운 문장의 연도로 바꿔 붙인다
    const kept: string[] = [];
    let anchorYear: string | null = null;
    let anchorLeft = 0;
    for (const p of parts) {
      if (lineHasMetaRule(p, list)) {
        anchorYear = /(20\d{2})\s*년/.exec(p)?.[1] ?? anchorYear;
        anchorLeft = anchorYear ? 3 : 0;
        continue;
      }
      kept.push(anchorYear && anchorLeft > 0 ? anchorDemonstrative(p, anchorYear) : p);
      anchorLeft -= 1;
    }
    const rebuilt = kept.join("").replace(/[ \t]{2,}/g, " ").trim();
    if (rebuilt && evPart) out.push(`${rebuilt}\n${evPart}`);
    else if (rebuilt) out.push(rebuilt);
    else if (evPart) out.push(evPart);
    // 줄 전체가 규칙 설명 문장이었으면 줄 자체를 생략
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** 이름은 호칭으로만(최대 maxCount번), 넘치는 호칭은 전체 삭제, 문장 속 이름은 "너"로 (src/lib/report/name-usage.ts) */
export function limitNameVocative(markdown: string, name: string, maxCount = 2): string {
  return repairOrphanParticles(normalizeNameUsage(markdown, name, maxCount));
}

export type DaewoonPillar = { stem: string; branch: string; startAge?: number };

function isDevLog(): boolean {
  return process.env.NODE_ENV !== "production";
}

const SENTENCE_SPLIT_RE = sentRe();

function normalizeSentenceKey(s: string): string {
  return s.replace(/[*_`~>#\-\s]+/g, " ").trim();
}

function isSubstantialDuplicateCandidate(norm: string): boolean {
  // 마크다운·공백 제외 10자 이상인 문장만 중복 검사 대상
  return norm.replace(/\s+/g, "").length >= 10;
}

/** 본문(제목·근거 줄 제외)에서 같은 문장이 2번 이상 나오면 duplicate_sentence 경고를 낸다. */
export function inspectDuplicateSentences(markdown: string): StyleIssue[] {
  const seen = new Set<string>();
  const issues: StyleIssue[] = [];
  const lines = markdown.split("\n");
  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || /^\s*#{1,6}\s/.test(rawLine) || /^\s*📜/.test(rawLine)) return;
    const scrollIdx = rawLine.indexOf("📜");
    const bodyPart = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
    const parts = bodyPart.match(SENTENCE_SPLIT_RE) ?? [];
    for (const part of parts) {
      const norm = normalizeSentenceKey(part);
      if (!isSubstantialDuplicateCandidate(norm)) continue;
      if (seen.has(norm)) {
        issues.push({
          kind: "duplicate_sentence",
          match: part.trim().slice(0, 60),
          line: idx + 1,
        });
      } else {
        seen.add(norm);
      }
    }
  });
  return issues;
}

const LETTER_OPENER_RE = /^\d{4}년\s*12월\s*31일의\s*내가/;

/**
 * 교정 후 같은 문장이 2번 이상 나오면 duplicate_sentence 경고를 남기고 2번째부터 지운다.
 */
export function deduplicateSentences(markdown: string): {
  markdown: string;
  removed: StyleIssue[];
} {
  const seen = new Set<string>();
  const removed: StyleIssue[] = [];
  const outLines: string[] = [];
  const lines = markdown.split("\n");

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || /^\s*#{1,6}\s/.test(rawLine) || /^\s*📜/.test(rawLine) || MONTH_CODE_HEADING_RE.test(rawLine)) {
      outLines.push(rawLine);
      return;
    }
    const scrollIdx = rawLine.indexOf("📜");
    const bodyPart = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
    const evPart = scrollIdx >= 0 ? rawLine.slice(scrollIdx) : "";

    const parts = bodyPart.match(SENTENCE_SPLIT_RE) ?? [bodyPart];
    const kept: string[] = [];
    let changed = false;

    for (const part of parts) {
      const norm = normalizeSentenceKey(part);
      // 두 통의 편지는 "N년 12월 31일의 내가"로 같이 시작한다(PRD 8-1)
      if (LETTER_OPENER_RE.test(part.trim())) {
        kept.push(part);
        continue;
      }
      if (isSubstantialDuplicateCandidate(norm)) {
        if (seen.has(norm)) {
          removed.push({
            kind: "duplicate_sentence",
            match: part.trim().slice(0, 60),
            line: idx + 1,
          });
          changed = true;
          continue;
        }
        seen.add(norm);
      }
      kept.push(part);
    }

    if (!changed) {
      outLines.push(rawLine);
      return;
    }

    const rebuilt = kept.join("").replace(/[ \t]{2,}/g, " ").trim();
    if (rebuilt && evPart) outLines.push(`${rebuilt}\n${evPart}`);
    else if (rebuilt) outLines.push(rebuilt);
    else if (evPart) outLines.push(evPart);
  });

  return {
    markdown: outLines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    removed,
  };
}

/** 근거 줄(및 같은 줄 📜 이후)은 본문 검사에서 제외 */
export function splitEvidenceLines(markdown: string): { body: string; evidence: string[] } {
  const evidence: string[] = [];
  const bodyLines: string[] = [];
  for (const line of markdown.split("\n")) {
    const scrollIdx = line.indexOf("📜");
    if (scrollIdx < 0) {
      bodyLines.push(line);
      continue;
    }
    const before = line.slice(0, scrollIdx).trimEnd();
    const after = line.slice(scrollIdx);
    evidence.push(after);
    if (before.length > 0) bodyLines.push(before);
  }
  return { body: bodyLines.join("\n"), evidence };
}

function scanRes(line: string, lineNo: number, kind: StyleIssue["kind"], res: RegExp[]): StyleIssue[] {
  const out: StyleIssue[] = [];
  for (const re of res) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      out.push({ kind, match: m[0], line: lineNo });
    }
  }
  return out;
}

const GANJI_HANJA_TO_KO: Record<string, string> = {
  甲: "갑", 乙: "을", 丙: "병", 丁: "정", 戊: "무",
  己: "기", 庚: "경", 辛: "신", 壬: "임", 癸: "계",
  子: "자", 丑: "축", 寅: "인", 卯: "묘", 辰: "진", 巳: "사",
  午: "오", 未: "미", 申: "신", 酉: "유", 戌: "술", 亥: "해",
};

/**
 * 한자 간지→한글, 달 태그명→고객 이름으로 정규화하여 문장 유사도 비교용 문자열을 만든다.
 */
export function normalizeSentenceForCompare(s: string): string {
  return s
    .replace(/[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]/g, (ch) => GANJI_HANJA_TO_KO[ch] ?? ch)
    .replace(/주의\s*달/g, "조심할 달")
    .replace(/조심할\s*필요가\s*있는\s*달/g, "조심할 달")
    .replace(/휴식\s*달/g, "쉬어 가는 달")
    .replace(/[\s.,!?…·"'‘’“”「」()]/g, "");
}

/** 2-gram Dice 유사도 (0~1) */
export function sentenceSimilarity(a: string, b: string): number {
  // 서로 다른 연도를 말하는 문장(연도별 흐름 나열)은 틀이 비슷해도 다른 내용이다
  const ya = /(20\d{2})\s*년/.exec(a)?.[1];
  const yb = /(20\d{2})\s*년/.exec(b)?.[1];
  if (ya && yb && ya !== yb) return Math.min(0.5, sentenceSimilarityRaw(a, b));
  return sentenceSimilarityRaw(a, b);
}

function sentenceSimilarityRaw(a: string, b: string): number {
  const na = normalizeSentenceForCompare(a);
  const nb = normalizeSentenceForCompare(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length < 2 || nb.length < 2) return 0;

  const bigrams = (str: string) => {
    const map = new Map<string, number>();
    for (let i = 0; i < str.length - 1; i++) {
      const bg = str.slice(i, i + 2);
      map.set(bg, (map.get(bg) ?? 0) + 1);
    }
    return map;
  };
  const ba = bigrams(na);
  const bb = bigrams(nb);
  let overlap = 0;
  for (const [k, va] of ba) {
    const vb = bb.get(k);
    if (vb) overlap += Math.min(va, vb);
  }
  return (2 * overlap) / (na.length - 1 + (nb.length - 1));
}

/** 코드가 만든 열두 달 제목 줄("**2027년 4월 · 조심할 달 · ★★☆☆☆**")은 문장이 아니라 비교하지 않는다 */
const MONTH_CODE_HEADING_RE = /^\s*\*\*\d{4}년\s*\d{1,2}월\s*·/;

/**
 * 한자→한글·태그명→고객 이름 정규화 후 연달아 비슷한 문장(유사도 0.8 이상)이 있으면 뒤 문장을 지우고
 * near_duplicate 경고를 반환한다.
 */
export function deduplicateNearSentences(
  markdown: string,
  threshold = 0.8,
): { markdown: string; removed: StyleIssue[] } {
  const removed: StyleIssue[] = [];
  const outLines: string[] = [];
  const lines = markdown.split("\n");
  let prevSent = "";

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || /^\s*#{1,6}\s/.test(rawLine) || /^\s*📜/.test(rawLine) || MONTH_CODE_HEADING_RE.test(rawLine)) {
      outLines.push(rawLine);
      if (/^\s*#{1,6}\s/.test(rawLine)) prevSent = "";
      return;
    }
    const scrollIdx = rawLine.indexOf("📜");
    const bodyPart = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
    const evPart = scrollIdx >= 0 ? rawLine.slice(scrollIdx) : "";
    const parts = bodyPart.match(sentRe()) ?? [bodyPart];
    const kept: string[] = [];
    for (const part of parts) {
      const s = part.trim();
      if (!s) continue;
      const norm = normalizeSentenceForCompare(s);
      if (norm.length >= 6 && prevSent && sentenceSimilarity(prevSent, s) >= threshold) {
        removed.push({
          kind: "near_duplicate",
          match: s.slice(0, 40),
          line: idx + 1,
        });
        continue;
      }
      prevSent = s;
      kept.push(s);
    }
    // 지운 문장이 없으면 원문 줄을 그대로 둔다(공백 재조립 금지)
    if (kept.length === parts.filter((p) => p.trim()).length) {
      outLines.push(rawLine);
      return;
    }
    const rebuilt = joinSentences(kept);
    if (rebuilt || evPart) {
      outLines.push(evPart ? `${rebuilt}${rebuilt ? " " : ""}${evPart}` : rebuilt);
    }
  });

  return { markdown: outLines.join("\n"), removed };
}

/**
 * 물음표·느낌표·마침표와 닫는 따옴표 사이의 빈칸을 없앤다(「올해 이직해도 될까? 」, "아직이야? "라는).
 * 곧은 따옴표(")는 뒤에 라는·라고 같은 인용 조사가 붙을 때만 닫는 따옴표로 본다.
 */
export function fixQuoteSpacing(markdown: string): string {
  return markdown
    .replace(/([?!.…])[ \t]+([”’」』])/g, "$1$2")
    .replace(/([?!.…])[ \t]+(?=["'](?:라는|라고|라며|이라|이란|고\s|[.,]))/g, "$1");
}

/**
 * 질문 원문 인용을 「원문」으로 되돌린다.
 * 모델이 따옴표(“ ” " ')로 인용하거나 "올해"를 연도로 바꿔 인용한 경우(예: “2026년 이직해도 될까?”)도 원문으로 복원한다.
 * 「」 안과 질문 원문에는 연도 치환이 적용되지 않는다(replaceRelativeYears가 「」를 보호).
 */
export function normalizeQuestionQuote(markdown: string, question: string, asOfIso?: string): string {
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const variants = new Set<string>([question]);
  if (asOfIso) variants.add(replaceRelativeYears(question, asOfIso));
  let out = markdown;
  const wrapped = `「${question}」`;
  for (const v of variants) {
    out = out.replace(new RegExp(`[“"‘'「]\\s*${esc(v)}\\s*[”"’'」]`, "g"), () => wrapped);
  }
  return out;
}

/** 문장을 공백 한 칸으로 이어 붙이되, 닫는 따옴표·괄호로 시작하는 조각은 앞 문장에 붙인다("될까? ”라는" 방지) */
export function joinSentences(parts: string[]): string {
  let out = "";
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    if (!out) out = t;
    else if (/^[”’」』)\]"']/.test(t)) out += t;
    else out += ` ${t}`;
  }
  return out;
}

/** 문장 유사도 0.8 이상인 문장 쌍을 near_duplicate 경고로 잡는다. */
export function inspectNearDuplicateSentences(
  markdown: string,
  threshold = 0.8,
): StyleIssue[] {
  const issues: StyleIssue[] = [];
  const seen: string[] = [];
  const lines = markdown.split("\n");

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || /^\s*#{1,6}\s/.test(rawLine) || /^\s*📜/.test(rawLine) || MONTH_CODE_HEADING_RE.test(rawLine)) return;
    const scrollIdx = rawLine.indexOf("📜");
    const bodyPart = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
    const parts = bodyPart.match(sentRe()) ?? [bodyPart];
    for (const part of parts) {
      const s = part.trim();
      const norm = normalizeSentenceForCompare(s);
      if (norm.length < 8) continue;
      if (seen.some((prev) => sentenceSimilarity(prev, s) >= threshold)) {
        issues.push({
          kind: "near_duplicate",
          match: s.slice(0, 40),
          line: idx + 1,
        });
      } else {
        seen.push(s);
      }
    }
  });
  return issues;
}

/**
 * 리포트 전체 검사(dev 전용): 15자 이상 같은 구절이 3개 장 이상에 나오면 cross_section_repeat 경고.
 */
export function inspectCrossSectionRepeats(
  sections: Record<string, string>,
  minLen = 15,
  minSections = 3,
): { phrase: string; sectionIds: string[] }[] {
  // 구절(문장·절) 단위로 정규화 후 등장 장 수집
  const phraseMap = new Map<string, { raw: string; sectionIds: Set<string> }>();

  for (const [secId, md] of Object.entries(sections)) {
    const seenInSec = new Set<string>();
    for (const rawLine of md.split("\n")) {
      const trimmed = rawLine.trim();
      if (!trimmed || /^\s*#{1,6}\s/.test(rawLine) || /^\s*📜/.test(rawLine)) continue;
      const scrollIdx = rawLine.indexOf("📜");
      const line = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
      for (const clause of line.split(/[.!?。…,·\n]+/)) {
        const clean = clause.trim().replace(/^✅\s*아씨의\s*한마디:\s*/, "");
        if (clean.length < minLen) continue;
        const key = clean.replace(/\s+/g, " ");
        if (seenInSec.has(key)) continue;
        seenInSec.add(key);
        const entry = phraseMap.get(key) ?? { raw: clean, sectionIds: new Set<string>() };
        entry.sectionIds.add(secId);
        phraseMap.set(key, entry);
      }
    }
  }

  const repeats: { phrase: string; sectionIds: string[] }[] = [];
  for (const { raw, sectionIds } of phraseMap.values()) {
    if (sectionIds.size >= minSections) {
      repeats.push({ phrase: raw, sectionIds: [...sectionIds] });
    }
  }
  return repeats;
}

const CAUTION_CUE_RE = /피해|피하|조심|주의|금지|보류/;

/** 다른 장(고객용 목차 제목) 언급이 장마다 1번을 넘으면 cross_section_overuse 경고 */
export function inspectCrossSectionOveruse(
  body: string,
  mainYear: number,
  currentSectionIds: readonly string[],
): StyleIssue[] {
  const currentSet = new Set(currentSectionIds);
  const otherTitles = SECTION_ORDER.filter((id) => !currentSet.has(id)).flatMap((id) => [
    ...new Set([sectionTitle(id, mainYear), sectionTitle(id, mainYear, true), sectionTitle(id, mainYear, false, true)]),
  ]);
  let count = 0;
  const matched: string[] = [];
  const lines = body.split("\n");
  for (const line of lines) {
    if (/^\s*#{1,6}\s/.test(line)) continue;
    for (const title of otherTitles) {
      const re = new RegExp(
        `['‘"「]?${escapeRegExp(title)}['’"」]?(?:에서|으로|을|를|에\\s*적어|에\\s*풀어)`,
        "g",
      );
      const hits = line.match(re);
      if (hits) {
        count += hits.length;
        matched.push(...hits);
      }
    }
  }
  if (count > 1) {
    return [
      { kind: "cross_section_overuse", match: `${matched[0]} 외 ${count - 1}건`, line: 1 },
    ];
  }
  return [];
}

/**
 * 고객 질문의 추천 시기(questionTiming 핵심 월)는 장마다 본문 1번 + 마무리 1번까지만 허용.
 * 넘으면 timing_overuse 경고.
 */
export function inspectQuestionTimingOveruse(
  markdown: string,
  questionTiming: string,
): StyleIssue[] {
  if (!questionTiming?.trim()) return [];
  const firstClause = questionTiming.split(/,|·/)[0] ?? questionTiming;
  if (CAUTION_CUE_RE.test(firstClause)) return [];
  const m = /(\d{4}년\s*)?(\d{1,2})\s*월/.exec(firstClause);
  if (!m) return [];
  const targetMonth = Number(m[2]);
  const monthRe = new RegExp(`(?<!\\d)${targetMonth}\\s*월`, "g");

  let bodyCount = 0;
  let closingCount = 0;
  let firstOverLine = 1;

  markdown.split("\n").forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || /^\s*#{1,6}\s/.test(rawLine) || /^\s*📜/.test(rawLine)) return;
    const scrollIdx = rawLine.indexOf("📜");
    const line = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
    const hits = line.match(monthRe);
    if (!hits) return;
    if (/^\s*✅/.test(line)) {
      closingCount += hits.length;
      if (closingCount > 1 && firstOverLine === 1) firstOverLine = idx + 1;
    } else {
      bodyCount += hits.length;
      if (bodyCount > 1 && firstOverLine === 1) firstOverLine = idx + 1;
    }
  });

  if (bodyCount > 1 || closingCount > 1) {
    return [
      {
        kind: "timing_overuse",
        match: `${targetMonth}월(본문 ${bodyCount}·마무리 ${closingCount})`,
        line: firstOverLine,
      },
    ];
  }
  return [];
}

/**
 * 본문 검사 (근거 줄은 jargon·한자오행 등 제외하되 오행 결합 '庚金'과 신살은 금지).
 * 내부 필드명(elementCount·CHART 등)은 근거 줄에서도 금지.
 */
export function inspectSectionIssues(
  markdown: string,
  opts?: {
    jobId?: string;
    name?: string;
    age?: number;
    mainYear?: number;
    allowedSectionIds?: readonly string[];
    daewoon?: readonly DaewoonPillar[];
    currentDaewoonIndex?: number;
    gaewoon?: GaewoonFacts;
    cautionYms?: readonly string[];
    questionTiming?: string;
  },
): StyleIssue[] {
  const { body } = splitEvidenceLines(markdown);
  const issues: StyleIssue[] = [];
  const allLines = markdown.split("\n");

  allLines.forEach((rawLine, idx) => {
    const lineNo = idx + 1;
    issues.push(...scanRes(rawLine, lineNo, "internal_name", INTERNAL_NAME_LEAK));

    const scrollIdx = rawLine.indexOf("📜");
    if (scrollIdx >= 0) {
      const evPart = rawLine.slice(scrollIdx);
      for (const term of EVIDENCE_JARGON) {
        if (evPart.includes(term)) {
          issues.push({ kind: "evidence_jargon", match: term, line: lineNo });
        }
      }
      // 근거 줄에서도 '庚金', '巳火'처럼 오행 한자가 붙은 표기 금지 (순수 간지 '庚辰'은 허용)
      ELEMENT_HANJA.lastIndex = 0;
      let evHanja: RegExpExecArray | null;
      while ((evHanja = ELEMENT_HANJA.exec(evPart)) !== null) {
        issues.push({ kind: "evidence_jargon", match: evHanja[0], line: lineNo });
      }
    }

    const line = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx).trimEnd() : rawLine;
    if (!line) return;

    for (const term of findBodyJargon(line)) {
      issues.push({ kind: "body_jargon", match: term, line: lineNo });
    }
    ELEMENT_HANJA.lastIndex = 0;
    let em: RegExpExecArray | null;
    while ((em = ELEMENT_HANJA.exec(line)) !== null) {
      issues.push({ kind: "element_hanja", match: em[0], line: lineNo });
    }
    issues.push(...scanRes(line, lineNo, "score_leak", SCORE_LEAK));
    // 「...」 사용자 질문 원문 인용은 상대 연도(D_DAY_LEAK) 검사에서 제외
    const lineWithoutQuotes = line.replace(/「[^」\n]*」/g, "");
    issues.push(...scanRes(lineWithoutQuotes, lineNo, "d_day", D_DAY_LEAK));
    for (const m of findDefinitiveReviewMatches(line)) {
      issues.push({ kind: "definitive_review", match: m, line: lineNo });
    }
    issues.push(...scanRes(line, lineNo, "definitive_future", DEFINITIVE_FUTURE));
    issues.push(...scanRes(line, lineNo, "honorific", HONORIFIC_LEAK));
    issues.push(...scanRes(line, lineNo, "meta_rule", META_RULE_LEAK));
    issues.push(...scanRes(line, lineNo, "engine_leak", ENGINE_LEAK));
  });

  issues.push(...inspectDuplicateSentences(markdown));
  issues.push(...inspectNearDuplicateSentences(markdown));

  // E2: 대운·개운·추천/주의 달 충돌 검사는 자동 감사(scripts/audit.ts, src/lib/report/audit-checks.ts)로 옮겼다.
  // 이 값들은 코드 블록·질문 시기 코드 고정으로 만들어지므로 런타임에서는 더 검사하지 않는다.

  if (opts?.mainYear && opts?.allowedSectionIds?.length) {
    issues.push(...inspectCrossSectionOveruse(body, opts.mainYear, opts.allowedSectionIds));
  }

  if (opts?.questionTiming && opts?.jobId !== "answer_futureLetters" && opts?.jobId !== "threeYears") {
    issues.push(...inspectQuestionTimingOveruse(markdown, opts.questionTiming));
  }

  if (opts?.name?.trim()) {
    const vocative = nameWithAYa(opts.name.trim());
    let count = 0;
    for (const line of body.split("\n")) {
      let from = 0;
      while (from < line.length) {
        const i = line.indexOf(vocative, from);
        if (i < 0) break;
        count += 1;
        from = i + vocative.length;
      }
    }
    if (count > 2) {
      issues.push({
        kind: "name_overuse",
        match: `${vocative}×${count}`,
        line: 1,
      });
    }
  }

  return issues;
}

function logStyleWarnings(jobId: string | undefined, issues: StyleIssue[]) {
  if (!isDevLog() || issues.length === 0) return;
  console.warn(
    "section style warnings",
    jobId ?? "",
    issues.map((i) => `${i.kind}:${i.match}@L${i.line}`).join(", "),
  );
}

/**
 * 코드 후처리: 표식 정리, 근거 줄 분리, 내부 이름 제거, 메타 규칙 문장 삭제,
 * 이름 호칭 2회 제한, 나이대 치환·기존 금지어 치환 후 문장 규칙 검사.
 * 남은 교정 대상(용어·단정·D-day 등)은 generateSection에서 Haiku 1회 후 재검사.
 */
export function postprocessSection(
  markdown: string,
  age: number,
  opts?: {
    jobId?: string;
    name?: string;
    asOf?: string;
    /** 나이→연도 변환 기준(출생 연도·대운 시작 나이의 해). 없으면 결제일 기준으로 어림한다 */
    ageYears?: AgeYearMap;
    /** 결제일 이전(지난·진행 중) 달 — 열두 달 블록에서 이 달은 지난 달로 짧게 쓴다 */
    pastYms?: readonly string[];
    /** true면 지난 달 문장을 그 자리에서 바꾸지 않고 둔다(Haiku가 먼저 고쳐 쓰고, 남으면 코드 대체 문장 — jobs/handlers) */
    deferPastMonthFix?: boolean;
    /** 코드가 센 개수(천간 수·오행별 개수·대운 구간 수) — 본문의 개수 주장을 바로잡는다 */
    countFacts?: CountFixFacts;
    /** 좋은 달이 아닌 달(최상급 문장 삭제용) */
    plainYms?: readonly string[];
    mainYear?: number;
    daewoon?: readonly DaewoonPillar[];
    currentDaewoonIndex?: number;
    gaewoon?: GaewoonFacts;
    cautionYms?: readonly string[];
    questionTiming?: string;
    /** 일주 미리보기 문구(첫마디에서 금지) */
    hookLines?: readonly string[];
    /** 일간(중심 글자) 오행의 한글 낱말(쇠·물…). "같은 X 기운" 검증용 */
    dayElementWord?: string;
    /** 분야 장이 배정받은 이후 연도의 평가문(코드 문장). 본문에 글자 그대로 없으면 그 해를 말한 문장을 이 문장으로 바꾼다 */
    yearClauses?: readonly YearClause[];
    /** 고민 칩 값(질문이 없을 때 따옴표 인용을 지우는 데 쓴다) */
    concern?: string;
    /** 기혼이면 새 사람·새 인연을 만나라는 문장을 코드가 지운다 */
    married?: boolean;
    /** 고객이 쓴 질문 원문 — 인용은 「원문」 그대로 */
    question?: string;
    /** 일주 약점 문장(사주명식풀이 밖 장에서 다시 설명하면 지운다) */
    weakness?: readonly string[];
    /** 지정 시 단일 장은 표식 전부 제거, 다중 장은 허용 id 표식만 유지 */
    allowedSectionIds?: readonly string[];
    /**
     * 삭제형 후처리(최적 달 충돌 문장·나이 어림말 문장·작성 지시 문장 삭제). 기본은 끈다 — 감사가 치명을 잡으면
     * 그 장을 다시 생성한다. 재생성 후에도 남았을 때의 마지막 안전망(applyLegacyDeletions)에서만 켠다.
     */
    legacyDeletions?: boolean;
  },
): { markdown: string; styleIssues: StyleIssue[] } {
  let text = markdown;
  // 구조를 가리키는 말("다음 장에서 …", "이 장에서 …", "아래 약점에서 …")은 첫마디 다듬기보다 먼저 지운다(첫마디는 코드 이음말만 남긴다)
  text = stripProcessLeaks(text);
  if (opts?.allowedSectionIds) {
    text = stripDisallowedMarkers(text, opts.allowedSectionIds);
  }
  // 근거 줄을 쓰지 않는 장(재물·직업·연애·결혼·건강·인간관계)은 코드가 근거 줄을 지운다
  const evJob = opts?.jobId ? getSectionJob(opts.jobId) : undefined;
  if (evJob) text = stripEvidenceForJob(text, evJob.sectionIds);
  // 오행 균형 설명은 사주명식풀이 전담(개운법은 한 문장). 모델이 다른 장에 쓰면 코드가 지운다
  if (evJob) text = pruneAfter(text, (t) => stripBalanceForJob(t, evJob.sectionIds, opts?.weakness ?? []));
  // 코드가 정한 최적 달이 아닌 달을 "최적·가장 유리"라 말하는 문장은 지운다(장마다 최적 달이 다르면 안 된다)
  if (opts?.legacyDeletions) text = pruneAfter(text, (t) => stripConflictingBestMonth(t, opts?.questionTiming));
  // 첫마디: 이직 시기는 최적 한 문장, 차선·조심할 달·두 해 정리·미리보기 문구는 지우고 마지막은 다음 장으로 넘기는 문장
  if (opts?.jobId === "intro_letter" && opts.mainYear) {
    text = shapeIntro(text, {
      mainYear: opts.mainYear,
      reviewYear: opts.mainYear - 1,
      hookLines: opts.hookLines ?? [],
      best: opts.questionTiming ? parseBestYm(opts.questionTiming) : null,
    });
  }
  // 다른 장을 가리키거나 "시기를 짚지 않겠다"는 메타 문장은 재생성을 기다리지 않고 코드가 문장째 지운다
  text = pruneAfter(text, (t) => stripMetaRuleSentences(t, META_SECTION_POINTER));
  // 앞부분만 메타인 문장("이 장에서 가장 조심할 건 X")은 "이 장에서 "만 뗀다
  text = text.replace(/이\s*장에서(?:는)?\s+(?=가장|특히|먼저|꼭|제일|무엇보다)/g, "");
  // 분야 장은 자기 분야 평가만 말한다: 그해 전체 톤 표현("조심하며 다지는 해" 등)은 코드가 문장째 지운다
  if (opts?.jobId && ["money", "career", "love", "marriage", "health", "people_gaewoon"].includes(opts.jobId)) {
    const toneRe = [new RegExp(YEAR_TONE_PHRASE_RE.source, "g")];
    text = pruneAfter(text, (t) => stripMetaRuleSentences(t, toneRe));
  }
  // "위에 붙은 목록은 코드가 정리해 둔 거니까" 같은 내부 작성 과정 문장은 코드가 문장째 지운다
  text = pruneAfter(text, (t) => stripMetaRuleSentences(t, [/코드가|엔진이|엔진은|프롬프트/g]));
  text = fixCommonTypos(text);
  text = fixNeoGa(text);
  if (opts?.countFacts) text = fixCountClaims(text, opts.countFacts, opts.jobId);
  // 대운 장: 대운 목록 밖 연도를 지어낸 문장은 코드가 지운다
  if (opts?.jobId === "daewoon" && opts.daewoon?.length) {
    const listed = (opts.daewoon as readonly { startDate?: string; startYear?: number }[]).slice(0, 8);
    const last = listed[listed.length - 1];
    const ly = last ? Number((last.startDate ?? String(last.startYear ?? 0)).slice(0, 4)) : 0;
    text = stripBeyondDaewoonList(text, ly);
  }
  if (opts?.asOf) text = fixNowMonth(text, opts.asOf);
  text = fixBrokenYearLead(text);
  // 연도 치환 뒤 깨진 조사: "2027년든" → "2027년이든"
  text = text.replace(/(\d{4}년)든/g, "$1이든");
  text = fixDoubleParens(text);
  text = fixSpouseSelfCorrection(text);
  // 배우자의 성별은 입력에 없다: 남편·아내는 배우자로. 성별 질문(임신 중)이면 성별이 드러나는 가족 호칭도 중립 말로
  text = neutralizeSpouseTerms(text);
  text = replacePromptTerms(text); // 프롬프트 전용 낱말(결제일·시간표·사실표…)이 새면 고객용 말로
  text = stripProcessLeaks(text);
  if (opts?.yearClauses?.length) text = ensureYearClauses(text, opts.yearClauses);
  // 일·이직 질문이 아닌데 과거 사건 문장에 "이직"이 끼면(질문 유형 불일치) 같은 뜻의 중립 말로 바꾼다
  if (opts?.question?.trim() && parseQuestionIntent(opts.question, null)?.type !== "career") text = text.replace(/이사든\s*이직이든/g, "이사든 환경 변화든");
  text = replaceScoreIdioms(text);
  if (!opts?.question?.trim() && opts?.concern) text = stripChipQuotes(text, opts.concern);
  text = replaceMaterialWord(text);
  // 상대 시간 표현 "이달"은 시기를 "YYYY년 M월"로만 말하는 규칙에 어긋나 "한 달"로 바꾼다("이달에 얼마까지 쓸지" → "한 달에 얼마까지 쓸지")
  text = text.replace(/이달(?=에|의|은|는|부터|까지|도|만)/g, "한 달");
  if (opts?.jobId === "threeYears") text = plainMoneyWordForThreeYears(text);
  text = fixMissingSentenceSpace(text);
  if (opts?.married) text = stripMarriedNewPeople(text);
  if (opts?.question?.trim() && parseQuestionIntent(opts.question, null)?.genderAsk) text = neutralizeGenderedKin(text);
  // 성별 질문 정책: 첫마디와 두 통의 편지에서는 성별(아들·딸·성별)을 아예 꺼내지 않는다. 첫마디는 "이야기는 뒤에서" 한 문장으로만 넘긴다
  if (opts?.question?.trim() && parseQuestionIntent(opts.question, null)?.genderAsk) {
    if (opts.jobId === "intro_letter") {
      text = pruneAfter(text, stripGenderSentences);
      if (!/뒤에서\s*자세히/.test(text)) {
        const lines = text.split("\n");
        const at = lines.findIndex((l) => l.trim() && !/^\s*(?:#|<<<|📜|✅)/.test(l));
        if (at >= 0) lines[at] = `${lines[at].trimEnd()} ${genderPointerSentence(opts.question)}`;
        text = lines.join("\n");
      }
    } else if (opts.jobId && opts.jobId !== "answer_futureLetters") {
      // 질문 장 밖의 분야 장·명식·대운 등에서도 성별을 맞히지 않겠다는 회피 문장은 코드가 문장째 지운다(질문 장의 정책 문장만 남긴다)
      text = pruneAfter(text, stripGenderSentences);
    } else if (opts.jobId === "answer_futureLetters") {
      text = mapJobSegments(text, ["answer", "futureLetters"], (id, seg) => (id === "futureLetters" ? stripGenderSentences(seg) : seg));
    }
  }
  // 질문이 없으면 질문 장에서 질문을 지어 따옴표로 인용하지 않는다(코드가 문장째 지운다)
  if (!opts?.question?.trim() && opts?.jobId === "answer_futureLetters") {
    text = mapJobSegments(text, ["answer", "futureLetters"], (id, seg) => (id === "answer" ? ensureNoQuestionOpener(stripInventedQuestionQuotes(seg), opts?.concern ?? "") : seg));
  }
  text = dropConsecutiveDuplicateSentences(text);
  text = dropAdjacentSimilarSentences(text);
  // 대운 장 본문의 "N살 무렵"은 코드가 연도로 바꾼다(재생성으로도 안 사라지던 나이)
  if (opts?.jobId === "daewoon" && opts.asOf) text = convertDecadeAgesToYears(convertDaewoonAgesToYears(text, age, opts.asOf, opts.ageYears), age, opts.asOf, opts.ageYears);
  // 대운 시작·끝 연도는 대운표(시작 날짜)가 정한다(모든 장)
  if (opts?.daewoon?.length) text = fixDaewoonStartYears(text, opts.daewoon as readonly { startDate?: string; startYear?: number }[], opts.currentDaewoonIndex ?? -1);
  // 연도·나이 쌍은 코드가 정한다(모든 장): "2022년, 57살 무렵" → 연도 − 출생 연도
  if (opts?.ageYears && opts.mainYear) text = fixYearAgePairs(text, opts.ageYears.birthYear, opts.mainYear - 1, opts.mainYear);
  text = fixRedundantEndings(text);
  // 일간과 다른 오행을 "같은 쇠 기운"이라 부르지 않는다
  text = fixSameElementWord(text, opts?.dayElementWord);
  // 대운 장: 나이는 코드가 준 구간 숫자만(어릴 때부터 서른 후반까지 같은 어림말 문장은 지운다)
  if (opts?.legacyDeletions && opts?.jobId === "daewoon") text = pruneAfter(text, stripVagueAgeSentences);
  // 결제일 이전 달을 추천·권유·미래형으로 말하는 문장은 코드가 지운다(지난 달은 과거형으로만)
  if (opts?.plainYms?.length && opts.mainYear) {
    const pl = opts.plainYms;
    const my0 = opts.mainYear;
    text = pruneAfter(text, (t) => stripSuperlativeOnPlainMonths(t, pl, my0));
  }
  if (opts?.pastYms?.length && opts.mainYear && !opts.deferPastMonthFix) {
    const py = opts.pastYms;
    const my = opts.mainYear;
    text = pruneAfter(text, (t) => stripPastMonthFutureSentences(t, py, my));
  }
  if (opts?.jobId === "threeYears" && opts.asOf) {
    text = fixThreeYearsMonthBlocks(text, new Date(opts.asOf).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).slice(0, 7), opts.pastYms);
  }
  // "5월 무렵·쯤·전후·경"처럼 범위를 넓히는 달 표현은 정확한 한 달로 (질문 시기 규칙: 정확한 한 달로만)
  text = text.replace(/(\d{1,2}월)\s*(?:전후|쯤|무렵|경(?![가-힣]))/g, "$1");
  text = fixEvidenceMonthHanja(text);
  text = cleanInlineScrollPrefix(text);
  text = splitInlineEvidence(text);
  text = stripInternalNames(text);
  if (opts?.legacyDeletions) text = pruneAfter(text, stripMetaRuleSentences);
  text = fixQuoteSpacing(text);
  // 모델이 자주 흘리는 전문어는 교정(AI)에 맡기지 않고 코드로 바꾼다 (F 단계 감사에서 교정이 못 고친 사례)
  text = replaceTermWithJosa(text, "원국", "타고난 명식");
  text = replaceTermWithJosa(text, "일간", "중심 글자");
  // "속으로 점수를 깎아 두고" 같은 일상 표현의 '점수'는 내부 점수 노출로 오해되므로 '평가'로 바꾼다
  text = text.replace(/점수를(\s*(?:더|많이|좀)?\s*)(따)/g, "성과를$1$2");
  text = text.replace(/점수가(\s*(?:더|많이|좀)?\s*)(나|높|낮|오르|떨어)/g, "성과가$1$2");
  text = text.replace(/점수를(\s*(?:더|많이|좀)?\s*)(깎|매기|잃|주)/g, "평가를$1$2");
  text = text.replace(/점수가(\s*(?:더|많이|좀)?\s*)(깎|까이|줄|내려|쌓)/g, "평가가$1$2");
  // 상대 시간 표현 "이번 달·지난달·이달"은 달 이름이 아니라 생활 리듬 말로 바꾼다(시기는 YYYY년 M월로만 쓴다)
  text = text.replace(/이번\s*달/g, "이 한 달").replace(/지난달/g, "지난 한 달").replace(/(?<![가-힣])이달(?![가-힣])/g, "이 한 달");
  // "어떤 재료로 짜여"처럼 '재료'가 고객 문장에 새는 표현은 '바탕'으로
  text = text.replace(/(어떤|무슨)\s*재료로/g, "$1 바탕으로");
  text = normalizeMonthLabels(text);
  text = normalizeElementHanja(text);
  text = rewriteEvidenceTenGods(text);
  // 질문 원문 인용은 고객이 쓴 그대로 「」로 감싼다(연도 치환 전에 보호)
  if (opts?.question?.trim()) text = normalizeQuestionQuote(text, opts.question.trim(), opts.asOf);
  if (opts?.asOf) {
    const asOf = opts.asOf;
    // 두 통의 편지는 신년 12월 31일 시점의 글이라 올해·작년·내년을 결제 시점 기준 연도로 바꾸지 않는다
    const sectionIds = evJob?.sectionIds ?? ["_"];
    text = mapJobSegments(text, sectionIds, (id, seg) =>
      id === "futureLetters"
        ? // 편지에는 후회 시나리오를 쓰지 않는다: "후회했을·후회할"은 "아쉬웠을·아쉬울"로
          fixLetterPastHardship(fixLetterSameYear(fixLetterEarlyYears(fixBrokenYearParticles(seg), asOf), opts?.mainYear ?? 0), opts?.mainYear ?? 0, Number(asOf.slice(0, 4))).replace(/후회했을/g, "아쉬웠을").replace(/후회했겠/g, "아쉬웠겠").replace(/후회할/g, "아쉬울")
        : replaceRelativeYears(seg, asOf),
    );
  } else {
    text = fixBrokenYearParticles(text);
  }
  // "'올해'는 2026년이고, 이 해의 테마는…" 같은 정의 문장은 "2026년의 테마는…"으로 매끄럽게
  text = text.replace(/(\d{4})년이고,\s*이\s*해의/g, "$1년의");
  // 이미 한글이 된 오행 말 뒤의 받침 안 맞는 조사 보정("나무과 물는" → "나무와 물은"). "물가·불가"처럼 다른 낱말일 수 있는 것은 건드리지 않는다
  text = text.replace(
    /(?<![가-힣])(나무|쇠)(은|이|을|과)(?![가-힣])|(?<![가-힣])(불|흙|물)(는|를|와)(?![가-힣])/g,
    (m, a?: string, p1?: string, b?: string, p2?: string) => {
      const noun = a ?? b ?? "";
      const p = p1 ?? p2 ?? "";
      const fixed = adjustParticle(noun, p);
      return `${noun}${fixed}`;
    },
  );
  // "물가 필요한"처럼 오행 말 뒤 주격 조사가 받침과 안 맞은 것(물가→물이, 불가→불이). 뒤에 서술어가 올 때만 고친다
  text = text.replace(/(?<![가-힣])(물|불)가(?=\s*(?:필요|부족|없|많|모자라|들어|약|강|세|비어|빠져|아쉬))/g, "$1이");
  text = addEoToBareYear(text);
  // "2027년이야. 이해는 말이…"처럼 "이 해는"이 "이해는"으로 붙은 것(앞 문장에 연도가 있고 뒤가 "~해라서/해야" 꼴일 때만)
  text = text.replace(/(\d{4}년[^.!?\n]{0,40}[.!?]\s*)이해(는|가|의|도)(?=[^.!?]{0,25}해(?:라서|야|인|이야|로))/g, "$1이 해$2");
  // "2026년 남은 2026년 12월"처럼 같은 연도가 겹친 것은 "2026년 남은 12월"로
  text = text.replace(/(\d{4})년\s*남은\s*\1년\s*(\d{1,2}월)/g, "$1년 남은 $2");
  // 편지의 첫 문장은 "…편지를 써."로 고정한다("쓴다"로 나오는 것 보정)
  text = text.replace(/(\d{4}년\s*12월\s*31일의\s*내가[^.!?\n]{0,40}편지를)\s*쓴다/g, "$1 써");
  // 같은 문장이 한 장 안에서 되풀이되면(미리보기 문구를 처음과 끝에 반복 등) 뒤쪽을 지운다. 편지 여는 문장은 예외
  text = pruneAfter(text, (t) => deduplicateSentences(t).markdown);
  text = pruneAfter(text, (t) => deduplicateNearSentences(t).markdown);
  if (opts?.name?.trim()) {
    text = limitNameVocative(text, opts.name, 2);
  }
  if (age >= 40) {
    text = text.replaceAll("썸", "인연");
  }
  if (age >= 60) {
    // ("부모님이나·부모님이라는"처럼 조사가 이어지는 말은 건드리지 않는다. 뒤에 공백이 올 때만)
    text = text.replace(/부모님이(?=\s)(?!\s*계시다면)/g, "부모님이 계시다면");
  }
  for (const re of FORBIDDEN) {
    text = text.replace(re, "가능성이 크다");
  }
  // 후처리가 항목을 지운 뒤에도 "첫 번째 → 세 번째"처럼 번호가 건너뛰지 않게 번호를 이어 붙인다
  text = renumberOrdinals(text);
  text = ensureTerminalPunctuation(text);

  // 질문이 없으면 소제목도 "질문에 대한 답"이 아니다(상대 연도 치환 뒤에 바꿔 "올해"가 그대로 남는다)
  if (!opts?.question?.trim() && opts?.jobId === "answer_futureLetters") {
    text = text.replace(/^###\s*(?:질문에 대한 답|20\d{2}년 짚어 줄 한 가지)\s*$/gm, "### 올해 짚어 줄 한 가지");
  }

  const styleIssues = inspectSectionIssues(text, {
    jobId: opts?.jobId,
    name: opts?.name,
    age,
    mainYear: opts?.mainYear,
    allowedSectionIds: opts?.allowedSectionIds,
    daewoon: opts?.daewoon,
    currentDaewoonIndex: opts?.currentDaewoonIndex,
    gaewoon: opts?.gaewoon,
    cautionYms: opts?.cautionYms,
    questionTiming: opts?.questionTiming,
  });
  logStyleWarnings(opts?.jobId, styleIssues);
  return { markdown: text, styleIssues };
}
