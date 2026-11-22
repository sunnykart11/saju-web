/**
 * 2단계 Sonnet 호출 11회.
 * PRD 7-4: intro+letter, answer+futureLetters, people+gaewoon 묶음.
 * 복기·신년운은 1회(요약 포함).
 * max_tokens는 안전선(12k). 분량은 section-outlines 고정 구조로만 조절.
 */
import {
  SECTION_OUTLINES,
  type SectionOutline,
} from "./section-outlines";

export type SectionJob = {
  jobId: string;
  sectionIds: readonly string[];
  title: string;
  /** Anthropic max_tokens — 안전선. 분량 조절용 아님 */
  maxTokens: number;
  /** 출력 목표 토큰 하한(프롬프트·비용 안내) */
  targetTokensMin: number;
  /** 출력 목표 토큰 상한(분량 초과 경고 기준) */
  targetTokensMax: number;
  targetCharsMin: number;
  targetCharsMax: number;
  outline: SectionOutline;
};

/** 모든 장 공통 안전선 */
export const SECTION_MAX_TOKENS_CEILING = 12_000;

/** 이어쓰기 1회용 max_tokens (약 500자 마무리) */
export const SECTION_CONTINUE_MAX_TOKENS = 800;

function jobFrom(
  jobId: string,
  sectionIds: readonly string[],
  title: string,
): SectionJob {
  const outline = SECTION_OUTLINES[jobId];
  if (!outline) throw new Error(`missing outline: ${jobId}`);
  return {
    jobId,
    sectionIds,
    title,
    maxTokens: SECTION_MAX_TOKENS_CEILING,
    targetTokensMin: outline.targetTokensMin,
    targetTokensMax: outline.targetTokensMax,
    targetCharsMin: outline.targetCharsMin,
    targetCharsMax: outline.targetCharsMax,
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
  jobFrom("answer_futureLetters", ["answer", "futureLetters"], "질문 답 + 두 통의 편지"),
] as const;

export const SECTION_JOB_COUNT = SECTION_JOBS.length;

/** @deprecated targetTokens 단일값 — 상한으로 대체 */
export function sectionTargetTokens(job: SectionJob): number {
  return job.targetTokensMax;
}

/** Free Max Parallelism 대비: 긴 장(목표 상한) 먼저 */
export function sectionJobsLongestFirst(): SectionJob[] {
  return [...SECTION_JOBS].sort(
    (a, b) =>
      b.targetTokensMax - a.targetTokensMax || a.jobId.localeCompare(b.jobId),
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
