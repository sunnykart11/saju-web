import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { displayPrice, priceInfo, PROMO, promoActive, regularPrice } from "../src/config/pricing.ts";
import { PRODUCTS } from "../src/config/products.ts";
import { confirmOrder, createPendingOrder, payDeps } from "../src/lib/pay/orders.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { setRedisForTest } from "../src/lib/store.ts";
import { buildMailSummaryBody, buildMailSummaryHtml } from "../src/lib/mail/template.ts";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import type { Client } from "@upstash/qstash";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const kst = (s: string) => new Date(`${s}+09:00`);

describe("가격 한 곳(config/pricing.ts): 연말 특가 14,900원 → 1/1 0시 새 정가 19,900원 자동 전환", () => {
  it("12/31 23:59:59(KST)까지 특가(정가 34,900원 취소선), 1/1 00:00(KST)부터 19,900원에 취소선·문구 없음", () => {
    assert.equal(PRODUCTS.lifetime.price, 34900, "2026-12-31까지의 정가는 products.ts");
    const last = priceInfo("lifetime", kst("2026-12-31T23:59:59"))!;
    assert.deepEqual(last, { amount: 14900, listPrice: 34900, promoLabel: "12/31까지 한정 특가", promoEndsAt: "2027-01-01T00:00:00+09:00", discountPercent: 57 });
    assert.equal(priceInfo("lifetime", kst("2026-12-31T23:59:59.999"))!.amount, 14900);
    const first = priceInfo("lifetime", kst("2027-01-01T00:00:00"))!;
    assert.deepEqual(first, { amount: 19900, listPrice: null, promoLabel: null, promoEndsAt: null, discountPercent: null });
    assert.equal(promoActive("lifetime", new Date("2026-12-31T14:59:59Z")), true, "UTC로 봐도 같은 경계");
    assert.equal(promoActive("lifetime", new Date("2026-12-31T15:00:00Z")), false);
    assert.equal(promoActive("love", kst("2026-12-25T12:00:00")), false, "다른 상품은 특가 아님");
    assert.equal(PROMO.price, 14900);
    assert.equal(regularPrice("lifetime", kst("2026-12-31T23:59:59.999")), 34900);
    assert.equal(regularPrice("lifetime", kst("2027-01-01T00:00:00")), 19900);
    assert.equal(priceInfo("lifetime", kst("2027-02-07T12:00:00"))!.amount, 19900, "그 뒤로도 유지");
    assert.equal(priceInfo("love", kst("2027-01-01T00:00:00"))!.amount, 9900, "다른 상품 정가는 그대로");
    assert.equal(regularPrice("nope"), null);
  });

  it("할인율은 내림(실제보다 크게 쓰지 않는다): 34,900 → 14,900 = 57.3% → 57%", async () => {
    const { discountPercentOf } = await import("../src/config/pricing.ts");
    assert.equal(discountPercentOf(34900, 14900), 57);
    assert.equal(discountPercentOf(10000, 6650), 33);
    const prepay = fs.readFileSync("src/components/PrePayScreen.tsx", "utf8");
    assert.match(prepay, /\{price\.discountPercent\}% 할인/);
    const btn = prepay.slice(prepay.indexOf('data-testid="pay-button"'), prepay.indexOf("</button>", prepay.indexOf('data-testid="pay-button"')));
    assert.ok(btn.includes("{price.discountPercent}%"), "결제 버튼에도 할인율");
  });

  it("화면: 자정 전에 연 화면도 자정이 지나면 새 정가 19,900원으로, 취소선·문구도 사라진다", () => {
    const served = priceInfo("lifetime", kst("2026-12-31T23:00:00"))!;
    assert.equal(displayPrice(served, kst("2026-12-31T23:59:59")).amount, 14900);
    assert.deepEqual(displayPrice(served, kst("2027-01-01T00:00:00")), { amount: 19900, listPrice: null, promoLabel: null, promoEndsAt: null, discountPercent: null });
  });
});

describe("주문 금액은 서버가 정하고, 승인은 저장 금액과 대조(기존 미결제 주문은 그 금액 유지)", () => {
  const input: ComputeInput = { name: "가명", gender: "F", calendar: "solar", year: 1991, month: 3, day: 9, hour: 21, minute: 10, concern: "일", question: null, maritalStatus: "single", asOf: "2026-12-31T12:00:00+09:00" };
  const realConfirm = payDeps.confirm;
  const tossAmounts: number[] = [];
  beforeEach(() => {
    setRedisForTest(new MemoryRedis() as never);
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    process.env.MOCK_AI = "1";
    tossAmounts.length = 0;
    payDeps.confirm = async (args) => (tossAmounts.push(args.amount), { ok: true, approvedAt: "2027-01-01T00:00:30+09:00" });
    setQstashForTest({ publishJSON: async () => ({ messageId: "m" }) } as unknown as Client);
  });
  afterEach(() => {
    setRedisForTest(null);
    setQstashForTest(null);
    payDeps.confirm = realConfirm;
    delete process.env.MOCK_AI;
  });

  it("12/31 23:59:59 주문은 14,900원, 1/1 0시 주문은 19,900원", async () => {
    const a = await createPendingOrder({ productId: "lifetime", input, email: "a@b.c", now: kst("2026-12-31T23:59:59") });
    const b = await createPendingOrder({ productId: "lifetime", input, email: "a@b.c", now: kst("2027-01-01T00:00:00") });
    assert.equal(a.order.amount, 14900);
    assert.equal(b.order.amount, 19900);
  });

  it("특가 때 만든 주문을 1/1 0시 넘어 승인해도 저장된 14,900원 그대로, 다른 금액은 거절", async () => {
    const { order } = await createPendingOrder({ productId: "lifetime", input, email: "a@b.c", now: kst("2026-12-31T23:59:00") });
    assert.deepEqual(await confirmOrder({ orderId: order.orderId, paymentKey: "pk", amount: 19900 }), { ok: false, reason: "amount_mismatch" });
    const ok = await confirmOrder({ orderId: order.orderId, paymentKey: "pk", amount: 14900 });
    assert.equal(ok.ok, true);
    assert.equal(ok.ok && ok.amount, 14900, "결제 완료 화면(Meta Purchase value)이 받는 금액");
    assert.deepEqual(tossAmounts, [14900], "토스 승인 금액");
  });
});

