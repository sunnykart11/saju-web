import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CORE_ADVICE, coreAdviceBlockForPrompt, findCoreAdviceReExplains } from "../src/lib/report/advice-themes.ts";

describe("핵심 조언 5개는 주인 장이 하나", () => {
  it("조언마다 주인 장 1개, 서로 다른 id", () => {
    assert.equal(CORE_ADVICE.length, 5);
    assert.equal(new Set(CORE_ADVICE.map((a) => a.id)).size, 5);
  });
  it("주인이 아닌 장의 한 줄 연결은 통과, 문단 재설명은 걸린다", () => {
    const ok = { career: "### 일\n재주를 밖으로 내놓는 게 핵심이야. 재주를 밖에 꺼내는 순간 길이 열려.", money: "### 돈\n돈 장면에서는 혼자 짊어지지 않는 게 결과로 보여." };
    assert.equal(findCoreAdviceReExplains(ok).length, 0);
    const bad = { money: "### 돈\n혼자 다 짊어지지 마. 책임을 나눠야 해. 부담을 분담하면 돈이 새지 않아." };
    assert.equal(findCoreAdviceReExplains(bad).length, 1);
  });
  it("프롬프트 줄에 주인 장과 연결만 하라는 지시가 들어간다", () => {
    const l = coreAdviceBlockForPrompt(["career", "money"]).join("\n");
    assert.match(l, /재주를 밖으로 내놓기/);
    assert.match(l, /되풀이하지 말고/);
  });
});
