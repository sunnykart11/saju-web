import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findDeletions, similarity } from "../src/lib/report/deletions.ts";

const A = "너는 기준이 분명해서 사람을 가리는 눈이 좋은 편이야.";
const B = "돈은 큰 한 번보다 꾸준히 쌓는 쪽에 힘이 실려 있어.";

describe("후처리 삭제 감사", () => {
  it("고쳐졌을 뿐인 문장은 삭제로 세지 않는다", () => {
    const r = findDeletions(`## 장\n\n${A} ${B}`, `## 장\n\n${A.replace("눈이", "눈도")} ${B}`);
    assert.equal(r.sentences.length, 0);
  });
  it("같은 문장이 두 번 나오면 둘째가 사라진 것을 '중복 문장'으로 보고하고 줄 번호를 남긴다", () => {
    const r = findDeletions(`## 장\n\n${A}\n\n${B}\n\n${A}`, `## 장\n\n${A}\n\n${B}`);
    assert.equal(r.sentences.length, 1);
    assert.equal(r.sentences[0].reason, "중복 문장");
    assert.equal(r.sentences[0].line, 7);
    assert.equal(r.paragraphs.length, 1, "문단이 통째로 사라졌다");
  });
  it("금지 용어·균형 설명·근접 중복의 이유를 가른다", () => {
    const jargon = "네 일간이 약해서 사람 앞에서 늘 조심스러운 편이야.";
    const balance = "쇠 기운이 많고 물 기운이 하나도 없어서 균형이 한쪽으로 기울어 있어.";
    const near = "너는 기준이 분명해서 사람을 가리는 눈이 아주 좋은 편이야.";
    const r = findDeletions(`## 장\n\n${A}\n\n${near}\n\n${jargon}\n\n${balance}\n\n${B}`, `## 장\n\n${A}\n\n${B}`);
    const reasons = Object.fromEntries(r.sentences.map((s) => [s.text.slice(0, 6), s.reason]));
    assert.equal(r.sentences.length, 3);
    assert.ok(r.byReason["근접 중복 문장"] === 1 && r.byReason["금지 용어"] === 1 && r.byReason["오행 균형 설명(담당 장이 아님)"] === 1, JSON.stringify(reasons));
  });
  it("제목·근거 줄·한마디·목록 줄은 보지 않는다", () => {
    const r = findDeletions(`## 장\n\n📜 근거: 甲庚이 만나는 자리야 그래서 이런 이야기가 되는 거야.\n\n✅ 아씨의 한마디: 조급해하지 말고 네 템포로 한 가지만 골라 실행해.\n\n${A}`, `## 장\n\n${A}`);
    assert.equal(r.sentences.length, 0);
  });
  it("similarity: 같으면 1, 전혀 다르면 낮다", () => {
    assert.equal(similarity(A, A), 1);
    assert.ok(similarity(A, B) < 0.4);
  });
});

describe("report:{id}:raw 저장", () => {
  it("saveRawBody/getRawBodies가 장별 원문을 해시로 저장·조회하고 장 하나를 지우면 그 원문만 사라진다", async () => {
    const { MemoryRedis } = await import("./helpers/memory-redis.ts");
    const store = await import("../src/lib/store.ts");
    const mem = new MemoryRedis();
    store.setRedisForTest(mem as never);
    try {
      await store.saveRawBody("o1", "money", "원문 A");
      await store.saveRawBody("o1", "career", "원문 B");
      assert.deepEqual(await store.getRawBodies("o1"), { money: "원문 A", career: "원문 B" });
      assert.deepEqual(await store.getRawBodies("없는주문"), {});
    } finally {
      store.setRedisForTest(null);
    }
  });
});
