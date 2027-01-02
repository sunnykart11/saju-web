import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  metaPixelBaseCode,
  metaPixelLoadAllowed,
  metaPixelPageViewAllowed,
  trackMeta,
  trackMetaPurchaseOnce,
  validMetaPixelId,
} from "../src/lib/metaPixel.ts";

type Call = unknown[];

/** 브라우저 흉내: window.fbq(불러온 상태)와 sessionStorage */
function fakeBrowser(opts: { loaded: boolean } = { loaded: true }) {
  const calls: Call[] = [];
  const store = new Map<string, string>();
  const fbq = Object.assign((...args: unknown[]) => void calls.push(args), opts.loaded ? { callMethod: () => {} } : {});
  const g = globalThis as Record<string, unknown>;
  g.window = { fbq };
  g.sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
  return { calls, store };
}

describe("Meta 픽셀 경로 제한", () => {
  it("/report·/dev는 불러오지 않고, /pay는 자동 PageView만 뺀다", () => {
    assert.equal(metaPixelLoadAllowed("/report/o_abc"), false);
    assert.equal(metaPixelLoadAllowed("/dev/waiting"), false);
    assert.equal(metaPixelLoadAllowed("/pay/success"), true);
    assert.equal(metaPixelPageViewAllowed("/pay/success"), false);
    assert.equal(metaPixelPageViewAllowed("/"), true);
    assert.equal(metaPixelPageViewAllowed("/privacy"), true);
    assert.equal(metaPixelPageViewAllowed("/reporting"), true);
  });

  it("픽셀 ID는 숫자만 받는다(스크립트에 그대로 들어가므로)", () => {
    assert.equal(validMetaPixelId(" 1454015149796418 "), "1454015149796418");
    assert.equal(validMetaPixelId("1454');alert(1);//"), null);
    assert.equal(validMetaPixelId(undefined), null);
  });

  it("기본 코드: autoConfig·자동 PushState PageView를 끄고, 경로를 보고 PageView", () => {
    const code = metaPixelBaseCode("1454015149796418");
    assert.match(code, /fbq\.disablePushState=true/);
    assert.match(code, /fbq\('set','autoConfig',false,'1454015149796418'\)/);
    assert.match(code, /fbq\('init','1454015149796418'\)/);
    assert.ok(code.indexOf("disablePushState") < code.indexOf("fbq('init'"));
    assert.doesNotThrow(() => new Function(code));
  });
});

describe("trackMeta 래퍼", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).sessionStorage;
  });

  it("window.fbq가 없으면 에러 없이 false", () => {
    (globalThis as Record<string, unknown>).window = {};
    assert.equal(trackMeta("PageView"), false);
    assert.equal(trackMeta("ViewContent", { content_name: "x", value: 1, currency: "KRW" }), false);
  });

  it("값은 상품명·금액·통화만 그대로 넘긴다", () => {
    const { calls } = fakeBrowser();
    trackMeta("InitiateCheckout", { content_name: "혜안아씨의 2027 신년운세 · 평생사주 총운", value: 34900, currency: "KRW" });
    assert.deepEqual(calls[0], ["track", "InitiateCheckout", { content_name: "혜안아씨의 2027 신년운세 · 평생사주 총운", value: 34900, currency: "KRW" }]);
  });
});

describe("Purchase 주문당 1회", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).sessionStorage;
  });

  it("같은 주문은 두 번째부터 보내지 않고, eventID는 주문번호", async () => {
    const { calls } = fakeBrowser();
    assert.equal(await trackMetaPurchaseOnce({ orderId: "o_1", contentName: "상품", value: 34900 }), true);
    assert.equal(await trackMetaPurchaseOnce({ orderId: "o_1", contentName: "상품", value: 34900 }), false);
    const purchases = calls.filter((c) => c[1] === "Purchase");
    assert.equal(purchases.length, 1);
    assert.deepEqual(purchases[0], ["track", "Purchase", { content_name: "상품", value: 34900, currency: "KRW" }, { eventID: "o_1" }]);
  });

  it("픽셀 스크립트가 아직 안 불러졌으면(대기열 상태) 보내지 않는다 — 리포트 주소로 넘어간 뒤 전송되지 않게", async () => {
    const { calls, store } = fakeBrowser({ loaded: false });
    assert.equal(await trackMetaPurchaseOnce({ orderId: "o_2", contentName: "상품", value: 34900 }), false);
    assert.equal(calls.length, 0);
    assert.equal(store.size, 0);
  });
});

