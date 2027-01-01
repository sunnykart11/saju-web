import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createElement } from "react";
import { NextResponse } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { GET, POST } from "../src/app/api/member/review/route.ts";
import { POST as deletePOST } from "../src/app/api/member/delete/route.ts";
import { TalkReview } from "../src/components/disciple/TalkReview.tsx";
import { markReviewAsked, reviewAsked } from "../src/lib/disciple/keep.ts";
import { saveTalk } from "../src/lib/disciple/talk.ts";
import { kakaoDeps } from "../src/lib/member/kakao.ts";
import { finishLogin } from "../src/lib/member/login.ts";
import { listReviews } from "../src/lib/reviews.ts";
import { setRedisForTest } from "../src/lib/store.ts";
import { Browser } from "./helpers/browser.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

describe("제자와의 첫 상담 뒤 한 줄 후기(2027-01-01 사용자 요청)", () => {
  let mem: MemoryRedis;
  const unlink = kakaoDeps.unlink;
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    kakaoDeps.unlink = async () => true;
  });
  afterEach(() => {
    setRedisForTest(null);
    delete process.env.PAYLOAD_ENCRYPTION_KEY;
    kakaoDeps.unlink = unlink;
  });
  async function join(b: Browser, number: string): Promise<string> {
    const done = (await finishLogin({ via: "kakao", identity: number, contact: number, request: b.request("/api/auth/kakao/callback") }))!;
    const res = NextResponse.json({});
    done.setCookies(res);
    b.take(res);
    return done.member.userId;
  }
  const heard = (userId: string, who: "hong" | "daon") => saveTalk(userId, who, { at: new Date().toISOString(), question: "q", answer: "a", next: [] } as never);
  const ask = async (b: Browser) => ((await (await GET(b.request("/api/member/review"))).json()) as { ask: boolean }).ask;
  const send = async (b: Browser, body: object) => {
    const r = await POST(b.request("/api/member/review", { body }));
    return [r.status, ((await r.json()) as { reason?: string }).reason ?? "ok"];
  };
  const good = { who: "hong", rating: 5, text: "홍련 팩폭 인정ㅋㅋ", consent: true };

  it("그 제자의 답을 들은 회원만 한 번 남긴다. 이름 없이, 운영자가 확인하기 전 상태로 들어간다", async () => {
    const [b, guest] = [new Browser("1.1.1.1"), new Browser("2.2.2.2")];
    const userId = await join(b, "77");
    assert.deepEqual([await ask(b), await ask(guest)], [true, false]);
    assert.deepEqual(await send(guest, good), [401, "login"]);
    assert.deepEqual(await send(b, good), [403, "talk"], "아직 답을 듣지 않았다");
    await heard(userId, "hong");
    assert.deepEqual(await send(b, { ...good, who: "daon" }), [403, "talk"]);
    for (const bad of [{ rating: 0 }, { rating: 6 }, { text: "ㅋ" }, { text: "가".repeat(31) }, { who: "kim" }]) assert.deepEqual(await send(b, { ...good, ...bad }), [400, "invalid"]);
    assert.deepEqual(await send(b, { ...good, text: "  홍련\n팩폭   인정ㅋㅋ " }), [200, "ok"]);
    const [r] = await listReviews();
    assert.deepEqual([r.who, r.name, r.text, r.rating, r.status, r.consent, r.invited], ["hong", "", "홍련 팩폭 인정ㅋㅋ", 5, "pending", true, false]);
    assert.equal(await ask(b), false);
    await heard(userId, "daon");
    assert.deepEqual(await send(b, { ...good, who: "daon" }), [409, "done"]);
  });

  it("탈퇴하면 남긴 후기도 지운다", async () => {
    const b = new Browser("1.1.1.1");
    const userId = await join(b, "78");
    await heard(userId, "hong");
    assert.deepEqual(await send(b, good), [200, "ok"]);
    assert.equal((await deletePOST(b.request("/api/member/delete", { body: {} }))).status, 200);
    assert.deepEqual([await listReviews(), await mem.keys("review:*")], [[], []]);
  });

  it("후기 칸: 별을 누르기 전에는 별만 보이고, 첫 화면에 보여 줘도 된다는 칸은 미리 체크하지 않는다", () => {
    const html = renderToStaticMarkup(createElement(TalkReview, { who: "hong", accent: "#C9A35B", onWriting() {}, onClose() {} }));
    assert.match(html, /방금 상담 어땠어\?/);
    assert.match(html, />다음에<\/span>/);
    assert.equal((html.match(/role="radio"/g) ?? []).length, 5);
    assert.doesNotMatch(html, /<input|후기 남기기/);
    const src = fs.readFileSync("src/components/disciple/TalkReview.tsx", "utf8");
    assert.match(src, /\[consent, setConsent\] = useState\(false\)/);
    assert.match(src, /첫 화면에 보여 줘도 돼 \(이름은 안 보여\)/);
  });

  it("답을 끝까지 들은 뒤 폰마다 한 번만 보여 주고, 쓰는 동안에는 할인 창을 띄우지 않는다", () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    assert.equal(reviewAsked(store), false);
    markReviewAsked(store);
    assert.equal(reviewAsked(store), true);
    const ask = fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8");
    assert.match(ask, /trackAskStep\("ask_answer"\);\s*void askReview\(\);/);
    assert.match(ask, /\{review && canAsk \? <TalkReview/);
    // 힘든 마음을 적은 사람: 떠 있던 후기 칸을 먼저 거두고, 상담 전화를 안내한 뒤에는 할인 창을 띄우지 않는다
    const send = ask.slice(ask.indexOf("function send(text: string)"), ask.indexOf("async function beforeKakao("));
    assert.ok(send.indexOf("setReview(null);") > 0 && send.indexOf("setReview(null);") < send.indexOf("const crisis = isCrisis(question);"));
    assert.match(send, /if \(crisis\) setHeardAll\(false\);/);
    assert.match(ask, /else if \(r\.free\) \{\s*write\(""\);\s*setHeardAll\(false\);/);
    assert.match(ask, /review !== "writing"\} delay=\{DEAL_AFTER_MS\}/);
  });
});
