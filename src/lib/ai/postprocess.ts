import {
  BODY_JARGON,
  D_DAY_LEAK,
  DEFINITIVE_FUTURE,
  ELEMENT_HANJA,
  EVIDENCE_JARGON,
  findDefinitiveReviewMatches,
  HONORIFIC_LEAK,
  INTERNAL_NAME_LEAK,
  META_RULE_LEAK,
  SCORE_LEAK,
  type StyleIssue,
} from "./forbidden-phrases";
import { stripDisallowedMarkers } from "./section-split";
import { nameWithAYa } from "../saju/name";
import { SECTION_ORDER, sectionTitle } from "../saju/preview";
import { getReportYears } from "../years";
import {
  GAEWOON_BY_ELEMENT,
  type ElementKo,
  type GaewoonFacts,
} from "../saju/gaewoon";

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
  let text = markdown.replace(/「[^」\n]*」/g, (m) => {
    const idx = quoted.push(m) - 1;
    return `\u0000QUOTE_${idx}\u0000`;
  });

  text = text
    .replace(/(\d{4}년)는(?=[ \t.,!?…\n]|$)/g, "$1은")
    .replace(/(\d{4}년)가(?=[ \t.,!?…\n]|$)/g, "$1이")
    .replace(/(\d{4}년)를(?=[ \t.,!?…\n]|$)/g, "$1을")
    .replace(/(\d{4}년)와(?=[ \t.,!?…\n]|$)/g, "$1과")
    .replace(/(\d{4}년)로(부터|서|써)?(?=[ \t.,!?…\n]|$)/g, "$1으로$2");

  return text.replace(/\u0000QUOTE_(\d+)\u0000/g, (_, i) => quoted[Number(i)] ?? "");
}

function replaceRelativeWordWithParticle(
  text: string,
  word: string,
  yearNum: number,
): string {
  const y = `${yearNum}년`;
  // 조사 변환: 는→은, 가→이, 를→을, 와→과, 로→으로
  let out = text
    .replace(new RegExp(`${word}는(?=[ \\t.,!?…\\n]|$)`, "g"), `${y}은`)
    .replace(new RegExp(`${word}가(?=[ \\t.,!?…\\n]|$)`, "g"), `${y}이`)
    .replace(new RegExp(`${word}를(?=[ \\t.,!?…\\n]|$)`, "g"), `${y}을`)
    .replace(new RegExp(`${word}와(?=[ \\t.,!?…\\n]|$)`, "g"), `${y}과`)
    .replace(new RegExp(`${word}로(부터|서|써)?(?=[ \\t.,!?…\\n]|$)`, "g"), `${y}으로$1`);
  // 그대로 유지하는 조사: 의·도·만·부터·까지·에·에서·에는·에도·엔
  out = out.replace(
    new RegExp(`${word}(의|도|만|부터|까지|에서|에는|에도|에|엔)(?=[ \\t.,!?…\\n]|$)`, "g"),
    `${y}$1`,
  );
  // 연도 뒤 이미 받침 조사가 붙은 경우 (예: 내년은, 내년이, 내년을, 내년과, 내년으로)
  out = out.replace(
    new RegExp(`${word}(은|이|을|과|으로)(?=[ \\t.,!?…\\n]|$)`, "g"),
    `${y}$1`,
  );
  return out;
}

