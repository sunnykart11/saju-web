/**
 * 문장 규칙 위반 문장만 Haiku로 1회 교정.
 * 📜 근거 줄·score_leak·honorific·name_overuse는 교정 대상에서 제외.
 * 1문장 유지·마크다운 서식 유지·핵심 정보 유지·교정 후 금지어 잔존 시 폐기.
 * meta_rule("~로 읽어 줘" 등 규칙 설명 문장)은 고치지 않고 빈 문자열("")로 통째 삭제 허용.
 */
import { sentRe } from "./sentence-src";
import {
  findBodyJargon,
  D_DAY_LEAK,
  DEFINITIVE_FUTURE,
  EVIDENCE_JARGON,
  findDefinitiveReviewMatches,
  INTERNAL_NAME_LEAK,
  META_RULE_LEAK,
  type StyleIssue,
  type StyleIssueKind,
} from "./forbidden-phrases";
import { sentenceSimilarity } from "./postprocess";

/**
 * E1: 교정 대상 축소. 모델이 문장으로 만드는 품질 문제만 남긴다.
 * 빠진 것: evidence_jargon(근거 줄·열두 달은 코드가 생성), internal_name(코드가 제거),
 * month_conflict(질문 시기·달 목록을 코드가 정합화), d_day(프롬프트·연도 치환). 감사가 계속 검사한다.
 */
export const CORRECTABLE_STYLE_KINDS: ReadonlySet<StyleIssueKind> = new Set([
  "body_jargon",
  "definitive_review",
  "definitive_future",
  "meta_rule",
  // 엔진 재료의 판정 투("해로운 쪽이 풀리는 방향이야")가 본문에 그대로 나온 문장은 이 사람의 생활 말로 다시 쓴다
  "engine_leak",
  // 올해·내년·작년·이번 달처럼 코드가 안전하게 바꾸지 못한 상대 시간(문장에 다른 연도가 있는 경우 등)
  "d_day",
]);

export type StyleRewrite = { before: string; after: string };

export type CorrectableSentence = {
  id: number;
  text: string;
  prev: string;
  next: string;
  start: number;
  end: number;
  /** 📜 근거 줄 여부 (근거 줄은 간지 한자 허용, 일간·십신만 쉬운 말로) */
  isEvidence?: boolean;
};

const EVIDENCE_LINE = /^\s*📜\s*근거/;
const HEADING_LINE = /^\s*#{1,6}\s/;

export function evidenceHasCorrectableIssue(text: string): boolean {
  for (const term of EVIDENCE_JARGON) {
    if (text.includes(term)) return true;
  }
  for (const re of INTERNAL_NAME_LEAK) {
    re.lastIndex = 0;
    if (re.test(text)) return true;
  }
  return false;
}

/** 문장 단위 분할 (오프셋 보존). 제목·빈 줄은 제외, 근거 줄은 evidence_jargon·오행결합·internal_name 수집. */
export function collectCorrectableSentences(
  markdown: string,
  opts?: { cautionYms?: readonly string[] },
): CorrectableSentence[] {
  void opts; // cautionYms는 더 이상 쓰지 않는다(E1)
  const bodySentences: { text: string; start: number; end: number; isEvidence: boolean }[] = [];
  let offset = 0;
  const lines = markdown.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineStart = offset;
    const sep = i < lines.length - 1 ? 1 : 0;
    offset += line.length + sep;

    if (HEADING_LINE.test(line) || !line.trim()) continue;

    if (EVIDENCE_LINE.test(line)) {
      const leading = line.match(/^\s*/)?.[0].length ?? 0;
      const trailing = line.match(/\s*$/)?.[0].length ?? 0;
      const core = line.slice(leading, line.length - trailing);
      if (core.length > 0) {
        bodySentences.push({
          text: core,
          start: lineStart + leading,
          end: lineStart + line.length - trailing,
          isEvidence: true,
        });
      }
      continue;
    }

    // 같은 줄에 📜가 붙어 있으면 📜 이전 본문만 수집
    const scrollIdx = line.indexOf("📜");
    const scanLine = scrollIdx >= 0 ? line.slice(0, scrollIdx) : line;
    if (!scanLine.trim()) continue;

    const parts = splitSentences(scanLine);
    let local = 0;
    for (const part of parts) {
      const leading = part.match(/^\s*/)?.[0].length ?? 0;
      const trailing = part.match(/\s*$/)?.[0].length ?? 0;
      const core = part.slice(leading, part.length - trailing);
      const absStart = lineStart + local + leading;
      const absEnd = lineStart + local + part.length - trailing;
      if (core.length > 0 && isSubstanceSentence(core)) {
        bodySentences.push({
          text: core,
          start: absStart,
          end: absEnd,
          isEvidence: false,
        });
      } else if (core.length > 0 && bodySentences.length > 0) {
        // 마침표 뒤 남은 ** 닫힘 등은 직전 문장에 붙인다
        const prev = bodySentences[bodySentences.length - 1]!;
        if (!prev.isEvidence && (prev.end === absStart || prev.end + leading === absStart)) {
          prev.text = markdown.slice(prev.start, absEnd);
          prev.end = absEnd;
        }
      }
      local += part.length;
    }
  }

  // 두 통의 편지(futureLetters 구간)는 신년 12월 31일 시점의 글이라 올해·작년·내년이 맞다 → 상대 시간 검사 제외
  const markers = [...markdown.matchAll(/<<<\s*SAJU\s*:([^>\n]+)>>>/g)].map((m) => ({ at: m.index ?? 0, id: m[1].trim() }));
  const inLetters = (pos: number) => {
    let cur = "";
    for (const mk of markers) {
      if (mk.at <= pos) cur = mk.id;
      else break;
    }
    return cur === "futureLetters";
  };
  const flagged: CorrectableSentence[] = [];
  let id = 0;
  for (let i = 0; i < bodySentences.length; i++) {
    const s = bodySentences[i];
    const hasIssue = s.isEvidence ? false : sentenceHasCorrectableIssue(s.text, { relative: !inLetters(s.start) });
    if (!hasIssue) continue;
    flagged.push({
      id: id++,
      text: s.text,
      prev: i > 0 ? bodySentences[i - 1].text : "",
      next: i < bodySentences.length - 1 ? bodySentences[i + 1].text : "",
      start: s.start,
      end: s.end,
      isEvidence: s.isEvidence,
    });
  }
  return flagged;
}

