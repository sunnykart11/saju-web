import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inspectSectionIssues } from "../src/lib/ai/postprocess.ts";
import {
  applySentenceRewrites,
  buildStyleRewriteUserPrompt,
  collectCorrectableSentences,
  isAcceptableRewrite,
  parseStyleRewriteResponse,
  sentenceHasCorrectableIssue,
} from "../src/lib/ai/style-rewrite.ts";

describe("style-rewrite", () => {
  it("근거 줄·제목은 교정 후보에서 빼고 본문 위반 문장만 고른다", () => {
    const md = [
      "## 재물운",
      "작년에 상관이 세게 들어왔을 거야.",
      "지금은 흐름이 잔잔해.",
      "",
      "📜 근거: 월지 子水 정관, 巳火",
    ].join("\n");
    const sentences = collectCorrectableSentences(md);
    assert.equal(sentences.length, 1);
    assert.match(sentences[0].text, /상관/);
    assert.equal(sentences[0].next, "지금은 흐름이 잔잔해.");
    assert.ok(!sentences.some((s) => s.text.includes("巳火") && s.text.includes("근거")));
  });

  it("프롬프트에 규칙·앞뒤 문맥이 들어간다", () => {
    const sentences = collectCorrectableSentences(
      "작년은 달궈지는 한 해였을 거야. 지금은 잔잔해.",
    );
    assert.equal(sentences.length, 1);
    const prompt = buildStyleRewriteUserPrompt(sentences);
    assert.match(prompt, /였을 수 있어/);
    assert.match(prompt, /할 필요가 있는 달이야/);
    assert.match(prompt, /하는 편이 좋은 달이야/);
    assert.match(prompt, /앞:/);
    assert.match(prompt, /뒤:/);
    assert.match(prompt, /대상:/);
    assert.match(prompt, /지금은 잔잔해/);
  });

  it("JSON 응답을 적용하고 재검사하면 경고가 줄어든다", () => {
    const md = "작년은 달궈지는 한 해였을 거야.\n3월에 이직할 거야.";
    const sentences = collectCorrectableSentences(md);
    assert.equal(sentences.length, 2);
    const raw = JSON.stringify({
      fixes: [
        { id: 0, text: "작년은 달궈지는 한 해였을 수 있어." },
        { id: 1, text: "3월에 이직하기 좋은 흐름이 강해." },
      ],
    });
    const fixes = parseStyleRewriteResponse(
      raw,
      sentences.map((s) => s.id),
    );
    const { markdown, rewrites } = applySentenceRewrites(md, sentences, fixes);
    assert.equal(rewrites.length, 2);
    assert.equal(inspectSectionIssues(markdown).length, 0);
    assert.ok(!sentenceHasCorrectableIssue(markdown.split("\n")[0]));
  });

  it("코드펜스·잡문이 있어도 JSON을 파싱한다", () => {
    const map = parseStyleRewriteResponse(
      '여기 JSON:\n```json\n{"fixes":[{"id":1,"text":"고친 문장이야."}]}\n```\n끝',
      [1],
    );
    assert.equal(map.get(1), "고친 문장이야.");
  });

  it("문장이 늘거나 다음 문장을 끌어오면 교정을 버린다", () => {
    const before = "시련이 유독 많았을 거야.";
    const badDup = "시련이 유독 많았을 수도 있어. 시련이 유독 많았을 거야.";
    const next = "그래도 너는 버텼어.";
    assert.equal(isAcceptableRewrite(before, badDup, next), false);
    assert.equal(
      isAcceptableRewrite(before, "시련이 유독 많았을 수도 있어. 그래도 너는 버텼어.", next),
      false,
    );
    assert.equal(isAcceptableRewrite(before, "시련이 유독 많았을 수도 있어.", next), true);

    const md = before;
    const sentences = collectCorrectableSentences(md);
    const { rewrites } = applySentenceRewrites(
      md,
      sentences,
      new Map([[0, badDup]]),
    );
    assert.equal(rewrites.length, 0);
  });

  it("마크다운 서식을 깨거나 새 단정·금지 용어가 남으면 원문 유지", () => {
    const bold = "**상관이 세게 들어왔어.**";
    assert.equal(isAcceptableRewrite(bold, "상관이 세게 들어왔어.", ""), false);
    assert.equal(
      isAcceptableRewrite(bold, "**표현력이 세게 들어왔어.**", ""),
      true,
    );
    assert.equal(
      isAcceptableRewrite("3월 흐름이 잔잔해.", "3월에 기회가 오는 달이야.", ""),
      false,
    );
    assert.equal(
      isAcceptableRewrite("상관이 세게 들어왔어.", "식신이 세게 들어왔어.", ""),
      false,
    );
    const md = "4월에 날짜를 잡아. 4월에 날짜를 잡아.";
    const sentences = collectCorrectableSentences("상관이 세게 들어왔어.");
    const { markdown, rewrites } = applySentenceRewrites(
      "상관이 세게 들어왔어.",
      sentences,
      new Map([[0, "식신이 세게 들어왔어."]]),
    );
    assert.equal(rewrites.length, 0);
    assert.equal(markdown, "상관이 세게 들어왔어.");
    assert.ok(md.includes("4월에 날짜를 잡아."));
  });

  it("뒤 문장과 같은 설명을 반복하면 버린다", () => {
    const before = "아직 늦지 않았을 거야.";
    const next = "아직 늦지 않았어. 지금 움직여.";
    assert.equal(
      isAcceptableRewrite(before, "아직 늦지 않았어.", next),
      false,
    );
  });

  it("확대된 교정 대상(internal_name·d_day·meta_rule·일간·definitive_review)을 수집하고 meta_rule은 통째 삭제 허용", () => {
    const md = [
      "너는 경금 일간이라 단단해.",
      "미리보기의 D-278은 이날을 가리켰어.",
      "CORE 기준으로 이직이 좋아.",
      "달별 흐름을 보자. 지나간 달은 회고로, 앞으로 올 달은 흐름으로 읽어 줘.",
      "집에 오면 지치는 날이 있었을 거야.",
    ].join("\n");
    const sentences = collectCorrectableSentences(md);
    assert.equal(sentences.length, 5);
    assert.equal(isAcceptableRewrite("지나간 달은 회고로 읽어 줘.", "", ""), true);
    assert.equal(isAcceptableRewrite("너는 경금 일간이라 단단해.", "", ""), false);

    const raw = JSON.stringify({
      fixes: [
        { id: 0, text: "너는 타고난 경금 기운이라 단단해." },
        { id: 1, text: "2027년 8월 31일에 큰 물길이 바뀌어." },
        { id: 2, text: "흐름상 이직을 준비하기 좋아." },
        { id: 3, text: "" },
        { id: 4, text: "집에 오면 지치는 날이 있었을 수 있어." },
      ],
    });
    const fixes = parseStyleRewriteResponse(
      raw,
      sentences.map((s) => s.id),
    );
    const { markdown, rewrites } = applySentenceRewrites(md, sentences, fixes);
    assert.equal(rewrites.length, 5);
    assert.equal(markdown.includes("읽어 줘"), false);
    assert.ok(markdown.includes("달별 흐름을 보자."));
    assert.equal(inspectSectionIssues(markdown).length, 0);
  });
});

