/**
 * 11개 생성 장 → 14개 목차 분할.
 * 모델이 출력하는 고정 표식 <<<SAJU:{sectionId}>>> 로 자른다.
 */
import { SECTION_ORDER, sectionTitle } from "../saju/preview";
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
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of job.sectionIds) out[id] = "";
  if (job.sectionIds.length === 1) {
    out[job.sectionIds[0]] = sanitizeSectionMarkdown(markdown);
    return out;
  }
  for (const sid of job.sectionIds) {
    const title = sectionTitle(sid, mainYear);
    const re = new RegExp(
      `^##\\s+${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?(?=^##\\s+|$)`,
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
): Record<string, string> {
  if (job.sectionIds.length === 1) {
    return { [job.sectionIds[0]]: sanitizeSectionMarkdown(markdown) };
  }

  const out: Record<string, string> = {};
  for (const id of job.sectionIds) out[id] = "";

  const matches = [...markdown.matchAll(SECTION_MARKER_RE)];
  if (matches.length === 0) {
    return titleFallbackSplit(job, markdown, mainYear);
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
    const fb = titleFallbackSplit(job, markdown, mainYear);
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
      const parts = line.match(/[^.!?。…]+(?:[.!?。…]+|$)/g) ?? [line];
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

/** report API용: 저장 키 마크다운 → 목차 id별 본문 */
export function assembleTocSections(
  stored: Record<string, string | undefined>,
  mainYear: number,
): Record<string, string> {
  const sections: Record<string, string> = {};
  for (const job of SECTION_JOBS) {
    const md = stored[job.jobId];
    if (!md) continue;
    const parts = splitJobMarkdown(job, md, mainYear);
    for (const id of job.sectionIds) {
      const body = parts[id]?.trim() ?? "";
      if (!body) continue;
      const title = sectionTitle(id, mainYear);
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
