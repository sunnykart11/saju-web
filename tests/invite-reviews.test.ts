import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Client } from "@upstash/qstash";
import { claimInvite, createInviteOrder, inviteState, parseInviteCodes } from "../src/lib/invite.ts";
import { maskName } from "../src/lib/mask-name.ts";
import { getReview, parseReviewInput, publicReviews, saveReview, setReviewStatus } from "../src/lib/reviews.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { getOrder, getReport, setRedisForTest, updateOrderStatus } from "../src/lib/store.ts";
import type { ComputeInput } from "../src/lib/saju/compute.ts";
import { POST as INVITE_POST } from "../src/app/api/order/invite/route.ts";
import { GET as REVIEW_GET, POST as REVIEW_POST } from "../src/app/api/review/route.ts";
import { GET as PUBLIC_GET } from "../src/app/api/reviews/route.ts";
import { GET as ADMIN_GET, POST as ADMIN_POST } from "../src/app/api/admin/reviews/route.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const input: ComputeInput = { name: "김희수", gender: "F", calendar: "solar", year: 1990, month: 5, day: 1, hour: 10, minute: 0, concern: "돈", question: null, maritalStatus: "single", asOf: "2026-12-17T12:00:00+09:00" };
const birthBody = { name: "김희수", gender: "F", calendar: "solar", year: 1990, month: 5, day: 1, hour: 10, minute: 0, concern: "돈", question: "", maritalStatus: "single" };
const json = (url: string, body: unknown, headers: Record<string, string> = {}) => new Request(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

let published: string[] = [];
beforeEach(() => {
  setRedisForTest(new MemoryRedis() as never);
  process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
  process.env.INVITE_CODES = "mom:1,friends:2,bad code:3,zero:0";
  published = [];
  setQstashForTest({ publishJSON: async (o: { url: string }) => (published.push(o.url), { messageId: "m" }) } as unknown as Client);
});
afterEach(() => {
  setRedisForTest(null);
  setQstashForTest(null);
  delete process.env.INVITE_CODES;
  delete process.env.ADMIN_KEY;
});

describe("초대 링크", () => {
  it("INVITE_CODES: 코드:횟수, 형식이 틀린 항목은 버린다", () => {
    assert.deepEqual([...parseInviteCodes(process.env.INVITE_CODES)], [["mom", 1], ["friends", 2]]);
    assert.equal(parseInviteCodes(undefined).size, 0);
  });

  it("횟수만큼만 쓰고, 없는 코드는 거절", async () => {
    assert.deepEqual(await inviteState("friends"), { ok: true, remaining: 2 });
    assert.equal((await claimInvite("friends")).ok, true);
    assert.equal((await claimInvite("friends")).ok, true);
    assert.deepEqual(await claimInvite("friends"), { ok: false, reason: "used_up" });
    assert.deepEqual(await inviteState("friends"), { ok: false, reason: "used_up" });
    assert.deepEqual(await claimInvite("nope"), { ok: false, reason: "unknown" });
  });

  it("초대 주문: 0원 paid, 초대 코드 기록, 생성 작업 발행, 리포트 주소", async () => {
    const r = await createInviteOrder({ code: "mom", productId: "lifetime", input, email: "a@b.co", now: new Date("2026-12-17T03:00:00Z") });
    assert.ok(r.ok);
    const order = await getOrder(r.orderId);
    assert.equal(order?.amount, 0);
    assert.equal(order?.status, "paid");
    assert.equal(order?.invite, "mom");
    assert.equal(order?.paymentKey, undefined);
    assert.ok((await getReport(r.orderId))?.chart, "차트를 먼저 저장해 작성 중 화면이 바로 뜬다");
    assert.ok(published.some((u) => u.endsWith("/api/jobs/generate")));
    assert.match(r.reportUrl, /^\/report\/o_.+\?t=/);
    assert.deepEqual(await createInviteOrder({ code: "mom", productId: "lifetime", input, email: "a@b.co" }), { ok: false, reason: "used_up" });
  });

  it("API: 동의·이메일·코드가 있어야 하고, 다 쓴 코드는 409", async () => {
    const body = { ...birthBody, productId: "lifetime", email: "a@b.co", agreed: true, invite: "mom" };
    assert.equal((await INVITE_POST(json("http://x/api/order/invite", { ...body, agreed: false }))).status, 400);
    assert.equal((await INVITE_POST(json("http://x/api/order/invite", { ...body, invite: "" }))).status, 400);
    const ok = await INVITE_POST(json("http://x/api/order/invite", body));
    assert.equal(ok.status, 200);
    assert.match(((await ok.json()) as { reportUrl: string }).reportUrl, /^\/report\//);
    assert.equal((await INVITE_POST(json("http://x/api/order/invite", body))).status, 409);
  });
});

describe("후기", () => {
  it("입력 검사: 별점 1~5, 이름 1~12자, 글 10~300자, 동의는 true일 때만", () => {
    const ok = { rating: 5, name: " 김*수 ", text: "정말 잘 맞았어요 신기해요", consent: true };
    assert.deepEqual(parseReviewInput(ok), { rating: 5, name: "김*수", text: "정말 잘 맞았어요 신기해요", consent: true });
    assert.equal(parseReviewInput({ ...ok, rating: 6 }), null);
    assert.equal(parseReviewInput({ ...ok, name: "가".repeat(13) }), null);
    assert.equal(parseReviewInput({ ...ok, text: "짧아" }), null);
    assert.equal(parseReviewInput({ ...ok, consent: "yes" })?.consent, false);
  });

  it("보여 줄 이름 기본값은 가운데를 가린다", () => {
    assert.equal(maskName("김희수"), "김*수");
    assert.equal(maskName("김수"), "김*");
    assert.equal(maskName("남궁민수"), "남**수");
    assert.equal(maskName(""), "");
  });

  it("본인이 동의한 것은 쓰자마자 보인다. 숨기면 내려가고 고쳐 써도 다시 뜨지 않으며, 동의하지 않은 것은 노출할 수 없다(2027-01-02 사용자 결정)", async () => {
    const t = { rating: 5, name: "김*수", text: "정말 잘 맞았어요 신기해요", consent: true };
    const texts = async () => (await publicReviews()).map((r) => r.text);
    await saveReview({ orderId: "o1" }, t);
    await saveReview({ orderId: "o2", invite: "mom" }, { ...t, text: "동의하지 않은 후기 문장이에요", consent: false });
    assert.deepEqual(await texts(), [t.text], "운영자의 승인을 기다리지 않는다");
    assert.deepEqual(Object.keys((await publicReviews())[0]).sort(), ["month", "name", "rating", "text"], "주문번호는 내보내지 않는다");
    assert.equal(await setReviewStatus("o2", "approved"), null);
    assert.equal((await getReview("o2"))?.invited, true);
    await saveReview({ orderId: "o1" }, { ...t, text: "다시 써 본 후기 문장이에요" });
    assert.deepEqual(await texts(), ["다시 써 본 후기 문장이에요"], "고쳐 쓰면 고친 글이 바로 보인다");
    assert.ok(await setReviewStatus("o1", "hidden"));
    assert.deepEqual(await texts(), []);
    await saveReview({ orderId: "o1" }, { ...t, text: "숨긴 뒤에 다시 쓴 후기예요" });
    assert.equal((await getReview("o1"))?.status, "hidden");
    assert.deepEqual(await texts(), [], "운영자가 숨긴 것은 고쳐 써도 다시 뜨지 않는다");
    assert.ok(await setReviewStatus("o1", "approved"));
    assert.deepEqual(await texts(), ["숨긴 뒤에 다시 쓴 후기예요"]);
    await saveReview({ orderId: "o1" }, { ...t, consent: false });
    assert.deepEqual(await texts(), [], "동의를 거두면 내려간다");
  });

  it("API: 보기 토큰이 맞고 발송이 끝난 주문만 쓴다, 공개 목록·관리 화면", async () => {
    const r = await createInviteOrder({ code: "friends", productId: "lifetime", input, email: "a@b.co" });
    assert.ok(r.ok);
    const order = (await getOrder(r.orderId))!;
    const body = { orderId: order.orderId, t: order.viewToken, rating: 4, name: "김*수", text: "생각보다 훨씬 자세했어요", consent: true };
    assert.equal((await REVIEW_POST(json("http://x/api/review", body))).status, 403, "발송 전에는 못 쓴다");
    await updateOrderStatus(order.orderId, { status: "sent" });
    assert.equal((await REVIEW_POST(json("http://x/api/review", { ...body, t: "wrong" }))).status, 403);
    assert.equal((await REVIEW_POST(json("http://x/api/review", { ...body, rating: 0 }))).status, 400);
    assert.equal((await REVIEW_POST(json("http://x/api/review", body))).status, 200);
    const mine = (await (await REVIEW_GET(new Request(`http://x/api/review?orderId=${order.orderId}&t=${order.viewToken}`))).json()) as { review: { status: string } };
    assert.equal(mine.review.status, "pending");

    // 관리: ADMIN_KEY 없으면 404, 틀리면 403
    assert.equal((await ADMIN_GET(new Request("http://x/api/admin/reviews"))).status, 404);
    process.env.ADMIN_KEY = "k".repeat(20);
    assert.equal((await ADMIN_GET(new Request("http://x/api/admin/reviews", { headers: { "x-admin-key": "nope" } }))).status, 403);
    const list = (await (await ADMIN_GET(new Request("http://x/api/admin/reviews", { headers: { "x-admin-key": "k".repeat(20) } }))).json()) as { reviews: { orderId: string; invited: boolean }[] };
    assert.equal(list.reviews[0].invited, true);
    const shown = async () => {
      const res = await PUBLIC_GET(new Request("http://x/api/reviews"));
      assert.equal(res.headers.get("cache-control"), "public, s-maxage=10", "쓰면 바로 보이고 숨기면 바로 내려가게 오래 저장해 두지 않는다");
      return ((await res.json()) as { reviews: { name: string; text: string; rating: number; month: string }[] }).reviews;
    };
    const pub = await shown();
    assert.equal(pub[0].text, "생각보다 훨씬 자세했어요", "승인 없이 바로 보인다");
    // 손님이 남긴 후기 뒤에 늘 있는 후기 5개가 이 순서로 붙는다
    const seeds = ["강*진", "김*우", "허*연", "이*은", "박*현"];
    assert.deepEqual(pub.slice(1).map((r) => r.name), seeds);
    assert.ok(pub.slice(1).every((r) => r.rating === 5 && r.month === "2026.12"));
    assert.equal((await ADMIN_POST(json("http://x/api/admin/reviews", { orderId: order.orderId, status: "hidden" }, { "x-admin-key": "k".repeat(20) }))).status, 200);
    assert.deepEqual((await shown()).map((r) => r.name), seeds, "운영자가 숨기면 그것만 내려간다");
  });
});

describe("관리: 오늘 무료 대화 비용·상한(2026-12-24)", () => {
  it("열쇠가 있어야 보이고, 오늘 비용·지금 상한·환경변수 여부·알림 여부를 준다", async () => {
    const { GET } = await import("../src/app/api/admin/chat-budget/route.ts");
    const { addSpend } = await import("../src/lib/chat/limits.ts");
    assert.equal((await GET(new Request("http://x/api/admin/chat-budget"))).status, 404, "ADMIN_KEY 없으면 없음");
    process.env.ADMIN_KEY = "k".repeat(20);
    assert.equal((await GET(new Request("http://x/api/admin/chat-budget", { headers: { "x-admin-key": "no" } }))).status, 403);
    process.env.FREE_CHAT_DAILY_USD = "20";
    await addSpend(4.8);
    const b = (await (await GET(new Request("http://x/api/admin/chat-budget", { headers: { "x-admin-key": "k".repeat(20) } }))).json()) as Record<string, unknown>;
    assert.equal(b.spentUsd, 4.8);
    assert.equal(b.budgetUsd, 20);
    assert.equal(b.budgetFromEnv, true);
    assert.equal(b.percent, 24);
    assert.equal(b.enabled, true);
    assert.deepEqual(b.alerted, { 80: false, 100: false });
    assert.equal(b.approxChats, 150);
    delete process.env.FREE_CHAT_DAILY_USD;
  });
});
