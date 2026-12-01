import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BODY_JARGON, ELEMENT_HANJA } from "../src/lib/ai/forbidden-phrases.ts";
import { generateSection } from "../src/lib/ai/generate.ts";
import { mockThreeYearsData } from "../src/lib/ai/mock.ts";
import { SECTION_JOBS } from "../src/lib/ai/sections.ts";
import {
  buildDaewoonListBlock,
  buildGaewoonListBlock,
  formatQuestionTiming,
  daewoonChangeYms,
  injectFactBlocks,
  mainYearMonthYms,
} from "../src/lib/report/facts.ts";
import { assembleThreeYears, validateThreeYears } from "../src/lib/report/three-years.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import { planQuestionTimingForChart } from "../src/lib/saju/month-scores.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import { monthTagToCustomerLabel, sanitizeCoreMonthConflicts } from "../src/lib/saju/month-scores.ts";
import { mockCoreInsight } from "../src/lib/ai/mock.ts";

const input = {
  name: "테스트",
  gender: "M" as const,
  calendar: "solar" as const,
  year: 1990,
  month: 5,
  day: 15,
  hour: 10,
  minute: 30,
  concern: "방향",
  question: "이직?",
  maritalStatus: "single" as const,
  asOf: "2026-11-26T11:14:51+09:00",
};

async function setup() {
  const chart = computeChart(input);
  const core = sanitizeCoreMonthConflicts(chart, await mockCoreInsight(chart));
  return { chart, core };
}

describe("사실 블록", () => {
  it("대운 목록: 시작 나이마다 한 줄, 현재 표시 1개, 다음 교체일, 'N세 대운' 표현 없음", async () => {
    const { chart } = await setup();
    const block = buildDaewoonListBlock(chart);
    // 앞 8개(78세 무렵까지)만 보여 준다
    const shown = chart.daewoon.slice(0, 8);
    for (const d of shown) assert.ok(block.includes(`${d.startAge}세부터`), `age ${d.startAge}`);
    for (const d of chart.daewoon.slice(8)) assert.ok(!block.includes(`${d.startAge}세부터`), `age ${d.startAge}`);
    assert.equal(block.split("\n").filter((l) => l.startsWith("- ") && l.includes("세부터")).length, 8);
    assert.equal((block.match(/◀ 지금/g) ?? []).length, 1);
    assert.ok(block.includes("다음 대운이 바뀌는 날: 2027년 8월 31일"));
    assert.doesNotMatch(block, /\d세\s*(?:대운|구간)/);
  });

  it("개운 목록은 chart.gaewoon 값만", async () => {
    const { chart } = await setup();
    const block = buildGaewoonListBlock(chart);
    for (const c of chart.gaewoon.colors) assert.ok(block.includes(c));
    for (const n of chart.gaewoon.numbers) assert.ok(block.includes(String(n)));
    assert.ok(block.includes(chart.gaewoon.season));
  });

  it("injectFactBlocks: 제목 줄 바로 뒤에 한 번만 들어가고 다시 넣어도 그대로", async () => {
    const { chart } = await setup();
    const md = "## 평생 대운 흐름\n\n### 한 줄로 보면\n본문";
    const once = injectFactBlocks("daewoon", md, chart);
    assert.ok(once.indexOf("**대운 한눈에**") > once.indexOf("## 평생 대운 흐름"));
    assert.ok(once.indexOf("**대운 한눈에**") < once.indexOf("### 한 줄로 보면"));
    assert.equal(injectFactBlocks("daewoon", once, chart), once);
    assert.equal(injectFactBlocks("money", md, chart), md);
  });
});