/**
 * 결제일(asOf) 기준 조사 붙은 상대 연도("올해는"/"내년을"/"작년부터" 등)만 실제 연도로 치환한다 (AI 없이 코드 처리).
 * - 조사 없는 단독 "올해/내년/작년"은 치환하지 않고 남겨 교정 대상으로 넘긴다.
 * - "올해(2026년)", "내년 2027년"처럼 이미 연도가 붙어 있으면 중복 없이 한 번만 남기고 조사를 맞춘다.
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

  // 「...」 사용자 질문 원문 인용은 보호
  const quoted: string[] = [];
  let text = markdown.replace(/「[^」\n]*」/g, (m) => {
    const idx = quoted.push(m) - 1;
    return `\u0000QUOTE_${idx}\u0000`;
  });

  // 이미 연도가 붙어 있는 경우 중복 방지 ("올해(2026년)" / "올해 2026년" → "2026년")
  text = text.replace(
    new RegExp(`올해\\s*(?:\\(\\s*${thisYear}년\\s*\\)|${thisYear}년)`, "g"),
    `${thisYear}년`,
  );
  text = text.replace(
    new RegExp(`내년\\s*(?:\\(\\s*${nextYear}년\\s*\\)|${nextYear}년)`, "g"),
    `${nextYear}년`,
  );
  text = text.replace(
    new RegExp(`작년\\s*(?:\\(\\s*${lastYear}년\\s*\\)|${lastYear}년)`, "g"),
    `${lastYear}년`,
  );
  text = text.replace(/올해\s*\(\s*(\d{4}년)\s*\)/g, "$1");
  text = text.replace(/내년\s*\(\s*(\d{4}년)\s*\)/g, "$1");
  text = text.replace(/작년\s*\(\s*(\d{4}년)\s*\)/g, "$1");

  // 조사 붙은 올해/내년/작년만 치환 (단독 올해/내년/작년은 교정 대상으로 남김)
  text = replaceRelativeWordWithParticle(text, "내년", nextYear);
  text = replaceRelativeWordWithParticle(text, "올해", thisYear);
  text = replaceRelativeWordWithParticle(text, "작년", lastYear);

  text = text.replace(/\u0000QUOTE_(\d+)\u0000/g, (_, i) => quoted[Number(i)] ?? "");
  return fixBrokenYearParticles(text);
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
    .replace(/휴식\s*달/g, "쉬어 가는 달");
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
  return markdown
    .replace(
      /([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])([木火土金水])/g,
      (_, gz: string, el: string) => `${gz}(${ELEMENT_HANJA_KO[el] ?? el})`,
    )
    .replace(
      /([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])([목화토금수])(?![가-힣])/g,
      (_, gz: string, el: string) => `${gz}(${ELEMENT_HANJA_KO[el] ?? el})`,
    )
    .replace(/[木火土金水]/g, (ch) => ELEMENT_HANJA_KO[ch] ?? ch);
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

function lineHasMetaRule(text: string): boolean {
  return META_RULE_LEAK.some((re) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

/** "~로 읽어 줘" 같은 규칙 설명 문장은 고치지 말고 통째로 삭제한다. */
export function stripMetaRuleSentences(markdown: string): string {
  const sentenceRe = /[^.!?。…]+(?:[.!?。…]+|$)/g;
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
    if (!lineHasMetaRule(bodyPart)) {
      out.push(line);
      continue;
    }
    const parts = bodyPart.match(sentenceRe) ?? [bodyPart];
    const kept = parts.filter((p) => !lineHasMetaRule(p));
    const rebuilt = kept.join("").replace(/[ \t]{2,}/g, " ").trim();
    if (rebuilt && evPart) out.push(`${rebuilt}\n${evPart}`);
    else if (rebuilt) out.push(rebuilt);
    else if (evPart) out.push(evPart);
    // 줄 전체가 규칙 설명 문장이었으면 줄 자체를 생략
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * 장마다 이름 호칭("테스트야" 형태)을 처음 maxCount번만 남기고,
 * 그 이후는 호칭만 지운다(문장은 유지). 근거 줄(📜 이후)은 건드리지 않는다.
 */
export function limitNameVocative(markdown: string, name: string, maxCount = 2): string {
  const trimmedName = name.trim();
  if (!trimmedName) return markdown;
  const vocative = nameWithAYa(trimmedName);
  const esc = escapeRegExp(vocative);
  const tokenRe = new RegExp(
    `,\\s*${esc}(?=[.!?。])|,\\s*${esc},\\s*|${esc}\\s*[,!]\\s*|,\\s*${esc}(?=\\s|$)|${esc}\\s+|${esc}`,
    "g",
  );
  let seen = 0;

  return markdown
    .split("\n")
    .map((line) => {
      if (!line.includes(vocative)) return line;
      const scrollIdx = line.indexOf("📜");
      const bodyPart = scrollIdx >= 0 ? line.slice(0, scrollIdx) : line;
      const evPart = scrollIdx >= 0 ? line.slice(scrollIdx) : "";
      if (!bodyPart.includes(vocative)) return line;

      tokenRe.lastIndex = 0;
      const cleaned = bodyPart.replace(tokenRe, (match) => {
        seen += 1;
        if (seen <= maxCount) return match;
        // 양쪽 쉼표(", 테스트야, ")는 쉼표 하나(", ")만 남긴다
        if (/^,\s*.*,\s*$/.test(match)) return ", ";
        return "";
      });

      const normalized = cleaned
        .replace(/([:：])\s{2,}/g, "$1 ")
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\s+([,.!?。])/g, "$1")
        .replace(/^\s+/, (ws) => (bodyPart.startsWith(" ") ? ws : ""))
        .trimEnd();

      return evPart ? `${normalized}${normalized ? " " : ""}${evPart}` : normalized;
    })
    .join("\n");
}

