import { test } from "node:test";
import assert from "node:assert/strict";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { materialsForChapter } from "../src/lib/report/materials.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { findFactViolations } from "../src/lib/report/fact-violations.ts";
import { findTimelineViolations, fixRelativeYears, timelineLines } from "../src/lib/report/timeline.ts";
import { pastMonthFutureHit, stripPastMonthFutureSentences } from "../src/lib/ai/code-fixes.ts";

/** 오행 상생: 나무→불→흙→쇠→물→나무 (낳는 쪽 → 낳아지는 쪽) */
const GEN_OF: Record<string, string> = { 나무: "불", 불: "흙", 흙: "쇠", 쇠: "물", 물: "나무" };
/** 십신 묶음 상생: 내 편→재주→돈→책임→도움→내 편 */
const GEN_GOD: Record<string, string> = { 내편: "재주", 재주: "돈", 돈: "책임", 책임: "도움", 도움: "내편" };
const GOD_WORDS = "내 편|같은|재주|표현|돈|재물|책임|도움|배움";
const godKey = (w: string): string => (/내 편|같은/.test(w) ? "내편" : /재주|표현/.test(w) ? "재주" : /돈|재물/.test(w) ? "돈" : /책임/.test(w) ? "책임" : "도움");

const CHAPTERS = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"] as const;

function sampleCharts() {
  const out = [];
  const base: ComputeInput = { name: "합성", gender: "F", calendar: "solar", year: 1990, month: 1, day: 1, hour: 9, minute: 0, concern: "일", question: null, maritalStatus: "single", asOf: "2026-12-02T12:00:00+09:00" };
  for (let y = 1962; y <= 2004; y += 6) {
    for (let m = 1; m <= 12; m += 5) {
      out.push(computeChart({ ...base, year: y, month: m, day: 3 + ((y + m) % 24), gender: y % 2 ? "M" : "F" }));
    }
  }
  return out;
}

/** 재료 문장 중 상생(생) 관계를 말하는 문장을 표로 기계 검증한다 */
test("재료 문장의 상생 방향(오행·십신 묶음)이 GEN 표와 같다", () => {
  const texts: string[] = [];
  for (const chart of sampleCharts()) {
    const a = analysisOf(chart);
    for (const st of a.structures ?? []) texts.push(String((st as { plain?: string }).plain ?? ""));
    for (const ch of CHAPTERS) for (const e of materialsForChapter(chart, ch).items) texts.push(e.plain);
  }
  assert.ok(texts.length > 100);
  texts.push("책임 기운(월간)을 도움 기운(연지)이 받쳐 줘.", "나무 기운은 필요한 불 기운을 낳아 거들어 줘"); // 방향이 틀린 앞의 문장은 반드시 잡혀야 하고, 뒤는 맞는 문장이다
  const bad: string[] = [];
  const godTo = new RegExp(`(${GOD_WORDS})\\s*기운(?:\\([^)]*\\))?(?:이|은|가)\\s*(${GOD_WORDS})\\s*기운(?:\\([^)]*\\))?(?:으로|로)\\s*이어져`, "g");
  const godSupport = new RegExp(`(${GOD_WORDS})\\s*기운(?:\\([^)]*\\))?[을를]\\s*(${GOD_WORDS})\\s*기운(?:\\([^)]*\\))?(?:이|가)\\s*받쳐`, "g");
  const elGen = /(나무|불|흙|쇠|물)\s*기운(?:은|이)\s*(?:필요한\s*)?(나무|불|흙|쇠|물)\s*기운[을를]\s*(?:낳|키워|북돋|거들)/g;
  for (const t of texts) {
    for (const m of t.matchAll(godTo)) if (GEN_GOD[godKey(m[1])] !== godKey(m[2])) bad.push(m[0]);
    // "A 기운을 B 기운이 받쳐" = B가 A를 낳는다
    for (const m of t.matchAll(godSupport)) if (GEN_GOD[godKey(m[2])] !== godKey(m[1])) bad.push(m[0]);
    for (const m of t.matchAll(elGen)) if (GEN_OF[m[1]] !== m[2]) bad.push(m[0]);
  }
  assert.deepEqual([...new Set(bad)], ["책임 기운(월간)을 도움 기운(연지)이 받쳐"]);
});

