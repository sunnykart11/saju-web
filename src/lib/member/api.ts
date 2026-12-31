/** 회원 API 공용 응답과 문지기(끔·다른 사이트에서 온 요청·너무 잦은 요청·본문 읽기) */
import { NextResponse } from "next/server";
import { discipleMode } from "@/config/disciples";
import { allowPerMinute, clientIp } from "../rate-limit";
import { sameOrigin } from "./http";

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export const refuse = (reason: string, status: number) => json({ ok: false, reason }, status);

/** POST 공통: 통과하면 본문을, 막히면 응답을 준다. scope를 주면 같은 IP 분당 요청 수를 센다. evenOff: 상담소를 꺼 둔 동안에도 받는다(로그인·환불) */
export async function readPost(request: Request, limit?: { scope: string; max: number }, opts: { evenOff?: boolean } = {}): Promise<{ body: Record<string, unknown> } | { res: NextResponse }> {
  if (discipleMode() === "off" && !opts.evenOff) return { res: refuse("off", 503) };
  if (!sameOrigin(request)) return { res: refuse("origin", 403) };
  if (limit && !(await allowPerMinute(limit.scope, clientIp(request), limit.max))) return { res: refuse("busy", 429) };
  try {
    const body = (await request.json()) as unknown;
    if (body && typeof body === "object" && !Array.isArray(body)) return { body: body as Record<string, unknown> };
  } catch {
    // 아래에서 함께 거절한다
  }
  return { res: refuse("invalid", 400) };
}
