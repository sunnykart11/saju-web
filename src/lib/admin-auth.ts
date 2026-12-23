import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { allowPerMinute, clientIp } from "./rate-limit";

/**
 * 관리 화면 열쇠: 요청 머리글 x-admin-key가 환경변수 ADMIN_KEY와 같아야 한다. ADMIN_KEY가 없으면 관리 기능 자체가 없다(404).
 * 길이가 달라도 시간 차이가 나지 않게 해시끼리 비교한다.
 */
export function adminCheck(request: Request, env = process.env): "ok" | "forbidden" | "off" {
  const key = env.ADMIN_KEY?.trim();
  if (!key || key.length < 16) return "off";
  const given = request.headers.get("x-admin-key") ?? "";
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(key).digest();
  return timingSafeEqual(a, b) ? "ok" : "forbidden";
}

/** 관리 API 공통 문지기: 분당 30회 제한 + 열쇠 확인. 통과하면 null */
export async function adminGuard(request: Request): Promise<NextResponse | null> {
  if (!(await allowPerMinute("admin", clientIp(request), 30))) return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  const c = adminCheck(request);
  if (c === "off") return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (c === "forbidden") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return null;
}
