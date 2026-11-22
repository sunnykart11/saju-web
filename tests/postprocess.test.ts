import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  inspectSectionIssues,
  postprocessSection,
} from "../src/lib/ai/postprocess.ts";

describe("postprocessSection — 점수·단정", () => {
  it("점수 노출을 감지하고 제거한다", () => {
    const raw = [
      "**요약**",
      "",
      "올해는 조심해.",
      "",
      "📜 근거: 일간 丙火, 월지 子水 정관, 점수 1",
      "",
      "✅ 아씨의 한마디: 천천히 가.",
    ].join("\n");
    const issues = inspectSectionIssues(raw);
    assert.ok(issues.some((i) => i.kind === "score_leak" && i.match.includes("점수")));
    const out = postprocessSection(raw, 30);
    assert.equal(/점수\s*\d+/.test(out), false);
    assert.match(out, /📜 근거:/);
    assert.match(out, /丙火/);
  });

  it("미래 단정 표현을 완화한다", () => {
    const raw = "3월에 이직할 거야. 그때가 터지는 달이야.";
    const issues = inspectSectionIssues(raw);
    assert.ok(issues.some((i) => i.kind === "definitive_future"));
    const out = postprocessSection(raw, 30);
    assert.equal(out.includes("할 거야"), false);
    assert.equal(out.includes("터지는 달이야"), false);
    assert.match(out, /하기 쉬워/);
    assert.match(out, /터지기 쉬운 달이야/);
  });

  it("나이 치환과 기존 금지도 유지", () => {
    const out = postprocessSection("썸이 오고 반드시 일어난다", 45);
    assert.match(out, /인연/);
    assert.match(out, /가능성이 크다/);
  });
});