describe("Meta Lead(정보 입력 완료)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).sessionStorage;
  });
  it("세션당 한 번, 상품명·분류만(금액·입력값 없음), 픽셀이 꺼져 있으면 보내지 않고 기록도 안 한다", async () => {
    const { trackMetaLeadOnce } = await import("../src/lib/metaPixel.ts");
    const off = fakeBrowser();
    (globalThis as Record<string, unknown>).window = {};
    assert.equal(trackMetaLeadOnce("혜안아씨의 2027 신년운세"), false);
    assert.equal(off.store.size, 0, "픽셀이 꺼져 있으면(12-22 전·ID 없음) 기록하지 않는다");
    const { calls } = fakeBrowser();
    assert.equal(trackMetaLeadOnce("혜안아씨의 2027 신년운세"), true);
    assert.equal(trackMetaLeadOnce("혜안아씨의 2027 신년운세"), false);
    assert.deepEqual(calls, [["track", "Lead", { content_name: "혜안아씨의 2027 신년운세", content_category: "saju" }]]);
  });

  it("입력을 마칠 때(무료 상담 [응, 알려줘]·건너뛰기) 보낸다", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("src/components/IntakeSteps.tsx", "utf8");
    const finish = src.slice(src.indexOf("function finish"), src.indexOf("const line ="));
    assert.ok(finish.includes("trackMetaLeadOnce(productTitle)"));
  });

  it("제자에게 첫 질문을 보낼 때도 보낸다. 전체 사주까지 둘 다 해도 한 번, 질문과 제자는 보내지 않는다", async () => {
    const { trackMetaLeadOnce } = await import("../src/lib/metaPixel.ts");
    const { calls } = fakeBrowser();
    assert.equal(trackMetaLeadOnce("제자 상담소"), true);
    assert.equal(trackMetaLeadOnce("혜안아씨의 2027 신년운세"), false);
    assert.deepEqual(calls, [["track", "Lead", { content_name: "제자 상담소", content_category: "saju" }]]);
    const fs = await import("node:fs");
    const src = fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8").replaceAll("\r\n", "\n");
    const send = src.slice(src.indexOf("  function send("), src.indexOf("  /** 카카오로 넘어가기 직전"));
    // 이어서 묻는 회원은 빼고, 답하지 않을 글(위기·빈말)을 거른 뒤, 답을 받기 전에
    assert.match(send, /if \(!talks\.current\) trackMetaLeadOnce\("제자 상담소"\);/);
    const order = ["isCrisis(question)", 'trackAskStep("ask_send")', "trackMetaLeadOnce", "me?.member", "askGuest(question)"].map((s) => send.indexOf(s));
    assert.ok(order.every((at, i) => at >= 0 && (i === 0 || order[i - 1] < at)), order.join());
  });
});

describe("ViewContent는 픽셀이 뜰 때까지 기다렸다 보낸다", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
  });
  it("fbq가 늦게 생겨도 보내고, 끝내 없으면 false", async () => {
    const { trackMetaWhenLoaded } = await import("../src/lib/metaPixel.ts");
    const calls: unknown[][] = [];
    const w: Record<string, unknown> = {};
    (globalThis as Record<string, unknown>).window = w;
    setTimeout(() => (w.fbq = (...a: unknown[]) => void calls.push(a)), 250);
    const params = { content_name: "t", content_category: "saju" as const, value: 34900, currency: "KRW" as const };
    assert.equal(await trackMetaWhenLoaded("ViewContent", params, 2000), true);
    assert.deepEqual(calls, [["track", "ViewContent", params]]);
    (globalThis as Record<string, unknown>).window = {};
    assert.equal(await trackMetaWhenLoaded("ViewContent", params, 300), false);
    const fs = await import("node:fs");
    assert.match(fs.readFileSync("src/components/Landing.tsx", "utf8"), /trackMetaWhenLoaded\("ViewContent"/);
    assert.match(fs.readFileSync("src/lib/metaPixel.ts", "utf8"), /waitMetaPixelReady\(5000\)/);
  });
});
