import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { BlurredMonthCalendar } from "../src/components/BlurredMonthCalendar.tsx";

describe("샘플·달력 자산 자리", () => {
  it("BlurredMonthCalendar는 이미지 파일 없이 가짜 월 칸을 그린다", () => {
    const html = renderToStaticMarkup(
      createElement(BlurredMonthCalendar, {
        year: 2027,
        accent: "#C9A35B",
        mainColor: "#2B1E3F",
      }),
    );
    assert.match(html, /2027 월별 운세/);
    assert.match(html, /1월/);
    assert.match(html, /12월/);
    assert.doesNotMatch(html, /<img/i);
  });
});
