/* 자율 반복 2·3단계: 일관성 검수·열두 달 다듬기 (AI 호출은 모의 call로 대신한다) */
process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import {
  findTraitRepeats,
  parseReviewIssues,
  pickParagraphsToRewrite,
  rewriteLooksSafe,
  runConsistencyReview,
  splitParagraphs,
  type ReviewCall,
  type ReviewIssue,
} from "../src/lib/report/consistency-review.ts";
import { polishLooksSafe, polishMonthBlocks } from "../src/lib/report/month-polish.ts";
import { monthLifeList } from "../src/lib/report/life-language.ts";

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

const LONG = (s: string) => `${s} 그래서 너는 이 흐름을 차분히 이어 가는 게 좋아.`;

describe("일관성 검수 부품", () => {
  it("문단 나누기: 제목·목록·근거 줄·열두 달 블록·짧은 줄은 뺀다", () => {
    const md = ["## 장", "### 전체 흐름", LONG("네 힘은 약한 편이라서 도움이 필요해."), "- 목록 줄", "📜 근거", "### 신년 열두 달", LONG("열두 달 안의 줄이야."), "**2027년 1월 · 좋은 달**", "짧은 줄"].join("\n");
    const ps = splitParagraphs("money", md);
    assert.equal(ps.length, 1);
    assert.equal(ps[0].title, "전체 흐름");
  });

  it("응답 해석: 없는 문단·일치한다는 이유·conflict false는 버리고, 인용이 문단에 없으면 문단 앞부분으로 대신한다", () => {
    const ps = splitParagraphs("money", ["### a", LONG("돈 바탕이 얇은 편이야. 그런데 돈이 넘쳐.")].join("\n"));
    const id = ps[0].id;
    const text = JSON.stringify({
      issues: [
        { para: id, kind: "fact", quote: "돈이 넘쳐", fact: "돈 얇음", conflict: true, reason: "돈 바탕이 얇은데 넘친다고 씀" },
        { para: id, kind: "fact", quote: "x", fact: "f", conflict: true, reason: "사실표와 일치하므로 문제 없음" },
        { para: id, kind: "year", quote: "x", fact: "f", conflict: false, reason: "어긋남" },
        { para: "nope:1", kind: "fact", quote: "x", fact: "f", conflict: true, reason: "어긋남" },
        { para: id, kind: "repeat", quote: "문단에 없는 인용", fact: "f", conflict: true, reason: "되풀이됨" },
      ],
    });
    const out = parseReviewIssues(text, ps);
    assert.equal(out.length, 2);
    assert.equal(out[0].quote, "돈이 넘쳐");
    assert.ok(ps[0].text.startsWith(out[1].quote.slice(0, 10)));
  });

  it("다시 쓸 문단 고르기: 심각한 종류 먼저, 장마다 1문단, 최대 4문단", () => {
    const mk = (jobId: string, n: number) => ({ id: `${jobId}:${n}`, jobId, line: n, text: LONG(`${jobId} ${n}`), title: "" });
    const paras = [mk("money", 1), mk("money", 2), mk("career", 1), mk("love", 1), mk("health", 1), mk("marriage", 1)];
    const issues: ReviewIssue[] = [
      { para: "money:1", kind: "repeat", quote: "", reason: "r" },
      { para: "money:2", kind: "fact", quote: "", reason: "r" },
      { para: "career:1", kind: "year", quote: "", reason: "r" },
      { para: "love:1", kind: "question", quote: "", reason: "r" },
      { para: "health:1", kind: "repeat", quote: "", reason: "r" },
      { para: "marriage:1", kind: "repeat", quote: "", reason: "r" },
    ];
    const picks = pickParagraphsToRewrite(issues, paras);
    assert.equal(picks.length, 4);
    assert.equal(new Set(picks.map((p) => p.para.jobId)).size, 4);
    assert.equal(picks[0].para.id, "money:2");
  });

  it("다시 쓴 문단 안전 검사: 길이·연도·달 보존, 줄바꿈·표식·작성 과정 말 금지", () => {
    const o = "2027년 5월에는 돈 이야기를 꺼내기 좋은 흐름이 열려 있으니 조건을 처음에 분명히 말해 둬.";
    assert.equal(rewriteLooksSafe(o, "2027년 5월에는 돈 이야기를 꺼내기 좋은 흐름이니 조건을 처음부터 분명히 말해 둬.").ok, true);
    assert.equal(rewriteLooksSafe(o, "2027년 6월에는 돈 이야기를 꺼내기 좋은 흐름이니 조건을 처음부터 분명히 말해 둬.").ok, false);
    assert.equal(rewriteLooksSafe(o, "짧아.").ok, false);
    assert.equal(rewriteLooksSafe(o, "2027년 5월에는 재료 문장대로 돈 이야기를 꺼내기 좋은 흐름이니 조건을 처음부터 분명히 말해 둬.").ok, false);
  });

  it("되풀이: 같은 성격 특성이 3개 장 이상이면 담당 장·명식·첫마디 밖의 문단을 지목한다(코드)", () => {
    const t = (job: string) => ({ id: `${job}:3`, jobId: job, line: 3, title: "", text: LONG("너는 혼자 짊어지고 도움을 못 청하는 사람이야.") });
    const out = findTraitRepeats([t("people_gaewoon"), t("career"), t("love"), t("myeongsik"), t("intro_letter")]);
    assert.deepEqual(out.map((i) => i.para).sort(), ["career:3", "love:3"]);
    assert.ok(out.every((i) => i.kind === "repeat" && i.source === "code"));
  });
});

