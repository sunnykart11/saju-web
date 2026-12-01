import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { checkDepth } from "../src/lib/report/audit-depth.ts";
import { daewoonGrades, gradeOf } from "../src/lib/report/daewoon-grade.ts";
import { ADVICE_CHAPTERS, adviceThemeCounts, adviceThemePlan, THEME_MAX_CHAPTERS, THEMES } from "../src/lib/report/advice-themes.ts";
import { toBanmal, endsPlainDa } from "../src/lib/report/banmal.ts";
import { sentRe } from "../src/lib/ai/sentence-src.ts";
import { isAcceptableRewrite, quotesBalanced } from "../src/lib/ai/style-rewrite.ts";
import { buildTimingPlan, yearPolarity } from "../src/lib/report/timing-plan.ts";
import { formatMaterialsForPrompt, healthHintForGaewoon, weakestElements } from "../src/lib/report/materials.ts";
import { buildSectionUserPrompt } from "../src/lib/ai/prompts.ts";
import { SECTION_JOBS } from "../src/lib/ai/sections.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import type { CoreInsight } from "../src/lib/ai/types.ts";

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
  maritalStatus: "single",
  asOf: "2026-12-01T12:00:00+09:00",
};
const SAMPLES: ComputeInput[] = [
  BASE,
  { ...BASE, gender: "M", year: 1979, month: 2, day: 20, hour: 6 },
  { ...BASE, year: 1995, month: 12, day: 3, hour: null, minute: null },
  { ...BASE, gender: "M", year: 2001, month: 7, day: 29, hour: 22 },
  { ...BASE, year: 1972, month: 4, day: 8, hour: 11 },
  { ...BASE, year: 1991, month: 6, day: 6, hour: 3 },
];

const run = (chart: ReturnType<typeof computeChart>, secs: Record<string, string>) => checkDepth(chart, secs, { partial: true });

describe("14차 ① 대운 평가는 엔진 용신 등급을 따른다", () => {
  it("등급: +2/-2는 혼합, -2/-2는 부담, 합이 3 이상이면 강함", () => {
    assert.equal(gradeOf(2, -2).kind, "mixed");
    assert.equal(gradeOf(-2, -2).kind, "burden");
    assert.equal(gradeOf(-1, 0).kind, "burden");
    assert.equal(gradeOf(2, 1).kind, "strong");
    assert.equal(gradeOf(1, 0).kind, "help");
    assert.equal(gradeOf(0, 0).kind, "flat");
  });
  it("합이 음수인 대운을 '무난'이라 쓰면 치명, 같은 문장에 부담을 말하면 통과", () => {
    let hit = 0;
    for (const input of SAMPLES) {
      const chart = computeChart(input);
      const g = daewoonGrades(chart).find((x) => x.kind === "burden");
      if (!g) continue;
      hit++;
      const d = chart.daewoon[g.index];
      const bad = run(chart, { daewoon: `## 평생 대운 흐름\n\n${d.startAge}세부터는 무난한 구간이 길게 이어져.` });
      assert.ok(bad.some((f) => f.code === "대운 평가 불일치"), `${d.startAge}세`);
      const ok = run(chart, { daewoon: `## 평생 대운 흐름\n\n${d.startAge}세부터는 부담이 커서 지키고 정리하는 구간이야.` });
      assert.ok(!ok.some((f) => f.code === "대운 평가 불일치"));
    }
    assert.ok(hit > 0, "합성 명식 중 부담 대운이 하나도 없음");
  });
  it("대운 장은 배정된 2026~2030 연도 중 3개 이상을 말해야 한다", () => {
    const chart = computeChart(BASE);
    const plan = buildTimingPlan(chart);
    assert.ok(plan.daewoonYears.length >= 3);
    const none = checkDepth(chart, { daewoon: "## 평생 대운 흐름\n\n대운 이야기만 해." }, { core: undefined as unknown as CoreInsight });
    assert.ok(none.some((f) => f.code === "대운 장 연도 흐름 부족"));
    const ys = plan.daewoonYears.slice(0, 3).map((y) => `${y}년에는 흐름이 이어져.`).join(" ");
    const ok = checkDepth(chart, { daewoon: `## 평생 대운 흐름\n\n${ys}` }, { core: undefined as unknown as CoreInsight });
    assert.ok(!ok.some((f) => f.code === "대운 장 연도 흐름 부족"));
  });
  it("프롬프트 대운 항목에 등급 라벨이 있고 effectLabel에 '무난'이 없다", async () => {
    const { buildDaewoonPromptItems } = await import("../src/lib/ai/prompts.ts");
    const items = buildDaewoonPromptItems(computeChart(BASE));
    for (const it of items) {
      assert.ok(it.gradeLabel.length > 0);
      assert.ok(!it.effectLabel.includes("무난"));
    }
  });
});