const STEM_KO = ["갑", "을", "병", "정", "무", "기", "경", "신", "임", "계"] as const;
const STEM_HANJA = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const;
const BRANCH_KO = ["자", "축", "인", "묘", "진", "사", "오", "미", "신", "유", "술", "해"] as const;
const BRANCH_HANJA = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const;

const STEM_TO_HANJA: Record<string, string> = Object.fromEntries([
  ...STEM_KO.map((k, i) => [k, STEM_HANJA[i]]),
  ...STEM_HANJA.map((h) => [h, h]),
]);
const BRANCH_TO_HANJA: Record<string, string> = Object.fromEntries([
  ...BRANCH_KO.map((k, i) => [k, BRANCH_HANJA[i]]),
  ...BRANCH_HANJA.map((h) => [h, h]),
]);

export type DaewoonPillar = { stem: string; branch: string; startAge?: number };

function isDevLog(): boolean {
  return process.env.NODE_ENV !== "production";
}

const SENTENCE_SPLIT_RE = /[^.!?。…]+(?:[.!?。…]+|$)/g;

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
    if (!trimmed || /^\s*#{1,6}\s/.test(rawLine) || /^\s*📜/.test(rawLine)) {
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

function normalizeStem(raw: string): string | null {
  return STEM_TO_HANJA[raw] ?? null;
}

function normalizeBranch(raw: string): string | null {
  return BRANCH_TO_HANJA[raw] ?? null;
}

function daewoonKey(stem: string, branch: string): string {
  return `${stem}${branch}`;
}

/**
 * 본문의 대운 간지·「대운이 X로 바뀌」가 ChartFacts.daewoon 순서와 맞는지 검사.
 * - 간지 표기(甲申·을유 등)가 목록에 없으면 mismatch
 * - 「대운이 {천간}으로 바뀌」는 다음(또는 언급 가능한) 대운 천간과 다르면 mismatch
 */
export function inspectDaewoonMismatches(
  body: string,
  daewoon: readonly DaewoonPillar[],
  opts?: { currentDaewoonIndex?: number },
): StyleIssue[] {
  if (!daewoon.length) return [];
  const issues: StyleIssue[] = [];
  const allowed = new Set(
    daewoon.map((d) => daewoonKey(normalizeStem(d.stem) ?? d.stem, normalizeBranch(d.branch) ?? d.branch)),
  );
  const allowedStems = new Set(daewoon.map((d) => normalizeStem(d.stem) ?? d.stem));
  const idx = opts?.currentDaewoonIndex ?? -1;
  const next =
    idx >= 0 && idx + 1 < daewoon.length
      ? daewoon[idx + 1]
      : idx < 0 && daewoon[0]
        ? daewoon[0]
        : null;
  const nextStem = next ? (normalizeStem(next.stem) ?? next.stem) : null;

  const lines = body.split("\n");
  /** "甲申 대운" / "을유대운" / "대운 乙酉" 만 — 십신(정인)·월간지 오탐 방지 */
  const labeledDaewoonRe =
    /([甲乙丙丁戊己庚辛壬癸갑을병정무기경신임계])\s*([子丑寅卯辰巳午未申酉戌亥자축인묘진사오미신유술해])\s*대운|대운\s*([甲乙丙丁戊己庚辛壬癸갑을병정무기경신임계])\s*([子丑寅卯辰巳午未申酉戌亥자축인묘진사오미신유술해])/g;
  const changeRe =
    /대운이\s*([甲乙丙丁戊己庚辛壬癸갑을병정무기경신임계])(?:\s*([子丑寅卯辰巳午未申酉戌亥자축인묘진사오미신유술해]))?\s*(?:으로|로)\s*바뀌/g;

  lines.forEach((line, i) => {
    const lineNo = i + 1;
    labeledDaewoonRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = labeledDaewoonRe.exec(line)) !== null) {
      const stemRaw = m[1] ?? m[3];
      const branchRaw = m[2] ?? m[4];
      const stem = normalizeStem(stemRaw);
      const branch = normalizeBranch(branchRaw);
      if (!stem || !branch) continue;
      const key = daewoonKey(stem, branch);
      if (!allowed.has(key)) {
        issues.push({ kind: "daewoon_mismatch", match: m[0], line: lineNo });
      }
    }

    changeRe.lastIndex = 0;
    let cm: RegExpExecArray | null;
    while ((cm = changeRe.exec(line)) !== null) {
      const stem = normalizeStem(cm[1]);
      if (!stem) continue;
      const branch = cm[2] ? normalizeBranch(cm[2]) : null;
      if (branch) {
        const key = daewoonKey(stem, branch);
        if (!allowed.has(key) || (nextStem && stem !== nextStem)) {
          issues.push({ kind: "daewoon_mismatch", match: cm[0], line: lineNo });
        }
      } else if (nextStem && stem !== nextStem) {
        issues.push({ kind: "daewoon_mismatch", match: cm[0], line: lineNo });
      } else if (!nextStem && !allowedStems.has(stem)) {
        issues.push({ kind: "daewoon_mismatch", match: cm[0], line: lineNo });
      }
    }
  });

  return issues;
}

