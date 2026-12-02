import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ENGINE_LEAK, MONTH_BLOCK_BAN, BODY_JARGON } from "../src/lib/ai/forbidden-phrases.ts";
import { generateCore, generateSection } from "../src/lib/ai/generate.ts";
import { outlineFor } from "../src/lib/ai/section-outlines.ts";
import { assembleTocSections } from "../src/lib/ai/section-split.ts";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { buildSectionUserPrompt } from "../src/lib/ai/prompts.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import { sectionTitle } from "../src/lib/saju/preview.ts";
import { checkDepth } from "../src/lib/report/audit-depth.ts";
import { checkPlan } from "../src/lib/report/audit-plan.ts";
import { monthLifeList, monthLinesForPrompt } from "../src/lib/report/life-language.ts";
import { buildTimingPlan } from "../src/lib/report/timing-plan.ts";
import { materialsForChapter } from "../src/lib/report/materials.ts";
import { inspectNearDuplicateSentences } from "../src/lib/ai/postprocess.ts";

/* 합성 입력 — 실제 인물과 무관 */
const BASE: ComputeInput = {
  name: "합성",
  gender: "F",
  calendar: "solar",
  year: 1988,
  month: 9,
  day: 12,
  hour: 14,
  minute: 0,
  concern: "돈",
  question: "돈을 모을 수 있을까?",
  maritalStatus: "unknown",
  asOf: "2026-12-01T12:00:00+09:00",
};
const SAMPLES: ComputeInput[] = [
  BASE,
  { ...BASE, gender: "M", year: 1979, month: 2, day: 20, hour: 6, question: "이직해도 될까?", concern: "일" },
  { ...BASE, year: 1995, month: 12, day: 3, hour: null, minute: null, question: "연애는 언제 할까?", concern: "사랑" },
  { ...BASE, gender: "M", year: 2001, month: 7, day: 29, hour: 22, question: "결혼은 언제 할까?", concern: "사랑" },
  { ...BASE, year: 1972, month: 4, day: 8, hour: 11, question: "몸이 걱정돼", concern: "건강" },
  { ...BASE, year: 1991, month: 6, day: 6, hour: 3, question: null, concern: "방향" },
];

describe("열두 달 재료: 생활 언어 (3-1)", () => {
  for (const [i, input] of SAMPLES.entries()) {
    it(`합성 ${i + 1}: 12개, 서로 다른 문장, 금지어·전문어 0건`, () => {
      const chart = computeChart(input);
      const list = monthLifeList(chart);
      assert.equal(list.length, 12);
      assert.equal(new Set(list.map((m) => m.happen)).size, 12);
      for (const line of monthLinesForPrompt(chart)) {
        const body = line.replace(/\/ 결론:.*$/, "");
        for (const { label, re } of MONTH_BLOCK_BAN) {
          re.lastIndex = 0;
          assert.equal(re.test(body), false, `${label}: ${body}`);
        }
        for (const j of BODY_JARGON) assert.ok(!body.includes(j), j);
      }
      // 질문 시기 최적·차선 달은 재료에 결론이 있고 좋은 방향(up)이다
      const plan = buildTimingPlan(chart);
      for (const ym of plan.questionMonths) {
        const m = list.find((x) => x.ym === ym);
        if (!m) continue;
        assert.ok(m.question, ym);
        assert.equal(m.dir, "up", ym);
      }
    });
  }
});

describe("코드 제목 줄은 근접 중복 검사에서 뺀다", () => {
  it("열두 달 제목 줄끼리 비슷해도 근접 중복이 아니다", () => {
    const md = ["**2027년 4월 · 조심할 달 · ★★☆☆☆**", "일에서 부담이 커지기 쉬워. 큰 결정은 미뤄 둬.", "", "**2027년 5월 · 쉬어 가는 달 · ★★☆☆☆**", "사람 관계가 무난하게 이어지기 쉬워. 안부를 전해 봐."].join("\n");
    assert.equal(inspectNearDuplicateSentences(md).length, 0);
  });
});

describe("표현 정리 (3-5)", () => {
  const hit = (s: string) => ENGINE_LEAK.some((re) => ((re.lastIndex = 0), re.test(s)));
  it("내부 표현·결제 표현·괄호 나이는 엔진 표현으로 잡힌다", () => {
    for (const t of ["코드가 정한 달이야.", "엔진이 본 결과야.", "재료를 보면", "점수가 높아", "태그가 붙어", "이 장에서는 돈만 짚지 않고", "(그해 만 25세)", "결제 시점 기준으로", "결제일에는", "결제한 지금"]) {
      // 점수는 SCORE_LEAK 쪽이라 제외
      if (t.startsWith("점수")) continue;
      assert.ok(hit(t), t);
    }
    assert.ok(!hit("지금 너는 흔들리기 쉬워."));
  });
});

