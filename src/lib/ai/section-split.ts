/**
 * 11개 생성 장 → 14개 목차 분할.
 * 모델이 출력하는 고정 표식 <<<SAJU:{sectionId}>>> 로 자른다.
 */
import { sentRe } from "./sentence-src";
import { SECTION_ORDER, sectionTitle } from "../saju/preview";
import { balanceAllowance, stripBalanceSentences } from "../report/balance";
import { NO_ADVICE_SECTION_IDS, NO_EVIDENCE_SECTION_IDS, NO_SUBHEADING_SECTION_IDS } from "../report/briefs";
import { ANY_SECTION_MARKER_RE, SECTION_MARKER_RE, sectionMarker } from "./section-markers";
import { SECTION_JOBS, type SectionJob } from "./sections";

export { sectionMarker };

/** 작업용 제목·글자 수 지시가 화면에 남지 않게 */
const WORK_PHRASE_RE =
  /(?:·\s*본문|·\s*근거·한마디|·\s*직답·근거·시기·할\s*일|\(약\s*\d+\s*자\)|\d+\s*~\s*\d+\s*자|본문\s*\(\d+\s*~\s*\d+\s*단락\))/g;

export function stripSectionMarkers(markdown: string): string {
  return markdown
    .replace(ANY_SECTION_MARKER_RE, "")
    .replace(/<<<|>>>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * 저장 직전 표식 정리.
 * - 단일 장: 모든 <<<...>>> 표식 제거 (예: <<<SAJU:사주명식풀이>>>)
 * - 다중 장: 분할에 필요한 유효 sectionId 표식만 남기고 나머지(한글 표식 등) 제거
 */
export function stripDisallowedMarkers(markdown: string, allowedSectionIds: readonly string[]): string {
  if (allowedSectionIds.length <= 1) {
    return stripSectionMarkers(markdown);
  }
  const allowed = new Set(allowedSectionIds);
  const kept: string[] = [];
  const replaced = markdown.replace(ANY_SECTION_MARKER_RE, (full) => {
    const m = /^<<<\s*SAJU\s*:([^>\n]+)>>>$/.exec(full);
    if (m) {
      const id = m[1].trim();
      if (allowed.has(id)) {
        const idx = kept.push(sectionMarker(id)) - 1;
        return `\u0000SAJU_KEEP_${idx}\u0000`;
      }
    }
    return "";
  });
  return replaced
    .replace(/<<<|>>>/g, "")
    .replace(/\u0000SAJU_KEEP_(\d+)\u0000/g, (_, idx) => kept[Number(idx)] ?? "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function stripWorkPhrases(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*#{1,6}\s/.test(line)) {
        return line.replace(WORK_PHRASE_RE, "").replace(/\s{2,}/g, " ").trimEnd();
      }
      return line;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function sanitizeSectionMarkdown(markdown: string): string {
  return stripWorkPhrases(stripSectionMarkers(markdown));
}

function titleFallbackSplit(
  job: SectionJob,
  markdown: string,
  mainYear: number,
  married: boolean | string = false,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of job.sectionIds) out[id] = "";
  if (job.sectionIds.length === 1) {
    out[job.sectionIds[0]] = sanitizeSectionMarkdown(markdown);
    return out;
  }
  for (const sid of job.sectionIds) {
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const title = [...new Set([sectionTitle(sid, mainYear, married), sectionTitle(sid, mainYear, married, true)])].map(esc).join("|");
    const re = new RegExp(
      `^##\\s+(?:${title})[\\s\\S]*?(?=^##\\s+|$)`,
      "m",
    );
    const m = markdown.match(re);
    if (m) out[sid] = sanitizeSectionMarkdown(m[0]);
  }
  return out;
}

/**
 * 표식으로 장 분할.
 * - 단일 장: 표식 위치와 무관하게 전체 본문 (끝/엉뚱한 표식으로 빈 화면 나는 버그 방지).
 * - 다중 장: 표식 우선, 빠진 id는 ## 제목 폴백.
 */
export function splitJobMarkdown(
  job: SectionJob,
  markdown: string,
  mainYear = 2027,
  married: boolean | string = false,
): Record<string, string> {
  if (job.sectionIds.length === 1) {
    return { [job.sectionIds[0]]: sanitizeSectionMarkdown(markdown) };
  }

  const out: Record<string, string> = {};
  for (const id of job.sectionIds) out[id] = "";

  const matches = [...markdown.matchAll(SECTION_MARKER_RE)];
  if (matches.length === 0) {
    return titleFallbackSplit(job, markdown, mainYear, married);
  }

  let matched = 0;
  for (let i = 0; i < matches.length; i++) {
    const id = matches[i][1].trim();
    if (!job.sectionIds.includes(id)) continue;
    const start = matches[i].index! + matches[i][0].length;
    // 다음 유효 표식까지 (엉뚱한 표식은 건너뛰지 않고 경계로 씀 — 본문 유실 방지보다 경계 명확)
    let end = markdown.length;
    for (let j = i + 1; j < matches.length; j++) {
      if (job.sectionIds.includes(matches[j][1].trim())) {
        end = matches[j].index!;
        break;
      }
    }
    out[id] = sanitizeSectionMarkdown(markdown.slice(start, end));
    matched += 1;
  }

  // 다중 장에서 표식으로 못 나눈 id → 제목 폴백
  if (matched < job.sectionIds.length) {
    const fb = titleFallbackSplit(job, markdown, mainYear, married);
    for (const id of job.sectionIds) {
      if (!out[id]?.trim() && fb[id]?.trim()) out[id] = fb[id];
    }
  }

  return out;
}

/**
 * 장 사이 완전히 같은 문장(25자 이상)은 목차 순서상 먼저 나온 장에만 남긴다.
 * 제목·근거 줄·✅ 줄은 건드리지 않고, 두 통의 편지가 공통으로 여는 문장(`N년 12월 31일의 내가…`)은 예외다.
 */
export function dedupeAcrossSections(
  sections: Record<string, string>,
  mainYear: number,
): Record<string, string> {
  const seen = new Set<string>();
  const out: Record<string, string> = {};
  const opener = new RegExp(`^\\s*${mainYear}년\\s*12월\\s*31일의\\s*내가`);
  const keyOf = (part: string) => part.replace(/[\s*_~>`]/g, "");
  for (const id of SECTION_ORDER) {
    const md = sections[id];
    if (md === undefined) continue;
    const lines = md.split("\n").map((line) => {
      if (/^\s*#{1,6}\s/.test(line) || /^\s*[📜✅]/.test(line) || !line.trim()) return line;
      const parts = line.match(sentRe()) ?? [line];
      const kept = parts.filter((part) => {
        const key = keyOf(part);
        return key.length < 25 || opener.test(part.trim()) || !seen.has(key);
      });
      for (const part of parts) {
        const key = keyOf(part);
        if (key.length >= 25 && !opener.test(part.trim())) seen.add(key);
      }
      return kept.length === parts.length ? line : kept.join("").replace(/[ \t]{2,}/g, " ").trim();
    });
    out[id] = lines.join("\n").replace(/\n{3,}/g, "\n\n");
  }
  return out;
}

/**
 * 📜 근거 줄을 모두 지운다(줄 맨 앞 또는 줄 중간의 📜 이후). 근거 줄을 쓰지 않는 장의 안전장치.
 */
export function stripEvidenceLines(markdown: string, opts: { advice?: boolean } = {}): string {
  const out: string[] = [];
  for (const line of markdown.split("\n")) {
    if (opts.advice && /^\s*✅/.test(line)) continue;
    const i = line.indexOf("📜");
    if (i < 0) {
      out.push(line);
      continue;
    }
    const before = line.slice(0, i).trimEnd();
    if (before) out.push(before);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

/**
 * 장별 안전장치: 근거 줄(📜)·한마디 줄(✅)을 쓰지 않는 장은 코드로 지우고,
 * 소제목 없는 장은 소제목 줄을 지운다(첫 ## 제목은 유지).
 */
export function stripSectionExtras(sectionId: string, markdown: string): string {
  let text = markdown;
  if (NO_ADVICE_SECTION_IDS.has(sectionId)) text = stripEvidenceLines(text, { advice: true });
  else if (NO_EVIDENCE_SECTION_IDS.has(sectionId)) text = stripEvidenceLines(text);
  if (NO_SUBHEADING_SECTION_IDS.has(sectionId)) {
    let seenTitle = false;
    text = text
      .split("\n")
      .filter((line) => {
        if (!/^\s*#{1,6}\s/.test(line)) return true;
        if (!seenTitle && /^\s*##\s/.test(line)) {
          seenTitle = true;
          return true;
        }
        return false;
      })
      .join("\n")
      .replace(/\n{3,}/g, "\n\n");
  }
  return text;
}

/**
 * 잡 원문(표식 포함 가능)에서 근거·한마디·소제목을 쓰지 않는 장의 해당 줄만 지운다.
 * 다중 장 잡은 <<<SAJU:id>>> 표식으로 구간을 나눠 해당 구간에서만 지운다.
 */
export function stripEvidenceForJob(markdown: string, sectionIds: readonly string[]): string {
  const touched = (id: string) =>
    NO_EVIDENCE_SECTION_IDS.has(id) || NO_ADVICE_SECTION_IDS.has(id) || NO_SUBHEADING_SECTION_IDS.has(id);
  if (sectionIds.every((id) => !touched(id))) return markdown;
  if (sectionIds.length === 1) return stripSectionExtras(sectionIds[0], markdown);
  const out: string[] = [];
  let current: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n");
    out.push(current ? stripSectionExtras(current, text) : text);
    buf = [];
  };
  for (const line of markdown.split("\n")) {
    const m = /^\s*<<<\s*SAJU\s*:([^>\n]+)>>>\s*$/.exec(line);
    if (m && sectionIds.includes(m[1].trim())) {
      flush();
      current = m[1].trim();
    }
    buf.push(line);
  }
  flush();
  return out.join("\n");
}

/**
 * 잡 원문(표식 포함 가능)을 목차 id 구간별로 나눠 fn을 적용하고 다시 합친다.
 * 단일 장 잡은 전체가 그 장 하나다. 표식 앞의 글은 첫 장으로 본다.
 */
export function mapJobSegments(
  markdown: string,
  sectionIds: readonly string[],
  fn: (sectionId: string, text: string) => string,
): string {
  if (sectionIds.length === 1) return fn(sectionIds[0], markdown);
  const out: string[] = [];
  let current = sectionIds[0];
  let buf: string[] = [];
  const flush = () => {
    out.push(fn(current, buf.join("\n")));
    buf = [];
  };
  for (const line of markdown.split("\n")) {
    const m = /^\s*<<<\s*SAJU\s*:([^>\n]+)>>>\s*$/.exec(line);
    if (m && sectionIds.includes(m[1].trim())) {
      flush();
      current = m[1].trim();
    }
    buf.push(line);
  }
  flush();
  return out.join("\n");
}

/**
 * 잡 원문에서 오행 균형 설명 문장을 목차 id별 허용 수(사주명식풀이 제한 없음, 개운법 1, 나머지 0)만 남기고 지운다.
 * 다중 장 잡은 <<<SAJU:id>>> 표식으로 구간을 나눈다.
 */
export function stripBalanceForJob(
  markdown: string,
  sectionIds: readonly string[],
  weakness: readonly string[] = [],
): string {
  const apply = (id: string | null, text: string): string => {
    const allow = balanceAllowance(id ?? sectionIds[0]);
    return allow === null ? text : stripBalanceSentences(text, allow, weakness).markdown;
  };
  if (sectionIds.length === 1) return apply(sectionIds[0], markdown);
  const out: string[] = [];
  let current: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    out.push(apply(current, buf.join("\n")));
    buf = [];
  };
  for (const line of markdown.split("\n")) {
    const m = /^\s*<<<\s*SAJU\s*:([^>\n]+)>>>\s*$/.exec(line);
    if (m && sectionIds.includes(m[1].trim())) {
      flush();
      current = m[1].trim();
    }
    buf.push(line);
  }
  flush();
  return out.join("\n");
}

/**
 * "✅ 아씨의 한마디"는 장 맨 끝에 한 번만 둔다: 중간에 나온 것은 지우고 마지막 하나를 끝으로 옮긴다.
 * 개운법은 중간 "📜 근거" 줄도 하나로 합쳐 한마디 바로 앞(장 끝)에 둔다.
 */
export function normalizeTrailingLines(sectionId: string, markdown: string): string {
  const lines = markdown.split("\n");
  const advice: string[] = [];
  const evidence: string[] = [];
  const body: string[] = [];
  for (const line of lines) {
    if (/^\s*✅/.test(line)) {
      advice.push(line.trim());
      continue;
    }
    if (sectionId === "gaewoon" && /^\s*📜/.test(line)) {
      evidence.push(line.replace(/^\s*📜\s*근거\s*:?\s*/, "").trim());
      continue;
    }
    body.push(line);
  }
  if (advice.length === 0 && evidence.length === 0) return markdown;
  const head = body.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
  const tail: string[] = [];
  if (evidence.length > 0) tail.push(`📜 근거: ${evidence.filter(Boolean).join(" / ")}`);
  if (advice.length > 0) tail.push(advice[advice.length - 1]);
  return `${head}\n\n${tail.join("\n\n")}`;
}

/** report API용: 저장 키 마크다운 → 목차 id별 본문 */
export function assembleTocSections(
  stored: Record<string, string | undefined>,
  mainYear: number,
  married: boolean | string = false,
): Record<string, string> {
  const sections: Record<string, string> = {};
  for (const job of SECTION_JOBS) {
    const md = stored[job.jobId];
    if (!md) continue;
    const parts = splitJobMarkdown(job, md, mainYear, married);
    for (const id of job.sectionIds) {
      let body = parts[id]?.trim() ?? "";
      // 안전장치: 근거 줄을 쓰지 않는 장은 저장본에 있어도 화면·메일에서 지운다
      if (body) body = normalizeTrailingLines(id, stripSectionExtras(id, body)).trim();
      if (!body) continue;
      const title = sectionTitle(id, mainYear, married);
      if (/^\s*##\s+/.test(body)) sections[id] = body;
      else sections[id] = `## ${title}\n\n${body}`;
    }
  }
  return dedupeAcrossSections(sections, mainYear);
}

/** 저장은 됐는데 화면에 안 나온 장 (완료≠표시) */
export function findMissingDisplaySections(
  stored: Record<string, string | undefined>,
  assembled: Record<string, string>,
): string[] {
  const missing: string[] = [];
  for (const job of SECTION_JOBS) {
    const md = stored[job.jobId];
    if (!md?.trim()) continue;
    for (const id of job.sectionIds) {
      if (!assembled[id]?.trim()) missing.push(id);
    }
  }
  return missing;
}

/** 화면용 금지어·작업 문구 잔존 검사 */
export function findDisplayLeaks(text: string): string[] {
  const leaks: string[] = [];
  if (/<<<|>>>/.test(text)) leaks.push("section_marker");
  WORK_PHRASE_RE.lastIndex = 0;
  if (WORK_PHRASE_RE.test(text)) leaks.push("work_phrase");
  WORK_PHRASE_RE.lastIndex = 0;
  if (/\(약\s*\d+\s*자\)/.test(text)) leaks.push("char_hint");
  if (/\d+\s*~\s*\d+\s*자/.test(text)) leaks.push("char_range");
  return leaks;
}

export function tocIds(): readonly string[] {
  return SECTION_ORDER;
}
