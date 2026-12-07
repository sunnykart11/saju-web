/**
 * 혼인 상태(2026-12-04 사용자 결정): 미혼 / 기혼 / 이혼 / 사별 / 선택 안 함.
 * - 선택 안 함(unknown)은 끝까지 미상이다. 미혼으로 바꿔 쓰지 않고, 특정 혼인 상태를 가정하지 않는 조건부 문장으로 쓴다.
 * - 이혼·사별은 "새 동반자" 관점이다(첫 결혼·양가 인사·신혼 살림을 전제하지 않는다). 사별은 상실을 가볍게 다루지 않는다.
 */
export type MaritalStatus = "single" | "married" | "divorced" | "widowed" | "unknown";

export const MARITAL_LABEL: Record<MaritalStatus, string> = {
  single: "미혼",
  married: "기혼",
  divorced: "이혼",
  widowed: "사별",
  unknown: "선택 안 함",
};

/** 자녀 유무(2026-12-04 사용자 결정): 있음 / 없음 / 말하지 않을래(기본). 있음일 때만 자녀를 전제로 쓴다(질문에 자녀가 나온 경우만 예외) */
export type ChildrenStatus = "yes" | "no" | "unknown";
export const CHILDREN_LABEL: Record<ChildrenStatus, string> = { yes: "있음", no: "없음", unknown: "말하지 않을래" };

/** 연애 상태: 혼인 상태가 미혼·이혼·사별일 때만 묻는다(기혼·선택 안 함이면 값 없음) */
export type LoveStatus = "solo" | "some" | "dating" | "unknown";
export const LOVE_LABEL: Record<LoveStatus, string> = { solo: "솔로", some: "썸 타는 중", dating: "연애 중", unknown: "말하지 않을래" };
/** 연애 상태 칸을 보여 주는 혼인 상태 */
export const asksLoveStatus = (m: MaritalStatus): boolean => m === "single" || m === "divorced" || m === "widowed";

/** 직업 상태 */
export type JobStatus = "employed" | "business" | "freelance" | "seeking" | "home" | "rest" | "retired" | "student" | "unknown";
export const JOB_LABEL: Record<JobStatus, string> = {
  employed: "직장 다님",
  business: "사업·자영업",
  freelance: "프리랜서",
  seeking: "구직·이직 준비",
  home: "살림·육아",
  rest: "쉬는 중",
  retired: "은퇴",
  student: "학생",
  unknown: "말하지 않을래",
};
