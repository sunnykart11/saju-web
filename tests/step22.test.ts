process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { postprocessSection } from "../src/lib/ai/postprocess.ts";
import { convertDaewoonAgesToYears, dropConsecutiveDuplicateSentences, fixDoubleParens, fixNeoGa, fixSpouseSelfCorrection } from "../src/lib/ai/code-fixes.ts";
import { ageInYear } from "../src/lib/report/timing-plan.ts";
import { buildDaewoonListBlock } from "../src/lib/report/facts.ts";
import { sectionTitle } from "../src/lib/saju/preview.ts";

const BASE: ComputeInput = {
  name: "합성",
  gender: "M",
  calendar: "solar",
  year: 1991,
  month: 3,
  day: 9,
  hour: 21,
  minute: 10,
  concern: "일",
  question: "이직은 언제쯤 하는 게 좋을까?",
  maritalStatus: "unknown",
  asOf: "2027-03-15T12:00:00+09:00",
};
const SAMPLES: ComputeInput[] = [
  BASE,
  { ...BASE, gender: "F", year: 1985, month: 9, day: 30, hour: 14, minute: 0, maritalStatus: "married", concern: "가족", question: "둘째 임신했는데 딸일까 아들일까?", asOf: "2027-06-25T12:00:00+09:00" },
  { ...BASE, year: 1978, month: 12, day: 14, hour: 8, minute: 30, maritalStatus: "married", concern: "돈", question: "돈을 크게 벌 수 있을까?", asOf: "2026-12-02T12:00:00+09:00" },
  { ...BASE, gender: "F", year: 1998, month: 7, day: 22, hour: null, minute: null, maritalStatus: "single", concern: "사랑", question: "지금 남친이랑 헤어져야 할까?", asOf: "2026-12-02T12:00:00+09:00" },
  { ...BASE, year: 1964, month: 4, day: 17, hour: null, minute: null, maritalStatus: "single", concern: "방향", question: null, asOf: "2027-01-05T12:00:00+09:00" },
];

