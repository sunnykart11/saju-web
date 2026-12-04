import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute";
import { monthLifeList } from "../src/lib/report/life-language";
import { findSummaryMonthMismatch, fixSummaryMonthLinks } from "../src/lib/report/summary-month-link";

// 6번 형태(기혼 60대, 결제일 2027-02-10): 11월 풀이는 부부 사이인데 신년 요약이 11월을 돈의 달로 강조한 사례
const chart = computeChart({ name: "합성", gender: "M", calendar: "solar", year: 1962, month: 8, day: 3, hour: 10, minute: 20, concern: "방향", question: null, maritalStatus: "married", asOf: "2027-02-10T12:00:00+09:00" } as never);
const nov = monthLifeList(chart).find((m) => m.ym === "2027-11")!;

describe("연간 요약 ↔ 월 풀이 분야 연결", () => {
  const body = `### 신년 한 해\n2027년은 지키고 다지는 해야. 반대로 2027년 10월과 11월은 좋은 달이고, 특히 11월은 돈의 크기가 커지는 흐름이 들어와. 가을 전에 정리해 둬.\n\n### 열두 달\n**2027년 11월 · 좋은 달 · ★★★★☆**\n${nov.text}`;
  it("11월 풀이가 돈을 다루지 않는데 요약이 돈으로 강조하면 잡는다", () => {
    assert.ok(!/돈|재물|수입/.test(nov.text), nov.text);
    const v = findSummaryMonthMismatch(chart, { threeYears: body });
    assert.equal(v.length, 1);
    assert.equal(v[0].code, "연간 요약 월 분야 불일치");
  });
  it("코드 대체는 문장을 지우지 않고 달 이름만 말한다", () => {
    const out = fixSummaryMonthLinks(chart, body, "threeYears");
    assert.ok(out.includes("2027년 11월은 좋은 달이야."));
    assert.ok(!out.includes("돈의 크기"));
    assert.equal(findSummaryMonthMismatch(chart, { threeYears: out }).length, 0);
  });
  it("요약이 월 풀이와 같은 분야를 말하면 잡지 않는다", () => {
    const ok = body.replace("돈의 크기가 커지는 흐름이", "부부 사이가 가까워지는 흐름이");
    assert.equal(findSummaryMonthMismatch(chart, { threeYears: ok }).length, 0);
  });
});
