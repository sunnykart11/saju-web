import { NextResponse } from "next/server";
import { parseBirthInput } from "@/lib/birth-input";
import { computeChart } from "@/lib/saju/compute";
import { buildFirstWords } from "@/lib/saju/first-words";
import { resolveAsOf } from "@/lib/dev-asof";

/** 첫마디 미리보기(임시: 사실표 문장, mode "code"). 나중에 AI 생성(mode "ai")으로 바꿔도 응답 형식은 같다. 로그에 입력값을 남기지 않는다 */
export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const input = parseBirthInput(raw, resolveAsOf);
  if (!input) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  try {
    return NextResponse.json(buildFirstWords(computeChart(input)));
  } catch (err) {
    console.error("first-words failed", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "first_words_failed" }, { status: 500 });
  }
}
