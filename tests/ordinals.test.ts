import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findOrdinalGaps, renumberOrdinals } from "../src/lib/report/broken-sentence.ts";

const gaps = (md: string) => findOrdinalGaps(md).length;

describe("번호 체계는 하나다(첫 번째·첫째·하나는)", () => {
  it("정상 목록은 건드리지 않는다: 네 첫 번째 강점은 … 네 번째는", () => {
    const md = "### 강점\n네 첫 번째 강점은 재주야.\n\n두 번째는 집중력이야.\n\n세 번째는 반듯함이야.\n\n네 번째는 온기야.";
    assert.equal(gaps(md), 0);
    assert.equal(renumberOrdinals(md), md);
  });
  it("번호 없는 도입(먼저·가장 먼저)이 1번이면 둘째·셋째로 이어도 정상", () => {
    assert.equal(gaps("### 약점과 주의\n먼저 미리보기에서 말한 약점부터 짚을게.\n\n둘째는 에너지야.\n\n셋째는 책임이야.\n\n넷째는 표현이야."), 0);
    assert.equal(gaps("### 주의할 점\n가장 먼저 조심할 건 야식이야.\n\n둘째는 피로야.\n\n셋째는 구조야."), 0);
  });
  it("셋째로 시작하면(도입 없음) 1부터 다시 매긴다", () => {
    const md = "### 주의할 점\n셋째는 수면이야.\n\n넷째는 야식이야.";
    assert.equal(gaps(md), 1);
    const fixed = renumberOrdinals(md);
    assert.match(fixed, /^### 주의할 점\n첫째는 수면이야\.\n\n둘째는 야식이야\./);
    assert.equal(gaps(fixed), 0);
  });
  it("같은 번호가 겹치면 이어 붙인다: 첫 번째 · 첫 번째", () => {
    const md = "### 강점\n첫 번째 강점은 재주야.\n\n첫 번째는 집중력이야.\n\n세 번째는 반듯함이야.";
    assert.equal(gaps(md), 1);
    const fixed = renumberOrdinals(md);
    assert.match(fixed, /첫 번째 강점은[\s\S]*두 번째는 집중력[\s\S]*세 번째는 반듯함/);
    assert.equal(gaps(fixed), 0);
  });
  it("체계가 섞이면 첫 표지의 체계로 맞춘다: 첫 번째 · 둘째 · 셋째", () => {
    const md = "### 강점\n첫 번째는 재주야.\n\n둘째는 집중력이야.\n\n셋째는 반듯함이야.";
    assert.equal(gaps(md), 1);
    const fixed = renumberOrdinals(md);
    assert.match(fixed, /첫 번째는 재주[\s\S]*두 번째는 집중력[\s\S]*세 번째는 반듯함/);
  });
  it("하나는/또 하나는도 같은 번호 체계: 도입 + 또 하나는 + 그리고는 정상, 하나는 뒤 셋째는 고친다", () => {
    assert.equal(gaps("### 주의할 점\n너의 가장 큰 함정은 말을 삼키는 거야.\n\n또 하나는 벌려 놓는 버릇이야."), 0);
    const md = "### 주의할 점\n하나는 야식이야.\n\n셋째는 구조야.";
    assert.equal(gaps(md), 1);
    assert.match(renumberOrdinals(md), /첫째는 야식이야\.\n\n둘째는 구조야/);
  });
  it("문장 머리의 '두 번째로 알맞은 달'·'첫째와 둘째 아이'는 번호가 아니다", () => {
    assert.equal(gaps("### 시기\n두 번째로 알맞은 달은 5월이야.\n\n세 번째로 알맞은 달은 7월이야."), 0);
    assert.equal(gaps("### 가정\n첫째와 둘째, 아이가 늘어난 뒤 리듬이 바뀌어."), 0);
  });
  it("문단 안에서 이어 쓴 번호도 센다: …야. 첫째는 A야. 셋째는 B야.", () => {
    const md = "### 과제\n앞으로의 과제는 크게 둘이야. 첫째는 장치를 만드는 거야. 셋째는 나누는 법이야.";
    assert.equal(gaps(md), 1);
    assert.match(renumberOrdinals(md), /첫째는 장치를 만드는 거야\. 둘째는 나누는 법이야/);
  });
  it("소제목이 달라지면 번호를 새로 센다", () => {
    assert.equal(gaps("### 강점\n첫 번째는 A야.\n\n두 번째는 B야.\n\n### 약점\n첫 번째는 C야.\n\n두 번째는 D야."), 0);
  });
});
