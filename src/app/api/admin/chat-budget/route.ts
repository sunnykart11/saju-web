import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin-auth";
import { chatBudgetStatus } from "@/lib/chat/limits";

/** 관리: 오늘 무료 대화 AI 비용과 지금 적용된 하루 상한(ADMIN_KEY 필요). 고객 정보 없음 */
export async function GET(request: Request) {
  const g = await adminGuard(request);
  if (g) return g;
  return NextResponse.json(await chatBudgetStatus(), { headers: { "Cache-Control": "no-store" } });
}
