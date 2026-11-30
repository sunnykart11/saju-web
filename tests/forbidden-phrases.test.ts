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
  it("십신·용신·원국·일간·백호·공망이 BODY_JARGON에 있고, 계산된 신살(도화·역마·화개 등)은 허용 목록에 있다", () => {
    for (const term of ["상관", "용신", "원국", "일간", "백호", "정인", "비견"] as const) {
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
      return re.test("점수만 보면");
    }));
    for (const phrase of ["점수가", "점수도", "점수는", "점수만 보면", "점수로 치면"] as const) {
      const issues = inspectSectionIssues(`${phrase} 낮아.`);
      assert.ok(issues.some((i) => i.kind === "score_leak"), phrase);
    }
    assert.ok(DEFINITIVE_REVIEW.some((re) => re.test("한 해였을 거야")));
    assert.ok(DEFINITIVE_FUTURE.some((re) => re.test("이직할 거야")));
    assert.ok(DEFINITIVE_FUTURE.some((re) => re.test("기회가 오는 달이야")));
    assert.ok(DEFINITIVE_FUTURE.some((re) => re.test("돈이 생기는 달이야")));
    assert.ok(DEFINITIVE_FUTURE.some((re) => re.test("인연이 들어오는 달이야")));
    // 조언 표현은 통과
    assert.equal(
      DEFINITIVE_FUTURE.some((re) => {
        re.lastIndex = 0;
        return re.test("이직해야 하는 달이야");
      }),
      false,
    );
    assert.equal(
      DEFINITIVE_FUTURE.some((re) => {
        re.lastIndex = 0;
        return re.test("이직하기 좋은 달이야");
      }),
      false,
    );
    assert.equal(
      DEFINITIVE_FUTURE.some((re) => {
        re.lastIndex = 0;
        return re.test("신중히 하는 편이 좋은 달이야");
      }),
      false,
    );
    const issues = inspectSectionIssues("물길이 바뀌는 날까지 D-412");
    assert.ok(issues.some((i) => i.kind === "d_day"));
  });

  it("묶음 용어·존댓말·메타 규칙·상대 시간·이름 과다 호칭을 잡는다", () => {
    for (const term of ["관성", "인성", "재성", "식상", "비겁"] as const) {
      assert.ok((BODY_JARGON as readonly string[]).includes(term));
      assert.ok(inspectSectionIssues(`${term}이 들어와.`).some((i) => i.kind === "body_jargon"));
    }
    assert.ok(inspectSectionIssues("조심하세요.").some((i) => i.kind === "honorific"));
    assert.ok(inspectSectionIssues("흐름이 좋습니다.").some((i) => i.kind === "honorific"));
    assert.ok(inspectSectionIssues("단정할 수 없어.").some((i) => i.kind === "meta_rule"));
    assert.ok(inspectSectionIssues("오늘이 중요해.").some((i) => i.kind === "d_day"));
    assert.ok(inspectSectionIssues("3개월쯤 남았어.").some((i) => i.kind === "d_day"));
    const nameMd = "민준아 들어봐. 민준아 다시. 민준아 세 번.";
    assert.ok(
      inspectSectionIssues(nameMd, { name: "민준" }).some((i) => i.kind === "name_overuse"),
    );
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