describe("22차 코드가 바로 고치는 것들", () => {
  it("2-1 결제월 블록은 실제 생성 경로(generateSection threeYears)에서도 두 문장으로 남는다", async () => {
    const { generateCore, generateSection } = await import("../src/lib/ai/generate.ts");
    const { getIljuProfile } = await import("../src/lib/saju/ilju.ts");
    const { buildPreview } = await import("../src/lib/saju/preview.ts");
    const { SECTION_JOBS } = await import("../src/lib/ai/sections.ts");
    for (const input of [SAMPLES[0], SAMPLES[1], SAMPLES[4]]) {
      const chart = computeChart(input);
      const ilju = getIljuProfile(chart.ilju);
      const previewText = buildPreview(chart, ilju).previewText;
      const { core } = await generateCore({ chart, ilju, previewText });
      const job = SECTION_JOBS.find((j) => j.jobId === "threeYears")!;
      const r = await generateSection({ chart, core, ilju, previewText, job });
      const asOfYm = chart.asOf.slice(0, 7);
      const [y, m] = asOfYm.split("-").map(Number);
      const head = new RegExp(`\\*\\*${y}년\\s*${m}월\\s*·`);
      const lines = r.markdown.split("\n");
      const i = lines.findIndex((l) => head.test(l));
      assert.ok(i >= 0, `결제월 제목이 있어야 한다(${asOfYm})`);
      let j = i + 1;
      while (!lines[j].trim()) j++;
      assert.match(lines[j], /^요즘 .+\. 남은 날에는 .+\.$/, lines[j]);
    }
  });

  it("2-2 대운 장 본문의 N살 무렵은 연도로 바뀌고, 대운 목록 줄은 그대로다", () => {
    const chart = computeChart(SAMPLES[1]);
    const asOfYear = Number(chart.asOf.slice(0, 4));
    const n = chart.age + 5;
    const md = `- ${n}세부터 · 목록 줄\n\n${n}살 무렵부터 흐름이 바뀌어. ${n}세 즈음에는 정리가 돼.`;
    const out = convertDaewoonAgesToYears(md, chart.age, chart.asOf);
    assert.ok(out.includes(`- ${n}세부터 ·`), "목록 줄은 그대로");
    assert.ok(out.includes(`${asOfYear + 5}년부터 흐름이`), out);
    assert.ok(!/\d+(살|세) (무렵|즈음)/.test(out.split("\n").slice(2).join("\n")), out);
    const pp = postprocessSection(`## 평생 대운 흐름\n\n${n}살 무렵에 큰 변화가 와.`, chart.age, { jobId: "daewoon", asOf: chart.asOf });
    assert.ok(pp.markdown.includes(`${asOfYear + 5}년`), pp.markdown);
    assert.ok(!/살 무렵/.test(pp.markdown));
  });

  it("2-2 대운 목록 나이는 시작 날짜 기준 만 나이이고 연도별 나이(ageInYear)와 한 해 안쪽으로 맞는다", () => {
    for (const input of SAMPLES) {
      const chart = computeChart(input);
      for (const d of chart.daewoon.slice(0, 8)) {
        // 새 규칙: 대운 시작 나이 = 시작 날짜 기준 정확한 만 나이, 연도별 나이 = 연도 − 출생 연도(생일 지난 뒤).
        // 그래서 시작 해의 연도별 나이는 시작 나이와 같거나(생일이 시작일보다 앞) 1 크다.
        const y = Number(d.startDate!.slice(0, 4));
        const diff = ageInYear(chart, y) - d.startAge;
        assert.ok(diff === 0 || diff === 1, `${d.startDate} ${d.startAge} ${ageInYear(chart, y)}`);
      }
      const block = buildDaewoonListBlock(chart);
      for (const d of chart.daewoon.slice(0, 8)) assert.ok(block.includes(`${d.startAge}세부터`));
    }
  });

  it("2-6 다른 장을 가리키거나 시기를 안 짚겠다는 메타 문장은 코드가 문장째 지운다", () => {
    const chart = computeChart(SAMPLES[0]);
    const raw = [
      `## ${sectionTitle("career", 2027)}`,
      "",
      "일터에서는 인정받는 해야. 이 장에서 짚을 수 있는 시기는 2029년이야. 맡은 일이 커져. 사람들이 너를 찾기 시작해. 월급 이야기도 오가게 돼.",
      "",
      "몸은 관리가 필요해. 2027년과 2026년의 흐름은 복기·신년운에서 다루니 여기서는 접어 둘게. 잠을 일정하게 자 봐. 아침 걷기가 도움이 돼. 저녁에는 가볍게 먹어.",
      "",
      "마음은 편안해져. 이 장에서 시기를 따로 짚지 않을게. 주변 사람과 대화가 늘어. 작은 약속이 쌓여. 믿음이 단단해져.",

    ].join("\n");
    const out = postprocessSection(raw, chart.age, { jobId: "career", asOf: chart.asOf }).markdown;
    assert.ok(!/이 장에서|복기·신년운에서|짚지 않을게/.test(out), out);
    assert.ok(out.includes("일터에서는 인정받는 해야.") && out.includes("맡은 일이 커져.") && out.includes("몸은 관리가 필요해.") && out.includes("마음은 편안해져."), out);
  });

  it("4 문장 다듬기: 너가→네가, 이중 괄호, 연달아 같은 문장, 배우자 자기 정정", () => {
    assert.equal(fixNeoGa("너가 먼저 말하면 너가 편해."), "네가 먼저 말하면 네가 편해.");
    assert.equal(fixDoubleParens("壬(물))이 강해"), "壬(물)이 강해");
    assert.equal(fixDoubleParens("유월(酉월)에는"), "유월(酉)에는");
    assert.equal(fixSpouseSelfCorrection("남편, 아니 우리 배우자도 건강해."), "배우자도 건강해.");
    const dup = dropConsecutiveDuplicateSentences("아침에 커튼을 열고 햇빛을 봐. 아침에 커튼을 열고 햇빛을 봐. 물을 마셔.");
    assert.equal(dup.match(/커튼/g)?.length, 1, dup);
  });

  it("3-3 질문이 없으면 질문 장 제목이 바뀐다", () => {
    assert.equal(sectionTitle("answer", 2027, false, true), "아씨가 짚어 주는 2027년의 한 가지");
    assert.match(sectionTitle("answer", 2027, false, false), /아씨에게 물은 한 가지/);
  });
});

