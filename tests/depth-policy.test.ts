import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ENGINE_LEAK } from "../src/lib/ai/forbidden-phrases.ts";
import { buildSectionUserPrompt } from "../src/lib/ai/prompts.ts";
import { assembleTocSections } from "../src/lib/ai/section-split.ts";
import { SECTION_JOBS } from "../src/lib/ai/sections.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { TEN_GOD_EASY, groupOfGod } from "../src/lib/saju/analysis/tables.ts";
import type { ChartFacts } from "../src/lib/saju/compute.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import { buildFixedCoreMonths, daewoonChangeYms, planQuestionTimingForChart, typedMonthScore } from "../src/lib/saju/month-scores.ts";
import { checkDepth } from "../src/lib/report/audit-depth.ts";
import { buildDaewoonListBlock } from "../src/lib/report/facts.ts";
import { monthLifeList } from "../src/lib/report/life-language.ts";
import { PLACE_ALLOWANCE, GOD_PHRASE_LIMIT, materialsForJob, materialsForChapter } from "../src/lib/report/materials.ts";
import { monthChapters, monthJobs, plannedMonthJobs, topicJobs } from "../src/lib/report/topic-policy.ts";
import { buildTimingPlan } from "../src/lib/report/timing-plan.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "report-golden.json"), "utf8")) as {
  chart: ChartFacts;
  core: Parameters<typeof buildSectionUserPrompt>[0]["core"];
  jobs: Record<string, { markdown: string }>;
};
const chart = golden.chart; // 질문: 이직 → 직업 장
const noQ: ChartFacts = { ...chart, question: null, concern: "방향" };
const moneyQ: ChartFacts = { ...chart, question: "돈을 모을 수 있을까?", concern: "돈" };
const stored = Object.fromEntries(Object.entries(golden.jobs).map(([k, v]) => [k, v.markdown]));
const secs = assembleTocSections(stored, chart.yearRoles.main);
const ilju = getIljuProfile(chart.ilju);
const prompt = (c: ChartFacts, jobId: string) => buildSectionUserPrompt({ chart: c, core: golden.core, ilju, previewText: "", job: SECTION_JOBS.find((j) => j.jobId === jobId)! });
const hasMonth = (t: string) => /\d{4}-\d{2}|\d{4}년\s*\d{1,2}월(?!\s*31일)|(?<![\d년])\d{1,2}월(?!\s*31일)/.test(t.replace(/\d{4}년 12월 31일의 나에게서/g, "").replace(/태어난 달 계절: [^\n]+/g, "").replace(/읽는 지금은 \d{4}년 \d{1,2}월이다/g, "").replace(/\d{4}년 \d{1,2}월부터 10년 대운은/g, ""));

