import { NextResponse } from "next/server";
import { SEED_REVIEWS } from "@/config/seed-reviews";
import { publicReviews, stripReviews } from "@/lib/reviews";

/**
 * 결제 직전 화면의 후기: 관리 화면에서 노출로 바꾼 것(본인 동의, 최근 6개) 뒤에 바로 보이는 후기(config/seed-reviews.ts).
 * ?strip=1: 첫 화면의 후기 줄에 더할 것(제자 상담 후기까지, 한 줄씩). 둘 다 5분 캐시
 */
export async function GET(request: Request) {
  const strip = new URL(request.url).searchParams.get("strip") === "1";
  const reviews = strip ? await stripReviews().catch(() => []) : [...(await publicReviews(6).catch(() => [])), ...SEED_REVIEWS];
  return NextResponse.json({ reviews }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
