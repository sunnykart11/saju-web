import type { ChartFacts } from "./compute";

/** 결과 화면 팔자 바로 위에 보이는 한 줄: 이름 + 입력한 생년월일시·성별(입력값 그대로) */
export function profileOf(chart: Pick<ChartFacts, "name" | "gender" | "birth">): { name: string; line: string } {
  const g = chart.gender === "M" ? "남성" : "여성";
  const b = chart.birth;
  if (!b) return { name: chart.name, line: g };
  const cal = b.calendar === "lunar" ? `음력${b.isLeapMonth ? " 윤달" : ""}` : "양력";
  const time = b.hour === null ? "태어난 시간 모름" : `${String(b.hour).padStart(2, "0")}:${String(b.minute ?? 0).padStart(2, "0")}`;
  return { name: chart.name, line: `${b.year}년 ${b.month}월 ${b.day}일(${cal}) ${time} · ${g}` };
}