/**
 * 개운 추천 문장·개운법 장에서만 색·방위·계절 불일치를 본다.
 * "2027년 봄에 이동", "한여름에는 열이 올라" 같은 시기 서술은 통과.
 * (숫자는 본문에 흔해서 제외)
 */
const GAEWOON_RECO_CUE =
  /개운|(?:맞는\s*)?색|방향|숫자|계절|곁에\s*두|가까이|추천|입는|입고|쓰면|소품|옷/;

const COLOR_COMPOUNDS = ["붉은색", "푸른색", "검은색", "하얀색", "노란색", "초록색", "남색"] as const;
const SEASON_COMPOUNDS = [
  "한여름",
  "초여름",
  "늦여름",
  "한겨울",
  "초겨울",
  "늦겨울",
  "올봄",
  "이른봄",
  "초봄",
  "늦봄",
  "한가을",
  "초가을",
  "늦가을",
] as const;
const SEASON_TERMS = new Set(["봄", "여름", "가을", "겨울", "환절기"]);

export function lineHasGaewoonRecoCue(line: string): boolean {
  return GAEWOON_RECO_CUE.test(line);
}

function isEmbeddedInCompound(
  line: string,
  term: string,
  i: number,
  compounds: readonly string[],
): boolean {
  return compounds.some((c) => {
    if (c === term || !c.includes(term)) return false;
    const start = i - c.indexOf(term);
    return start >= 0 && line.slice(start, start + c.length) === c;
  });
}

export function lineHasStandaloneTerm(line: string, term: string): boolean {
  const compounds: readonly string[] = SEASON_TERMS.has(term)
    ? [...COLOR_COMPOUNDS, ...SEASON_COMPOUNDS]
    : COLOR_COMPOUNDS;
  let from = 0;
  while (from <= line.length) {
    const i = line.indexOf(term, from);
    if (i < 0) return false;
    if (isEmbeddedInCompound(line, term, i, compounds)) {
      from = i + term.length;
      continue;
    }
    if (SEASON_TERMS.has(term)) {
      // 계절 추천으로 명시된 경우만 (계절은 겨울 / 겨울의 결을 곁에)
      const asReco =
        new RegExp(`계절은\\s*${term}`).test(line) ||
        new RegExp(`${term}\\s*(?:의\\s*)?결을\\s*곁`).test(line) ||
        ( /개운/.test(line) &&
          new RegExp(`(?:맞는|추천|곁에).{0,12}${term}|${term}.{0,12}(?:곁에|추천)`).test(line) );
      if (!asReco) {
        from = i + term.length;
        continue;
      }
    }
    return true;
  }
  return false;
}

