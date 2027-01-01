/** 생일 입력칸(제자 대화창·내 정보)의 값. 음력에 없는 날과 만 14세는 계산이 필요해서 서버가 본다 */
import { seoulDate } from "../years";
import type { MemberBirth } from "./members";

/** 제자에게 물을 수 있는 나이(만) */
export const MIN_AGE = 14;
/** 올해 생일이 지나도 만 14세가 안 되는 사람인가. 날짜를 따지지 않아도 확실할 때만 true이고, 나머지는 서버가 본다 */
export const surelyTooYoung = (b: MemberBirth, now = new Date()): boolean => seoulDate(now).year - b.year < MIN_AGE;

export type BirthDraft = {
  calendar: "solar" | "lunar";
  year: number | null;
  month: number | null;
  day: number | null;
  isLeapMonth: boolean;
  hour: number | null;
  minute: number | null;
  timeUnknown: boolean;
  gender: "M" | "F" | null;
};

export const draftOf = (b: MemberBirth | null): BirthDraft =>
  b
    ? { ...b, timeUnknown: b.hour === null }
    : { calendar: "solar", year: null, month: null, day: null, isLeapMonth: false, hour: null, minute: null, timeUnknown: false, gender: null };

/** 빠진 칸이나 양력에 없는 날이 있으면 손님에게 할 말(problem) */
export function readDraft(d: BirthDraft): { birth: MemberBirth } | { problem: string } {
  const { calendar, year, month, day, gender } = d;
  if (year === null || month === null || day === null) return { problem: "태어난 해와 달, 날을 모두 골라 줘." };
  if (calendar === "solar" && new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day) return { problem: `${month}월에는 ${day}일이 없어. 다시 골라 줘.` };
  if (!d.timeUnknown && d.hour === null) return { problem: "태어난 시간을 골라 줘. 모르면 '시간은 몰라'를 눌러 줘." };
  if (gender === null) return { problem: "여자인지 남자인지 골라 줘." };
  return { birth: { gender, calendar, year, month, day, isLeapMonth: calendar === "lunar" && d.isLeapMonth, hour: d.timeUnknown ? null : d.hour, minute: d.timeUnknown ? null : (d.minute ?? 0) } };
}

/** 서버가 생일을 받지 않은 까닭 */
export const BIRTH_FAIL: Record<string, string> = {
  invalid: "달력에 없는 날이야. 양력인지 음력인지, 날짜가 맞는지 다시 봐 줘.",
  age: "만 14세가 안 되면 쓸 수 없어. 잘못 골랐으면 고쳐 줘.",
  wait: "제자가 답하는 중이라 지금은 고칠 수 없어. 답이 끝나면 다시 눌러 줘.",
  login: "로그인이 풀렸어. 다시 들어와 줘.",
  busy: "너무 자주 눌렀어. 1분 뒤에 다시 해 줘.",
};

/** 사주 목록에 넣지 못한 생일의 까닭. 서버가 따로 알려 주지 않으므로, 나이가 아슬아슬하지 않으면 달력에 없는 날(음력)로 본다 */
export const refusedBirth = (b: MemberBirth, now = new Date()): string => BIRTH_FAIL[seoulDate(now).year - b.year > MIN_AGE + 1 ? "invalid" : "age"];

const two = (n: number) => String(n).padStart(2, "0");
/** 1993년 5월 12일(양력) 14:20 · 여자 */
export function birthText(b: MemberBirth): string {
  const calendar = b.calendar === "solar" ? "양력" : b.isLeapMonth ? "음력 윤달" : "음력";
  return `${b.year}년 ${b.month}월 ${b.day}일(${calendar}) ${b.hour === null ? "시간 모름" : `${two(b.hour)}:${two(b.minute ?? 0)}`} · ${b.gender === "F" ? "여자" : "남자"}`;
}
