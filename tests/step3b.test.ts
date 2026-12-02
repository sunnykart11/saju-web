import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { monthLifeList, monthLinesForPrompt, yearLifeText } from "../src/lib/report/life-language.ts";
import { materialsForChapter, timingBlockForPrompt } from "../src/lib/report/materials.ts";
import { buildTimingPlan, FUTURE_CHAPTER_CAP } from "../src/lib/report/timing-plan.ts";
import { signalsOf } from "../src/lib/report/signals.ts";
import type { ChapterId } from "../src/lib/saju/analysis/index.ts";

const BASE: ComputeInput = { name: "합성", gender: "F", calendar: "solar", year: 1988, month: 9, day: 12, hour: 14, minute: 0, concern: "돈", question: "돈을 모을 수 있을까?", maritalStatus: "unknown", asOf: "2026-12-01T12:00:00+09:00" };
const SAMPLES: ComputeInput[] = [
  BASE,
  { ...BASE, gender: "M", year: 1979, month: 2, day: 20, hour: 6, question: "이직해도 될까?", concern: "일" },
  { ...BASE, year: 1995, month: 12, day: 3, hour: null, minute: null, question: "연애는 언제 할까?", concern: "사랑" },
  { ...BASE, gender: "M", year: 2001, month: 7, day: 29, hour: 22, question: "결혼은 언제 할까?", concern: "사랑" },
  { ...BASE, year: 1972, month: 4, day: 8, hour: 11, question: "몸이 걱정돼", concern: "건강" },
  { ...BASE, year: 1991, month: 6, day: 6, hour: 3, question: null, concern: "방향" },
];
const CHAPTERS: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];

describe("운 재료: 엔진 신호 우선 (1)", () => {
  for (const [i, input] of SAMPLES.entries()) {
    for (const ms of ["single", "married"] as const) {
      it(`합성 ${i + 1} · ${ms}: 열두 달 ① 영역 같은 것 3개 이하, 움직임 큰 달은 흔들림 표현`, () => {
        const chart = computeChart({ ...input, maritalStatus: ms });
        const list = monthLifeList(chart);
        const count = new Map<string, number>();
        for (const m of list) count.set(m.domain, (count.get(m.domain) ?? 0) + 1);
        for (const [k, n] of count) assert.ok(n <= 3, `${k} ${n}`);
        // 움직임 큰 달은 달 이름이 쉬어 가는 달·조심할 달일 때만 흔들림 표현(좋은 달·다지기 달은 이름과 같은 방향의 문장)
        for (const m of list) if (m.moving && !m.question && !m.chapterConclusion && (m.label === "쉬어 가는 달" || m.label === "조심할 달") && m.dir === "down") assert.match(m.happen, /크게 바뀌거나 흔들리는 달|크게|흔들|부딪|바뀌|엇갈|꼬이|뒤집|끊|불어|갑자기|한꺼번에/);
        assert.equal(new Set(list.map((m) => m.happen)).size, 12);
      });
    }
  }
  it("충·삼형·일간 관계가 있는 달은 그 신호가 ①에 담긴다(첫 신호가 센 신호)", () => {
    const chart = computeChart(BASE);
    const a = analysisOf(chart);
    const list = monthLifeList(chart);
    for (const w of a.wolun.filter((x) => x.id.slice(6).startsWith(`${chart.yearRoles.main}-`))) {
      const m = list.find((x) => x.ym === w.id.slice(6))!;
      if (m.question) continue;
      const strong = signalsOf(chart, w).filter((s) => s.cls <= 2);
      if (strong.length && w.volatility >= 3 && m.dir === "down") assert.ok(strong.some((s) => m.happen.includes(s.clause)) || list.filter((x) => x.domain === strong[0].domain).length >= 3, w.id);
    }
  });
  it("세운 재료는 신호 문장으로 만들고 템플릿 문구가 아니다", () => {
    const chart = computeChart(BASE);
    for (const y of [chart.yearRoles.review, chart.yearRoles.main]) {
      const t = yearLifeText(chart, y);
      assert.ok(t.startsWith(`${y}년(`));
      assert.ok(!/쪽에 기회가 있어도/.test(t));
    }
  });
});