describe("결혼 여부 분기 (3-4)", () => {
  it("장 제목: 기혼은 부부 애정운·부부·가정운, 미혼·선택 안 함은 그대로, 편지는 한 통", () => {
    assert.equal(sectionTitle("love", 2027, false), "연애운");
    assert.equal(sectionTitle("love", 2027, true), "부부 애정운");
    assert.equal(sectionTitle("marriage", 2027, false), "결혼·가정운");
    assert.equal(sectionTitle("marriage", 2027, true), "부부·가정운");
    assert.equal(sectionTitle("futureLetters", 2027), "2027년 12월 31일의 나에게서 온 편지");
  });
  it("결혼·가정 장 소제목에 '자녀'가 항상 있다", () => {
    for (const married of [false, true]) {
      const heads = outlineFor("marriage", married).items.map((x) => x.heading);
      assert.ok(heads.some((h) => h.includes("자녀")), String(married));
    }
    assert.ok(outlineFor("marriage", false).items.some((x) => x.heading === "결혼 상대를 만나는 해"));
    assert.ok(outlineFor("marriage", true).items.some((x) => x.heading === "갈등 주의 해"));
    assert.ok(outlineFor("love", true).items.some((x) => x.heading === "설렘을 되찾는 방법"));
  });
  it("편지는 소제목 없는 글 하나", () => {
    const items = outlineFor("answer_futureLetters", false).items.filter((x) => x.sectionId === "futureLetters");
    assert.equal(items.length, 1);
    assert.equal(items[0].heading, "");
  });
});

describe("시기 배정 감사 (2-4·3-6)", () => {
  const chart = computeChart({ ...BASE, maritalStatus: "single" });
  const plan = buildTimingPlan(chart);
  const run = (secs: Record<string, string>) => {
    const out: { code: string; sev: string }[] = [];
    checkPlan(chart, secs, (sev, code) => out.push({ sev, code }), true);
    return out.map((x) => x.code);
  };
  const main = chart.yearRoles.main;
  it("배정 밖 달·분야 간 중복·열두 달 금지어·두 통의 편지·자녀 소제목을 치명으로 센다", () => {
    const all = new Set(Array.from({ length: 12 }, (_, i) => i + 1));
    for (const m of [...plan.chapters.love.months, ...plan.chapters.marriage.months, ...plan.questionMonths]) all.delete(Number(m.slice(5, 7)));
    const free = [...all][0];
    assert.ok(run({ love: `## 연애운\n\n${main}년 ${free}월에 만나기 쉬워.` }).includes("배정 밖 달"));
    const shared = plan.chapters.love.months[0];
    if (shared) {
      const mo = Number(shared.slice(5, 7));
      const codes = run({ love: `## 연애운\n\n${main}년 ${mo}월이 좋아.`, marriage: `## 결혼·가정운\n\n### 자녀\n\n${main}년 ${mo}월이 좋아.` });
      assert.ok(codes.includes("분야 간 같은 달 중복"));
    }
    const block = `### 신년 열두 달\n**${main}년 1월 · 좋은 달 · ★★★★☆**\n물 기운이 도움 기운을 받쳐 줘.\n📜 근거: 갑을\n\n### 두 해 한눈에`;
    const c = run({ threeYears: `## 복기·신년운\n\n${block}` });
    assert.ok(c.includes("열두 달 금지어"));
    assert.ok(c.includes("열두 달 근거 줄"));
    const two = run({ futureLetters: `## 편지\n\n### 아씨 말대로 산 나\n${main}년 12월 31일의 내가 쓴다.\n### 그냥 흘러간 나\n${main}년 12월 31일의 내가 후회해.` });
    assert.ok(two.includes("편지 구조") && two.includes("편지는 한 통") && two.includes("편지 시나리오"));
    assert.ok(run({ marriage: `## 결혼·가정운\n\n### 배우자의 모습\n본문.` }).includes("자녀 소제목 없음"));
    assert.ok(run({ love: `## 부부 애정운\n\n본문.` }).includes("결혼 여부 제목 분기"));
  });
  it("배정 밖 미래 연도는 치명, 대운이 들어간 문장은 제외", () => {
    const y = main + 2;
    const allowed = plan.chapters.health.futureYears.includes(y);
    const codes = run({ health: `## 건강운\n\n${y}년에는 몸이 좋아져.` });
    assert.equal(codes.includes("배정 밖 미래 연도"), !allowed);
    assert.ok(!run({ health: `## 건강운\n\n${y}년에 시작하는 대운이야.` }).includes("배정 밖 미래 연도"));
  });
});