describe("① 달 언급 정책", () => {
  it("질문 분류에 해당하는 장 1개 + 질문 장 + 복기·신년운만 달을 쓴다", () => {
    assert.deepEqual([...monthJobs(chart)].sort(), ["answer_futureLetters", "career", "threeYears"]);
    assert.deepEqual([...monthJobs(moneyQ)].sort(), ["answer_futureLetters", "money", "threeYears"]);
    assert.deepEqual([...monthChapters(chart)].sort(), ["answer", "career", "futureLetters", "threeYears"]);
  });
  it("질문이 없으면 복기·신년운에서만", () => {
    assert.deepEqual([...monthJobs(noQ)], ["threeYears"]);
  });
  it("허용되지 않은 장 프롬프트에는 월 데이터가 아예 없다", () => {
    for (const c of [chart, moneyQ, noQ]) {
      for (const j of SECTION_JOBS) {
        const p = prompt(c, j.jobId);
        if (monthJobs(c).has(j.jobId)) continue;
        // 연애·결혼 장은 시기 배정표에 적힌 달만 프롬프트에 있다
        if (plannedMonthJobs(c).has(j.jobId)) {
          const plan = buildTimingPlan(c);
          const allowed = new Set(plan.chapters[j.jobId as "love" | "marriage"].months);
          for (const ym of p.match(/\d{4}-\d{2}/g) ?? []) assert.ok(allowed.has(ym), `${j.jobId}: ${ym}`);
          assert.ok(!p.includes("추천 달:"));
          continue;
        }
        // 두 통의 편지는 12월 31일·읽는 시점 문구가 고정이라 달 "자료"(추천 달·주의 달)가 없는지만 본다
        if (j.jobId === "answer_futureLetters") {
          assert.ok(!p.includes("추천 달:") && !p.includes("주의 달(조심할 달)") && !p.includes("peakMoneyYm"));
          continue;
        }
        assert.ok(!hasMonth(p), `${j.jobId}: ${p.match(/.{0,20}\d{4}-\d{2}.{0,10}|.{0,20}\d{1,2}월.{0,10}/)?.[0]}`);
        assert.ok(!p.includes("추천 달:"));
      }
    }
  });
  it("허용된 장에는 달 자료가 있다", () => {
    // 질문 분야 장은 추천·주의 달을 따로 받지 않고 [시기 배정]의 달만 쓴다(조심할 달이 배정표 밖으로 새지 않게)
    assert.ok(prompt(moneyQ, "money").includes("[시기 배정]"));
    assert.ok(!prompt(moneyQ, "money").includes("주의 달(조심할 달):"));
    assert.ok(prompt(chart, "career").includes("[시기 배정]"));
    assert.ok(prompt(chart, "threeYears").includes("추천 달:"));
  });
  it("두 통의 편지: 질문 관련 달만 최대 3번이라고 말한다", () => {
    assert.match(prompt(chart, "answer_futureLetters"), /최대 3번/);
  });
  it("감사: 허용되지 않은 장의 달 언급은 치명, 대운 목록 줄은 제외", () => {
    const bad = { ...secs, health: "## 건강운\n\n2027년 4월에 몸을 돌봐.", daewoon: `${secs.daewoon}\n\n2027년 3월부터 달라져.` };
    const f = checkDepth(chart, bad, { core: golden.core }).filter((x) => x.code === "달 언급 불허 장");
    assert.ok(f.some((x) => x.section === "health"));
    assert.ok(f.some((x) => x.section === "daewoon"));
    assert.ok(!checkDepth(chart, secs, { core: golden.core }).some((x) => x.code === "달 언급 불허 장" && x.section === "daewoon" && /세부터/.test(x.snippet)));
  });
  it("감사: 편지는 질문 시기 달만, 최대 3번", () => {
    const qt = golden.core.questionTiming;
    const yms = [...qt.matchAll(/(\d{4})년 (\d{1,2})월/g)].map((m) => `${m[1]}년 ${m[2]}월`);
    const ok = { ...secs, futureLetters: `## 편지\n\n${yms.slice(0, 3).join(" ")}에 움직였어.` };
    assert.ok(!checkDepth(chart, ok, { core: golden.core }).some((x) => x.code.startsWith("편지 달")));
    const many = { ...secs, futureLetters: "## 편지\n\n2027년 1월, 2027년 2월, 2027년 3월, 2027년 4월에 움직였어." };
    assert.ok(checkDepth(chart, many, { core: golden.core }).some((x) => x.code === "편지 달 언급 초과"));
  });
});

describe("② 자리 이름·십신 풀이 말 예산", () => {
  const all = SECTION_JOBS.flatMap((j) => materialsForJob(chart, j.jobId));
  it("재료에서 자리 이름은 장마다 허용 개수만, 전체 8번 이하", () => {
    let total = 0;
    for (const m of all) {
      const text = m.items.map((e) => e.plain).join("\n");
      const found = text.match(/어린 시절 자리|일터 자리|속마음 자리|말년 자리|어린 시절·집안 자리|사회·일터·부모 자리|속마음·배우자 자리|자녀·말년·결과 자리/g) ?? [];
      assert.ok(found.length <= (PLACE_ALLOWANCE[m.chapter] ?? 0), `${m.chapter}: ${found.length}`);
      total += found.length;
    }
    assert.ok(total <= 8, `${total}`);
  });
  it("십신 풀이 말은 각각 재료 전체에서 최대 2번", () => {
    const text = all.flatMap((m) => m.items.map((e) => e.plain)).join("\n");
    for (const phrase of Object.values(TEN_GOD_EASY)) assert.ok(text.split(phrase).length - 1 <= GOD_PHRASE_LIMIT, phrase);
  });
  it("감사: 횟수 초과도 2배 초과도 참고(반복류), 십신 풀이 말 반복만 치명", () => {
    const twice = { ...secs, money: "## 재물운\n\n일터 자리가 흔들려. 일터 자리를 보면 돈이 보여." };
    assert.ok(checkDepth(chart, twice, { core: golden.core }).some((x) => x.sev === "N" && x.code === "자리 이름 반복" && x.section === "money"));
    const thrice = { ...secs, money: "## 재물운\n\n일터 자리, 일터 자리, 일터 자리." };
    assert.ok(checkDepth(chart, thrice, { core: golden.core }).some((x) => x.sev === "N" && x.code === "자리 이름 반복" && x.section === "money")); // 반복류는 참고
    const phrase = TEN_GOD_EASY["정재"];
    const many = { ...secs, money: `## 재물운\n\n${phrase}. ${phrase}. ${phrase}.`, career: `## 직업\n\n${phrase}. ${phrase}. ${phrase}.` };
    assert.ok(checkDepth(chart, many, { core: golden.core }).some((x) => x.sev === "F" && x.code === "십신 풀이 말 반복" && x.snippet === phrase));
  });
});

