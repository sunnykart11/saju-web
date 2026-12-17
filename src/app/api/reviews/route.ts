import { NextResponse } from "next/server";
import { publicReviews } from "@/lib/reviews";

/** 첫 화면 후기(노출 승인 + 본인 동의, 최근 6개). 5분 캐시 */
export async function GET() {
  try {
    return NextResponse.json({ reviews: await publicReviews(6) }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
  } catch {
    return NextResponse.json({ reviews: [] });
  }
}
