import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { Landing } from "../src/components/Landing.tsx";
import { PRODUCTS } from "../src/config/products.ts";
import { getCharacter } from "../src/config/characters.ts";
import { SECTION_ORDER, sectionTitle } from "../src/lib/report-v2/outline.ts";

describe("랜딩 '무엇을 알려주나'", () => {
  const html = renderToStaticMarkup(
    createElement(Landing, {
      product: PRODUCTS.lifetime,
      character: getCharacter("hyean")!,
      productTitle: "t",
      mainYear: 2027,
      onStart: () => {},
    }),
  );

  it("PDF 미리보기 → 배경화면 달력 → 목차 → 타자 문구 순서, 흐린 달력은 없다", () => {
    const at = (s: string) => html.indexOf(s);
    assert.ok(at("무엇을 알려주나") >= 0);
    assert.ok(at("무엇을 알려주나") < at("쪽 리포트"));
    assert.ok(at("쪽 리포트") < at('data-testid="wallpaper-example"'));
    assert.ok(at('data-testid="wallpaper-example"') < at('data-testid="landing-toc"'));
    assert.ok(at('data-testid="landing-toc"') < at("유난히 힘들었던 때"));
    assert.doesNotMatch(html, /월별 운세/);
  });

  it("목차는 리포트 순서표의 장을 모두 보여 준다", () => {
    for (const id of SECTION_ORDER) assert.ok(html.includes(sectionTitle(id, 2027)), id);
  });

  it("하단 버튼은 '무료로 먼저 맛보기'", () => {
    assert.match(html, /무료로 먼저 맛보기/);
  });
});
