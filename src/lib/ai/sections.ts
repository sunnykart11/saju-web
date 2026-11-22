/**
 * 2단계 Sonnet 호출 11회.
 * PRD 7-4: intro+letter, answer+futureLetters, people+gaewoon 묶음.
 * 복기·신년운은 1회(요약 포함).
 */
export type SectionJob = {
  jobId: string;
  sectionIds: readonly string[];
  title: string;
  /** 프롬프트에 넣는 목표 글자 수 */
  targetChars: number;
  /** Anthropic max_tokens */
  maxTokens: number;
  /** 출력 목표 토큰(프롬프트 안내·비용 추정) */
  targetTokens: number;
};

/** 짧은 분야 장: max 6k / 목표 ~4.5k 토큰 */
const FIELD: Pick<SectionJob, "maxTokens" | "targetTokens" | "targetChars"> = {
  maxTokens: 6000,
  targetTokens: 4500,
  targetChars: 3000,
};

/** 긴 골격 장: max 7k / 목표 ~5k 토큰 */
const LONG: Pick<SectionJob, "maxTokens" | "targetTokens" | "targetChars"> = {
  maxTokens: 7000,
  targetTokens: 5000,
  targetChars: 3500,
};

export const SECTION_JOBS: readonly SectionJob[] = [
  {
    jobId: "intro_letter",
    sectionIds: ["intro", "letter"],
    title: "첫마디 + 마지막 말",
    ...LONG,
  },
  {
    jobId: "myeongsik",
    sectionIds: ["myeongsik"],
    title: "사주명식풀이",
    ...LONG,
  },
  {
    jobId: "daewoon",
    sectionIds: ["daewoon"],
    title: "평생 대운 흐름",
    ...LONG,
  },
  {
    jobId: "threeYears",
    sectionIds: ["threeYears"],
    title: "복기·신년운",
    ...LONG,
  },
  {
    jobId: "money",
    sectionIds: ["money"],
    title: "재물운",
    ...FIELD,
  },
  {
    jobId: "career",
    sectionIds: ["career"],
    title: "직업·성취운",
    ...FIELD,
  },
  {
    jobId: "love",
    sectionIds: ["love"],
    title: "연애운",
    ...FIELD,
  },
  {
    jobId: "marriage",
    sectionIds: ["marriage"],
    title: "결혼·가정운",
    ...FIELD,
  },
  {
    jobId: "health",
    sectionIds: ["health"],
    title: "건강운",
    ...FIELD,
  },
  {
    jobId: "people_gaewoon",
    sectionIds: ["people", "gaewoon"],
    title: "인간관계 + 개운법",
    ...FIELD,
  },
  {
    jobId: "answer_futureLetters",
    sectionIds: ["answer", "futureLetters"],
    title: "질문 답 + 두 통의 편지",
    ...FIELD,
  },
] as const;

export const SECTION_JOB_COUNT = SECTION_JOBS.length;

/** Free Max Parallelism 대비: 긴 장(목표 토큰) 먼저 */
export function sectionJobsLongestFirst(): SectionJob[] {
  return [...SECTION_JOBS].sort(
    (a, b) => b.targetTokens - a.targetTokens || a.jobId.localeCompare(b.jobId),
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
