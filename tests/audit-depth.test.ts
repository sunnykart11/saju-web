import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { assembleTocSections } from "../src/lib/ai/section-split.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import type { ChartFacts } from "../src/lib/saju/compute.ts";
import { checkDepth, copiedRun, isReflected } from "../src/lib/report/audit-depth.ts";
import { MATERIAL_CAPS, formatMaterialsForPrompt, materialsForChapter, materialsForJob } from "../src/lib/report/materials.ts";
import { SECTION_JOBS } from "../src/lib/ai/sections.ts";
import { buildSectionUserPrompt } from "../src/lib/ai/prompts.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "report-golden.json"), "utf8")) as {
  chart: ChartFacts;
  core: Parameters<typeof buildSectionUserPrompt>[0]["core"];
  jobs: Record<string, { markdown: string }>;
};
const chart = golden.chart;
const stored = Object.fromEntries(Object.entries(golden.jobs).map(([k, v]) => [k, v.markdown]));
const secs = assembleTocSections(stored, chart.yearRoles.main);

describe("장별 근거 재료", () => {
  it("모든 장이 근거를 받고 상한을 넘지 않는다", () => {
    for (const job of SECTION_JOBS) {
      for (const m of materialsForJob(chart, job.jobId)) {
        assert.ok(m.items.length > 0, `${job.jobId}/${m.chapter}`);
        const cap = MATERIAL_CAPS[m.chapter] + (m.chapter === "daewoon" ? 4 : 0);
        assert.ok(m.items.length <= cap, `${m.chapter}: ${m.items.length}`);
      }
    }
  });
  it("강도 높은 순으로 넘긴다", () => {
    const items = materialsForChapter(chart, "career").items;
    for (let i = 1; i < items.length; i++) assert.ok(items[i - 1].strength >= items[i].strength);
  });
  it("프롬프트: 근거 재료 규칙이 있고 공통 부분에 십신 문자열·일주 프로필·오행 개수가 없다", () => {
    const ilju = getIljuProfile(chart.ilju);
    for (const job of SECTION_JOBS) {
      const p = buildSectionUserPrompt({ chart, core: golden.core, ilju, previewText: "", job });
      assert.match(p, /\[근거 재료 사용 규칙\]/);
      assert.match(p, /그대로 베끼지/);
      assert.ok(!p.includes('"tenGod"') && !p.includes('"elementCount"') && !p.includes("일주론 자료"));
    }
    assert.match(formatMaterialsForPrompt(chart, "threeYears"), /신년 열두 달/);
  });
});

describe("깊이 감사", () => {
  it("MOCK golden은 치명이 없다", () => {
    const f = checkDepth(chart, secs).filter((x) => x.sev === "F");
    assert.deepEqual(f, []);
  });
  it("배정 근거가 본문에 하나도 없으면 치명", () => {
    const empty = { ...secs, money: "## 재물운\n\n돈은 중요해. 아껴 쓰면 좋아." };
    assert.ok(checkDepth(chart, empty).some((x) => x.sev === "F" && x.code === "근거 0개 반영" && x.section === "money"));
  });
  it("강도 3 근거가 빠지면 치명", () => {
    const strong = materialsForChapter(chart, "career").items.filter((e) => e.strength === 3);
    assert.ok(strong.length > 0);
    const text = "## 직업·성취운\n\n" + materialsForChapter(chart, "career").items.filter((e) => e.strength < 3).map((e) => e.plain).join("\n\n");
    const f = checkDepth(chart, { ...secs, career: text });
    assert.ok(f.some((x) => x.code === "강도3 근거 미반영" && x.section === "career"));
  });
  it("금지 신살·계산 없는 신살·미래 건강 예측·과거 단정", () => {
    const a = analysisOf(chart);
    const notCalc = ["도화", "역마", "화개"].find((n) => !a.sinsal.hits.some((h) => h.name === n))!;
    const py = a.pastYears[0].key.slice(5);
    const md = `## 건강운\n\n백호 기운이 있어. ${notCalc} 기운이 강해. 내년에 수술을 받게 될 거야. ${py}년에 크게 아팠어.`;
    const f = checkDepth(chart, { ...secs, health: md });
    const codes = f.filter((x) => x.sev === "F").map((x) => x.code);
    assert.ok(codes.includes("금지 신살"));
    assert.ok(codes.includes("계산 없는 신살"));
    assert.ok(codes.includes("건강 예측·병명"));
    if (Number(py) < chart.yearRoles.review) assert.ok(codes.includes("과거 단정"));
  });
  it("과거 연도는 '~했을 수 있어'면 단정이 아니다", () => {
    const a = analysisOf(chart);
    const py = a.pastYears[0].key.slice(5);
    const f = checkDepth(chart, { ...secs, health: `## 건강운\n\n${py}년 무렵 몸을 돌봐야 할 일이 생겼을 수 있어.` });
    assert.ok(!f.some((x) => x.code === "과거 단정"));
  });
  it("재료 문장 복사(8어절 이상)는 참고로 잡는다", () => {
    const plain = materialsForChapter(chart, "money").items[0].plain;
    assert.ok(copiedRun(plain, plain));
    assert.equal(copiedRun("전혀 다른 말만 쓴 문장이야.", plain), null);
  });
  it("isReflected: 키워드 또는 구별 낱말 3개 겹침", () => {
    const e = materialsForChapter(chart, "money").items[0];
    assert.ok(isReflected(e.plain, e));
    assert.ok(!isReflected("아무 상관 없는 문장", e));
  });
  it("같은 과거 연도가 3개 장 이상이면 참고", () => {
    const a = analysisOf(chart);
    const y = a.pastYears[0].key.slice(5);
    const spread = { ...secs, money: `## 재물운\n\n${y}년 무렵 돈이 흔들렸을 수 있어.`, career: `## 직업\n\n${y}년 무렵 일이 흔들렸을 수 있어.`, health: `## 건강\n\n${y}년 무렵 몸을 돌봤을 수 있어.` };
    assert.ok(checkDepth(chart, spread).some((x) => x.sev === "N" && x.code === "같은 과거 연도 3개 장 이상"));
  });
});
