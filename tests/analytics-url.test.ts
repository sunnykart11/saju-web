import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scrubAnalyticsUrl } from "../src/lib/analytics-url.ts";

describe("scrubAnalyticsUrl", () => {
  it("리포트 주소: 주문번호를 가리고 열람 토큰을 지운다", () => {
    assert.equal(scrubAnalyticsUrl("https://x.kr/report/o_abc123?t=secret#ch3"), "https://x.kr/report/[orderId]");
  });
  it("결제 성공·실패 주소의 쿼리를 지운다", () => {
    assert.equal(scrubAnalyticsUrl("https://x.kr/pay/success?paymentKey=pk&orderId=o_1&amount=19900"), "https://x.kr/pay/success");
    assert.equal(scrubAnalyticsUrl("https://x.kr/pay/fail?code=X&message=m&orderId=o_1"), "https://x.kr/pay/fail");
  });
  it("개발 화면의 질문 쿼리도 지운다", () => {
    assert.equal(scrubAnalyticsUrl("https://x.kr/dev/waiting?q=%EC%A7%88%EB%AC%B8"), "https://x.kr/dev/waiting");
  });
  it("광고 유입 utm_* 값만 남기고 나머지 쿼리는 지운다", () => {
    assert.equal(
      scrubAnalyticsUrl("https://x.kr/?utm_source=meta&utm_campaign=newyear&fbclid=abc&t=secret"),
      "https://x.kr/?utm_source=meta&utm_campaign=newyear",
    );
    assert.equal(scrubAnalyticsUrl("https://x.kr/report/o_1?t=secret&utm_source=mail"), "https://x.kr/report/[orderId]?utm_source=mail");
  });
  it("일반 페이지는 그대로", () => {
    assert.equal(scrubAnalyticsUrl("https://x.kr/newyear"), "https://x.kr/newyear");
  });
});
