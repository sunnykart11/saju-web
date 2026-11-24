import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BODY_JARGON,
  DEFINITIVE_FUTURE,
  DEFINITIVE_REVIEW,
  ELEMENT_HANJA,
  SCORE_LEAK,
} from "../src/lib/ai/forbidden-phrases.ts";
import { inspectSectionIssues } from "../src/lib/ai/postprocess.ts";

describe("forbidden-phrases 목록", () => {
  it("십신·용신·원국·일간·신살 용어가 BODY_JARGON에 있다", () => {
    for (const term of ["상관", "용신", "원국", "일간", "화개", "정인", "비견"] as const) {
      assert.ok((BODY_JARGON as readonly string[]).includes(term));
    }
  });

  it("오행 한자·반만 바뀐 표기를 잡고 월 이름(계사월)은 통과한다", () => {
    ELEMENT_HANJA.lastIndex = 0;
    assert.equal(ELEMENT_HANJA.test("본문 巳火"), true);
    ELEMENT_HANJA.lastIndex = 0;
    assert.equal(ELEMENT_HANJA.test("庚금이 들어와"), true);
    ELEMENT_HANJA.lastIndex = 0;
    assert.equal(ELEMENT_HANJA.test("계사월이 들어와"), false);
  });

  it("점수·D-day·복기/미래 단정 정규식이 목록에 있다", () => {
    assert.ok(SCORE_LEAK.length >= 1);
    assert.ok(SCORE_LEAK.some((re) => {
      re.lastIndex = 0;
      return re.test("점수가 낮다");
    }));
    assert.ok(DEFINITIVE_REVIEW.some((re) => re.test("한 해였을 거야")));
    assert.ok(DEFINITIVE_FUTURE.some((re) => re.test("이직할 거야")));
    assert.ok(DEFINITIVE_FUTURE.some((re) => re.test("첫 단추는 여기서 끼워져")));
    const issues = inspectSectionIssues("물길이 바뀌는 날까지 D-412");
    assert.ok(issues.some((i) => i.kind === "d_day"));
  });


  it("근거 줄의 용어는 이슈가 아니고 본문만 잡는다", () => {
    const md = [
      "속은 계속 달궈지는 한 해였을 수 있어.",
      "📜 근거: 원국 巳火, 癸水 상관",
      "첫 단추를 끼우기 좋은 달이야.",
    ].join("\n");
    const issues = inspectSectionIssues(md);
    assert.equal(
      issues.some((i) => i.kind === "body_jargon" || i.kind === "element_hanja"),
      false,
    );
  });
});
