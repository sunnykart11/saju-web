/**
 * v2 마무리: 캐시 지점 제거, 뼈대 달 거르기, 개운 줄, 답변 장 소제목, 건강 guide, 기혼 합친 장, 직업 칩, 결제 전 후킹 카드.
 * 실제 AI 호출 없음(가짜 fetch·MOCK).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { streamReport } from "../src/lib/report-v2/client.ts";
import { skeletonForParts } from "../src/lib/report-v2/generate.ts";
import { mockReportContent, mockSkeleton } from "../src/lib/report-v2/mock.ts";
import { chapterSpecs, sectionOrderOf } from "../src/lib/report-v2/outline.ts";
import { renderSections } from "../src/lib/report-v2/render.ts";
import { buildDataTable } from "../src/lib/report-v2/data-table.ts";
import { estimateUsd } from "../src/lib/report-v2/pricing.ts";
import { hookCards, hookFacts } from "../src/lib/saju/hook-cards.ts";
import { parseBirthInput } from "../src/lib/birth-input.ts";
import { JOB_LABEL } from "../src/lib/saju/marital.ts";

type Case = { no: number; gender: "M" | "F"; birth: string; time: string | null; maritalStatus: ComputeInput["maritalStatus"]; loveStatus?: ComputeInput["loveStatus"]; jobStatus?: ComputeInput["jobStatus"]; concern: string; question: string | null; asOf: string };
const cases = (JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "batch/cases.json"), "utf8")).cases as Case[]);
function caseChart(no: number) {
  const c = cases.find((x) => x.no === no)!;
  const [y, mo, d] = c.birth.split("-").map(Number);
  const [hh, mm] = c.time ? c.time.split(":").map(Number) : [null, null];
  return computeChart({ name: "가명", gender: c.gender, calendar: "solar", year: y, month: mo, day: d, hour: hh, minute: mm, concern: c.concern, question: c.question, maritalStatus: c.maritalStatus, loveStatus: c.loveStatus, jobStatus: c.jobStatus, asOf: c.asOf });
}

describe("캐시 지점 제거", () => {
  it("요청 본문에 cache_control이 없고, 원장 캐시 쓰기가 0이면 비용에 캐시 쓰기 값이 들지 않는다", async () => {
    let body = "";
    const sse = ['event: message_start\ndata: {"type":"message_start","message":{"model":"claude-sonnet-5-5","usage":{"input_tokens":100,"output_tokens":1,"cache_creation_input_tokens":0,"cache_read_input_tokens":0}}}', 'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"{}"}}', 'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}'].join("\n\n") + "\n\n";
    process.env.ANTHROPIC_API_KEY = "test-key";
    const fetchImpl = (async (_url: string, init: { body: string }) => {
      body = init.body;
      return new Response(sse, { status: 200 });
    }) as unknown as typeof fetch;
    const r = await streamReport({ system: "s", context: "공통 앞부분", user: "u", schema: {}, fetchImpl });
    delete process.env.ANTHROPIC_API_KEY;
    assert.doesNotMatch(body, /cache_control/);
    assert.match(body, /공통 앞부분/);
    assert.equal(r.usage.cacheCreationInputTokens, 0);
    assert.equal(estimateUsd({ model: r.model, inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, cacheCreationInputTokens: r.usage.cacheCreationInputTokens }), (100 * 2 + 5 * 10) / 1_000_000);
  });
});

describe("뼈대 달 거르기", () => {
  it("분야별 좋은 달·조심 달에서 결제일이 든 달보다 이전 달을 빼고 넘긴다(8번 결제 4월)", () => {
    const chart = caseChart(8);
    const sk = mockSkeleton(chart);
    sk.fieldMonths = [{ field: "연애", good: [2, 4, 7], caution: [1, 3, 11] }];
    const f = skeletonForParts(chart, sk).fieldMonths[0];
    assert.deepEqual(f.good, [4, 7]);
    assert.deepEqual(f.caution, [11]);
  });
});

describe("답변 장·건강·기혼 합친 장", () => {
  it("질문이 없으면 답변 장에 소제목이 없고, guide는 고민 분야를 바로 짚게 한다", () => {
    const chart = caseChart(8);
    const spec = chapterSpecs(chart).find((s) => s.key === "answer")!;
    assert.deepEqual(spec.headings, []);
    assert.match(spec.guide, /opening은 고민 분야를 바로 짚는 1~2문장\. 질문이 없었다는 말은 하지 않는다\./);
    const md = renderSections(chart, mockReportContent(chart)).answer;
    assert.doesNotMatch(md, /### /);
  });
  it("건강 장 guide: 컨디션과 관리 시기, 병명·장기 이름 금지", () => {
    const g = chapterSpecs(caseChart(8)).find((s) => s.key === "health")!.guide;
    assert.match(g, /잠·피로·열·소화 같은 컨디션으로 쓰고 병명·장기 이름은 쓰지 않는다/);
    assert.match(g, /신약·오행 부족을 체력 부족이나 병으로 잇지 않는다/);
  });
  it("기혼이면 연애·결혼 장을 '부부·가정운' 한 장으로 합친다(화면 순서·소제목·분량)", () => {
    const chart = caseChart(6);
    assert.ok(!sectionOrderOf(chart).includes("love"));
    assert.equal(sectionOrderOf(chart).length, 12);
    const specs = chapterSpecs(chart);
    assert.ok(!specs.some((s) => s.key === "love"));
    const m = specs.find((s) => s.key === "marriage")!;
    assert.deepEqual(m.headings, ["부부 사이의 온도", "서로 멀어지는 달과 가까워지는 달", "가정 재정과 살림", "자녀·아랫세대와의 인연", "가족 관계", "네 명식만의 포인트"]);
    assert.ok(Math.abs(m.chars - (2100 + 2360) * 0.6) < 50);
    const s = renderSections(chart, mockReportContent(chart));
    assert.ok(!s.love && s.marriage.startsWith("## 부부·가정운"));
    assert.ok(sectionOrderOf(caseChart(8)).includes("love"), "사별은 그대로 13장");
  });
});

describe("직업 칩", () => {
  it("'쉬는 중'과 '은퇴'를 나눠 받는다", () => {
    assert.equal(JOB_LABEL.rest, "쉬는 중");
    assert.equal(JOB_LABEL.retired, "은퇴");
    const raw = { name: "가명", gender: "M", calendar: "solar", year: 1960, month: 1, day: 1, hour: null, concern: "방향", maritalStatus: "married", jobStatus: "retired" };
    assert.equal(parseBirthInput(raw, () => "2027-01-01T00:00:00Z")?.jobStatus, "retired");
    assert.equal(cases.find((c) => c.no === 6)!.jobStatus, "rest");
  });
});

describe("결제 전 후킹 카드(엔진 사실)", () => {
  it("8번: 대운 2027-01-23 바뀜, 사랑 자리 달 1번(5월), 일지 午未 육합 → 묶이는 해", () => {
    const chart = caseChart(8);
    const f = hookFacts(chart);
    assert.equal(f.daewoon?.text, "10년마다 바뀌는 큰 흐름(대운)이 2027년 1월 23일에 바뀌었어.");
    assert.deepEqual(f.concernMonths?.months, [5]);
    assert.equal(f.concernMonths?.basis, "십신");
    assert.equal(f.dayBranch?.kind, "합");
    assert.deepEqual(f.dayBranch?.rels, ["午未 육합"]);
    const cards = hookCards(chart);
    assert.equal(cards.length, 3);
    assert.equal(cards[1], "2027년에 네 사랑 자리가 움직이는 달이 1번 있어: [월]");
    assert.equal(cards[2], "2027년은 네 일지(태어난 날의 땅 글자)가 묶이는 해야. 무엇이 그런지는 리포트에서 짚어 줄게.");
  });
  it("6번: 지금 10년 흐름 2024~2034, 방향 자리 달 3번(3·4·5월), 일지 관계 없음 → 카드 2개", () => {
    const chart = caseChart(6);
    const f = hookFacts(chart);
    assert.equal(f.daewoon?.text, "지금 지나는 10년 흐름은 2024년에 시작해 2034년까지 이어져.");
    assert.deepEqual(f.concernMonths?.months, [3, 4, 5]);
    assert.equal(f.dayBranch, null);
    assert.equal(hookCards(chart).length, 2);
  });
  it("화면 카드에는 실제 달이 없고, 결제 후 명식표에는 실제 값이 들어간다", () => {
    const chart = caseChart(8);
    assert.ok(hookCards(chart).every((t) => !/(?<!\d)\d{1,2}월(?! \d)/.test(t.replace(/\d{4}년 \d{1,2}월 \d{1,2}일/, ""))));
    const t = buildDataTable(chart, new Date(chart.asOf));
    assert.match(t, /\[결제 전 화면에 보인 사실\]/);
    assert.match(t, /고민 달 목록: 2027년 5월 \(사랑 분야, 십신 기준\)/);
    assert.match(t, /일지 관계: 午未 육합 → 묶이는 해/);
  });
});