describe("질문 시기 — 코드가 한 달로 고정", () => {
  it("전후·범위 표현이 없고, 최적·차선은 좋은 달·다지기 달만, 조심할 달은 결정 보류로 따로", async () => {
    const { chart, core } = await setup();
    const qt = formatQuestionTiming(planQuestionTimingForChart(chart, core.months, daewoonChangeYms(chart)));
    assert.doesNotMatch(qt, /전후|쯤|무렵|\d~\d/);
    const plan = planQuestionTimingForChart(chart, core.months, daewoonChangeYms(chart));
    const tagBy = new Map(core.months.map((m) => [m.ym, m.tag]));
    assert.ok(plan.best);
    for (const ym of [plan.best!, ...plan.second]) {
      assert.ok(["기회", "귀인", "재물", "연애", "다지기"].includes(tagBy.get(ym)!), `${ym}:${tagBy.get(ym)}`);
    }
    assert.ok(plan.caution.every((ym) => tagBy.get(ym) === "주의"));
    assert.equal(core.questionTiming, qt);
  });
});

describe("threeYears JSON 조립", () => {
  it("열두 달 제목은 달 이름·별점·근거 줄을 코드가 만들고, 달 이름은 태그와 일치, 금지 용어 없음", async () => {
    const { chart, core } = await setup();
    const data = mockThreeYearsData(chart);
    const md = assembleThreeYears(chart, core, data);
    const yms = mainYearMonthYms(chart);
    assert.equal(yms.length, 12);
    for (const ym of yms) {
      const tag = core.months.find((m) => m.ym === ym)!.tag;
      const re = new RegExp(
        String.raw`\*\*${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월 · ${monthTagToCustomerLabel(tag)} · [★☆]{5}\*\*`,
      );
      assert.match(md, re, ym);
      // 열두 달 블록에는 📜 근거 줄이 없다
      const head = md.indexOf(`**${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월 ·`);
      const block = md.slice(head, md.indexOf("\n\n", head + 5));
      assert.ok(!block.includes("📜"), `근거 줄 없음 ${ym}`);
    }
    for (const t of BODY_JARGON) assert.ok(!md.includes(t), `jargon ${t}`);
    ELEMENT_HANJA.lastIndex = 0;
    assert.equal(ELEMENT_HANJA.test(md), false);
    assert.doesNotMatch(md, /기회 달|주의 달|휴식 달|재물 달/);
    assert.match(md, /### 두 해 한눈에\n\*\*두 해 한눈에 보기\*\*/);
  });

  it("검증: 달이 빠지거나 중복이면 거부", async () => {
    const { chart } = await setup();
    const yms = mainYearMonthYms(chart);
    const data = mockThreeYearsData(chart);
    assert.equal(validateThreeYears(data, yms).ok, true);
    assert.equal(validateThreeYears({ ...data, months: data.months.slice(1) }, yms).ok, false);
    assert.equal(validateThreeYears({ ...data, months: [...data.months.slice(1), data.months[1]] }, yms).ok, false);
    assert.equal(validateThreeYears({ ...data, main: { text: "", evidence: "a", advice: "b" } }, yms).ok, false);
  });

  it("MOCK 생성 경로: threeYears는 조립된 마크다운, daewoon·people_gaewoon에는 사실 블록 삽입", async () => {
    const prev = { ai: process.env.MOCK_AI, fast: process.env.MOCK_AI_FAST };
    process.env.MOCK_AI = "1";
    process.env.MOCK_AI_FAST = "1";
    try {
      const { chart, core } = await setup();
      const ilju = getIljuProfile(chart.ilju);
      const run = async (jobId: string) =>
        generateSection({ chart, core, ilju, previewText: "", job: SECTION_JOBS.find((j) => j.jobId === jobId)! });
      const ty = await run("threeYears");
      assert.equal((ty.markdown.match(/^\*\*\d{4}년 \d{1,2}월 · /gm) ?? []).length, 12);
      const dw = await run("daewoon");
      assert.ok(dw.markdown.includes("**대운 한눈에**"));
      const pg = await run("people_gaewoon");
      assert.ok(pg.markdown.includes("**개운 한눈에**"));
      assert.ok(pg.markdown.indexOf("**개운 한눈에**") > pg.markdown.indexOf("<<<SAJU:gaewoon>>>"));
    } finally {
      if (prev.ai === undefined) delete process.env.MOCK_AI;
      else process.env.MOCK_AI = prev.ai;
      if (prev.fast === undefined) delete process.env.MOCK_AI_FAST;
      else process.env.MOCK_AI_FAST = prev.fast;
    }
  });
});
