/**
 * 2단계 Sonnet 호출 11회.
 * max_tokens는 thinking OFF 전제 안전선. 분량은 section-outlines 글자 목표.
 */
import { getBrief } from "../report/briefs";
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

function jobFrom(
  jobId: string,
  sectionIds: readonly string[],
  title: string,
): SectionJob {
  const brief = getBrief(jobId);
  const outline = SECTION_OUTLINES[jobId];
  if (!outline) throw new Error(`missing outline: ${jobId}`);
  return {
    jobId,
    sectionIds,
    title,
    maxTokens: brief.maxTokens,
    targetChars: brief.targetChars,
    outline,
  };
}

export const SECTION_JOBS: readonly SectionJob[] = [
  jobFrom("intro_letter", ["intro", "letter"], "첫마디 + 마지막 말"),
  jobFrom("myeongsik", ["myeongsik"], "사주명식풀이"),
  jobFrom("daewoon", ["daewoon"], "평생 대운 흐름"),
  jobFrom("threeYears", ["threeYears"], "복기·신년운"),
  jobFrom("money", ["money"], "재물운"),
  jobFrom("career", ["career"], "직업·성취운"),
  jobFrom("love", ["love"], "연애운"),
  jobFrom("marriage", ["marriage"], "결혼·가정운"),
  jobFrom("health", ["health"], "건강운"),
  jobFrom("people_gaewoon", ["people", "gaewoon"], "인간관계 + 개운법"),
  jobFrom(
    "answer_futureLetters",
    ["answer", "futureLetters"],
    "질문 답 + 두 통의 편지",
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
