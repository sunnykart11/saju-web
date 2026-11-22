/**
 * 2단계 Sonnet 호출 11회.
 * max_tokens는 thinking OFF 전제 안전선. 분량은 section-outlines 글자 목표.
 */
import {
  SECTION_OUTLINES,
  type SectionOutline,
} from "./section-outlines";

export type SectionJob = {
  jobId: string;
  sectionIds: readonly string[];
  title: string;
  maxTokens: number;
  /** 목표 저장 글자 수 */
  targetChars: number;
  outline: SectionOutline;
};

/** 이어쓰기 1회용 max_tokens (약 500자 마무리) */
export const SECTION_CONTINUE_MAX_TOKENS = 800;

/** 4,000자 장 안전선 */
const FIELD_MAX_TOKENS = 6_000;
/** 5,000자 장 안전선 */
const LONG_MAX_TOKENS = 8_000;

function jobFrom(
  jobId: string,
  sectionIds: readonly string[],
  title: string,
  maxTokens: number,
): SectionJob {
  const outline = SECTION_OUTLINES[jobId];
  if (!outline) throw new Error(`missing outline: ${jobId}`);
  return {
    jobId,
    sectionIds,
    title,
    maxTokens,
    targetChars: outline.targetChars,
    outline,
  };
}

export const SECTION_JOBS: readonly SectionJob[] = [
  jobFrom("intro_letter", ["intro", "letter"], "첫마디 + 마지막 말", LONG_MAX_TOKENS),
  jobFrom("myeongsik", ["myeongsik"], "사주명식풀이", LONG_MAX_TOKENS),
  jobFrom("daewoon", ["daewoon"], "평생 대운 흐름", LONG_MAX_TOKENS),
  jobFrom("threeYears", ["threeYears"], "복기·신년운", LONG_MAX_TOKENS),
  jobFrom("money", ["money"], "재물운", FIELD_MAX_TOKENS),
  jobFrom("career", ["career"], "직업·성취운", FIELD_MAX_TOKENS),
  jobFrom("love", ["love"], "연애운", FIELD_MAX_TOKENS),
  jobFrom("marriage", ["marriage"], "결혼·가정운", FIELD_MAX_TOKENS),
  jobFrom("health", ["health"], "건강운", FIELD_MAX_TOKENS),
  jobFrom("people_gaewoon", ["people", "gaewoon"], "인간관계 + 개운법", FIELD_MAX_TOKENS),
  jobFrom(
    "answer_futureLetters",
    ["answer", "futureLetters"],
    "질문 답 + 두 통의 편지",
    FIELD_MAX_TOKENS,
  ),
] as const;

export const SECTION_JOB_COUNT = SECTION_JOBS.length;

/** Free Max Parallelism 대비: 긴 장(목표 글자) 먼저 */
export function sectionJobsLongestFirst(): SectionJob[] {
  return [...SECTION_JOBS].sort(
    (a, b) => b.targetChars - a.targetChars || a.jobId.localeCompare(b.jobId),
  );
}

export function sectionMaxTokens(job: SectionJob): number {
  return job.maxTokens;
}

export function getSectionJob(jobId: string): SectionJob | undefined {
  return SECTION_JOBS.find((j) => j.jobId === jobId);
}

export function sectionStorageKey(job: SectionJob): string {
  return job.jobId;
}