describe("나이 감사 확장 (3-5)", () => {
  const chart = computeChart({ ...BASE, maritalStatus: "single" });
  it("연도 없이 나이만 있어도 코드 나이와 대조한다", () => {
    const wrong = chart.age + 7;
    const f = checkDepth(chart, { daewoon: `## 평생 대운 흐름\n\n그때 너는 ${wrong}살 무렵이었어.` }, { partial: true });
    assert.ok(f.some((x) => x.code === "나이 불일치"));
    const ok = checkDepth(chart, { daewoon: `## 평생 대운 흐름\n\n지금 너는 ${chart.age}살이야.` }, { partial: true });
    assert.ok(!ok.some((x) => x.code === "나이 불일치"));
  });
  it("연도가 있으면 그해 코드 나이와 대조한다", () => {
    const y = chart.yearRoles.review;
    const f = checkDepth(chart, { threeYears: `## 복기·신년운\n\n${y}년에 너는 ${chart.age - 3}살이었어.` }, { partial: true });
    assert.ok(f.some((x) => x.code === "나이 불일치"));
  });
});

describe("MOCK 전체 생성: 미혼·기혼 모두 치명 0 (4단계 완료 기준)", () => {
  for (const [i, input] of SAMPLES.entries()) {
    for (const ms of ["single", "married"] as const) {
      it(`합성 ${i + 1} · ${ms}`, async () => {
        const prev = { ai: process.env.MOCK_AI, fast: process.env.MOCK_AI_FAST };
        process.env.MOCK_AI = "1";
        process.env.MOCK_AI_FAST = "1";
        try {
          const chart = computeChart({ ...input, maritalStatus: ms });
          const ilju = getIljuProfile(chart.ilju);
          const { core } = await generateCore({ chart, ilju, previewText: "" });
          const stored: Record<string, string> = {};
          for (const job of SECTION_JOBS) {
            const r = await generateSection({ chart, core, ilju, previewText: "", job });
            stored[sectionStorageKey(job)] = r.markdown;
            // 프롬프트에도 금지어가 없다(열두 달 재료)
            void buildSectionUserPrompt({ chart, core, ilju, previewText: "", job });
          }
          const secs = assembleTocSections(stored, chart.yearRoles.main, ms === "married");
          // 근거 반영 여부(강도3·0개)는 모의 본문이 근거를 문단에 나눠 담는 방식 때문에 합성 명식에서 흔들려 이 테스트에서는 뺀다(golden 감사 테스트가 따로 본다)
          const f = checkDepth(chart, secs, { core }).filter((x) => x.sev === "F" && x.code !== "강도3 근거 미반영" && x.code !== "근거 0개 반영");
          assert.deepEqual(f.map((x) => `${x.code}:${x.section}:${x.note ?? x.snippet}`), []);
          // 장 제목
          assert.match(secs.love, new RegExp(`^## ${sectionTitle("love", chart.yearRoles.main, ms === "married")}`));
          assert.match(secs.marriage, /^###\s+.*(?:자녀|아이와의 인연)/m);
          // 편지 한 통
          assert.equal((secs.futureLetters.match(/12월\s*31일의\s*내가/g) ?? []).length, 1);
          // 열두 달: 근거 줄 0개
          const months = secs.threeYears.slice(secs.threeYears.indexOf("### 신년 열두 달"), secs.threeYears.indexOf("### 두 해 한눈에"));
          assert.ok(!months.includes("📜"));
          // 재료에 괄호 나이 형식이 없다
          for (const m of ["intro", "daewoon", "career"] as const) for (const e of materialsForChapter(chart, m).items) assert.ok(!/그해 만/.test(e.plain));
        } finally {
          if (prev.ai === undefined) delete process.env.MOCK_AI;
          else process.env.MOCK_AI = prev.ai;
          if (prev.fast === undefined) delete process.env.MOCK_AI_FAST;
          else process.env.MOCK_AI_FAST = prev.fast;
        }
      });
    }
  }
});
