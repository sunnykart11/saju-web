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