describe("③ 질문 주제 누출", () => {
  it("해당 분야·첫마디·질문 장 밖에는 질문 주제(고민)가 넘어가지 않는다", () => {
    for (const j of SECTION_JOBS) {
      const p = prompt(moneyQ, j.jobId);
      const has = p.includes("고민/질문 축");
      assert.equal(has, topicJobs(moneyQ).has(j.jobId), j.jobId);
    }
  });
  it("감사: 다른 장의 '돈 고민' 연결은 참고", () => {
    const leak = { ...secs, health: "## 건강운\n\n돈 고민 때문에 잠을 못 자는 날이 많아." };
    assert.ok(checkDepth(moneyQ, leak, { core: golden.core }).some((x) => x.code === "질문 주제 누출" && x.section === "health"));
    const ok = { ...secs, money: "## 재물운\n\n돈 고민이 길어졌어." };
    assert.ok(!checkDepth(moneyQ, ok, { core: golden.core }).some((x) => x.code === "질문 주제 누출" && x.section === "money"));
  });
});

describe("④ 과거 연도 나이", () => {
  const a = analysisOf(chart);
  it("재료에 코드가 계산한 그해 만 나이가 붙는다", () => {
    for (const e of a.pastYears) {
      const y = Number(e.key.slice(5));
      const age = a.pastScan.find((s) => s.year === y)!.age!;
      // 대운 장은 본문에 나이를 쓰지 않으므로(목록에만) 나이를 붙이지 않는다
      const mats = SECTION_JOBS.filter((j) => j.jobId !== "daewoon").flatMap((j) => materialsForJob(chart, j.jobId)).flatMap((m) => m.items).filter((x) => x.key === e.key);
      assert.ok(mats.length > 0);
      for (const m of mats) {
        assert.ok(m.plain.includes(`${y}년, ${age}세가 되는 해에`), m.plain);
        assert.ok(!m.plain.includes("그해 만"), "괄호 재료 형식을 쓰지 않는다");
      }
    }
  });
  it("감사: 본문의 나이가 코드 값과 다르면 치명", () => {
    const e = a.pastYears[0];
    const y = Number(e.key.slice(5));
    const age = a.pastScan.find((s) => s.year === y)!.age!;
    const wrong = { ...secs, daewoon: `## 평생 대운 흐름\n\n${y}년 무렵 ${age + 3}세 즈음 큰 변화가 있었을 수 있어.` };
    assert.ok(checkDepth(chart, wrong, { core: golden.core }).some((x) => x.code === "나이 불일치"));
    // 연도와 나이가 서로 다른 문장에 있어도(바로 앞 문장) 대조한다
    const split = { ...secs, daewoon: `## 평생 대운 흐름

${y}년 무렵이 전환점이었을 수 있어. 네가 ${age + 2}살 무렵, 판이 바뀌었을 수 있어.` };
    assert.ok(checkDepth(chart, split, { core: golden.core }).some((x) => x.code === "나이 불일치"));
    const right = { ...secs, daewoon: `## 평생 대운 흐름\n\n${y}년 무렵 ${age}세 즈음 큰 변화가 있었을 수 있어.` };
    assert.ok(!checkDepth(chart, right, { core: golden.core }).some((x) => x.code === "나이 불일치"));
  });
});