export function splitSentences(line: string): string[] {
  const parts: string[] = [];
  const re = sentRe();
  let m: RegExpExecArray | null;
  let last = 0;
  while ((m = re.exec(line)) !== null) {
    parts.push(m[0]);
    last = m.index + m[0].length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts.length > 0 ? parts : [line];
}

/** 마크다운 기호만 남은 조각은 문장으로 치지 않음 (**문장.** 닫힘 등) */
function isSubstanceSentence(text: string): boolean {
  return text.replace(/[*_`~>#\-\s]/g, "").length > 0;
}

export function countSentences(text: string): number {
  return splitSentences(text)
    .map((s) => s.trim())
    .filter(isSubstanceSentence).length;
}

function sharesLongSubstring(haystack: string, needle: string, minLen = 10): boolean {
  const a = haystack.trim();
  const b = needle.trim();
  if (!a || !b) return false;
  // 교정문이 다음 문장에 통째로 들어가거나 그 반대면 반복
  if (a.length >= 8 && b.includes(a)) return true;
  if (b.length >= 8 && a.includes(b)) return true;
  const n = b.length >= a.length ? b : a;
  const h = b.length >= a.length ? a : b;
  if (n.length < minLen) return false;
  for (let i = 0; i <= n.length - minLen; i++) {
    if (h.includes(n.slice(i, i + minLen))) return true;
  }
  return false;
}

function markdownSignature(s: string): string {
  return [
    (s.match(/\*\*/g) ?? []).length,
    (s.match(/__/g) ?? []).length,
    (s.match(/`/g) ?? []).length,
    (s.match(/^\s*[-*]\s/gm) ?? []).length,
    (s.match(/#{1,6}\s/g) ?? []).length,
  ].join(":");
}

function keyFacts(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\d{4}년|\d{1,2}월|\d{4}-\d{2}/g)) out.push(m[0]);
  return out;
}

function hasDefinitive(text: string): boolean {
  if (findDefinitiveReviewMatches(text).length > 0) return true;
  for (const re of DEFINITIVE_FUTURE) {
    re.lastIndex = 0;
    if (re.test(text)) return true;
  }
  return false;
}

export function sentenceHasMetaRule(text: string): boolean {
  for (const re of META_RULE_LEAK) {
    re.lastIndex = 0;
    if (re.test(text)) return true;
  }
  return false;
}

