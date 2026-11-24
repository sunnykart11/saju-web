/**
 * 문장 규칙 위반 문장만 Haiku로 1회 교정.
 * 📜 근거 줄·score_leak·d_day는 교정 대상에서 제외.
 * 교정 결과는 반드시 1문장. 문장 수가 늘거나 다음 문장을 끌어오면 폐기.
 */
import {
  BODY_JARGON,
  DEFINITIVE_FUTURE,
  DEFINITIVE_REVIEW,
  ELEMENT_HANJA,
  type StyleIssue,
  type StyleIssueKind,
} from "./forbidden-phrases";

export const CORRECTABLE_STYLE_KINDS: ReadonlySet<StyleIssueKind> = new Set([
  "body_jargon",
  "element_hanja",
  "definitive_review",
  "definitive_future",
]);

export type StyleRewrite = { before: string; after: string };

export type CorrectableSentence = {
  id: number;
  text: string;
  prev: string;
  next: string;
  start: number;
  end: number;
};

const EVIDENCE_LINE = /^\s*📜\s*근거/;
const HEADING_LINE = /^\s*#{1,6}\s/;

/** 문장 단위 분할 (오프셋 보존). 근거 줄·빈 줄·제목 줄은 제외. */
export function collectCorrectableSentences(markdown: string): CorrectableSentence[] {
  const bodySentences: { text: string; start: number; end: number }[] = [];
  let offset = 0;
  const lines = markdown.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineStart = offset;
    const sep = i < lines.length - 1 ? 1 : 0;
    offset += line.length + sep;

    if (EVIDENCE_LINE.test(line) || HEADING_LINE.test(line) || !line.trim()) continue;

    const parts = splitSentences(line);
    let local = 0;
    for (const part of parts) {
      const leading = part.match(/^\s*/)?.[0].length ?? 0;
      const trailing = part.match(/\s*$/)?.[0].length ?? 0;
      const core = part.slice(leading, part.length - trailing);
      if (core.length > 0) {
        bodySentences.push({
          text: core,
          start: lineStart + local + leading,
          end: lineStart + local + part.length - trailing,
        });
      }
      local += part.length;
    }
  }

  const flagged: CorrectableSentence[] = [];
  let id = 0;
  for (let i = 0; i < bodySentences.length; i++) {
    const s = bodySentences[i];
    if (!sentenceHasCorrectableIssue(s.text)) continue;
    flagged.push({
      id: id++,
      text: s.text,
      prev: i > 0 ? bodySentences[i - 1].text : "",
      next: i < bodySentences.length - 1 ? bodySentences[i + 1].text : "",
      start: s.start,
      end: s.end,
    });
  }
  return flagged;
}

export function splitSentences(line: string): string[] {
  const parts: string[] = [];
  const re = /[^.!?。…]+(?:[.!?。…]+|$)/g;
  let m: RegExpExecArray | null;
  let last = 0;
  while ((m = re.exec(line)) !== null) {
    parts.push(m[0]);
    last = m.index + m[0].length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts.length > 0 ? parts : [line];
}

export function countSentences(text: string): number {
  return splitSentences(text)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

function sharesLongSubstring(haystack: string, needle: string, minLen = 12): boolean {
  const n = needle.trim();
  if (n.length < minLen) return false;
  for (let i = 0; i <= n.length - minLen; i++) {
    if (haystack.includes(n.slice(i, i + minLen))) return true;
  }
  return false;
}

/** 1문장 유지 · 다음 문장 끌어오기 금지 · 과도한 길이 증가 금지 */
export function isAcceptableRewrite(before: string, after: string, next = ""): boolean {
  const trimmed = after.trim();
  if (!trimmed || trimmed === before.trim()) return false;
  if (countSentences(trimmed) !== 1) return false;
  if (trimmed.length > Math.max(before.length * 2.5, before.length + 40)) return false;
  if (next && sharesLongSubstring(trimmed, next)) return false;
  return true;
}

export function sentenceHasCorrectableIssue(text: string): boolean {
  for (const term of BODY_JARGON) {
    if (text.includes(term)) return true;
  }
  ELEMENT_HANJA.lastIndex = 0;
  if (ELEMENT_HANJA.test(text)) return true;
  for (const re of DEFINITIVE_REVIEW) {
    re.lastIndex = 0;
    if (re.test(text)) return true;
  }
  for (const re of DEFINITIVE_FUTURE) {
    re.lastIndex = 0;
    if (re.test(text)) return true;
  }
  return false;
}

export function buildStyleRewriteUserPrompt(sentences: CorrectableSentence[]): string {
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
    "아래 문장만 문장 규칙에 맞게 고쳐라. 의미·말투는 유지하고 위반만 고쳐.",
    "중요: 각 id마다 고친 결과는 정확히 한 문장이어야 한다. 문장을 둘로 나누거나, 뒤 문장 내용을 끌어오지 마.",
    "원문과 고친 문을 나란히 쓰지 마. 고친 문장 하나만 text에 넣어.",
    "",
    "규칙:",
    "- 십신·용신·원국·일간·신살(화개·역마·도화 등) 전문 용어 → 쉬운 말로.",
    "- 오행 한자·반만 바뀐 표기 금지. 예: 庚金/庚금 → 경금(큰 쇠), 巳火 → 사화(불). 한자만 남기지 마.",
    '- 복기 단정("~였을 거야" 등) → "~였을 수 있어" / "~했을 수도 있어".',
    '- 미래 단정("~할 거야", "~하는 달이야" 등) → "~하기 좋은 달이야" / "~흐름이 강해" / "~하기 쉬워".',
    "",
    "응답은 JSON만: {\"fixes\":[{\"id\":0,\"text\":\"고친 한 문장\"}, ...]}",
    "대상 문장마다 정확히 하나. 마크다운·설명 금지.",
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
  const allowed = new Set(expectedIds);
  for (const item of fixes) {
    if (!item || typeof item !== "object") continue;
    const id = (item as { id?: unknown }).id;
    const text = (item as { text?: unknown }).text;
    if (typeof id !== "number" || typeof text !== "string") continue;
    if (!allowed.has(id)) continue;
    const t = text.trim();
    if (!t) continue;
    map.set(id, t);
  }
  return map;
}

/** 뒤에서부터 치환. 1문장 검증 실패 시 해당 교정은 버림. */
export function applySentenceRewrites(
  markdown: string,
  sentences: CorrectableSentence[],
  fixes: Map<number, string>,
): { markdown: string; rewrites: StyleRewrite[] } {
  const ordered = [...sentences].sort((a, b) => b.start - a.start);
  let text = markdown;
  const rewrites: StyleRewrite[] = [];
  for (const s of ordered) {
    const after = fixes.get(s.id);
    if (!after || after === s.text) continue;
    if (!isAcceptableRewrite(s.text, after, s.next)) continue;
    if (text.slice(s.start, s.end) !== s.text) continue;
    text = text.slice(0, s.start) + after + text.slice(s.end);
    rewrites.push({ before: s.text, after });
  }
  rewrites.reverse();
  return { markdown: text, rewrites };
}

export function hasCorrectableIssues(issues: StyleIssue[]): boolean {
  return issues.some((i) => CORRECTABLE_STYLE_KINDS.has(i.kind));
}

export function remainingCorrectable(issues: StyleIssue[]): StyleIssue[] {
  return issues.filter((i) => CORRECTABLE_STYLE_KINDS.has(i.kind));
}