export function inspectGaewoonMismatches(
  body: string,
  gaewoon: GaewoonFacts,
): StyleIssue[] {
  const allowed = new Set<string>([
    ...gaewoon.colors,
    ...gaewoon.directions,
    gaewoon.season,
  ]);
  const foreign: string[] = [];
  for (const el of Object.keys(GAEWOON_BY_ELEMENT) as ElementKo[]) {
    if (el === gaewoon.element) continue;
    const row = GAEWOON_BY_ELEMENT[el];
    for (const c of row.colors) {
      if (!allowed.has(c) && !foreign.includes(c)) foreign.push(c);
    }
    for (const d of row.directions) {
      if (!allowed.has(d) && !foreign.includes(d)) foreign.push(d);
    }
    if (!allowed.has(row.season) && !foreign.includes(row.season)) {
      foreign.push(row.season);
    }
  }
  const issues: StyleIssue[] = [];
  const lines = body.split("\n");
  let inGaewoonSection = false;
  lines.forEach((line, idx) => {
    if (/<<<SAJU:gaewoon>>>/i.test(line) || /^#{1,3}\s*개운법/.test(line)) {
      inGaewoonSection = true;
    } else if (/<<<SAJU:[a-zA-Z]+>>>/.test(line) || /^##\s+\S/.test(line)) {
      if (!/^#{1,3}\s*개운법/.test(line)) inGaewoonSection = false;
    }
    // 개운법 장 전체, 또는 다른 장의 개운 추천 문장만
    if (!inGaewoonSection && !lineHasGaewoonRecoCue(line)) return;
    for (const term of foreign) {
      if (lineHasStandaloneTerm(line, term)) {
        issues.push({ kind: "gaewoon_mismatch", match: term, line: idx + 1 });
      }
    }
  });
  return issues;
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
    if (!trimmed || /^\s*#{1,6}\s/.test(rawLine) || /^\s*📜/.test(rawLine)) {
      outLines.push(rawLine);
      if (/^\s*#{1,6}\s/.test(rawLine)) prevSent = "";
      return;
    }
    const scrollIdx = rawLine.indexOf("📜");
    const bodyPart = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
    const evPart = scrollIdx >= 0 ? rawLine.slice(scrollIdx) : "";
    const parts = bodyPart.match(/[^.!?。…]+(?:[.!?。…]+|$)/g) ?? [bodyPart];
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
    const rebuilt = kept.join(" ").trim();
    if (rebuilt || evPart) {
      outLines.push(evPart ? `${rebuilt}${rebuilt ? " " : ""}${evPart}` : rebuilt);
    }
  });

  return { markdown: outLines.join("\n"), removed };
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
    if (!trimmed || /^\s*#{1,6}\s/.test(rawLine) || /^\s*📜/.test(rawLine)) return;
    const scrollIdx = rawLine.indexOf("📜");
    const bodyPart = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
    const parts = bodyPart.match(/[^.!?。…]+(?:[.!?。…]+|$)/g) ?? [bodyPart];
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

/** 대운 장의 'N세' 표현이 대운 시작 나이나 현재 나이와 다르면 daewoon_age_mismatch 경고 */
export function inspectDaewoonAgeMismatches(
  body: string,
  daewoon: readonly DaewoonPillar[],
  currentAge?: number,
): StyleIssue[] {
  const allowedAges = new Set<number>();
  if (typeof currentAge === "number") allowedAges.add(currentAge);
  for (const d of daewoon) {
    if (typeof d.startAge === "number") allowedAges.add(d.startAge);
  }
  if (allowedAges.size === 0) return [];

  const issues: StyleIssue[] = [];
  const ageRe = /(\d{1,2})\s*세/g;
  body.split("\n").forEach((line, i) => {
    ageRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ageRe.exec(line)) !== null) {
      const age = Number(m[1]);
      if (!allowedAges.has(age)) {
        issues.push({ kind: "daewoon_age_mismatch", match: m[0], line: i + 1 });
      }
    }
  });
  return issues;
}