describe("화면·토스·메일·Meta 값이 같은 금액을 쓰는지", () => {
  it("결제 직전 화면·버튼은 서버 가격, 결제 시트·InitiateCheckout은 주문 금액, Purchase는 승인 응답 금액", () => {
    const prepay = fs.readFileSync("src/components/PrePayScreen.tsx", "utf8");
    assert.ok(!prepay.includes("product.price"), "결제 직전 화면은 products.ts 가격을 직접 쓰지 않는다");
    assert.match(prepay, /won\(price\.amount\)/);
    assert.match(prepay, /data-testid="list-price"/);
    // 결제 버튼에도 특가 문구 + 정가 취소선 + 특가(크게, 흰색)
    const btn = prepay.slice(prepay.indexOf('data-testid="pay-button"'), prepay.indexOf("</button>", prepay.indexOf('data-testid="pay-button"')));
    assert.ok(btn.includes("{price.promoLabel}") && btn.includes("<s ") && btn.includes("{won(price.listPrice)}원"));
    // 특가 금액은 크게·흰색(폭이 좁으면 20px에서 줄어든다), 특가 줄은 줄바꿈 없이 한 줄(2026-12-24)
    assert.match(btn, /text-\[clamp\(15px,4\.8vw,20px\)\] font-bold text-white/);
    assert.match(btn, /flex-nowrap items-center [^"]*whitespace-nowrap" data-testid="pay-button-promo"/);
    assert.match(fs.readFileSync("src/app/api/preview/route.ts", "utf8"), /price: priceInfo\(/);
    const sheet = fs.readFileSync("src/components/PaySheet.tsx", "utf8");
    assert.match(sheet, /setAmount\(\{ currency: "KRW", value: amount \}\)/);
    assert.match(sheet, /trackMeta\("InitiateCheckout", \{ content_name: order\.orderName, value: order\.amount/);
    assert.match(fs.readFileSync("src/app/pay/success/PaySuccess.tsx", "utf8"), /value: typeof data\.amount === "number" \? data\.amount : amount/);
    assert.match(fs.readFileSync("src/lib/mail/send.ts", "utf8"), /amount: order\.amount/);
  });

  it("메일 서명 줄은 이 주문이 낸 금액(특가 14,900원), 초대 주문(0원)은 금액 없이", () => {
    const chart = computeChart({ name: "가명", gender: "F", calendar: "solar", year: 1991, month: 3, day: 9, hour: 21, minute: 10, concern: "일", question: null, maritalStatus: "single", asOf: "2026-12-31T12:00:00+09:00" });
    const core = { months: [], oneLine: "한 줄", keywords: [] } as never;
    const promo = { name: "가명", chart, core, amount: 14900 };
    assert.match(buildMailSummaryBody(promo), /혜안아씨 · 14,900원/);
    assert.match(buildMailSummaryHtml(promo), /혜안아씨 · 14,900원/);
    assert.doesNotMatch(buildMailSummaryBody({ ...promo, amount: 0 }), /0원/);
  });
});

describe("결제 직전 화면 이메일 칸(2026-12-24)", () => {
  it("형식이 틀린 이유를 알려 준다(건드리기 전에는 표시하지 않음)", async () => {
    const { emailProblem } = await import("../src/lib/email-check.ts");
    assert.equal(emailProblem("abc", false), null);
    assert.equal(emailProblem("", true), "PDF 받을 이메일을 적어줘.");
    assert.match(emailProblem("abc", true)!, /'@'가 빠졌어/);
    assert.match(emailProblem("a@b@c.com", true)!, /'@'는 한 번만/);
    assert.match(emailProblem("@gmail.com", true)!, /'@' 앞에 아이디가 빠졌어/);
    assert.match(emailProblem("name@gmail", true)!, /'@' 뒤 주소가 덜 적혔어/);
    assert.match(emailProblem("na me@gmail.com", true)!, /띄어쓰기/);
    assert.equal(emailProblem("name@gmail.com", true), null);
  });
});