describe("14차 ② 조언 주제는 리포트 전체에서 최대 2개 장", () => {
  it("배정표: 각 장 2개(건강은 후보 2개), 같은 주제는 최대 2개 장", () => {
    const plan = adviceThemePlan();
    const count: Record<string, number> = {};
    for (const ch of ADVICE_CHAPTERS) {
      const t = plan[ch] ?? [];
      assert.ok(t.length >= 1, ch);
      for (const x of t) count[x] = (count[x] ?? 0) + 1;
    }
    for (const [t, n] of Object.entries(count)) assert.ok(n <= THEME_MAX_CHAPTERS, `${t}: ${n}`);
  });
  it("같은 주제가 4개 장에 나오면 치명, 3개 장이면 참고", () => {
    const chart = computeChart(BASE);
    const mk = (chs: string[]) => Object.fromEntries(chs.map((c) => [c, `## ${c}\n\n### 지금 할 일\n힘들면 도움을 청해 봐.\n`]));
    const full = (secs: Record<string, string>) => checkDepth(chart, secs, { core: undefined as unknown as CoreInsight });
    const four = full(mk(["money", "career", "people", "love"]));
    assert.ok(four.some((f) => f.code === "조언 주제 반복" && f.sev === "F"));
    const three = full(mk(["money", "career", "people"]));
    assert.ok(three.some((f) => f.code === "조언 주제 반복(참고)" && f.sev === "N"));
    assert.ok(!three.some((f) => f.code === "조언 주제 반복"));
    assert.deepEqual(Object.keys(adviceThemeCounts(mk(["money", "career"]))), ["help"]);
    assert.ok(THEMES.help.re.test("도움을 청해"));
  });
  it("프롬프트에 장별 조언 주제 배정이 들어간다", () => {
    const chart = computeChart(BASE);
    assert.match(formatMaterialsForPrompt(chart, "money"), /\[조언 주제 배정 — money\]/);
  });
});

describe("14차 ③ 따옴표", () => {
  it("문장 분리는 따옴표 안의 물음표에서 끊지 않는다", () => {
    const line = '네가 야근한 날 "밥은 먹었어?" 하고 한마디 건네는 사람이야. 그런 현실감이 좋아.';
    const parts = line.match(sentRe()) ?? [];
    assert.equal(parts.length, 2);
    assert.ok(parts[0].includes("하고 한마디"));
  });
  it("닫히지 않은 따옴표는 일반 글자로 보고 끝까지 문장을 만든다", () => {
    const parts = '그는 "밥은 먹었어? 하고 물었어. 다음 문장이야.'.match(sentRe()) ?? [];
    assert.ok(parts.length >= 2);
  });
  it("짝이 안 맞는 따옴표는 치명", () => {
    const chart = computeChart(BASE);
    const f = run(chart, { love: '## 연애운\n\n네가 야근한 날 "밥은 먹었어? 그런 현실감이 와닿아.' });
    assert.ok(f.some((x) => x.code === "짝이 안 맞는 따옴표"));
    assert.ok(!run(chart, { love: '## 연애운\n\n네가 야근한 날 "밥은 먹었어?" 하고 말하는 사람이야.' }).some((x) => x.code === "짝이 안 맞는 따옴표"));
  });
  it("교정이 따옴표 짝을 깨면 폐기한다", () => {
    assert.equal(quotesBalanced('"밥은 먹었어?" 하고'), true);
    assert.equal(quotesBalanced('"밥은 먹었어?'), false);
    assert.equal(isAcceptableRewrite('네가 "밥은 먹었어?" 하고 말해 줄 사람이야.', '네가 "밥은 먹었어? 하고 말해 줄 사람이야.'), false);
  });
});