describe("⑤ 엔진 내부 표현", () => {
  it("엔진이 만든 근거 문장에는 금지 표현이 없다", () => {
    for (const e of Object.values(analysisOf(chart).evidenceIndex)) {
      for (const re of ENGINE_LEAK) {
        re.lastIndex = 0;
        assert.ok(!re.test(e.plain), `${e.key}: ${re.source}`);
      }
    }
  });
  it("감사: 본문에 나오면 치명", () => {
    for (const t of ["해로운 쪽이 풀리는 방향이야.", "균형을 깨서 지쳐."]) {
      const f = checkDepth(chart, { ...secs, health: `## 건강운\n\n${t}` }, { core: golden.core });
      assert.ok(f.some((x) => x.code === "엔진 표현 노출"), t);
    }
  });
});

describe("⑥ 질문 시기: 질문 분류별 점수", () => {
  const a = analysisOf(moneyQ);
  const months = buildFixedCoreMonths(moneyQ);
  it("돈: 최적·차선 달은 재성이 움직이는(감당할 힘이 있는) 조용한 달", () => {
    const plan = planQuestionTimingForChart(moneyQ, months, daewoonChangeYms(moneyQ));
    for (const ym of [plan.best, ...plan.second].filter((x): x is string => !!x)) {
      const w = a.wolun.find((x) => x.id === `wolun:${ym}`)!;
      assert.ok(!w.moving, ym);
      assert.ok([w.stemGod, w.branchGod].some((g) => groupOfGod(g) === "재성"), ym);
      assert.ok(typedMonthScore(moneyQ, w, "money") !== null);
    }
  });
  it("건강: 충·형이 겹치는 달은 피할 달(조심할 달)에 든다", () => {
    const hq: ChartFacts = { ...chart, question: "몸이 걱정돼", concern: "건강" };
    const ha = analysisOf(hq);
    const plan = planQuestionTimingForChart(hq, buildFixedCoreMonths(hq), daewoonChangeYms(hq));
    const hard = ha.wolun.filter((w) => w.id.slice(6).startsWith(`${hq.yearRoles.main}-`) && w.relations.some((r) => ["육충", "삼형", "형(일부)", "상형", "자형"].includes(r.kind)));
    for (const w of hard) assert.ok(plan.caution.includes(w.id.slice(6)), w.id);
    assert.ok(![plan.best, ...plan.second].some((ym) => ym && plan.caution.includes(ym)));
  });
  it("질문 분류가 다르면 같은 사주라도 질문 시기가 달라질 수 있다(분류별 점수)", () => {
    const qs = ["돈을 모을 수 있을까?", "이직해도 될까?", "연애는 언제 할까?"];
    const outs = qs.map((q) => {
      const c: ChartFacts = { ...chart, question: q, concern: "방향" };
      return planQuestionTimingForChart(c, buildFixedCoreMonths(c), daewoonChangeYms(c));
    });
    assert.ok(outs.every((o) => o.best));
  });
});

describe("⑥⑦ 코드 블록", () => {
  it("열두 달은 근거 줄 없이 생활 언어 재료(일어나기 쉬운 일 + 할 일·피할 일)만 가진다", () => {
    const list = monthLifeList(chart);
    assert.equal(list.length, 12);
    for (const m of list) {
      assert.ok(m.happen.length > 5 && m.todo.length > 5);
      assert.ok(!m.happen.includes("📜") && !m.todo.includes("📜"));
    }
    assert.equal(new Set(list.map((m) => m.happen)).size, 12, "같은 문장이 두 달에 나오지 않는다");
  });
  it("대운 목록은 앞 8개만", () => {
    const lines = buildDaewoonListBlock(chart).split("\n").filter((l) => l.startsWith("- ") && l.includes("세부터"));
    assert.equal(lines.length, 8);
  });
  it("재료는 장마다 근거를 강도순으로 준다(강도 3이 먼저)", () => {
    const items = materialsForChapter(chart, "myeongsik").items;
    assert.ok(items[0].strength >= items[items.length - 1].strength);
  });
});