/**
 * 모든 장 검사: "N세 대운" 또는 "N세 구간"에서 N이 대운 시작 나이가 아니면 daewoon_age_mismatch 경고.
 */
export function inspectDaewoonLabelAgeMismatches(
  body: string,
  daewoon: readonly DaewoonPillar[],
): StyleIssue[] {
  const startAges = new Set<number>();
  for (const d of daewoon) {
    if (typeof d.startAge === "number") startAges.add(d.startAge);
  }
  if (startAges.size === 0) return [];

  const issues: StyleIssue[] = [];
  const re = /(\d{1,2})\s*세\s*(?:대운|구간)/g;
  body.split("\n").forEach((line, i) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      const age = Number(m[1]);
      if (!startAges.has(age)) {
        issues.push({ kind: "daewoon_age_mismatch", match: m[0], line: i + 1 });
      }
    }
  });
  return issues;
}

const CAUTION_CUE_RE = /피해|피하|조심|주의|금지|보류/;
const RECOMMEND_CUE_RE = /차선|추천|좋아|좋은\s*달|움직여|최적/;

function extractMonthNumbersInSegment(seg: string): number[] {
  const out = new Set<number>();
  for (const m of seg.matchAll(/(\d{1,2})\s*~\s*(\d{1,2})\s*월/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a >= 1 && b <= 12 && a <= b) {
      for (let x = a; x <= b; x++) out.add(x);
    }
  }
  for (const m of seg.matchAll(/(?<!\d)(\d{1,2})\s*월/g)) {
    const x = Number(m[1]);
    if (x >= 1 && x <= 12) out.add(x);
  }
  return [...out];
}

/**
 * 단일 장 안에서 주의 달(cautionYms)을 추천·차선·좋아·움직여와 함께 쓰면 month_conflict 경고.
 */
