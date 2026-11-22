/**
 * 2단계 Sonnet 호출 12회 정의.
 * PRD 7-4: intro+letter, answer+futureLetters 묶음 + threeYears 2분할.
 * 14장 − 묶음 2 + threeYears 분할 1 = 13이 되므로 people+gaewoon을 묶어 정확히 12회로 맞춘다.
 */
export type SectionJob = {
  jobId: string;
  /** report:{orderId}.sections 에 저장할 장 id (여러 장이면 모두) */
  sectionIds: readonly string[];
  /** threeYears 분할 시 파트 */
  part?: "review_main" | "next_summary";
  title: string;
  targetChars: number;
};

export const SECTION_JOBS: readonly SectionJob[] = [
  {
    jobId: "intro_letter",
    sectionIds: ["intro", "letter"],
    title: "첫마디 + 마지막 말",
    targetChars: 2800,
  },
  {
    jobId: "myeongsik",
    sectionIds: ["myeongsik"],
    title: "사주명식풀이",
    targetChars: 4500,
  },
  {
    jobId: "daewoon",
    sectionIds: ["daewoon"],
    title: "평생 대운 흐름",
    targetChars: 4500,
  },
  {
    jobId: "threeYears_review_main",
    sectionIds: ["threeYears"],
    part: "review_main",
    title: "삼년운 — 복기·신년",
    targetChars: 5500,
  },
  {
    jobId: "threeYears_next",
    sectionIds: ["threeYears"],
    part: "next_summary",
    title: "삼년운 — 다음 해·요약",
    targetChars: 5500,
  },
  {
    jobId: "money",
    sectionIds: ["money"],
    title: "재물운",
    targetChars: 4500,
  },
  {
    jobId: "career",
    sectionIds: ["career"],
    title: "직업·성취운",
    targetChars: 4500,
  },
  {
    jobId: "love",
    sectionIds: ["love"],
    title: "연애운",
    targetChars: 4500,
  },
  {
    jobId: "marriage",
    sectionIds: ["marriage"],
    title: "결혼·가정운",
    targetChars: 4000,
  },
  {
    jobId: "health",
    sectionIds: ["health"],
    title: "건강운",
    targetChars: 4000,
  },
  {
    jobId: "people_gaewoon",
    sectionIds: ["people", "gaewoon"],
    title: "인간관계 + 개운법",
    targetChars: 5000,
  },
  {
    jobId: "answer_futureLetters",
    sectionIds: ["answer", "futureLetters"],
    title: "질문 답 + 두 통의 편지",
    targetChars: 4500,
  },
] as const;

export const SECTION_JOB_COUNT = SECTION_JOBS.length;

export function getSectionJob(jobId: string): SectionJob | undefined {
  return SECTION_JOBS.find((j) => j.jobId === jobId);
}

/** 폴링·화면에 쓰는 장 완성 키 (threeYears 파트는 따로) */
export function sectionStorageKey(job: SectionJob): string {
  if (job.part === "review_main") return "threeYears_a";
  if (job.part === "next_summary") return "threeYears_b";
  return job.jobId;
}
