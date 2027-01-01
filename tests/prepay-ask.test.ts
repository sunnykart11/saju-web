import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AskOneLink, askOneLines } from "../src/components/disciple/AskOneLink.tsx";
import { PrePayScreen } from "../src/components/PrePayScreen.tsx";
import { getCharacter } from "../src/config/characters.ts";
import { giftQuestions, POUCH_UNIT_PRICE, QUESTION_WON } from "../src/config/pouch.ts";
import { priceInfo } from "../src/config/pricing.ts";
import { PRODUCTS } from "../src/config/products.ts";
import { DEFAULT_EXTRAS } from "../src/lib/birth.ts";
import type { MemberBirth } from "../src/lib/member/members.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import { buildPrePay } from "../src/lib/saju/pre-pay.ts";
import { buildPreview } from "../src/lib/saju/preview.ts";

const BIRTH: MemberBirth = { gender: "F", calendar: "solar", year: 1995, month: 3, day: 7, isLeapMonth: false, hour: 9, minute: 0 };
const QUESTION = "그 사람한테 먼저 연락해도 될까?";
const AT = "2026-12-24T12:00:00+09:00";

/** 결제 직전 화면 */
function screen(props: { askBirth?: MemberBirth | null; invited?: boolean; question?: string }): string {
  const question = props.question ?? QUESTION;
  const chart = computeChart({ name: "가명", gender: "F", calendar: "solar", year: 1995, month: 3, day: 7, hour: 9, minute: 0, concern: "사랑", question: question || null, maritalStatus: "unknown", asOf: AT });
  const preview = { ...buildPreview(chart), prepay: buildPrePay(chart, "h"), price: priceInfo("lifetime", new Date(AT))! };
  return renderToStaticMarkup(
    createElement(PrePayScreen, {
      product: PRODUCTS.lifetime,
      character: getCharacter("hyean")!,
      productTitle: "혜안아씨의 전체 사주",
      preview: preview as never,
      hash: "h",
      requestBody: { concern: "사랑", question },
      extras: DEFAULT_EXTRAS,
      onExtrasChange: () => {},
      onBack: () => {},
      onPay: () => {},
      onInvite: props.invited ? () => {} : undefined,
      askBirth: props.askBirth,
    }),
  );
}

describe("결제 직전 화면: 이 질문 하나만 990원", () => {
  it("값과 선물은 가격표에서 읽고, '첫 질문 무료'는 지금 가입하면 받을 때만 적는다", () => {
    assert.equal(QUESTION_WON, `${POUCH_UNIT_PRICE.toLocaleString("ko-KR")}원`);
    assert.deepEqual(askOneLines(QUESTION, true), ["이 질문 하나만 먼저 물어볼래?", "제자에게 질문 1개 990원 · 가입하면 첫 질문 무료"]);
    assert.deepEqual(askOneLines(QUESTION, false), ["이 질문 하나만 먼저 물어볼래?", "제자에게 질문 1개 990원"]);
    assert.equal(askOneLines("", true)[0], "궁금한 것 하나만 먼저 물어볼래?");
    assert.deepEqual([giftQuestions(1), giftQuestions(2)], ["첫 질문 무료", "질문 2개 무료"]);
    // 선물을 줄 수 있는지 아직 모르면 무료라고 하지 않는다
    assert.doesNotMatch(renderToStaticMarkup(createElement(AskOneLink, { birth: BIRTH, question: QUESTION })), /무료/);
  });

  it("결제 버튼 바로 아래에 있고 /ask로 간다. 질문과 생일은 주소에 싣지 않는다", () => {
    const html = screen({ askBirth: BIRTH });
    assert.ok(html.indexOf('data-testid="pay-button"') < html.indexOf('data-testid="ask-one"'));
    const link = html.match(/<a [^>]*data-testid="ask-one"[^>]*>/)![0];
    assert.match(link, /href="\/ask"/);
    assert.match(html, /이 질문 하나만 먼저 물어볼래\?/);
    assert.match(screen({ askBirth: BIRTH, question: "" }), /궁금한 것 하나만 먼저 물어볼래\?/);
  });

  it("제자 상담소가 닫혀 있거나 초대로 받는 사람에게는 없다", () => {
    for (const html of [screen({}), screen({ askBirth: null }), screen({ askBirth: BIRTH, invited: true })]) assert.doesNotMatch(html, /ask-one|제자에게/);
    // 열렸는지는 서버가 정해 내려 준다. 제자가 봐 줄 수 없는 만 14세 미만의 사주에서도 숨긴다
    for (const f of ["src/app/page.tsx", "src/app/[productId]/page.tsx"]) assert.match(fs.readFileSync(f, "utf8"), /askOpen=\{(?:mode|discipleMode\(\)) === "open"\}/);
    assert.match(fs.readFileSync("src/components/ProductFlow.tsx", "utf8"), /askBirth=\{askOpen && birth && !surelyTooYoung\(birth\) \? birth : null\}/);
  });

  it("들고 간 질문은 등록한 사주가 회원에게 옮겨진 다음에 보낸다(같은 잠금을 서로 막지 않게)", () => {
    const screen = fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8");
    // 가입 전에 듣던 답의 나머지를 받을 때도 같다
    for (const [from, call] of [["async function ask(", 'sendQuestion("/api/ask"'], ["async function hearRest(", '"/api/ask/rest"']]) {
      const start = screen.indexOf(from);
      const wait = screen.indexOf("await sendPeople()", start);
      assert.ok(start > 0 && wait > start && wait < screen.indexOf(call, start), call);
    }
  });
});