/** 따옴표 짝이 맞는가(" 는 짝수, “ ” 는 같은 수) */
export function quotesBalanced(t: string): boolean {
  return (t.match(/"/g) ?? []).length % 2 === 0 && (t.match(/“/g) ?? []).length === (t.match(/”/g) ?? []).length;
}

/** 1문장·서식·핵심 정보·앞뒤 문장 비반복 (meta_rule 문장은 통째 삭제 "" 허용, 근거 줄은 간지 한자 허용) */
export function isAcceptableRewrite(
  before: string,
  after: string,
  next = "",
  prev = "",
): boolean {
  const trimmed = after.trim();
  const isEvidence = EVIDENCE_LINE.test(before);
  if (trimmed === "") {
    return !isEvidence && sentenceHasMetaRule(before);
  }
  if (trimmed === before.trim()) return false;
  if (isEvidence) {
    if (!EVIDENCE_LINE.test(trimmed)) return false;
    if (trimmed.includes("\n")) return false;
    if (trimmed.length > Math.max(before.length * 2.5, before.length + 40)) return false;
    if (evidenceHasCorrectableIssue(trimmed)) return false;
    return true;
  }
  // 따옴표가 짝이 안 맞게 되는 교정은 폐기(문장이 잘린 채 남는 일을 막는다)
  if (!quotesBalanced(trimmed) && quotesBalanced(before)) return false;
  if (countSentences(trimmed) !== 1) return false;
  if (trimmed.length > Math.max(before.length * 2.5, before.length + 40)) return false;
  if (next && (sharesLongSubstring(trimmed, next) || sentenceSimilarity(trimmed, next) >= 0.8)) {
    return false;
  }
  if (prev && sentenceSimilarity(trimmed, prev) >= 0.8) {
    return false;
  }
  if (markdownSignature(before) !== markdownSignature(trimmed)) return false;
  for (const fact of keyFacts(before)) {
    if (!trimmed.includes(fact)) return false;
  }
  // 원문에 없던 단정 표현이 새로 생기면 폐기
  if (!hasDefinitive(before) && hasDefinitive(trimmed)) return false;
  // 교정 후에도 금지 용어가 남으면 실패(폐기)
  if (sentenceHasCorrectableIssue(trimmed)) return false;
  return true;
}

export function sentenceHasCorrectableIssue(text: string, opts: { relative?: boolean } = {}): boolean {
  if (findBodyJargon(text).length > 0) return true;
  if (opts.relative !== false) {
    const noQuote = text.replace(/「[^」\n]*」/g, "");
    for (const re of D_DAY_LEAK) {
      re.lastIndex = 0;
      if (re.test(noQuote)) return true;
    }
  }
  if (findDefinitiveReviewMatches(text).length > 0) return true;
  for (const re of [...DEFINITIVE_FUTURE, ...META_RULE_LEAK]) {
    re.lastIndex = 0;
    if (re.test(text)) return true;
  }
  return false;
}

export type RewriteContext = {
  /** 결제일 표기 예: "2026년 11월 29일" */
  payDateLabel: string;
  reviewYear: number;
  mainYear: number;
};

export function buildStyleRewriteUserPrompt(sentences: CorrectableSentence[], ctx?: RewriteContext): string {
  const blocks = sentences.map((s) => {
    const lines = [
      `### id=${s.id}`,
      s.prev ? `앞: ${s.prev}` : "앞: (없음)",
      `대상: ${s.text}`,
      s.next ? `뒤: ${s.next}` : "뒤: (없음)",
    ];
    return lines.join("\n");
  });
  return [
    "아래 문장만 문장 규칙에 맞게 고쳐라. 의미·말투·마크다운 서식(**굵게**, 목록)은 유지하고 위반만 고쳐.",
    "중요: 각 id마다 고친 결과는 정확히 한 문장(규칙 설명 문장 삭제 시만 빈 문자열 \"\"). 문장을 둘로 나누거나 앞·뒤 문장 내용을 끌어오거나 복사하지 마.",
    "앞·뒤 문장과 같은 설명을 반복하지 마. 원문에 없던 단정(예: 가장 좋은 달이야)을 새로 넣지 마.",
    "원문과 고친 문을 나란히 쓰지 마. 고친 문장 하나만 text에 넣어.",
    "",
    "규칙:",
    "- 본문: 십신·용신·원국·일주론·일간·신살·관성·인성·재성·식상·비겁 → 쉬운 말로 (예: 경금 일간 → 타고난 경금 기운).",
    "- 📜 근거 줄: 순수 간지 한자(庚辰·辛巳 등)는 그대로 두고, '일간'·십신 이름·신살 이름(화개·역마·도화·양인·귀인·백호·괴강)만 쉬운 말(예: '같은 쇠 기운', '타고난 나')로 바꿔.",
    '- 복기 단정("~았/었/였/했/졌/왔/겼/렸/웠/났을 거야" 등 ㅆ받침+을 거야) → "~였을 수 있어" / "~했을 수도 있어".',
    '- 미래 사건 예언("~할 거야", "~가 오는/생기는/들어오는 달이야")만 고친다. 조언("~해야 하는 달이야", "~하기 좋은 달이야")은 그대로.',
    '- 주의·조심의 뜻인 문장은 "~하기 좋은 달"로 바꾸지 말고 "~할 필요가 있는 달이야" / "~하는 편이 좋은 달이야"로 뜻을 유지해.',
    "- 내부 이름(CORE·CHART·기회 태그·'질문 답 장'·'개운 장' 등) → 내부 용어를 없애고 고객용 목차 제목('아씨에게 물은 한 가지', '개운법')이나 자연스러운 말로.",
    "- 주의 달과 추천·차선이 충돌하면 주의 달을 추천·차선에서 빼고 자연스럽게 고쳐.",
    `- D-day·상대 시간("오늘이", "지금 N월", "남은 한 달", "올여름/올겨울/지난달/이번 달/이달", 단독 "올해/내년/작년") → 정확한 "YYYY년" 또는 "YYYY년 M월"로 바꿔 써. ${ctx ? `결제일은 ${ctx.payDateLabel}이다(복기 해 ${ctx.reviewYear}년, 신년 해 ${ctx.mainYear}년). 그 문장이 가리키는 시점은 문장 안의 다른 연도와 앞·뒤 문장으로 판단해라: 신년·열두 달 이야기에서 \"올해\"는 ${ctx.mainYear}년이고, 복기 이야기에서는 ${ctx.reviewYear}년이다. "이번 달/이달"은 그 문장이 말하는 달이다.` : ""} 연도 뒤에는 조사를 문법에 맞게 붙이고("2027년에 쓸 돈") 같은 연도를 한 문장에 겹쳐 쓰지 마.`,
    '- 규칙 설명 문장("~로 읽어 줘", "지도로만 써 줘", "단정할 수 없어", "프롬프트") → 고치지 말고 text를 빈 문자열("")로 돌려 통째로 삭제해.',
    "",
    "응답은 JSON만: {\"fixes\":[{\"id\":0,\"text\":\"고친 한 문장 또는 빈 문자열\"}, ...]}",
    "대상 문장 id 순서대로 정확히 같은 개수로 응답해. 순서 바꾸기·누락·추가 금지. 마크다운·설명 금지.",
    "",
    ...blocks,
  ].join("\n");
}

export function parseStyleRewriteResponse(
  raw: string,
  expectedIds: number[],
): Map<number, string> {
  const map = new Map<number, string>();
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const m = trimmed.match(/\{[\s\S]*\}/);
    if (!m) return map;
    try {
      parsed = JSON.parse(m[0]);
    } catch {
      return map;
    }
  }
  const fixes = (parsed as { fixes?: unknown })?.fixes;
  if (!Array.isArray(fixes)) return map;
  // 개수와 id 순서가 정확히 1:1로 일치해야만 수용 (순서 뒤바뀜·누락·추가 시 원문 유지)
  if (fixes.length !== expectedIds.length) return map;
  for (let i = 0; i < fixes.length; i++) {
    const item = fixes[i];
    if (!item || typeof item !== "object") return new Map();
    const id = (item as { id?: unknown }).id;
    const text = (item as { text?: unknown }).text;
    if (typeof id !== "number" || typeof text !== "string") return new Map();
    if (id !== expectedIds[i]) return new Map();
    if (map.has(id)) return new Map();
    map.set(id, text.trim());
  }
  return map;
}

/** 뒤에서부터 치환. 검증 실패 시 해당 교정은 버림. after가 ""이면 문장을 통째 삭제. */
export function applySentenceRewrites(
  markdown: string,
  sentences: CorrectableSentence[],
  fixes: Map<number, string>,
): { markdown: string; rewrites: StyleRewrite[] } {
  const ordered = [...sentences].sort((a, b) => b.start - a.start);
  let text = markdown;
  const rewrites: StyleRewrite[] = [];
  for (const s of ordered) {
    if (!fixes.has(s.id)) continue;
    const after = fixes.get(s.id)!;
    if (after === s.text) continue;
    if (!isAcceptableRewrite(s.text, after, s.next, s.prev)) continue;
    if (text.slice(s.start, s.end) !== s.text) continue;
    if (after === "") {
      // 앞뒤 공백 정리하며 문장 통째 삭제
      let delStart = s.start;
      let delEnd = s.end;
      while (delStart > 0 && text[delStart - 1] === " ") delStart -= 1;
      if (delStart === 0 || text[delStart - 1] === "\n") {
        while (delEnd < text.length && text[delEnd] === " ") delEnd += 1;
      }
      text = text.slice(0, delStart) + text.slice(delEnd);
    } else {
      text = text.slice(0, s.start) + after + text.slice(s.end);
    }
    rewrites.push({ before: s.text, after });
  }
  rewrites.reverse();
  text = text.replace(/\n{3,}/g, "\n\n").trim();
  return { markdown: text, rewrites };
}

export function hasCorrectableIssues(issues: StyleIssue[]): boolean {
  return issues.some((i) => CORRECTABLE_STYLE_KINDS.has(i.kind));
}

export function remainingCorrectable(issues: StyleIssue[]): StyleIssue[] {
  return issues.filter((i) => CORRECTABLE_STYLE_KINDS.has(i.kind));
}
