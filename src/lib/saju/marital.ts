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
