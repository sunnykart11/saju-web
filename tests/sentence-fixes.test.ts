import { test } from "node:test";
import assert from "node:assert/strict";
import { findBrokenSentences, findOrdinalGaps, renumberOrdinals } from "../src/lib/report/broken-sentence";
import { GENDER_WORDS, pastMonthFutureHit, stripGenderSentences } from "../src/lib/ai/code-fixes";
import { acceptableRewrite, applyRepairs, parseRepairResponse } from "../src/lib/report/sentence-repair";
import { postprocessSection } from "../src/lib/ai/postprocess";

test("끝맺음 없는 문장·연결 어미·어색한 접속 조각을 잡는다", () => {
  assert.equal(findBrokenSentences("2027년은 사람과 돈이 같이 들고 나는 해야. 3월·6월을 노려")[0]?.kind, "끝맺음 없는 문장");
  assert.equal(findBrokenSentences("원하는 기준을 정리하려면.")[0]?.kind, "연결 어미로 끝남");
  assert.equal(findBrokenSentences("지금 보면 네 방향을 다시 잡게 한 뒤 흔들림이었을 거야.")[0]?.kind, "어색한 접속 조각");
  assert.equal(findBrokenSentences("### 제목\n📜 근거 줄\n- 목록 줄\n**굵은 줄**\n정상 문장이야.").length, 0);
});

test("번호 목록이 건너뛰면 번호를 이어 붙인다", () => {
  const md = "### 강점\n첫 번째 강점은 추진력이야.\n세 번째는 신뢰야.\n네 번째는 깊이야.";
  assert.equal(findOrdinalGaps(md).length, 1);
  const fixed = renumberOrdinals(md);
  assert.match(fixed, /두 번째는 신뢰야/);
  assert.match(fixed, /세 번째는 깊이야/);
  assert.equal(findOrdinalGaps(fixed).length, 0);
});

test('"빨아들여·받아들여"의 아들은 성별 낱말이 아니다', () => {
  const s = "좋은 선배를 만나면 스펀지처럼 빨아들여. 조언도 잘 받아들여.";
  assert.equal(GENDER_WORDS.test(s), false);
  assert.equal(stripGenderSentences(s), s);
  assert.equal(GENDER_WORDS.test("아들일지 딸일지 궁금하지?"), true);
});

test('"부모님이나 형제"에 "계시다면"을 끼우지 않는다(60세 이상)', () => {
  const r = postprocessSection("부모님이나 형제와의 거리도 새 가족이 생기면 조정돼.", 62, { jobId: "marriage" });
  assert.doesNotMatch(r.markdown, /계시다면나/);
});

test("앞쪽에 과거형이 있어도 마지막 절이 미래·가능형이면 지난 달 미래형이다", () => {
  const past = new Set(["2027-02", "2027-03"]);
  assert.ok(pastMonthFutureHit("2026년 8월의 흔들림을 겪었기 때문에 2027년 2월과 3월의 조심할 달을 훨씬 담담하게 넘길 수 있어.", past, 2027, true));
  assert.equal(pastMonthFutureHit("2027년 2월에는 마음이 무거웠을 거야.", past, 2027, true), null);
});

test("문장 수리: 응답 파싱·수락 조건·적용", () => {
  const fixes = parseRepairResponse('{"fixes":[{"id":1,"text":"3월과 6월에 움직이면 좋아."},{"id":9,"text":"무시"}]}', [1, 2]);
  assert.equal(fixes.size, 1);
  assert.equal(acceptableRewrite("2027년 3월·6월을 노려", "3월과 6월에 움직이면 좋아."), true);
  assert.equal(acceptableRewrite("원래 문장이야.", "끝맺음 없음"), false);
  assert.equal(acceptableRewrite("원래 문장이야.", "이 장에서는 이렇게 해."), false);
  const r = applyRepairs("앞 문장이야. 3월·6월을 노려", [{ id: 1, line: 1, code: "깨진 문장", sentence: "3월·6월을 노려", before: "", after: "", fact: "" }], fixes);
  assert.equal(r.applied, 1);
  assert.match(r.markdown, /3월과 6월에 움직이면 좋아\./);
});
