import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { Landing } from "../src/components/Landing.tsx";
import { PRODUCTS } from "../src/config/products.ts";
import { getCharacter } from "../src/config/characters.ts";

describe("첫 화면(2026-12-21)", () => {
  const html = renderToStaticMarkup(
    createElement(Landing, {
      product: PRODUCTS.lifetime,
      character: getCharacter("hyean")!,
      productTitle: "t",
      mainYear: 2027,
      onPickConcern: () => {},
    }),
  );

  it("아씨 이미지 바로 아래 첫 질문 → 고민 버튼 6개(후기는 첫 화면에 없다, 2026-12-22)", () => {
    const at = (s: string) => html.indexOf(s);
    assert.ok(at("hanbok-still.webp") >= 0);
    assert.ok(at("hanbok-still.webp") < at("요즘 가장 마음에 걸리는 게 뭐야?"));
    assert.ok(!html.includes('data-testid="landing-reviews"'), "후기는 첫 화면에서 뺐다");
    assert.equal((html.match(/data-testid="concern-button"/g) ?? []).length, 6);
    assert.match(html, /<h1 class="[^"]*whitespace-nowrap[^"]*">요즘 가장 마음에 걸리는 게 뭐야\?<\/h1>/, "첫 질문은 한 줄");
  });

  it("그 밖의 소개·미리보기는 없다", () => {
    for (const gone of ["열심히 사는데 왜 제자리 같을까", "답은 네가 태어난 날에 이미 있어", "유난히 힘들었던 때", "무엇을 알려주나", "landing-toc", "wallpaper-example", "쪽 리포트"]) {
      assert.ok(!html.includes(gone), gone);
    }
  });
});
