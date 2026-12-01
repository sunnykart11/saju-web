import { NextResponse } from "next/server";
import { computeChart, type ComputeInput } from "@/lib/saju/compute";
import { getIljuProfile } from "@/lib/saju/ilju";
import { buildPreview } from "@/lib/saju/preview";
import { devNowOverride } from "@/lib/now";

const GENDERS = new Set(["M", "F"]);
const CALENDARS = new Set(["solar", "lunar"]);
/** 결혼 여부: 미혼(single)·기혼(married)·선택 안 함(unknown, 미혼 경로로 처리). 옛 값 dating은 미혼으로 받는다 */
const MARITAL = new Set(["single", "dating", "married", "unknown"]);

function isInt(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n);
}

function parseInput(body: unknown): ComputeInput | null {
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

  // 개발 환경의 DEV_NOW가 있으면 클라이언트가 보낸 시각보다 우선한다(운영에서는 무시)
  const devNow = devNowOverride();
  const asOf = devNow
    ? devNow.toISOString()
    : typeof b.asOf === "string" && !Number.isNaN(Date.parse(b.asOf))
      ? b.asOf
      : new Date().toISOString();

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
    asOf,
  };
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const input = parseInput(raw);
  if (!input) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  try {
    const chart = computeChart(input);
    const ilju = getIljuProfile(chart.ilju);
    const preview = buildPreview(chart, ilju);
    return NextResponse.json(preview);
  } catch (err) {
    // 이름·생년월일·질문 등 PII는 로그에 남기지 않는다. 원인만 남긴다.
    const cause = err instanceof Error ? err.message : "unknown";
    console.error("preview failed", cause);
    return NextResponse.json({ error: "preview_failed" }, { status: 500 });
  }
}
