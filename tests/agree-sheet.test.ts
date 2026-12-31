import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AGREE_ITEMS, AgreeSheet } from "../src/components/AgreeSheet.tsx";

const sheet = (invited: boolean) => renderToStaticMarkup(createElement(AgreeSheet, { invited, accent: "#C9A35B", onAgree: () => {}, onClose: () => {} })).replaceAll("<!-- -->", "");
const prepay = fs.readFileSync("src/components/PrePayScreen.tsx", "utf8").replaceAll("\r\n", "\n");
/** 함수 하나의 본문 */
const body = (name: string) => prepay.slice(prepay.indexOf(`function ${name}(`), prepay.indexOf("\n  }\n", prepay.indexOf(`function ${name}(`)));

describe("동의 창(결제 버튼을 동의 없이 눌렀을 때)", () => {
  it("화면의 체크 칸과 같은 두 항목과 [보기], 버튼은 하나. 초대받은 사람은 '받기'", () => {
    const html = sheet(false);
    assert.deepEqual(AGREE_ITEMS.map((it) => it.key), ["age", "terms"]);
    for (const it of AGREE_ITEMS) assert.ok(html.includes(it.label));
    assert.match(html, /<a href="\/terms" target="_blank"[^>]*>보기<\/a>/);
    assert.match(html, />모두 동의하고 결제하기<\/button>/);
    assert.match(sheet(true), />모두 동의하고 받기<\/button>/);
    assert.equal((html.match(/<button/g) ?? []).length, 2, "동의 버튼과 닫기뿐");
    assert.doesNotMatch(html, /checkbox|checked/, "미리 체크된 것처럼 보이는 칸을 두지 않는다");
  });

  it("동의는 손님이 누를 때만 생긴다: 처음에는 비어 있고, 창의 버튼만 두 항목을 체크하고 바로 결제로 간다", () => {
    assert.match(prepay, /useState<Record<AgreeKey, boolean>>\(\{ age: false, terms: false \}\)/);
    assert.match(body("agreeAndPay"), /setAgree\(\{ age: true, terms: true \}\);\s*setAsking\(false\);\s*goPay\(\);/);
    assert.match(prepay, /onAgree=\{agreeAndPay\} onClose=\{\(\) => setAsking\(false\)\}/);
    // 결제 버튼: 이미 체크했으면 창 없이 결제로, 아니면 창을 띄우고 거기서 멈춘다
    assert.match(body("handlePay"), /if \(agreedAll\) return goPay\(\);\s*trackAgreePrompt\(\);\s*setNotice\(null\);\s*setAsking\(true\);$/);
    assert.match(body("goPay"), /if \(onInvite\) return void onInvite\(\);[\s\S]*void onPay\(\);/);
    assert.doesNotMatch(prepay, /scrollIntoView/);
  });
});