describe("22차 지난 달 미래형·권유형(2-5)", () => {
  it("결제일 6/25: 2월·10월·11월 조심 문장은 지난 달(2월)이 들어 있어 코드가 고쳐 쓰고(삭제 없음), 10·11월만 쓴 문장은 남는다", async () => {
    const { stripPastMonthFutureSentences, pastMonthFutureHit } = await import("../src/lib/ai/code-fixes.ts");
    const chart = computeChart(SAMPLES[1]);
    const past = chart.monthly.filter((m) => m.tense === "past").map((m) => m.ym);
    assert.ok(past.includes("2027-02") && past.includes("2027-05"));
    const hit = pastMonthFutureHit("같은 흐름은 2027년 2월에도 다시 오니까 조심해.", new Set(past), 2027);
    assert.equal(hit, "2027-02");
    assert.equal(pastMonthFutureHit("2027년 2월에는 몸이 무거웠을 거야.", new Set(past), 2027), null);
    assert.equal(pastMonthFutureHit("2027년 10월에는 쉬어 가는 게 좋아.", new Set(past), 2027), null);
    const md = ["## 건강운", "", "2027년 2월, 10월, 11월은 조심해야 해. 10월에는 쉬어 가. 잠을 먼저 챙겨.", "", "✅ 아씨의 한마디: 2월과 10월, 11월에는 큰 결정을 미루고 쉬어 가."].join("\n");
    const out = stripPastMonthFutureSentences(md, past, 2027);
    // 삭제하지 않고 코드 대체 문장으로 바꾼다("2027년 2월은 이미 지나간 달이라…")
    assert.ok(!out.includes("조심해야 해") && !out.includes("큰 결정을 미루고"), out);
    assert.ok(out.includes("2027년 2월은 이미 지나간 달이라"), out);
    assert.ok(out.includes("10월에는 쉬어 가.") && out.includes("잠을 먼저 챙겨."), out);
  });
});