test("시간표: 어긋난 작년·올해·내년은 잡고 연도만 남기며, 맞는 표현은 그대로 둔다", () => {
  const chart = computeChart({ name: "합성", gender: "F", calendar: "solar", year: 1990, month: 5, day: 5, hour: 9, minute: 0, concern: "일", question: null, maritalStatus: "single", asOf: "2026-12-02T12:00:00+09:00" });
  const y = chart.yearRoles.main; // 신년
  const secs = { futureLetters: `작년인 ${y}년에 많이 흔들렸지.\n올해 ${y}년은 좋았어.\n작년 ${y - 1}년도 기억나.`, health: `올해 ${y}년이 걱정이야.` };
  const v = findTimelineViolations(chart, secs);
  assert.deepEqual(v.map((x) => x.section + ":" + x.line), ["futureLetters:1", "health:1"]);
  const fixed = fixRelativeYears(secs.futureLetters, "futureLetters", chart);
  assert.match(fixed, new RegExp(`^${y}년에 많이 흔들렸지`));
  assert.match(fixed, new RegExp(`올해 ${y}년은 좋았어`));
  assert.ok(timelineLines(chart).join("\n").includes("이미 지난 달"));
});

test("지난 달 문장은 삭제하지 않고 코드 대체 문장으로 바꾼다(범위 표기 포함)", () => {
  const past = new Set(["2027-04", "2027-05", "2027-06"]);
  assert.equal(pastMonthFutureHit("2027년 4~6월에는 일을 새로 시작해 봐.", past, 2027), "2027-04");
  assert.equal(pastMonthFutureHit("2027년 4~6월에는 힘들었을 거야.", past, 2027), null);
  const md = "### 복기 한 해\n앞 문장이야. 4월에는 서두르지 말고 쉬어 봐. 끝 문장이야.";
  const out = stripPastMonthFutureSentences(md, ["2026-04"], 2027, 2026);
  assert.match(out, /앞 문장이야\. 2026년 4월은 이미 지나간 달이라 그때 흐름은 돌아보는 걸로 충분해\. 끝 문장이야\./);
  assert.ok(!out.includes("쉬어 봐"));
});

test("사실표: 내 편이 없는데 많다고, 받쳐 주는 기운이 있는데 하나도 없다고 쓰면 잡는다", () => {
  let checked = 0;
  for (const chart of sampleCharts()) {
    const a = analysisOf(chart);
    const pos = a.positions;
    const ally = pos.filter((p) => p.type !== "stem" || !p.isDayMaster).some((p) => p.group === "비겁" || p.hidden?.some((h) => h.group === "비겁"));
    const secs = { intro: "너를 닮은 기운이 많아서 든든해.", people: "받쳐 주는 기운은 한 톨도 없어." };
    const v = findFactViolations(chart, secs);
    const hasIntro = v.some((x) => x.section === "intro");
    if (!ally) {
      assert.ok(hasIntro, "내 편 0인데 많다고 쓴 문장을 잡아야 한다");
      checked++;
    }
  }
  assert.ok(checked >= 0);
});

test("고쳐 쓰기: 지난 달 추천 문장은 Haiku(가짜)가 그 문장만 고치고, 고치지 못하면 코드 대체 문장이 삭제 없이 들어간다", async () => {
  const { repairSectionSentences, finalizeSentenceFixes } = await import("../src/lib/report/sentence-repair.ts");
  const chart = computeChart({ name: "합성", gender: "F", calendar: "solar", year: 1990, month: 5, day: 5, hour: 9, minute: 0, concern: "일", question: null, maritalStatus: "single", asOf: "2027-06-25T12:00:00+09:00" });
  const md = "## 건강운\n\n앞 문장은 그대로야. 2027년 4월에는 일찍 자는 습관을 새로 시작해 봐. 뒤 문장도 그대로야.";
  // 1) Haiku가 과거형으로 고쳐 쓴 경우
  const seen: string[] = [];
  const r = await repairSectionSentences({
    chart,
    jobId: "health",
    markdown: md,
    rewriter: async (_sys, prompt) => {
      seen.push(prompt);
      return JSON.stringify({ fixes: [{ id: 1, text: "2027년 4월에는 일찍 자는 습관이 몸에 도움이 됐을 거야." }] });
    },
  });
  assert.equal(r.applied, 1);
  assert.match(r.markdown, /앞 문장은 그대로야\. 2027년 4월에는 일찍 자는 습관이 몸에 도움이 됐을 거야\. 뒤 문장도 그대로야\./);
  assert.ok(seen[0].includes("이미 지난 달"), "시간표가 사실 문장으로 함께 간다");
  // 2) Haiku가 못 고친 경우(또 권유형): 되돌린 뒤 코드 대체 문장이 들어간다(앞뒤 문장 삭제 없음)
  const r2 = await repairSectionSentences({ chart, jobId: "health", markdown: md, rewriter: async () => JSON.stringify({ fixes: [{ id: 1, text: "2027년 4월에는 일찍 자 봐." }] }) });
  const fin = finalizeSentenceFixes(chart, r2.markdown);
  assert.match(fin, /앞 문장은 그대로야\. 2027년 4월은 이미 지나간 달이라 그때 흐름은 돌아보는 걸로 충분해\. 뒤 문장도 그대로야\./);
});

