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

  it("아씨 이미지 → 흐르는 후기(바로 보이는 후기로 먼저 그림) → 첫 질문 → 고민 버튼 6개", () => {
    const at = (s: string) => html.indexOf(s);
    assert.ok(at("hanbok-still.webp") >= 0);
    assert.ok(at("hanbok-still.webp") < at('data-testid="landing-reviews"'));
    assert.ok(at('data-testid="landing-reviews"') < at("요즘 가장 마음에 걸리는 게 뭐야?"));
    assert.ok(at("강*진") > 0, "서버 그림에도 후기가 있어 버튼이 늦게 밀려 내려가지 않는다");
    assert.equal((html.match(/data-testid="concern-button"/g) ?? []).length, 6);
  });

  it("그 밖의 소개·미리보기는 없다", () => {
    for (const gone of ["열심히 사는데 왜 제자리 같을까", "답은 네가 태어난 날에 이미 있어", "유난히 힘들었던 때", "무엇을 알려주나", "landing-toc", "wallpaper-example", "쪽 리포트"]) {
      assert.ok(!html.includes(gone), gone);
    }
  });
});
