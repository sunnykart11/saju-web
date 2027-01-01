import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RefundPage from "../src/app/refund/page.tsx";
import { DiscipleBust } from "../src/components/disciple/DiscipleFace.tsx";
import { HomeScreen } from "../src/components/disciple/HomeScreen.tsx";
import { SOON, SOON_MESSAGE } from "../src/components/disciple/SoonCards.tsx";
import { AI_NOTICE, LoginPanel } from "../src/components/disciple/LoginPanel.tsx";
import { SiteFooter } from "../src/components/SiteFooter.tsx";
import { DISCIPLE_IDS, DISCIPLES } from "../src/config/disciples.ts";
import { homeKind } from "../src/lib/home.ts";
import { loadRetryUrl, REPORT_RETRY, saveRetryUrl } from "../src/lib/pay-retry.ts";

const home = (at: string) => renderToStaticMarkup(createElement(HomeScreen, { now: new Date(at) }));
/** 스위치를 잠깐 바꿔 그린다 */
function withMode<T>(mode: string, run: () => T): T {
  const before = process.env.DISCIPLE_CHAT;
  process.env.DISCIPLE_CHAT = mode;
  try {
    return run();
  } finally {
    if (before === undefined) delete process.env.DISCIPLE_CHAT;
    else process.env.DISCIPLE_CHAT = before;
  }
}

describe("첫 화면 고르기", () => {
  it("상담소를 열었을 때만 새 첫 화면. 숨김·끔이면 지금 화면", () => {
    assert.equal(homeKind("open", {}), "shop");
    assert.equal(homeKind("hidden", {}), "reading");
    assert.equal(homeKind("off", {}), "reading");
  });
  it("연 뒤에는 광고(utm_*)·인스타그램 프로필 링크로 온 손님도 새 첫 화면. 열기 전과 끈 뒤에는 지금 화면", () => {
    const ad = { utm_source: "meta", utm_campaign: "newyear", fbclid: "x" };
    for (const query of [ad, { utm_source: "ig", utm_medium: "social", utm_content: "link_in_bio" }, { fbclid: "x" }]) assert.equal(homeKind("open", query), "shop");
    for (const mode of ["hidden", "off"] as const) assert.equal(homeKind(mode, ad), "reading");
  });
  it("초대 링크로 온 손님은 광고 표시가 붙어도 리포트를 받는 화면", () => {
    assert.equal(homeKind("open", { invite: "mom" }), "reading");
    assert.equal(homeKind("open", { invite: "mom", utm_source: "ig" }), "reading");
  });
});

