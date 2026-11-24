/**
 * 11개 생성 장 → 14개 목차 분할.
 * 모델이 출력하는 고정 표식 <<<SAJU:{sectionId}>>> 로 자른다.
 */
import { SECTION_ORDER, sectionTitle } from "../saju/preview";
import { SECTION_MARKER_RE, sectionMarker } from "./section-markers";
import { SECTION_JOBS, type SectionJob } from "./sections";

export { sectionMarker };

/** 작업용 제목·글자 수 지시가 화면에 남지 않게 */
const WORK_PHRASE_RE =
  /(?:·\s*본문|·\s*근거·한마디|·\s*직답·근거·시기·할\s*일|\(약\s*\d+\s*자\)|\d+\s*~\s*\d+\s*자|본문\s*\(\d+\s*~\s*\d+\s*단락\))/g;

export function stripSectionMarkers(markdown: string): string {
  return markdown.replace(SECTION_MARKER_RE, "").replace(/\n{3,}/g, "\n\n").trim();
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

/**
 * 표식으로 장 분할. 표식이 없으면 multi는 빈 문자열(폴백으로 통째 복제하지 않음).
 * single-section 잡은 표식 없어도 전체 반환.
 */
export function splitJobMarkdown(
  job: SectionJob,
  markdown: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of job.sectionIds) out[id] = "";

  const matches = [...markdown.matchAll(SECTION_MARKER_RE)];
  if (matches.length === 0) {
    if (job.sectionIds.length === 1) {
      out[job.sectionIds[0]] = sanitizeSectionMarkdown(markdown);
    }
    return out;
  }

  for (let i = 0; i < matches.length; i++) {
    const id = matches[i][1];
    if (!job.sectionIds.includes(id)) continue;
    const start = matches[i].index! + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index! : markdown.length;
    out[id] = sanitizeSectionMarkdown(markdown.slice(start, end));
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
    const parts = splitJobMarkdown(job, md);
    for (const id of job.sectionIds) {
      const body = parts[id]?.trim() ?? "";
      if (!body) continue;
      const title = sectionTitle(id, mainYear);
      if (/^\s*##\s+/.test(body)) sections[id] = body;
      else sections[id] = `## ${title}\n\n${body}`;
    }
  }
  return sections;
}

/** 화면용 금지어·작업 문구 잔존 검사 */
export function findDisplayLeaks(text: string): string[] {
  const leaks: string[] = [];
  if (/<<<SAJU:/.test(text)) leaks.push("section_marker");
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