describe("14차 ④ 장 사이 모순", () => {
  it("가장 약한 기운이 물이면 개운법 재료에 건강 요점이 들어가고, 찬물 권유는 치명", () => {
    const found = SAMPLES.map((s) => computeChart(s)).find((c) => weakestElements(c).includes("수"));
    assert.ok(found, "합성 명식 중 약한 기운이 물인 경우가 없음");
    assert.match(healthHintForGaewoon(found!).join("\n"), /찬 음료·찬물/);
    assert.match(formatMaterialsForPrompt(found!, "people_gaewoon"), /\[건강 요점/);
    const f = run(found!, { gaewoon: "## 개운법\n\n더운 날에는 시원한 물을 곁에 두고 지내." });
    assert.ok(f.some((x) => x.code === "건강·개운 모순"));
    assert.ok(!run(found!, { gaewoon: "## 개운법\n\n더운 날에도 미지근한 물을 곁에 두고 지내." }).some((x) => x.code === "건강·개운 모순"));
  });
  it("미혼은 만나는 해보다 이른 달·해에 결혼 준비 행동을 쓰면 치명", () => {
    for (const s of SAMPLES) {
      const chart = computeChart({ ...s, maritalStatus: "single" });
      const plan = buildTimingPlan(chart);
      if (!plan.marriage.meetYears.length) continue;
      const meet = Math.min(...plan.marriage.meetYears);
      const early = meet - 1;
      const bad = run(chart, { marriage: `## 결혼·가정운\n\n${early}년 9월에는 마음을 정리해 둬. 양가 인사 같은 일을 미리 계획해 두면 ${meet}년 흐름이 수월해져.` });
      assert.ok(bad.some((x) => x.code === "결혼 준비 행동이 만남보다 이름"), `${meet}`);
      const ok = run(chart, { marriage: `## 결혼·가정운\n\n${meet}년 이후 양가 인사 같은 일을 천천히 계획해 봐.` });
      assert.ok(!ok.some((x) => x.code === "결혼 준비 행동이 만남보다 이름"));
      return;
    }
    assert.fail("만나는 해가 있는 합성 명식이 없음");
  });
  it("기혼은 결혼 준비 행동 감사를 하지 않는다", () => {
    const chart = computeChart({ ...BASE, maritalStatus: "married" });
    const f = run(chart, { marriage: "## 부부·가정운\n\n2027년 9월에는 양가 인사를 챙겨." });
    assert.ok(!f.some((x) => x.code === "결혼 준비 행동이 만남보다 이름"));
  });
});

describe("14차 ⑤ 배정 밖 연도 평가", () => {
  it("점수 방향이 뚜렷하지 않은 해를 좋다·나쁘다로 평가하면 치명, 방향이 맞으면 통과", () => {
    let checked = 0;
    for (const s of SAMPLES) {
      const chart = computeChart(s);
      const plan = buildTimingPlan(chart);
      const y = chart.yearRoles.main;
      const pol = yearPolarity(plan, "people", y);
      const bad = run(chart, { people: `## 인간관계\n\n${y}년은 인연을 넓히기에 나쁘지 않은 흐름이야.` });
      if (pol === "steady") {
        assert.ok(bad.some((x) => x.code === "배정 밖 연도 평가"));
        checked++;
      }
      if (pol === "good") {
        const ok = run(chart, { people: `## 인간관계\n\n${y}년은 인연을 넓히기에 좋은 흐름이야.` });
        assert.ok(!ok.some((x) => x.code === "배정 밖 연도 평가"));
      }
      // 평가 말 없이 사실만 말하면 통과
      assert.ok(!run(chart, { people: `## 인간관계\n\n${y}년에는 모임이 늘었어.` }).some((x) => x.code === "배정 밖 연도 평가"));
    }
    assert.ok(checked > 0, "steady 해가 하나도 없음");
  });
  it("프롬프트에 복기·신년 해의 평가 방향이 들어간다", () => {
    const chart = computeChart(BASE);
    assert.match(formatMaterialsForPrompt(chart, "people_gaewoon"), /이 분야에서/);
  });
});

describe("14차 ⑥ 말투", () => {
  it("핵심 한 줄은 해체로 바꾼다", () => {
    assert.equal(toBanmal("돈은 믿을 사람을 고르는 순간부터 들어온다."), "돈은 믿을 사람을 고르는 순간부터 들어와.");
    assert.equal(toBanmal("한 번 열린 길은 오래 간다."), "한 번 열린 길은 오래 가.");
    assert.equal(toBanmal("재주가 있다."), "재주가 있어.");
    assert.equal(toBanmal("믿음이 열쇠다."), "믿음이 열쇠다.");
    assert.equal(endsPlainDa("이미 해체야."), false);
    assert.equal(endsPlainDa("이렇게 된다."), true);
  });
});

describe("14차 질문 장 달 기준", () => {
  it("추천·주의 달·peakMoneyYm은 신년운 장에만 준다(배정표 밖 달이 새지 않게)", () => {
    const chart = computeChart(BASE);
    const core = { oneLine: "x", keywords: ["a", "b", "c"], strength: "weak", usefulElement: "금", yearThemes: [], months: [], peakMoneyYm: "2027-03", cautionYms: ["2027-01", "2027-04"], luckyColor: "", luckyNumber: 1, luckyDirection: "" } as unknown as CoreInsight;
    const ilju = getIljuProfile(chart.ilju);
    const money = buildSectionUserPrompt({ chart, core, ilju, previewText: "", job: SECTION_JOBS.find((j) => j.jobId === "money")! });
    assert.ok(!money.includes("peakMoneyYm"));
    assert.ok(!money.includes("cautionYms"));
    assert.ok(!money.includes("주의 달(조심할 달):"));
  });
});

describe("14차 대운 장 나이 감사", () => {
  it("대운 목록의 시작 나이는 연도 없이 말해도 허용한다", () => {
    const chart = computeChart(BASE);
    const d = chart.daewoon.find((x) => x.startAge !== chart.age && x.startAge > chart.age + 3)!;
    const f = run(chart, { daewoon: `## 평생 대운 흐름\n\n${d.startAge}세 무렵부터 흐름이 바뀌기 쉬워.` });
    assert.ok(!f.some((x) => x.code === "나이 불일치"));
  });
});