describe("22차 장끼리 모순 줄이기(재료 단계)", () => {
  it("1-1 질문과 같은 분야 장에는 달을 배정하지 않는다(질문 장·편지만)", async () => {
    const { buildTimingPlan } = await import("../src/lib/report/timing-plan.ts");
    for (const input of SAMPLES) {
      const chart = computeChart(input);
      const plan = buildTimingPlan(chart);
      if (plan.questionChapter) assert.deepEqual(plan.chapters[plan.questionChapter].months, [], `${input.question}: ${plan.questionChapter}`);
      const qm = new Set(plan.questionMonths);
      for (const ch of ["money", "career", "health", "people"] as const) for (const ym of plan.chapters[ch].months) assert.ok(!qm.has(ym));
    }
  });

  it("1-2 질문 상황은 연애·결혼·편지 재료에도 같은 전제로 들어간다", async () => {
    const { timingBlockForPrompt } = await import("../src/lib/report/materials.ts");
    const preg = computeChart(SAMPLES[1]);
    for (const ch of ["marriage", "futureLetters"] as const) assert.ok(timingBlockForPrompt(preg, [ch]).join("\n").includes("질문 상황(전제)"), ch);
    const partner = computeChart(SAMPLES[3]);
    const love = timingBlockForPrompt(partner, ["love"]).join("\n");
    assert.match(love, /지금 만나는 사람과의 사이/);
  });

  it("1-2 미혼·상대 없음의 결혼 달은 결혼 이야기·가족에게 알리기가 아니라 생활 기준 정리다", async () => {
    const { monthLifeList } = await import("../src/lib/report/life-language.ts");
    const chart = computeChart(SAMPLES[4]);
    const list = monthLifeList(chart).filter((m) => m.chapterConclusion === "marriage");
    for (const m of list) assert.ok(!/결혼 이야기를 꺼내|가족에게 서로를 알리는/.test(m.text), m.text);
  });

  it("1-3 \"내 편\"은 나와 같은 기운에만 쓴다(득세·도움 기운은 받쳐 주는 기운)", async () => {
    const { SYSTEM_PROMPT } = await import("../src/lib/ai/prompts.ts");
    const { analysisOf } = await import("../src/lib/saju/analysis/chart-analysis.ts");
    assert.match(SYSTEM_PROMPT, /"내 편"은 나와 같은 기운\(비겁\) 하나만/);
    for (const input of SAMPLES) {
      const e = analysisOf(computeChart(input)).evidenceIndex["strength"];
      if (e) assert.ok(!/내 편\(나와 같은 기운과 나를 돕는/.test(e.plain), e.plain);
    }
  });

  it("1-4 핵심 성향은 주인 장 재료에만 같은 문장으로 들어가고, 다른 장에는 주제 이름만 간다", async () => {
    const { timingBlockForPrompt } = await import("../src/lib/report/materials.ts");
    const { coreTraitsOf } = await import("../src/lib/report/core-traits.ts");
    const chart = computeChart(SAMPLES[2]);
    const t = coreTraitsOf(chart);
    const { CORE_TRAIT_OWNER } = await import("../src/lib/report/allocation.ts");
    for (const ch of ["myeongsik", "money", "career", "gaewoon"] as const) {
      const block = timingBlockForPrompt(chart, [ch]).join("\n");
      for (const k of ["power", "money", "allies", "expression", "duty"] as const) {
        assert.equal(block.includes(t[k].sentence), CORE_TRAIT_OWNER[k] === ch, `${ch}: ${k} 성향은 주인 장(${CORE_TRAIT_OWNER[k]})에만`);
      }
      assert.ok(block.includes("[다른 장이 다루는 주제"), ch);
    }
  });

  it("1-5 연도 평가는 하나: 근거 줄 꼬리말·연도 흐름·별점이 같은 값을 쓰고 별점이 전부 같지 않다", async () => {
    const { yearSummaryLine, yearStarsOf } = await import("../src/lib/report/year-tone.ts");
    const { yearEvidenceLine } = await import("../src/lib/report/three-years.ts");
    const { yearFlowLine } = await import("../src/lib/report/life-language.ts");
    const stars = new Set<number>();
    for (const input of SAMPLES) {
      const chart = computeChart(input);
      for (const y of [chart.yearRoles.review, chart.yearRoles.main]) {
        const s = yearSummaryLine(chart, y);
        assert.ok(s.length > 0 && yearEvidenceLine(chart, y).includes(s));
        assert.ok(yearFlowLine(chart, y, false).includes(s));
        stars.add(yearStarsOf(chart, y));
      }
    }
    assert.ok(stars.size >= 2, [...stars].join(","));
  });

  it("1-5 분야 장이 그해 전체 톤 표현을 쓰면 코드가 문장째 지운다", () => {
    const chart = computeChart(SAMPLES[0]);
    const md = `## ${sectionTitle("career", 2027)}\n\n일터에서 인정받는 흐름이야. 2028년은 조심하며 다지는 해야. 맡은 일이 커져. 사람들이 너를 찾아. 월급 이야기도 오가.`;
    const out = postprocessSection(md, chart.age, { jobId: "career", asOf: chart.asOf }).markdown;
    assert.ok(!/조심하며 다지는 해/.test(out), out);
  });

  it("2-4 사주명식풀이 근거 줄은 코드가 만든다(해·달·날·시 순서)", async () => {
    const { replaceMyeongsikEvidence, myeongsikEvidenceLine } = await import("../src/lib/report/evidence-lines.ts");
    const chart = computeChart(SAMPLES[0]);
    const p = chart.pillars;
    const out = replaceMyeongsikEvidence("## 사주명식풀이\n\n본문이야.\n\n📜 근거: 辛卯 辛未 엉터리 순서\n✅ 아씨의 한마디: 잘 지내.", chart);
    assert.ok(out.includes(myeongsikEvidenceLine(chart)));
    assert.ok(out.includes(`${p.year.stem}${p.year.branch} · ${p.month.stem}${p.month.branch} · ${p.day.stem}${p.day.branch}`));
    assert.ok(!/엉터리/.test(out));
  });

  it("2-3 대운 목록 밖 연도는 치명(감사)", async () => {
    const { checkDepth } = await import("../src/lib/report/audit-depth.ts");
    const chart = computeChart(SAMPLES[0]);
    const last = chart.daewoon[7];
    const lastYear = Number(last.startDate!.slice(0, 4));
    const bad = checkDepth(chart, { daewoon: `## 평생 대운 흐름

${lastYear + 8}년에 시작하는 구간은 흐름이 바뀌어.` }, { partial: true });
    assert.ok(bad.some((f) => f.code === "대운 목록 밖 연도"), JSON.stringify(bad.map((f) => f.code)));
    const ok = checkDepth(chart, { daewoon: `## 평생 대운 흐름

${lastYear}년에 시작하는 구간은 마무리의 시기야.` }, { partial: true });
    assert.ok(!ok.some((f) => f.code === "대운 목록 밖 연도"));
  });
});

describe("22차 추가: 공통 사실표 어김 검사·제목·나이 문구", () => {
  it("공통 사실표와 반대로 말하면 치명, 합쳐 쓰면 통과", async () => {
    const { checkDepth } = await import("../src/lib/report/audit-depth.ts");
    const { coreTraitsOf } = await import("../src/lib/report/core-traits.ts");
    const chart = computeChart(SAMPLES[2]); // 돈 기운 약함
    assert.equal(coreTraitsOf(chart).money.level, "약함");
    const bad = checkDepth(chart, { money: "## 재물운\n\n돈 감각이 뛰어나서 벌이가 커." }, { partial: true });
    assert.ok(bad.some((f) => f.code === "공통 사실표 어김"), JSON.stringify(bad.map((f) => f.code)));
    const ok = checkDepth(chart, { money: "## 재물운\n\n일터에서는 돈 계산이 빠르게 드러나지만 바탕의 돈 기운은 얇아." }, { partial: true });
    assert.ok(!ok.some((f) => f.code === "공통 사실표 어김"));
  });
  it("질문 없음 제목은 연도를 쓰고 '올해'를 쓰지 않는다", () => {
    const t = sectionTitle("answer", 2027, false, true);
    assert.ok(t.includes("2027년") && !t.includes("올해"));
  });
});

describe("22차 추가: 표식 누출·제목·목록·후처리 깨짐", () => {
  it("1-5 고객 화면 데이터(assembleTocSections)와 메일 HTML에 <<< 표식이 없다", async () => {
    const fs = await import("node:fs");
    const g = JSON.parse(fs.readFileSync("tests/fixtures/report-golden.json", "utf8"));
    const { assembleTocSections } = await import("../src/lib/ai/section-split.ts");
    const { buildReportHtmlAttachment } = await import("../src/lib/mail/template.ts");
    const stored: Record<string, string> = {};
    for (const [k, v] of Object.entries(g.jobs as Record<string, { markdown: string }>)) stored[k] = v.markdown;
    const chart = g.chart;
    const sections = assembleTocSections(stored, chart.yearRoles.main, chart.maritalStatus === "married");
    for (const [id, md] of Object.entries(sections)) assert.ok(!md.includes("<<<"), `${id}: 화면 데이터에 표식`);
    const html = buildReportHtmlAttachment({ name: "합성", chart, core: g.core, sections });
    assert.ok(!html.includes("<<<") && !html.includes("&lt;&lt;&lt;"), "메일 HTML에 표식");
    // 표식이 섞인 입력에서도 제거된다
    const dirty = { ...stored, answer_futureLetters: `<<<SAJU:answer>>>\n${stored.answer_futureLetters ?? ""}` };
    const s2 = assembleTocSections(dirty, chart.yearRoles.main, chart.maritalStatus === "married");
    for (const md of Object.values(s2)) assert.ok(!md.includes("<<<"));
  });

  it("1-1 나이→연도 치환은 문장 틀째 바꾼다(네가 YYYY년, 가 남지 않는다)", () => {
    const chart = computeChart(SAMPLES[0]);
    const n = chart.age + 3;
    const md = `## 평생 대운 흐름\n\n네가 ${n}살 무렵, 삶의 판이 한 번 크게 바뀌었을 거야. 네가 ${n}세 무렵에는 일이 바뀌었어.`;
    const out = postprocessSection(md, chart.age, { jobId: "daewoon", asOf: chart.asOf }).markdown;
    assert.ok(!/네가\s*20\d{2}년\s*,/.test(out), out);
    assert.ok(/20\d{2}년 무렵,/.test(out), out);
  });

  it("1-2 제목이 빠진 AI 출력에도 코드가 제목을 넣고, 대운 목록 줄은 후처리로 지워지지 않는다", async () => {
    const { ensureSectionHeadings } = await import("../src/lib/ai/code-fixes.ts");
    const out = ensureSectionHeadings("**대운 한눈에** (x)\n- 5세부터 · a", ["daewoon"], () => "평생 대운 흐름");
    assert.ok(out.startsWith("## 평생 대운 흐름"));
    const multi = ensureSectionHeadings("<<<SAJU:people>>>\n본문\n<<<SAJU:gaewoon>>>\n## 개운법\n본문", ["people", "gaewoon"], (id) => `T-${id}`);
    assert.ok(multi.includes("## T-people") && multi.includes("## T-gaewoon") && !multi.includes("## 개운법"));
    // 결제일 이전 달 후처리가 "2026년 8월 8일" 날짜가 든 대운 목록 줄을 지우지 않는다
    const chart = computeChart(SAMPLES[2]);
    const past = chart.monthly.filter((m) => m.tense === "past").map((m) => m.ym);
    const { stripPastMonthFutureSentences } = await import("../src/lib/ai/code-fixes.ts");
    const list = `- 47세부터 · ${chart.yearRoles.review}년 8월 8일 · 己巳(기사) · 흙·불 기운 · 순풍 구간 ◀ 지금`;
    assert.equal(stripPastMonthFutureSentences(list, past.length ? past : [`${chart.yearRoles.review}-08`], chart.yearRoles.review), list);
  });

  it("1-3 이름 뒤 '씨'가 남아 '너 씨한테'가 되지 않는다", async () => {
    const { normalizeNameUsage } = await import("../src/lib/report/name-usage.ts");
    const out = normalizeNameUsage('회사에서 "나래 씨한테 맡기면 안심"이라 해.', "나래", 2);
    assert.ok(!/너\s*씨/.test(out), out);
  });

  it("5 10년 단위 나이 표현은 코드가 연도로 바꾼다", async () => {
    const { convertDecadeAgesToYears } = await import("../src/lib/ai/code-fixes.ts");
    const chart = computeChart(SAMPLES[0]);
    const out = convertDecadeAgesToYears("20대 내내 달렸고 서른 후반까지 이어졌어.", chart.age, chart.asOf);
    assert.ok(!/20대|서른/.test(out) && /그 구간 내내/.test(out) && /\d{4}년까지/.test(out), out);
  });
});

describe("22차 추가: 인접 유사 문장", () => {
  it("1-7 바로 이어진 거의 같은 문장은 뒤쪽을 지운다", async () => {
    const { dropAdjacentSimilarSentences } = await import("../src/lib/ai/code-fixes.ts");
    const out = dropAdjacentSimilarSentences("밤늦은 카페인은 줄이고, 잠자리는 너무 덥지 않게 맞춰. 밤에는 카페인을 피하고 잠자리를 시원하게 맞춰서 푹 자 봐. 아침에는 물을 한 잔 마셔.");
    assert.ok(!/밤에는 카페인/.test(out) && out.includes("아침에는 물을"), out);
  });
});

describe("22차 추가: 개수·연도 요약·지금 달 표기", () => {
  it("2 개수 주장은 코드가 센 값으로 바로잡고(고칠 수 있는 것), 틀리면 감사가 잡는다", async () => {
    const { fixCountClaims, fixNowMonth } = await import("../src/lib/ai/code-fixes.ts");
    const { countFactsOf } = await import("../src/lib/report/core-traits.ts");
    const chart = computeChart(SAMPLES[3]); // 시간 모름 → 하늘 글자 3개
    const f = countFactsOf(chart);
    assert.equal(f.stemCount, 3);
    const out = fixCountClaims("하늘 글자 네 개 중 세 개가 흙과 쇠 쪽으로 몰려 있어.", f);
    assert.ok(out.startsWith("하늘 글자 세 개"), out);
    const d = fixCountClaims("네 인생은 열 개의 큰 구간으로 나뉘어.", f, "daewoon");
    assert.ok(d.includes("여덟 개의 큰 구간"), d);
    assert.equal(fixNowMonth("지금 1월은 조심할 달이야.", "2027-01-05T12:00:00+09:00"), "2027년 1월은 조심할 달이야.");
    const { checkDepth } = await import("../src/lib/report/audit-depth.ts");
    const bad = checkDepth(chart, { daewoon: "## 평생 대운 흐름\n\n네 인생은 열 개 구간으로 나뉘어." }, { partial: true });
    assert.ok(bad.some((x) => x.code === "개수 사실 불일치"), JSON.stringify(bad.map((x) => x.code)));
  });
  it("3 연도 요약은 분야별 방향 한 문장이고 별점·라벨이 같은 값에서 나온다", async () => {
    const { yearSummaryLine, yearThemeKeyword, yearDirectionsOf } = await import("../src/lib/report/year-tone.ts");
    for (const input of SAMPLES) {
      const chart = computeChart(input);
      for (const y of [chart.yearRoles.review, chart.yearRoles.main]) {
        const d = yearDirectionsOf(chart, y)!;
        const s = yearSummaryLine(chart, y);
        if (d.up.length && d.down.length) assert.match(s, /쪽은 열리고, .+ 쪽은 조심하는 해$/);
        assert.ok(yearThemeKeyword(chart, y).length > 0);
      }
    }
  });
});

describe("22차 추가: 질문 없음 소제목", () => {
  it("1-4 질문이 없으면 소제목 '질문에 대한 답'이 '올해 짚어 줄 한 가지'로 바뀐다", () => {
    const chart = computeChart(SAMPLES[4]);
    const md = `<<<SAJU:answer>>>\n## 아씨에게 물은 한 가지\n\n### 질문에 대한 답\n\n본문이야.`;
    const out = postprocessSection(md, chart.age, { jobId: "answer_futureLetters", asOf: chart.asOf, allowedSectionIds: ["answer", "futureLetters"] }).markdown;
    assert.ok(out.includes("### 올해 짚어 줄 한 가지") && !out.includes("### 질문에 대한 답"), out);
  });
});