describe("일관성 검수 실행(모의 호출)", () => {
  const chart = computeChart(BASE);
  const money = ["## 재물운", "### 전체 흐름", "너는 돈 바탕이 아주 두툼한 사람이라서 돈이 넘쳐 흘러. 그래서 한 번에 크게 벌려는 욕심을 부려도 되는 사람이야."].join("\n");

  it("검수가 걸린 문단만 다시 쓰고(최대 1번), 결과를 돌려준다", async () => {
    const calls: string[] = [];
    const call: ReviewCall = async ({ system }) => {
      calls.push(system.slice(0, 6));
      if (system.includes("일관성 검수자")) {
        const paras = splitParagraphs("money", money);
        return { text: JSON.stringify({ issues: [{ para: paras[0].id, kind: "fact", quote: "돈 바탕이 아주 두툼한", fact: "돈 얇음", conflict: true, reason: "돈 바탕은 얇은데 두툼하다고 씀" }] }), inputTokens: 10, outputTokens: 5, stopReason: "end_turn" };
      }
      return { text: JSON.stringify({ text: "너는 돈 바탕이 얇은 사람이라서 천천히 쌓아 가는 쪽이 맞아. 그래서 한 번에 크게 벌려는 욕심은 눌러 두는 게 좋은 사람이야." }), inputTokens: 10, outputTokens: 5, stopReason: "end_turn" };
    };
    const r = await runConsistencyReview({ chart, sections: { money }, call });
    assert.equal(calls.length, 2);
    assert.equal(r.status, "ok");
    assert.ok(r.updated.money && r.updated.money.includes("돈 바탕이 얇은 사람"), JSON.stringify(r.rewrites));
    assert.ok(r.updated.money.startsWith("## 재물운\n### 전체 흐름\n"), r.updated.money);
  });

  it("호출이 실패하면 던지지 않고 원문을 유지한다(failed)", async () => {
    const call: ReviewCall = async () => {
      throw new Error("anthropic 529");
    };
    const r = await runConsistencyReview({ chart, sections: { money }, call });
    assert.equal(r.status, "failed");
    assert.deepEqual(r.updated, {});
  });

  it("다시 쓴 문단이 안전 검사를 못 넘으면 채택하지 않는다", async () => {
    const call: ReviewCall = async ({ system }) =>
      system.includes("일관성 검수자")
        ? { text: JSON.stringify({ issues: [{ para: splitParagraphs("money", money)[0].id, kind: "fact", quote: "x", fact: "f", conflict: true, reason: "어긋남" }] }), inputTokens: 1, outputTokens: 1, stopReason: null }
        : { text: JSON.stringify({ text: "짧아." }), inputTokens: 1, outputTokens: 1, stopReason: null };
    const r = await runConsistencyReview({ chart, sections: { money }, call });
    assert.deepEqual(r.updated, {});
    assert.equal(r.rewrites[0]?.ok, false);
  });
});

describe("열두 달 다듬기(모의 호출)", () => {
  it("표식 문장은 글자 그대로 끝에 있어야 하고, 조심할 달에 좋은 방향 말을 쓰면 거절한다", () => {
    const chart = computeChart({ ...BASE, question: "이직은 언제 하는 게 좋을까?", concern: "일" });
    const rows = monthLifeList(chart).filter((m) => !m.past && !m.current);
    const marked = rows.find((m) => m.marker);
    assert.ok(marked, "표식 달이 있어야 한다");
    const body = marked!.text.slice(0, marked!.text.length - marked!.marker!.length).trim();
    assert.equal(polishLooksSafe(marked!, `${body} ${marked!.marker}`).ok, true);
    assert.equal(polishLooksSafe(marked!, `${body} 이 달을 눈여겨봐.`).ok, false);
    const bad = rows.find((m) => m.label === "조심할 달" && !m.marker);
    if (bad) assert.equal(polishLooksSafe(bad, "좋은 흐름이 열려 기회가 술술 풀려. 하던 일을 차분히 이어 가면서 한 가지만 다져 봐.").ok, false);
  });

  it("호출 실패는 코드 문장을 그대로 둔다", async () => {
    const chart = computeChart(BASE);
    const rows = monthLifeList(chart).filter((m) => !m.past && !m.current);
    const md = rows.map((m) => `**${m.ym} · ${m.label}**\n${m.text}`).join("\n\n");
    const r = await polishMonthBlocks({
      chart,
      threeYears: md,
      call: async () => {
        throw new Error("boom");
      },
    });
    assert.equal(r.status, "failed");
    assert.equal(r.updated, undefined);
  });
});

describe("열두 달 다듬기는 정보량을 줄이지 않는다(9번 사례: 두 문장이 한 문장으로 합쳐짐)", () => {
  it("코드 문장이 2문장 이상이면 한 문장으로 합친 결과는 거절", () => {
    const row = { ym: "2027-06", label: "조심할 달", dir: "조심", past: false, current: false, text: "일터에서 나눠야 할 몫이 자꾸 마음에 걸려. 하던 일을 차분히 이어 가면서 한 가지만 더 다져 봐.", marker: "", markerP: "", markerRank: null } as never;
    const merged = polishLooksSafe(row, "일터에서 나눠야 할 몫이 자꾸 신경 쓰이는 달이니, 하던 일은 차분히 이어 가면서 한 가지만 더 단단히 다져 봐.");
    assert.equal(merged.ok, false);
    assert.match(merged.why ?? "", /문장 수/);
    assert.equal(polishLooksSafe(row, "일터에서 나눠야 할 몫이 자꾸 신경 쓰여. 하던 일은 차분히 이어 가면서 한 가지만 더 단단히 다져 봐.").ok, true);
  });
});
