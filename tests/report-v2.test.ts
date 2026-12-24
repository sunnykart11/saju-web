/**
 * 새 생성 구조(report-v2): 명식 데이터 표 → 프롬프트 → AI 1회(JSON) → 화면 양식.
 * 실제 AI는 부르지 않는다(MOCK_AI=1 또는 가짜 스트림).
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Client } from "@upstash/qstash";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { buildDataTable, marriageAgeWindow } from "../src/lib/report-v2/data-table.ts";
import { buildSharedContext, partInstruction, SKELETON_INSTRUCTION, SYSTEM_PROMPT } from "../src/lib/report-v2/prompt.ts";
import { buildPartSchema, buildSkeletonSchema, validatePart } from "../src/lib/report-v2/schema.ts";
import { chapterSpecs } from "../src/lib/report-v2/outline.ts";
import { coreOf, renderSections } from "../src/lib/report-v2/render.ts";
import { isMockAi, mockPart, mockReportContent, mockSkeleton } from "../src/lib/report-v2/mock.ts";
import { generateReport, GenerationFailedError, type StreamFn } from "../src/lib/report-v2/generate.ts";
import { parseBirthInput } from "../src/lib/birth-input.ts";
import { findRelations } from "../src/lib/saju/analysis/relations.ts";
import { tenGodOf } from "../src/lib/saju/analysis/tables.ts";
import { gongmangOf, naeumOf, twelveStageOf } from "../src/lib/saju/analysis/extras.ts";
import { parseSection } from "../src/lib/delivery/parse-section.ts";
import { introPrefixOf } from "../src/lib/saju/first-words-bank.ts";
import { SECTION_ORDER, sectionOrderOf } from "../src/lib/report-v2/outline.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { createViewToken, getOrder, getReport, initReport, saveJob, saveOrder, setRedisForTest, type OrderRecord } from "../src/lib/store.ts";
import { handleGenerate, handleSend } from "../src/lib/jobs/handlers.ts";
import { composeOrderMail } from "../src/lib/mail/send.ts";
import { GET } from "../src/app/api/report/[orderId]/route.ts";
import { GET as GET_CAL } from "../src/app/api/report/[orderId]/calendar/route.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const base: ComputeInput = { name: "가명", gender: "M", calendar: "solar", year: 1962, month: 8, day: 3, hour: 10, minute: 20, concern: "방향", question: null, maritalStatus: "married", asOf: "2027-02-10T12:00:00+09:00" };
const widow: ComputeInput = { ...base, gender: "F", year: 1960, month: 11, day: 26, hour: 6, minute: 15, concern: "사랑", maritalStatus: "widowed", asOf: "2027-04-12T12:00:00+09:00" };
const asked: ComputeInput = { ...base, year: 1991, month: 3, day: 9, hour: 21, minute: 10, maritalStatus: "single", loveStatus: "some", jobStatus: "seeking", question: "이직은 언제쯤 하는 게 좋을까?", concern: "일" };

describe("명식 데이터 표", () => {
  const chart = computeChart(base);
  const t = buildDataTable(chart, new Date("2027-02-10T03:00:00Z"));
  it("요청한 항목이 모두 들어 있다", () => {
    for (const k of ["[기본 정보]", "[사주팔자]", "지장간(십신)", "천간 십신", "지지 십신", "십이운성", "납음", "12신살(연지 기준)", "[월령]", "[오행 분포]", "[강약과 용신]", "[원국 안의 관계]", "[신살]", "[공망]", "[대운]", "[세운]", "월운 12개", "[개운]"]) assert.ok(t.includes(k), k);
    for (const k of ["결제일: 2027년 2월 10일", "오늘 날짜(작성일): 2027년 2월 10일", "성별: 남성", `지금 나이: 만 ${chart.age}세`, "혼인 상태: 기혼", "자녀: 말하지 않을래", "고민 분야: 방향", "질문: 없음"]) assert.ok(t.includes(k), k);
  });
  it("세운은 복기 해부터 6년, 월운은 복기 해·신년 각 12개, 대운은 전부", () => {
    for (let y = chart.yearRoles.review; y < chart.yearRoles.review + 6; y++) assert.ok(t.includes(`- ${y}년`), String(y));
    assert.equal((t.match(/^- \d{4}년 \d{1,2}월 · /gm) ?? []).length, 24, "복기 해와 신년 월운 각 12개");
    assert.ok(t.includes(`[복기 ${chart.yearRoles.review}년 월운 12개]`) && t.includes(`[신년 ${chart.yearRoles.main}년 월운 12개]`));
    assert.match(t, new RegExp(`^- ${chart.yearRoles.review}년 2월 · .* 지난 달\\(돌아보는 말로만\\)`, "m"));
    assert.equal((t.match(/^- \d+번 /gm) ?? []).length, chart.daewoon.length);
  });
  it("신년 열두 달은 결제일과 무관하게 현재시제로 표시된다(지난 달 표시는 복기 해에만)", () => {
    const main = t.split(`[신년 ${chart.yearRoles.main}년 월운 12개]`)[1].split("\n\n")[0];
    assert.equal((main.match(/ · 현재시제 · /g) ?? []).length, 12);
    assert.doesNotMatch(main, /지난 달|결제일이 든 달/);
  });
  it("시주·일주·월주·연주 순", () => {
    assert.match(t, /\| 항목 \| 시주 \| 일주 \| 월주 \| 연주 \|/);
  });
  it("대운·세운·월운 십신은 글자마다, 관계는 글자쌍(일간·일지 표시)으로 적는다", () => {
    assert.match(t, /^- 1번 \S+ · 천간 \S=\S+, 지지 \S=\S+ · /m);
    assert.match(t, /^- \d{4}년.* · 천간 \S=\S+, 지지 \S=\S+ · /m);
    assert.doesNotMatch(t, / · [가-힣]{2}\/[가-힣]{2} · /, "예전 '편인/정인' 표기가 없다");
    assert.match(t, /\p{Script=Han}{2,3} [가-힣()]+(?:\([가-힣]+ 기운\))?(?:\((?:일간|일지|일간·일지)\))? \[/u);
  });
  it("연애·직업 상태가 [기본 정보]에 들어간다(연애 상태는 미혼·이혼·사별만)", () => {
    const a = buildDataTable(computeChart(asked));
    assert.match(a, /연애 상태: 썸 타는 중/);
    assert.match(a, /직업 상태: 구직·이직 준비/);
    assert.doesNotMatch(t, /연애 상태:/, "기혼은 연애 상태 줄이 없다");
    assert.match(t, /직업 상태: 말하지 않을래/);
  });
  it("[기본 정보]에 성별 기준 육친 한 줄(여성 배우자=관성·자녀=식상, 남성 배우자=재성·자녀=관성)", () => {
    assert.match(t, /^- 육친\(성별 기준\): 배우자=재성, 자녀=관성$/m);
    assert.match(buildDataTable(computeChart(widow)), /^- 육친\(성별 기준\): 배우자=관성, 자녀=식상$/m);
  });
});

describe("문체: 결론부터 단정하게", () => {
  it("SYSTEM_PROMPT 7줄, 단언·할 일·흐리지 않기 줄이 있다", () => {
    const lines = SYSTEM_PROMPT.split("\n");
    assert.equal(lines.length, 7);
    assert.match(lines[0], /결론부터 단정하게 말해 주는 사람/);
    assert.match(lines[1], /'~한 사람이야'로 단언/);
    assert.match(lines[1], /흐리지 않는다/);
    assert.match(lines[6], /표·뼈대·스키마 같은 작업 자료 이름은 본문에 쓰지 않는다\.$/);
    for (const c of [asked, base, { ...asked, question: null }]) for (const s of chapterSpecs(computeChart(c))) assert.doesNotMatch(s.guide, /뼈대의|은 뼈대\)/, s.key);
  });
  it("guide: 답변 결론 먼저, 겉과 속 순서, 달 결론 한마디, 바로 할 행동, 연애 습관(미혼만), 개운 숫자는 생활 루틴", () => {
    const g = (c: ComputeInput) => Object.fromEntries(chapterSpecs(computeChart(c)).map((s) => [s.key, s.guide]));
    const single = g(asked);
    const married = g(base);
    assert.match(single.answer, /^첫머리\(answerOpening\) 한 문장에서 질문 상황을 짚으며 결론\(무엇을 하면 되는지\)을 말하고, 본문 첫 문장에서 그때\(해·달\)를 말한다\./);
    const noQ = g({ ...asked, question: null });
    assert.match(noQ.answer, /^첫머리\(answerOpening\) 한 문장에서 고민 분야를 짚으며 결론\(무엇을 하면 되는지\)을 말하고, 본문 첫 문장에서 그때\(해·달\)를 말한다\./);
    assert.doesNotMatch(noQ.answer, /첫 두 문장|둘째 문장/);
    assert.match((buildPartSchema(computeChart(asked), "A") as { properties: Record<string, { description: string }> }).properties.answerOpening.description, /^답변 장 첫머리 1문장: .*결론\(무엇을 하면 되는지\)까지 한 문장에 말한다\. 그때\(해·달\)는 본문 첫 문장에서 말한다\.$/);
    assert.doesNotMatch(noQ.answer, /1~2문장/);
    assert.match(single.myeongsik, /남들이 보는 모습 → 실제 속마음 → 그 차이 때문에 생기는 오해 장면/);
    // 타고난 신살: 자리·글자를 밝히고 일상 장면으로, 예시는 그대로 쓰지 않고, 없으면 들어오는 시기
    const myeongsik = chapterSpecs(computeChart(asked)).find((s) => s.key === "myeongsik")!;
    assert.ok(myeongsik.headings.includes("타고난 신살"));
    assert.match(single.myeongsik, /어느 자리의 어떤 글자가 무슨 신살인지 밝히고\(예: 일지의 卯가 도화\)/);
    assert.match(single.myeongsik, /예시 장면은 그대로 쓰지 않고/);
    assert.match(single.myeongsik, /도화·역마·화개가 \[신살\] 목록에 하나도 없으면/);
    assert.match(single.myeongsik, /시기를 연도로 말한다\(예: 2027년 6월\. 올해·내년이라고 쓰지 않는다\)\. 본문에 목록·표라는 말은 쓰지 않는다\./);
    assert.match(single.threeYears, /명식 근거가 뚜렷한 달 2~3개/);
    assert.match(single.threeYears, /신년 monthBodies는 결제일과 무관하게 12개 모두 현재시제/);
    assert.doesNotMatch(single.threeYears, /이었어/);
    assert.match(single.money, /바로 따라 할 수 있는 행동/);
    assert.match(single.career, /바로 따라 할 수 있는 행동/);
    assert.match(single.love, /네가 관계를 망치는 습관 하나를 직설적으로/);
    assert.equal(married.love, undefined);
    assert.match(single.gaewoon, /알람 시각·걷는 횟수/);
  });
});

describe("미성년자: 결혼 시기 나이 구간·성별 문구", () => {
  const teen = computeChart({ ...base, year: 2009, month: 8, day: 2, hour: 9, minute: 0, maritalStatus: "single", asOf: "2026-12-09T12:00:00+09:00" });
  it("결혼·인연 시기를 볼 나이는 엔진이 정한다(기혼 없음, 이혼·사별 지금~+15, 그 밖 max(지금,25)~max(시작+10,40))", () => {
    assert.deepEqual(marriageAgeWindow({ age: 17, maritalStatus: "single" }), { from: 25, to: 40 });
    assert.deepEqual(marriageAgeWindow({ age: 33, maritalStatus: "unknown" }), { from: 33, to: 43 });
    assert.deepEqual(marriageAgeWindow({ age: 52, maritalStatus: "divorced" }), { from: 52, to: 67 });
    assert.equal(marriageAgeWindow({ age: 40, maritalStatus: "married" }), null);
  });
  it("미성년자 표: 만 25~40세 줄과, 그 구간에 걸친 대운에만 표시(60대 대운은 표시 없음)", () => {
    const t = buildDataTable(teen, new Date("2026-12-09T12:00:00+09:00"));
    assert.match(t, /- 결혼·인연 시기를 볼 나이: 만 25~40세/);
    const marked = t.split("\n").filter((l) => /^- \d+번 /.test(l) && l.includes("결혼·인연 시기 구간"));
    assert.ok(marked.length >= 2 && marked.length <= 3, String(marked.length));
    for (const l of marked) {
      const [, a, b] = /만 (\d+)~(\d+)세/.exec(l)!.map(Number);
      assert.ok(a <= 40 && b >= 25, l.slice(0, 60));
    }
    assert.ok(!t.split("\n").some((l) => /만 6\d~/.test(l) && l.includes("결혼·인연 시기 구간")));
  });
  it("결혼 장 안내: 구간 안 대운에서만, 세운 표에 없는 해는 나이 구간으로", () => {
    const g = chapterSpecs(teen).find((c) => c.key === "marriage")!.guide;
    assert.match(g, /'결혼·인연 시기를 볼 나이' 구간에 걸친 대운 안에서만/);
    assert.match(g, /세운 표에 없는 해는 연도를 쓰지 말고/);
  });
  it("연애·부부 장 안내는 성별을 화제로 꺼내지 않는다(성별 단정 금지 지시가 본문에 새던 문제)", () => {
    const love = chapterSpecs(teen).find((c) => c.key === "love")!.guide;
    assert.match(love, /상대의 성별은 말하지 않는다/);
    assert.doesNotMatch(love, /단정하지 않는다\(그 사람·상대\)/);
    const wed = chapterSpecs({ ...teen, maritalStatus: "married" }).find((c) => c.key === "marriage")!.guide;
    assert.match(wed, /배우자는 '배우자'로 부르고 성별은 말하지 않는다/);
  });
});

describe("엔진 표기 근거(단위)", () => {
  it("戊 일간: 丙=편인, 丁=정인 / 卯午=파", () => {
    assert.equal(tenGodOf("戊", "丙"), "편인");
    assert.equal(tenGodOf("戊", "丁"), "정인");
    const items = [{ slot: "a", src: "month" as const, char: "卯", type: "branch" as const }, { slot: "b", src: "day" as const, char: "午", type: "branch" as const }];
    assert.ok(findRelations(items).some((r) => r.kind === "파"));
  });
  it("1994-11-03 16:30 여성: 납음·십이운성·공망", () => {
    const c = computeChart({ name: "가명", gender: "F", calendar: "solar", year: 1994, month: 11, day: 3, hour: 16, minute: 30, concern: "돈", question: null, maritalStatus: "single", asOf: "2026-12-07T12:00:00+09:00" });
    const p = [c.pillars.year, c.pillars.month, c.pillars.day, c.pillars.hour!];
    assert.deepEqual(p.map((x) => naeumOf(x.stem, x.branch).ko), ["산두화", "산두화", "장류수", "석류목"]);
    assert.deepEqual(p.map((x) => twelveStageOf(c.pillars.day.stem, x.branch)), ["쇠", "쇠", "태", "사"]);
    assert.equal(gongmangOf(c.pillars.day.stem, c.pillars.day.branch).join(""), "午未");
    assert.equal(gongmangOf(c.pillars.year.stem, c.pillars.year.branch).join(""), "申酉");
  });
});

describe("입력: 연애·직업 상태", () => {
  const raw = { name: "가명", gender: "F", calendar: "solar", year: 1990, month: 1, day: 1, hour: null, concern: "사랑", loveStatus: "dating", jobStatus: "freelance" };
  it("연애 상태는 미혼·이혼·사별에서만 받는다", () => {
    assert.equal(parseBirthInput({ ...raw, maritalStatus: "single" }, () => "2026-12-07T00:00:00Z")?.loveStatus, "dating");
    assert.equal(parseBirthInput({ ...raw, maritalStatus: "married" }, () => "2026-12-07T00:00:00Z")?.loveStatus, undefined);
    assert.equal(parseBirthInput({ ...raw, maritalStatus: "unknown" }, () => "2026-12-07T00:00:00Z")?.loveStatus, undefined);
  });
  it("직업 상태는 모두 받고, 모르는 값은 말하지 않을래", () => {
    assert.equal(parseBirthInput({ ...raw, maritalStatus: "married" }, () => "2026-12-07T00:00:00Z")?.jobStatus, "freelance");
    assert.equal(parseBirthInput({ ...raw, maritalStatus: "married", jobStatus: "x" }, () => "2026-12-07T00:00:00Z")?.jobStatus, "unknown");
  });
});

describe("프롬프트·스키마", () => {
  it("SYSTEM_PROMPT는 7줄 이하, 공통 앞부분에 명식표와 첫마디(은행 본문 + 다리)를 그대로 넘긴다", () => {
    const chart = computeChart(base);
    assert.ok(SYSTEM_PROMPT.split("\n").length <= 7);
    const shared = buildSharedContext(chart);
    assert.ok(shared.includes("[명식 데이터 표]") && shared.includes(introPrefixOf(chart)));
  });
  it("본문 지시: 맡는 장·다른 부분이 맡는 장·뼈대를 따르라는 줄만", () => {
    const chart = computeChart(base);
    const t = partInstruction(chart, "B", "{}");
    assert.match(t, /이 부분이 쓰는 장: 복기·신년운, 재물운, 직업·성취운/);
    assert.match(t, /다른 부분이 맡는 장: .*사주명식풀이.*편지/);
    assert.match(t, /뼈대의 성향·장별 메시지·달 평가·답 해·달·질문 결론\(verdict\)을 그대로 따른다/);
    assert.ok(SKELETON_INSTRUCTION.includes("고민 달 목록의 달은 분야별 달과 답변 장에서 다룬다"));
    assert.match(t, /다른 부분이 맡는 장: .*\. 개운 색·방향·숫자·계절은 개운법 장만 쓴다\./);
  });
  it("본문 스키마는 장마다 소제목 순서(화면 구조)를 설명으로 알려 준다(혼인 상태별)", () => {
    for (const c of [base, widow, asked]) {
      const chart = computeChart(c);
      for (const spec of chapterSpecs(chart)) {
        const s = buildPartSchema(chart, spec.part) as { properties: Record<string, { description: string }> };
        for (const h of spec.headings) assert.ok(s.properties[spec.key].description.includes(`'${h}'`), `${spec.key} ${h}`);
      }
    }
    const w = chapterSpecs(computeChart(widow));
    assert.ok(w.find((x) => x.key === "love")!.headings.includes("마음 기댈 곳이 생기는 시기"));
    assert.ok(w.find((x) => x.key === "marriage")!.headings.includes("자녀·아랫세대와의 인연"));
    assert.equal(chapterSpecs(computeChart(asked)).find((x) => x.key === "answer")!.headings[0], "질문에 대한 답");
  });
  it("모든 객체가 additionalProperties:false (구조화 출력 조건)", () => {
    const walk = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      const o = n as Record<string, unknown>;
      if (o.type === "object") assert.equal(o.additionalProperties, false);
      for (const v of Object.values(o)) walk(v);
    };
    const chart = computeChart(base);
    walk(buildSkeletonSchema(chart));
    for (const p of ["A", "B", "C"] as const) walk(buildPartSchema(chart, p));
  });
});

describe("화면 양식에 끼워 넣기", () => {
  for (const c of [base, widow, asked]) {
    it(`장이 화면 블록으로 읽힌다 (${c.maritalStatus})`, () => {
      const chart = computeChart(c);
      for (const p of ["A", "B", "C"] as const) assert.deepEqual(validatePart(chart, p, mockPart(chart, p)), []);
      const content = mockReportContent(chart);
      const s = renderSections(chart, content);
      assert.deepEqual(Object.keys(s), sectionOrderOf(chart));
      assert.deepEqual(SECTION_ORDER.slice(0, 3), ["intro", "answer", "myeongsik"]);
      assert.ok(s.intro.trim().endsWith("말이야…"), "첫마디는 다리 문장으로 끝난다(AI 이어쓰기 없음)");
      const ty = parseSection(s.threeYears).parts[0].blocks;
      assert.equal(ty.find((b) => b.type === "months")?.type === "months" && (ty.find((b) => b.type === "months") as { items: unknown[] }).items.length, 12);
      assert.ok(ty.some((b) => b.type === "yearRows"));
      const dw = parseSection(s.daewoon).parts[0].blocks.find((b) => b.type === "daewoon") as { rows: { now: boolean }[] };
      assert.equal(dw.rows.length, chart.daewoon.length);
      assert.equal(dw.rows.filter((r) => r.now).length, chart.currentDaewoonIndex >= 0 ? 1 : 0);
      assert.ok(s.intro.includes(introPrefixOf(chart).split(" 근데 진짜")[0]), "첫마디 앞부분이 그대로 붙는다");
      if (c.question) assert.ok(s.answer.includes(`「${c.question}」`));
      const core = coreOf(chart, content);
      assert.equal(core.months.length, 12);
      assert.ok(core.months.every((m) => m.ym.startsWith(`${chart.yearRoles.main}-`)));
    });
  }
});

describe("뼈대 1회 + 본문 3개 동시 호출", () => {
  const chart = computeChart(base);
  const res = (text: string, stopReason = "end_turn") => ({ text, model: "claude-sonnet-5-5", stopReason, usage: { inputTokens: 900, outputTokens: 5000, cacheCreationInputTokens: 0, cacheReadInputTokens: 9000 }, durationMs: 7 });
  const which = (user: string) => (user === SKELETON_INSTRUCTION ? "skeleton" : /이 부분이 쓰는 장: [^\n]*사주명식풀이/.test(user) ? "A" : /이 부분이 쓰는 장: 복기/.test(user) ? "B" : "C");
  const good = (name: string) => JSON.stringify(name === "skeleton" ? mockSkeleton(chart) : mockPart(chart, name as "A" | "B" | "C"));
  beforeEach(() => delete process.env.MOCK_AI);
  it("정상이면 호출 4개(뼈대 → A·B·C), 모두 같은 공통 앞부분을 넘기고 원장에 소요 시간을 남긴다", async () => {
    const seen: { name: string; prefix?: string }[] = [];
    const stream: StreamFn = async (a) => {
      const name = which(a.user);
      seen.push({ name, prefix: a.context });
      return res(good(name));
    };
    const steps: number[] = [];
    const out = await generateReport(chart, { stream, onProgress: (d) => void steps.push(d) });
    assert.equal(seen[0].name, "skeleton");
    assert.deepEqual(seen.map((x) => x.name).sort(), ["A", "B", "C", "skeleton"]);
    assert.ok(seen.every((x) => x.prefix && x.prefix === seen[0].prefix));
    assert.deepEqual(out.calls.map((c) => c.phase).sort(), ["A", "B", "C", "skeleton"]);
    assert.ok(out.calls.every((c) => c.durationMs === 7));
    assert.deepEqual(steps, [1, 2, 3, 4]);
    assert.equal(out.content.months.length, 12);
    assert.equal(out.content.months[0].body, `[MOCK] ${chart.yearRoles.main}년 1월 풀이야.`);
  });
  it("실패한 부분(B)만 1번 다시 부른다", async () => {
    let bFails = 1;
    const stream: StreamFn = async (a) => {
      const name = which(a.user);
      if (name === "B" && bFails-- > 0) return res('{"threeYears": 끊김');
      return res(good(name));
    };
    const out = await generateReport(chart, { stream });
    assert.deepEqual(out.calls.map((c) => c.phase).sort(), ["A", "B", "B-retry", "C", "skeleton"]);
  });
  it("다시 불러도 실패하면 생성 실패(환불 대상), 다른 부분 호출까지 원장에 남긴다", async () => {
    const stream: StreamFn = async (a) => (which(a.user) === "C" ? res("not json") : res(good(which(a.user))));
    await assert.rejects(generateReport(chart, { stream }), (e: unknown) => e instanceof GenerationFailedError && e.usageCalls.length === 5);
  });
  it("열두 달이 다 오지 않으면 뼈대 형식 실패", async () => {
    const sk = mockSkeleton(chart);
    sk.months = sk.months.slice(0, 11);
    const stream: StreamFn = async (a) => (which(a.user) === "skeleton" ? res(JSON.stringify(sk)) : res(good(which(a.user))));
    await assert.rejects(generateReport(chart, { stream }), (e: unknown) => e instanceof GenerationFailedError && /months\(12\)/.test((e as Error).message));
  });
  it("소제목 수가 다르면 받은 소제목을 그대로 쓰고, 같으면 코드 소제목을 쓴다", () => {
    const c = mockReportContent(chart);
    c.money.sections = [{ heading: "AI가 붙인 제목", paragraphs: ["문단"] }];
    assert.match(renderSections(chart, c).money, /### AI가 붙인 제목/);
    const d = mockReportContent(chart);
    d.money.sections = d.money.sections.map((x) => ({ ...x, heading: "다른 이름" }));
    assert.doesNotMatch(renderSections(chart, d).money, /다른 이름/);
  });
});

describe("MOCK 전체 흐름: 결제 → 작성 중(첫마디 즉시) → 리포트 → 메일", () => {
  let mem: MemoryRedis;
  const published: string[] = [];
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    process.env.MOCK_AI = "1";
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    published.length = 0;
    setQstashForTest({ publishJSON: async (o: { url: string }) => (published.push(o.url), { messageId: "m" }) } as unknown as Client);
  });
  afterEach(() => {
    setRedisForTest(null);
    setQstashForTest(null);
    delete process.env.MOCK_AI;
    delete process.env.MANUAL_APPROVAL;
  });

  async function seed(orderId: string, input: ComputeInput, email = "dev@localhost") {
    const order: OrderRecord = { orderId, productId: "lifetime", amount: 34900, email, status: "paid", viewToken: createViewToken(), yearRoles: computeChart(input).yearRoles, createdAt: new Date().toISOString() };
    await saveOrder(order);
    await saveJob({ orderId, productId: "lifetime", input, email });
    await initReport(orderId, computeChart(input));
    return order;
  }
  const call = async (order: OrderRecord) => (await GET(new Request(`http://x/api/report/${order.orderId}?t=${order.viewToken}`), { params: Promise.resolve({ orderId: order.orderId }) })).json();

  it("작성 중에도 첫마디가 오고, 생성이 끝나면 모든 장이 열리고 send 뒤 공개(ready, 이메일이 없으면 메일 없이)", async () => {
    const order = await seed("o-1", base);
    const before = await call(order);
    assert.equal(before.status, "paid");
    assert.ok(before.firstWords.sentences.length >= 6);
    assert.match(before.firstWords.bridge, /진짜 이야기는 여기서부터야/);
    assert.equal(before.tocReadyCount, 0);

    await handleGenerate("o-1");
    assert.ok(published.some((u) => u.endsWith("/api/jobs/send")));
    const mid = await call(order);
    assert.equal(mid.completedJobs, mid.totalJobs);
    assert.equal(mid.tocReadyCount, 12, "dev에서는 생성이 끝나면 바로 보인다(기혼은 12장)");
    assert.equal(mid.tocTotal, 12);

    await handleSend("o-1");
    assert.equal((await getOrder("o-1"))?.status, "ready", "보낼 이메일이 없으면(dev@localhost) 공개만");
    const after = await call(order);
    assert.equal(after.status, "ready");
    assert.match(after.pdfUrl, /^\/api\/report\/o-1\/pdf\?t=/);
    assert.ok(after.calendar === null || typeof after.calendar.ics === "string");
    assert.equal(after.core.months.length, 12);
  });

  it("운세 달력(.ics)은 서버 주소로 내려받는다: 토큰 필요, 공개 뒤에만, text/calendar + 첨부 이름", async () => {
    const order = await seed("o-cal", base);
    const cal = (t: string) => GET_CAL(new Request(`http://x/api/report/o-cal/calendar?t=${t}`), { params: Promise.resolve({ orderId: "o-cal" }) });
    assert.equal((await cal("wrong")).status, 403);
    await handleGenerate("o-cal");
    assert.equal((await cal(order.viewToken)).status, 404, "발송 전에는 없다");
    await handleSend("o-cal");
    const after = await call(order);
    const res = await cal(order.viewToken);
    if (!after.calendar) return assert.equal(res.status, 404);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "text/calendar; charset=utf-8");
    assert.match(res.headers.get("content-disposition") ?? "", /^attachment; filename="hyean_calendar\.ics"; filename\*=UTF-8''%ED%98%9C/);
    assert.equal(await res.text(), after.calendar.ics);
  });

  it("다시 불러도 생성은 한 번만(멱등)", async () => {
    await seed("o-2", base);
    await handleGenerate("o-2");
    const r = await handleGenerate("o-2");
    assert.equal(r.skipped, true);
  });

  it("MANUAL_APPROVAL=true면 held로 두고 보내지 않는다", async () => {
    process.env.MANUAL_APPROVAL = "true";
    await seed("o-3", widow);
    await handleGenerate("o-3");
    await handleSend("o-3");
    assert.equal((await getOrder("o-3"))?.status, "held");
    const rep = await getReport("o-3");
    assert.ok(rep?.content);
  });

  it("메일 구성: 첨부(리포트·달력)와 요약 본문이 만들어진다", async () => {
    await seed("o-4", asked, "customer@example.com");
    await handleGenerate("o-4");
    const mail = await composeOrderMail("o-4");
    assert.ok(!("skipReason" in mail && mail.skipReason));
    const m = mail as { attachments: { filename: string }[]; text: string; html: string };
    assert.ok(m.attachments.some((a) => /\.html$|\.pdf$/.test(a.filename)));
    assert.ok(!m.attachments.some((a) => /\.ics$/.test(a.filename)), "운세 달력(.ics)은 메일에 붙이지 않는다");
    assert.match(m.text, /34,900원/);
  });
});

describe("MOCK 안전장치", () => {
  it("운영 배포(VERCEL_ENV=production)에서는 MOCK_AI=1이어도 가짜 리포트를 만들지 않는다", () => {
    assert.equal(isMockAi({ MOCK_AI: "1" }), true);
    assert.equal(isMockAi({ MOCK_AI: "1", VERCEL_ENV: "preview" }), true);
    assert.equal(isMockAi({ MOCK_AI: "1", VERCEL_ENV: "production" }), false);
    assert.equal(isMockAi({}), false);
  });
});

describe("리포트 맨 위 질문 결론(verdict, 2026-12-25)", () => {
  it("뼈대 스키마·검사에 verdict가 있고, 첫 장 맨 위에 결론 + 고정 마무리 문장이 온다", () => {
    const schema = buildSkeletonSchema(computeChart(asked)) as { properties: Record<string, { description?: string }> };
    assert.match(schema.properties.verdict.description ?? "", /결론 2~3문장/);
    const noQ = buildSkeletonSchema(computeChart(base)) as { properties: Record<string, { description?: string }> };
    assert.match(noQ.properties.verdict.description ?? "", /빈 문자열/);

    const chart = computeChart(asked);
    const content = mockReportContent(chart);
    const intro = renderSections(chart, content).intro;
    assert.match(intro, /\*\*먼저, 네가 물어본 것부터\.\*\*/);
    assert.match(intro, /왜 그런지는 아래에서 차근차근 풀어 줄게\./);
    assert.ok(intro.indexOf("먼저, 네가 물어본 것부터") < intro.indexOf("진짜 이야기는"), "결론이 첫마디보다 먼저");

    // 질문 없는 주문·verdict 없는 옛 리포트는 결론 칸이 없다
    const old = { ...content, skeleton: { ...content.skeleton, verdict: undefined } };
    assert.ok(!renderSections(chart, old as never).intro.includes("먼저, 네가 물어본 것부터"));
    const noQChart = computeChart(base);
    assert.ok(!renderSections(noQChart, mockReportContent(noQChart)).intro.includes("먼저, 네가 물어본 것부터"));
  });
});
