import { asksLoveStatus, type ChildrenStatus, type JobStatus, type LoveStatus, type MaritalStatus } from "@/lib/saju/marital";
export const CONCERNS = ["돈", "일", "사랑", "건강", "가족", "방향"] as const;
export type Concern = (typeof CONCERNS)[number];

export type BirthFormValues = {
  name: string;
  gender: "M" | "F";
  calendar: "solar" | "lunar";
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
  /** 0~23. timeUnknown이면 무시 */
  hour: number;
  /** 0~59. timeUnknown이면 무시 */
  minute: number;
  timeUnknown: boolean;
  maritalStatus: MaritalStatus;
  children: ChildrenStatus;
  /** 혼인 상태가 미혼·이혼·사별일 때만 쓴다 */
  loveStatus: LoveStatus;
  jobStatus: JobStatus;
  concern: Concern;
  question: string;
  agreeAge: boolean;
  agreePrivacy: boolean;
};

export const INPUT_STORAGE_KEY = "saju-web:input";

/** 입력 기본값(결혼 여부·자녀·연애·직업은 입력 단계에서 묻지 않고 결제 전 화면에서 고른다) */
export const DEFAULT_BIRTH_VALUES: BirthFormValues = {
  name: "",
  gender: "F",
  calendar: "solar",
  year: 1995,
  month: 1,
  day: 1,
  isLeapMonth: false,
  hour: 12,
  minute: 0,
  timeUnknown: false,
  maritalStatus: "unknown",
  children: "unknown",
  loveStatus: "unknown",
  jobStatus: "unknown",
  concern: "방향",
  question: "",
  agreeAge: false,
  agreePrivacy: false,
};

/** 결제 전 화면에서 고르는 선택 항목(리포트를 더 정확하게) */
export type ReportExtras = Pick<BirthFormValues, "maritalStatus" | "children" | "loveStatus" | "jobStatus">;
export const DEFAULT_EXTRAS: ReportExtras = { maritalStatus: "unknown", children: "unknown", loveStatus: "unknown", jobStatus: "unknown" };

/** 주문 본문에 선택 항목을 합친다(연애 상태는 미혼·이혼·사별일 때만) */
export function withExtras<T extends Record<string, unknown>>(body: T, extras: ReportExtras): T & Record<string, unknown> {
  const { loveStatus: _drop, ...rest } = body as Record<string, unknown>;
  void _drop;
  return {
    ...(rest as T),
    maritalStatus: extras.maritalStatus,
    children: extras.children,
    ...(asksLoveStatus(extras.maritalStatus) ? { loveStatus: extras.loveStatus } : {}),
    jobStatus: extras.jobStatus,
  };
}
export const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => i);
export const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) => i);

export function toPreviewPayload(values: BirthFormValues, asOf: Date) {
  return {
    name: values.name.trim(),
    gender: values.gender,
    calendar: values.calendar,
    year: values.year,
    month: values.month,
    day: values.day,
    isLeapMonth: values.calendar === "lunar" ? values.isLeapMonth : false,
    hour: values.timeUnknown ? null : values.hour,
    minute: values.timeUnknown ? null : values.minute,
    concern: values.concern,
    question: values.question.trim() ? values.question.trim().slice(0, 100) : null,
    maritalStatus: values.maritalStatus,
    children: values.children,
    ...(asksLoveStatus(values.maritalStatus) ? { loveStatus: values.loveStatus } : {}),
    jobStatus: values.jobStatus,
    asOf: asOf.toISOString(),
  };
}
