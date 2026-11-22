/** 12시진 선택값. null = 모름 */
export type BirthHourCode =
  | "ja"
  | "chuk"
  | "in"
  | "myo"
  | "jin"
  | "sa"
  | "o"
  | "mi"
  | "sin"
  | "yu"
  | "sul"
  | "hae"
  | null;

export const BIRTH_HOURS: { code: Exclude<BirthHourCode, null>; label: string; hour: number; minute: number }[] = [
  { code: "ja", label: "자시 (23~01)", hour: 0, minute: 0 },
  { code: "chuk", label: "축시 (01~03)", hour: 2, minute: 0 },
  { code: "in", label: "인시 (03~05)", hour: 4, minute: 0 },
  { code: "myo", label: "묘시 (05~07)", hour: 6, minute: 0 },
  { code: "jin", label: "진시 (07~09)", hour: 8, minute: 0 },
  { code: "sa", label: "사시 (09~11)", hour: 10, minute: 0 },
  { code: "o", label: "오시 (11~13)", hour: 12, minute: 0 },
  { code: "mi", label: "미시 (13~15)", hour: 14, minute: 0 },
  { code: "sin", label: "신시 (15~17)", hour: 16, minute: 0 },
  { code: "yu", label: "유시 (17~19)", hour: 18, minute: 0 },
  { code: "sul", label: "술시 (19~21)", hour: 20, minute: 0 },
  { code: "hae", label: "해시 (21~23)", hour: 22, minute: 0 },
];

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
  birthHour: BirthHourCode;
  maritalStatus: "single" | "dating" | "married" | "unknown";
  concern: Concern;
  question: string;
  agreeAge: boolean;
  agreePrivacy: boolean;
};

export const INPUT_STORAGE_KEY = "saju-web:input";
export const PREVIEW_STORAGE_KEY = "saju-web:preview";

export function hourFromCode(code: BirthHourCode): { hour: number | null; minute: number | null } {
  if (code === null) return { hour: null, minute: null };
  const found = BIRTH_HOURS.find((h) => h.code === code);
  if (!found) return { hour: null, minute: null };
  return { hour: found.hour, minute: found.minute };
}

export function toPreviewPayload(values: BirthFormValues, asOf: Date) {
  const { hour, minute } = hourFromCode(values.birthHour);
  return {
    name: values.name.trim(),
    gender: values.gender,
    calendar: values.calendar,
    year: values.year,
    month: values.month,
    day: values.day,
    isLeapMonth: values.calendar === "lunar" ? values.isLeapMonth : false,
    hour,
    minute,
    concern: values.concern,
    question: values.question.trim() ? values.question.trim().slice(0, 100) : null,
    maritalStatus: values.maritalStatus,
    asOf: asOf.toISOString(),
  };
}