describe("새 첫 화면", () => {
  const html = home("2027-01-02T12:00:00+09:00");
  const at = (s: string) => {
    const i = html.indexOf(s);
    assert.ok(i >= 0, s);
    return i;
  };

  it("가입 선물 → 홍련·다온·백운동자 → 혜안아씨 전체 사주 → 오픈 준비 중", () => {
    const order = ["가입하면 첫 질문 무료 · 복주머니 1개 증정", 'data-testid="home-reviews"', "혜안아씨의 제자들을 소개할게", "누구한테 물어볼래?", ">홍련<", ">다온<", ">백운동자<", "혜안아씨의 전체 사주", "첫 질문은 무료야", "곧 열려", "돈복이 터지는 시기", "이성을 사로잡는 나만의 매력"].map(at);
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.equal((html.match(/오픈 준비 중/g) ?? []).length, 2);
    for (const href of ["/ask/hong", "/ask/daon", "/ask/baek", "/lifetime", "/me"]) at(`href="${href}"`);
    assert.doesNotMatch(html.slice(at("곧 열려")), /href=/, "준비 중인 상품은 어디로도 가지 않는다");
  });

  it("곧 열려: 한 줄에 하나씩 그림이 카드를 다 채우고(돈복이 위), 조금만 흐리게 둔다. 누르면 '오픈 준비 중이야'가 뜬다(2027-01-01 사용자 결정)", () => {
    const section = html.slice(at("곧 열려"));
    assert.doesNotMatch(section, /grid-cols-2|오픈 준비 중이야/, "누르기 전에는 안내가 없다");
    assert.equal((section.match(/<button [^>]*aspect-\[8\/3\] w-full[^>]*data-testid="home-soon"/g) ?? []).length, 2);
    assert.deepEqual([...section.matchAll(/<img src="([^"]+)"[^>]*class="h-full w-full object-cover opacity-90 grayscale-\[25%\]"/g)].map((m) => m[1]), SOON.map((p) => p.img));
    for (const p of SOON) {
      const b = fs.readFileSync(`public${p.img}`);
      assert.equal(b.toString("latin1", 8, 16), "WEBPVP8 ", p.img);
      const [w, h] = [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      assert.ok(w >= 343 * 2.5 && Math.abs(w / h - 8 / 3) < 0.01 && b.length < 100 * 1024, `${p.img} ${w}x${h} ${b.length}`);
    }
    assert.equal(SOON_MESSAGE, "오픈 준비 중이야");
    const card = fs.readFileSync("src/components/disciple/SoonCards.tsx", "utf8");
    assert.match(card, /onClick=\{\(\) => setShown\(p\.id\)\}/);
    assert.match(card, /setTimeout\(\(\) => setShown\(null\), SHOW_MS\)/, "잠깐 뒤에 사라진다");
  });

  it("오른쪽 위는 '내 정보'이고 복주머니 수는 맨 위 띠에만 적는다. 만들던 리포트로 돌아가는 길은 제자들보다 위에 있다(2027-01-01 사용자 결정)", () => {
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    assert.match(header, /href="\/me"[^>]*>내 정보<\/a>/);
    assert.doesNotMatch(header, /복주머니/);
    const screen = fs.readFileSync("src/components/disciple/HomeScreen.tsx", "utf8");
    assert.ok(screen.indexOf("<LastReportLink />") < screen.indexOf("<h1"));
  });

  it("질문 하나의 값을 숫자로 적는다. 대화창 아래도 같은 문구이고, 값은 가격표에서 온다", () => {
    const text = html.replaceAll("<!-- -->", "");
    assert.match(text, /질문 하나에 <span[^>]*>복주머니 1개 · 990원<\/span>/);
    assert.ok(text.indexOf("복주머니 1개 · 990원") < text.indexOf(">홍련<"));
    const ask = fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8");
    assert.match(ask, /질문 하나에 복주머니 1개 · \{QUESTION_WON\}/);
    for (const f of ["AskScreen", "HomeScreen", "HomeTop", "AskOneLink"]) assert.doesNotMatch(fs.readFileSync(`src/components/disciple/${f}.tsx`, "utf8"), /[">`].*990원/, `${f}에 값을 직접 적지 않는다`);
  });

  it("홍련은 첫 화면에서 욕하지 않는다. 제자가 AI라는 안내는 첫 화면이 아니라 가입 창의 동의 칸 아래에 적는다(2027-01-01 사용자 결정)", () => {
    assert.match(html, /욕 주의/);
    assert.doesNotMatch(html, /존나|개뿔|지랄|미친|씨발|새끼/);
    assert.doesNotMatch(html, /제자들은 AI|AI야/);
    const join = renderToStaticMarkup(createElement(LoginPanel, { methods: { kakao: true, email: true }, back: "/me", accent: "#C9A35B", onDone() {} }));
    assert.equal(AI_NOTICE, "제자들은 AI야. 답은 재미와 참고로만 봐 줘.");
    const at = ["개인정보", AI_NOTICE, "카카오로 시작하기"].map((s) => join.indexOf(s));
    assert.ok(at.every((i) => i > 0) && at[0] < at[1] && at[1] < at[2], `${at}`);
  });

  it("제자 그림: 첫 화면에는 얼굴만, 대화창 맨 위에는 상반신까지. 대화창에는 AI라는 줄을 적지 않는다(2027-01-01 사용자 결정)", () => {
    /** webp(손실 압축) 그림의 크기 */
    const read = (url: string) => {
      const b = fs.readFileSync(`public${url}`);
      assert.equal(b.toString("latin1", 8, 16), "WEBPVP8 ", url);
      return { ratio: (b.readUInt16LE(26) & 0x3fff) / (b.readUInt16LE(28) & 0x3fff), wide: b.readUInt16LE(26) & 0x3fff, kb: b.length / 1024 };
    };
    for (const id of DISCIPLE_IDS) {
      const { face, bust, name } = DISCIPLES[id];
      assert.match(html, new RegExp(`data-who="${id}"[^>]*><span[^>]*><img src="${face}"`), name);
      assert.ok(!html.includes(bust), `${name}: 첫 화면에 상반신을 쓰지 않는다`);
      const top = renderToStaticMarkup(createElement(DiscipleBust, { id }));
      assert.ok(top.includes(`<img src="${bust}"`), name);
      assert.doesNotMatch(top, /AI/);
      const [f, b] = [read(face), read(bust)];
      assert.ok(f.ratio === 1 && f.wide >= 62 * 3 && f.kb < 20, `${name} 얼굴 ${JSON.stringify(f)}`);
      assert.ok(Math.abs(b.ratio - 16 / 9) < 0.01 && b.wide >= 343 * 2.5 && b.kb < 60, `${name} 상반신 ${JSON.stringify(b)}`);
    }
    assert.doesNotMatch(fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8"), /제자들은 AI/);
  });

  it("가격과 해는 들어온 시각으로: 자정에 14,900원 → 19,900원, 2월에도 같은 신년, 7월부터 다음 해", () => {
    assert.match(home("2026-12-31T23:59:59+09:00"), />14,900원</);
    assert.match(home("2027-01-01T00:00:00+09:00"), />19,900원</);
    // 마지막 하루에는 혜안아씨 카드 아래에 카운트다운, 자정부터는 없다
    assert.match(home("2026-12-31T21:31:19+09:00"), /data-testid="sale-strip"[\s\S]*오늘 밤 12시 지나면 19,900원으로 올라[\s\S]*02:28:41/);
    assert.doesNotMatch(home("2027-01-01T00:00:00+09:00"), /sale-strip|올라/);
    // 처음 팔던 값(34,900원)에 줄을 긋고 그 아래에 지금 값을 적는다(2027-01-01 사용자 결정)
    assert.match(home("2027-01-02T12:00:00+09:00"), /<s [^>]*>34,900원<\/s><b [^>]*>19,900원<\/b>/);
    for (const [when, year] of [["2026-12-31T23:59:59+09:00", 2027], ["2027-01-01T00:00:00+09:00", 2027], ["2027-06-30T12:00:00+09:00", 2027], ["2027-07-01T00:00:00+09:00", 2028]] as const) assert.match(home(when).replaceAll("<!-- -->", ""), new RegExp(`평생 흐름과 ${year}년 열두 달까지`), when);
    assert.doesNotMatch(html, /올해|내년|작년/);
  });
});

describe("첫 화면이 바뀐 뒤의 길과 안내", () => {
  it("결제를 다시 하러 가면 리포트의 결제 전 화면(/lifetime)으로 간다. 복주머니는 충전 화면으로", () => {
    const box = new Map<string, string>();
    const g = globalThis as { sessionStorage?: unknown };
    const before = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } });
    try {
      assert.equal(loadRetryUrl(), REPORT_RETRY);
      assert.equal(REPORT_RETRY, "/lifetime");
      saveRetryUrl("/pouch?back=/ask/daon");
      assert.equal(loadRetryUrl(), "/pouch?back=/ask/daon");
      saveRetryUrl("https://evil.example/pouch");
      assert.equal(loadRetryUrl(), "/lifetime");
    } finally {
      if (before) Object.defineProperty(globalThis, "sessionStorage", before);
      else delete g.sessionStorage;
    }
  });

  it("하단에는 약관 링크와 사업자 정보만 있고, 열었을 때만 회원 약관 링크와 복주머니 환불을 말한다", () => {
    const footer = (mode: string) => withMode(mode, () => renderToStaticMarkup(createElement(SiteFooter)));
    for (const mode of ["", "1"]) {
      const html = footer(mode);
      assert.doesNotMatch(html, /참고용|보장하지|법정대리인|만 14세|무료 상담|Anthropic/);
      for (const text of ["이용약관", "개인정보처리방침", "환불 규정", "사업자등록번호", "통신판매업 신고번호", "고객센터"]) assert.ok(html.includes(text), text);
    }
    assert.doesNotMatch(footer(""), /회원 약관/);
    assert.match(footer("1"), /href="\/member-terms"[^>]*>회원 약관/);
    const refund = (mode: string) => withMode(mode, () => renderToStaticMarkup(createElement(RefundPage)));
    assert.doesNotMatch(refund(""), /복주머니/);
    assert.match(refund("1"), /복주머니의 환불은 <a[^>]*href="\/member-terms"[^>]*>회원 약관<\/a> 제7조/);
  });
});
