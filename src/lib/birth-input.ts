import type { ComputeInput } from "./saju/compute";
import { asksLoveStatus, JOB_LABEL, LOVE_LABEL, type JobStatus, type LoveStatus } from "./saju/marital";

const GENDERS = new Set(["M", "F"]);
const CALENDARS = new Set(["solar", "lunar"]);
/** 혼인 상태: 미혼·기혼·이혼·사별·선택 안 함(unknown은 끝까지 미상으로 다룬다). 옛 값 dating은 미혼으로 받는다 */
const MARITAL = new Set(["single", "dating", "married", "divorced", "widowed", "unknown"]);

function isInt(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n);
}

/** 입력(미리보기·주문 시작 공용): 시간 모름은 hour·minute null, 빈 질문은 null로 정규화한다. 기본값을 채워 넣지 않는다 */
export function parseBirthInput(body: unknown, resolveAsOfFn: (v: unknown) => string): ComputeInput | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;

  if (typeof b.name !== "string" || !b.name.trim()) return null;
  if (typeof b.gender !== "string" || !GENDERS.has(b.gender)) return null;
  if (typeof b.calendar !== "string" || !CALENDARS.has(b.calendar)) return null;
  if (!isInt(b.year) || !isInt(b.month) || !isInt(b.day)) return null;
  if (b.month < 1 || b.month > 12 || b.day < 1 || b.day > 31) return null;
  if (typeof b.concern !== "string" || !b.concern.trim()) return null;

  const maritalStatus =
    typeof b.maritalStatus === "string" && MARITAL.has(b.maritalStatus)
      ? ((b.maritalStatus === "dating" ? "single" : b.maritalStatus) as ComputeInput["maritalStatus"])
      : "unknown";

  const children = b.children === "yes" || b.children === "no" ? b.children : "unknown";
  // 연애 상태는 미혼·이혼·사별에서만 받는다(기혼·선택 안 함이면 값 없음)
  const loveStatus = asksLoveStatus(maritalStatus) ? (typeof b.loveStatus === "string" && b.loveStatus in LOVE_LABEL ? (b.loveStatus as LoveStatus) : "unknown") : undefined;
  const jobStatus = typeof b.jobStatus === "string" && b.jobStatus in JOB_LABEL ? (b.jobStatus as JobStatus) : "unknown";

  let hour: number | null = null;
  let minute: number | null = null;
  if (b.hour === null || b.hour === undefined) {
    hour = null;
    minute = null;
  } else if (isInt(b.hour) && b.hour >= 0 && b.hour <= 23) {
    hour = b.hour;
    minute = isInt(b.minute) && b.minute >= 0 && b.minute <= 59 ? b.minute : 0;
  } else {
    return null;
  }

  // 개발: DEV_NOW → 클라이언트 값. 운영: 클라이언트가 보낸 asOf는 받지 않고 서버 현재 시각을 쓴다
  const asOf = resolveAsOfFn(b.asOf);

  const question =
    typeof b.question === "string" && b.question.trim()
      ? b.question.trim().slice(0, 100)
      : null;

  return {
    name: b.name.trim().slice(0, 40),
    gender: b.gender as "M" | "F",
    calendar: b.calendar as "solar" | "lunar",
    year: b.year,
    month: b.month,
    day: b.day,
    isLeapMonth: b.calendar === "lunar" ? Boolean(b.isLeapMonth) : false,
    hour,
    minute,
    concern: b.concern.trim(),
    question,
    maritalStatus,
    children,
    ...(loveStatus ? { loveStatus } : {}),
    jobStatus,
    asOf,
  };
}
