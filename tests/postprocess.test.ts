import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  inspectSectionIssues,
  postprocessSection,
  splitEvidenceLines,
} from "../src/lib/ai/postprocess.ts";

describe("postprocessSection — 문장 규칙 검사(경고만)", () => {
  it("근거 줄은 검사에서 빼고 본문의 십신·한자 오행을 잡는다", () => {
    const raw = [
      "본문에 巳火가 들어와 상관으로 흔들릴 수 있어.",
      "",
      "📜 근거: 일간 丙火, 월지 子水 정관, 巳火",
      "",
      "✅ 아씨의 한마디: 천천히.",
    ].join("\n");
    const { body, evidence } = splitEvidenceLines(raw);
    assert.match(evidence[0] ?? "", /巳火/);
    assert.equal(body.includes("📜"), false);
    const issues = inspectSectionIssues(raw);
    assert.ok(issues.some((i) => i.kind === "element_hanja" && i.match === "巳火"));
    assert.ok(issues.some((i) => i.kind === "body_jargon" && i.match === "상관"));
    // 자동 수정하지 않음
    const { markdown, styleIssues } = postprocessSection(raw, 30);
    assert.match(markdown, /巳火/);
    assert.ok(styleIssues.length >= 2);
  });

  it("점수 노출·복기/미래 단정을 잡는다", () => {
    const raw = "작년은 달궈지는 한 해였을 거야. 3월에 이직할 거야. 점수 1.";
    const issues = inspectSectionIssues(raw);
    assert.ok(issues.some((i) => i.kind === "definitive_review"));
    assert.ok(issues.some((i) => i.kind === "definitive_future"));
    assert.ok(issues.some((i) => i.kind === "score_leak"));
    const { markdown } = postprocessSection(raw, 30);
    assert.match(markdown, /였을 거야/);
    assert.match(markdown, /할 거야/);
  });

  it("나이 치환과 기존 금지는 여전히 고친다", () => {
    const { markdown } = postprocessSection("썸이 오고 반드시 일어난다", 45);
    assert.match(markdown, /인연/);
    assert.match(markdown, /가능성이 크다/);
  });
});