describe("재료 문구: 미혼 '아이·자녀', 기혼 '인연·만남·소개' (2·4)", () => {
  for (const [i, input] of SAMPLES.entries()) {
    it(`합성 ${i + 1}: 미혼 재료는 결혼 장 밖에서 아이·자녀 0건`, () => {
      const chart = computeChart({ ...input, maritalStatus: "single" });
      for (const ch of CHAPTERS.filter((c) => c !== "marriage")) {
        const txt = [...materialsForChapter(chart, ch).items.map((e) => e.plain), ...timingBlockForPrompt(chart, [ch]), ...(ch === "threeYears" ? monthLinesForPrompt(chart) : [])].join("\n");
        assert.doesNotMatch(txt, /자녀|(?<![가-힣])아이(?![가-힣])/, ch);
      }
      assert.doesNotMatch(yearLifeText(chart, chart.yearRoles.review), /아이|자녀/);
    });
    it(`합성 ${i + 1}: 기혼 연애·결혼·복기신년·편지 재료에 인연·만남·소개·결혼으로 이어 0건`, () => {
      const chart = computeChart({ ...input, maritalStatus: "married" });
      for (const ch of ["love", "marriage", "threeYears", "futureLetters"] as ChapterId[]) {
        const txt = [...materialsForChapter(chart, ch).items.map((e) => e.plain), ...timingBlockForPrompt(chart, [ch]), ...(ch === "threeYears" ? monthLinesForPrompt(chart) : [])].join("\n");
        assert.doesNotMatch(txt, /인연|만남|소개|결혼으로 이어/, ch);
      }
    });
  }
});

describe("미래 연도 배정 규칙 (3)", () => {
  for (const [i, input] of SAMPLES.entries()) {
    for (const ms of ["single", "married"] as const) {
      it(`합성 ${i + 1} · ${ms}`, () => {
        const chart = computeChart({ ...input, maritalStatus: ms });
        const plan = buildTimingPlan(chart);
        const main = chart.yearRoles.main;
        const a = analysisOf(chart);
        // 같은 연도 3개 장 상한에서 대운 장과 편지는 뺀다
        for (const y of [main + 1, main + 2, main + 3]) assert.ok(plan.futureCount[y] <= FUTURE_CHAPTER_CAP);
        // 건강: 높을수록 좋다. caution은 실제 부정 신호가 있는 해에만, good은 caution이 아닌 해
        const hn = plan.chapters.health.futureNotes ?? {};
        for (const [y, pol] of Object.entries(hn)) {
          const flags = a.years.find((r) => r.year === Number(y))!.scores.health.flags;
          if (pol === "caution") assert.ok(flags.length > 0, `${y} 위험 신호 없음`);
        }
        assert.ok(plan.chapters.health.futureYears.length <= 2);
        assert.ok(Object.values(hn).filter((p) => p === "caution").length <= 1);
        // 주의 해는 실제 부정 신호가 있는 (분야, 연도)에만
        for (const c of ["money", "career", "people", "love", "marriage"] as const) {
          for (const [y, pol] of Object.entries(plan.chapters[c].futureNotes ?? {})) {
            if (pol !== "caution") continue;
            const f = { money: "money", career: "work", people: "people", love: "bond", marriage: "marriage" }[c] as "money";
            assert.ok(a.years.find((r) => r.year === Number(y))!.scores[f].flags.length > 0, `${c} ${y}`);
          }
        }
        if (ms === "single") {
          const m = plan.marriage;
          assert.notDeepEqual(m.meetYears, m.marryYears, "만나는 해와 이어지는 해가 같은 목록이면 안 된다");
          assert.ok(m.marryYears[0] >= m.meetYears[0]);
          // 연애 장 = 만나기 쉬운 해(인연 점수 1위, 단 결혼 해와 달라야 하므로 다음 순위로 내려갈 수 있다)
          if (m.meetYears[0] > main) assert.deepEqual(plan.chapters.love.futureYears, m.meetYears);
          assert.equal(plan.chapters.love.months.length <= 1, true);
        } else {
          assert.ok(plan.chapters.love.futureYears.length <= 1);
        }
        // 질문 장: 2028년 이후 전망 1개
        if (plan.questionChapter && ["money", "career", "health", "people"].includes(plan.questionChapter)) {
          // 질문 장은 신호가 약해도 반드시 구체적인 답(전망 해)을 낸다
          assert.ok(plan.chapters.answer.outlook, "질문 장 전망이 있어야 한다");
        }
      });
    }
  }
  it("건강 점수 방향은 높을수록 좋다(문서·코드 주석)", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync(new URL("../src/lib/saju/analysis/fields.ts", import.meta.url), "utf8");
    assert.match(src, /건강은 높을수록 탈이 적다/);
    const plan = fs.readFileSync(new URL("../docs/PLAN-rewrite.md", import.meta.url), "utf8");
    assert.match(plan, /건강 점수.*높을수록 좋다/);
  });
});