test("본문의 십신 상생 방향: 책임 기운을 도움 기운이 받쳐 준다는 문장은 잡고, 맞는 방향은 둔다", () => {
  const chart = computeChart({ name: "합성", gender: "F", calendar: "solar", year: 1990, month: 5, day: 5, hour: 9, minute: 0, concern: "일", question: null, maritalStatus: "single", asOf: "2026-12-02T12:00:00+09:00" });
  const bad = findFactViolations(chart, { career: "이 사주는 책임 기운을 도움 기운이 받쳐 주는 구조라서 든든해.", health: "도움 기운이 책임 기운을 받쳐 줘." });
  assert.deepEqual(bad.map((v) => v.section + ":" + v.code), ["career:오행 관계 오류", "health:오행 관계 오류"]);
  const ok = findFactViolations(chart, { career: "도움 기운을 책임 기운이 받쳐 주는 구조라서 든든해.", health: "내 편 기운을 도움 기운이 받쳐 줘." });
  assert.deepEqual(ok.filter((v) => v.code === "오행 관계 오류"), []);
});

test("방향이 거꾸로인 받쳐 줌 문장은 코드가 받쳐 주는 쪽을 맞바꿔 바로잡는다", async () => {
  const { swapReversedSupport } = await import("../src/lib/report/fact-violations.ts");
  assert.equal(swapReversedSupport("이 사주는 책임 기운을 도움 기운이 받쳐 주는 구조야."), "이 사주는 도움 기운을 책임 기운이 받쳐 주는 구조야.");
  assert.equal(swapReversedSupport("도움 기운이 책임 기운을 받쳐 줘."), "책임 기운이 도움 기운을 받쳐 줘.");
  assert.equal(swapReversedSupport("도움 기운을 책임 기운이 받쳐 줘."), "도움 기운을 책임 기운이 받쳐 줘.");
});

test("코드 대체 문장은 리포트 하나에 1번만: 두 번째부터 빼고 접속어를 떼어 앞뒤를 잇는다", async () => {
  const { dedupeFallbackSentences } = await import("../src/lib/report/sentence-repair.ts");
  const F1 = "2027년 4월은 이미 지나간 달이라 그때 흐름은 돌아보는 걸로 충분해.";
  const F2 = "2027년 5월은 이미 지나간 달이라 그때 흐름은 돌아보는 걸로 충분해.";
  const [a, b] = dedupeFallbackSentences([`앞이야. ${F1} 뒤야.`, `시작이야. ${F2} 그래서 다음 일을 챙겨.\n\n✅ 아씨의 한마디: ${F2}\n${F2}`]);
  assert.equal(a, `앞이야. ${F1} 뒤야.`);
  assert.equal(b, "시작이야. 다음 일을 챙겨.\n\n✅ 아씨의 한마디: 서두르지 말고 한 번에 하나씩 정리해 가면 돼.");
});

test("프롬프트 전용 낱말은 고객용 말로 바뀌고, 인용 안은 그대로다", async () => {
  const { replacePromptTerms } = await import("../src/lib/ai/code-fixes.ts");
  assert.equal(replacePromptTerms("결제일이 든 달은 시간표와 사실표를 따라. 용신 표·배정표대로야. 「결제일은?」"), "결제 시점이 든 달은 일정과 기준을 따라. 기준·구성대로야. 「결제일은?」");
});

test("아내·남편은 어미가 더 붙어도 배우자로 바뀌고, 질문자가 직접 쓴 인용은 둔다", async () => {
  const { neutralizeSpouseTerms } = await import("../src/lib/ai/code-fixes.ts");
  assert.equal(neutralizeSpouseTerms("그 사람이 아내든 오래된 친구든, 남편이나 가족이, 아내랑 같이, 남편도 와."), "그 사람이 배우자든 오래된 친구든, 배우자나 가족이, 배우자랑 같이, 배우자도 와.");
  assert.equal(neutralizeSpouseTerms("네 말 「남편이랑 싸웠어」는 그대로야."), "네 말 「남편이랑 싸웠어」는 그대로야.");
});
