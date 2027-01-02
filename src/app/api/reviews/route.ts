import { NextResponse } from "next/server";
import { SEED_REVIEWS } from "@/config/seed-reviews";
import { publicReviews, stripReviews } from "@/lib/reviews";

/**
 * 결제 직전 화면의 후기: 손님이 남긴 것(본인 동의, 최근 6개) 뒤에 늘 있는 후기(config/seed-reviews.ts).
 * ?strip=1: 첫 화면의 후기 줄에 더할 것(제자 상담 후기까지, 한 줄씩).
 * 둘 다 10초만 저장해 둔다: 쓰자마자 보이고, 숨기면 바로 내려가야 한다(stale-while-revalidate를 붙이면 다음 사람이 옛 목록을 본다)
 */
export async function GET(request: Request) {
  const strip = new URL(request.url).searchParams.get("strip") === "1";
  const reviews = strip ? await stripReviews().catch(() => []) : [...(await publicReviews(6).catch(() => [])), ...SEED_REVIEWS];
  return NextResponse.json({ reviews }, { headers: { "Cache-Control": "public, s-maxage=10" } });
}