export function inspectSectionMonthConflicts(
  markdown: string,
  cautionYms: readonly string[],
): StyleIssue[] {
  if (cautionYms.length === 0) return [];
  const cautionMonths = new Set(cautionYms.map((ym) => Number(ym.slice(5, 7))));
  const issues: StyleIssue[] = [];
  const lines = markdown.split("\n");

  lines.forEach((rawLine, idx) => {
    const scrollIdx = rawLine.indexOf("📜");
    const line = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
    if (!line.trim() || /^\s*#{1,6}\s/.test(line)) return;
    for (const seg of line.split(/[.!?。]|(?<=,|지만|는데)\s+/)) {
      if (!RECOMMEND_CUE_RE.test(seg) || CAUTION_CUE_RE.test(seg)) continue;
      for (const mo of extractMonthNumbersInSegment(seg)) {
        if (cautionMonths.has(mo)) {
          issues.push({ kind: "month_conflict", match: `${mo}월`, line: idx + 1 });
        }
      }
    }
  });
  return issues;
}

/**
 * 리포트 전체 검사: 한 장에서 '피해/조심/주의/금지'라고 한 달이
 * 다른 장에서 '차선/추천/좋아/움직여'와 함께 나오면 month_conflict 경고를 낸다.
 */
export function inspectReportMonthConflicts(
  sections: Record<string, string>,
): { sectionId: string; issue: StyleIssue }[] {
  const cautionedBySection = new Map<number, Set<string>>();

  for (const [secId, md] of Object.entries(sections)) {
    for (const rawLine of md.split("\n")) {
      const scrollIdx = rawLine.indexOf("📜");
      const line = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
      if (!line.trim() || /^\s*#{1,6}\s/.test(line)) continue;
      for (const seg of line.split(/[.!?。]|(?<=,|지만|는데)\s+/)) {
        if (!CAUTION_CUE_RE.test(seg)) continue;
        for (const mo of extractMonthNumbersInSegment(seg)) {
          const set = cautionedBySection.get(mo) ?? new Set<string>();
          set.add(secId);
          cautionedBySection.set(mo, set);
        }
      }
    }
  }

  const conflicts: { sectionId: string; issue: StyleIssue }[] = [];
  for (const [secId, md] of Object.entries(sections)) {
    const lines = md.split("\n");
    lines.forEach((rawLine, idx) => {
      const scrollIdx = rawLine.indexOf("📜");
      const line = scrollIdx >= 0 ? rawLine.slice(0, scrollIdx) : rawLine;
      if (!line.trim() || /^\s*#{1,6}\s/.test(line)) return;
      for (const seg of line.split(/[.!?。]|(?<=,|지만|는데)\s+/)) {
        if (!RECOMMEND_CUE_RE.test(seg) || CAUTION_CUE_RE.test(seg)) continue;
        for (const mo of extractMonthNumbersInSegment(seg)) {
          const sources = cautionedBySection.get(mo);
          if (!sources) continue;
          const otherSectionHasCaution = [...sources].some((s) => s !== secId);
          if (otherSectionHasCaution) {
            conflicts.push({
              sectionId: secId,
              issue: { kind: "month_conflict", match: `${mo}월`, line: idx + 1 },
            });
          }
        }
      }
    });
  }
  return conflicts;
}

/** 다른 장(고객용 목차 제목) 언급이 장마다 1번을 넘으면 cross_section_overuse 경고 */
export function inspectCrossSectionOveruse(
  body: string,
  mainYear: number,
  currentSectionIds: readonly string[],
): StyleIssue[] {
  const currentSet = new Set(currentSectionIds);
  const otherTitles = SECTION_ORDER.filter((id) => !currentSet.has(id)).map((id) =>
    sectionTitle(id, mainYear),
  );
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

    for (const term of BODY_JARGON) {
      if (line.includes(term)) {
        issues.push({ kind: "body_jargon", match: term, line: lineNo });
      }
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
  });

  issues.push(...inspectDuplicateSentences(markdown));
  issues.push(...inspectNearDuplicateSentences(markdown));

  if (opts?.daewoon?.length) {
    issues.push(
      ...inspectDaewoonMismatches(body, opts.daewoon, {
        currentDaewoonIndex: opts.currentDaewoonIndex,
      }),
    );
    issues.push(...inspectDaewoonLabelAgeMismatches(body, opts.daewoon));
    if (opts.jobId === "daewoon") {
      issues.push(...inspectDaewoonAgeMismatches(body, opts.daewoon, opts.age));
    }
  }

  if (opts?.gaewoon) {
    issues.push(...inspectGaewoonMismatches(body, opts.gaewoon));
  }

  if (opts?.cautionYms?.length) {
    issues.push(...inspectSectionMonthConflicts(markdown, opts.cautionYms));
  }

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
    mainYear?: number;
    daewoon?: readonly DaewoonPillar[];
    currentDaewoonIndex?: number;
    gaewoon?: GaewoonFacts;
    cautionYms?: readonly string[];
    questionTiming?: string;
    /** 지정 시 단일 장은 표식 전부 제거, 다중 장은 허용 id 표식만 유지 */
    allowedSectionIds?: readonly string[];
  },
): { markdown: string; styleIssues: StyleIssue[] } {
  let text = markdown;
  if (opts?.allowedSectionIds) {
    text = stripDisallowedMarkers(text, opts.allowedSectionIds);
  }
  text = cleanInlineScrollPrefix(text);
  text = splitInlineEvidence(text);
  text = stripInternalNames(text);
  text = stripMetaRuleSentences(text);
  // 모델이 자주 흘리는 전문어는 교정(AI)에 맡기지 않고 코드로 바꾼다 (F 단계 감사에서 교정이 못 고친 사례)
  text = text.replaceAll("원국", "타고난 명식");
  text = normalizeMonthLabels(text);
  text = normalizeElementHanja(text);
  text = rewriteEvidenceTenGods(text);
  if (opts?.asOf) {
    text = replaceRelativeYears(text, opts.asOf);
  } else {
    text = fixBrokenYearParticles(text);
  }
  const nearDedup = deduplicateNearSentences(text);
  text = nearDedup.markdown;
  if (opts?.name?.trim()) {
    text = limitNameVocative(text, opts.name, 2);
  }
  if (age >= 40) {
    text = text.replaceAll("썸", "인연");
  }
  if (age >= 60) {
    text = text.replace(/부모님이(?!\s*계시다면)/g, "부모님이 계시다면");
  }
  for (const re of FORBIDDEN) {
    text = text.replace(re, "가능성이 크다");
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
