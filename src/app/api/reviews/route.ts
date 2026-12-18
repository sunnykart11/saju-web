import { NextResponse } from "next/server";
import { SEED_REVIEWS } from "@/config/seed-reviews";
import { publicReviews } from "@/lib/reviews";

/** 첫 화면 후기: 관리 화면에서 노출로 바꾼 것(본인 동의, 최근 6개) 뒤에 바로 보이는 후기(config/seed-reviews.ts). 5분 캐시 */
export async function GET() {
  let approved: Awaited<ReturnType<typeof publicReviews>> = [];
  try {
    approved = await publicReviews(6);
  } catch {
    approved = [];
  }
  return NextResponse.json({ reviews: [...approved, ...SEED_REVIEWS] }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
