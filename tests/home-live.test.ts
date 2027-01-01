import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { POST as METRICS_POST } from "../src/app/api/metrics/route.ts";
import { POST as ONLINE_POST } from "../src/app/api/online/route.ts";
import { GET as REPORT_GET } from "../src/app/api/report/[orderId]/route.ts";
import { GET as REVIEWS_GET } from "../src/app/api/reviews/route.ts";
import { ReviewStrip } from "../src/components/disciple/ReviewStrip.tsx";
import { SEED_LINES, SEED_REVIEWS } from "../src/config/seed-reviews.ts";
import { ROOM_BASE, VISIT_BASE } from "../src/config/visit-base.ts";
import { talkKey } from "../src/lib/disciple/talk.ts";
import { checkLastReport, isPaidReport, loadLastReport, rememberReport } from "../src/lib/last-report.ts";
import { metricKey } from "../src/lib/metrics.ts";
import { markVisit, popularDisciple, ROOM_BASE_KEY, roomBase, roomKey, talkCounts, VISIT_KEY, type TalkCount } from "../src/lib/online.ts";
import { countable, countHomeClick, pingOnline, placeOf } from "../src/lib/online-client.ts";
import { agoText, LINE_MAX, lineOf, shuffled } from "../src/lib/review-strip.ts";
import { deleteMemberReview, publicReviews, saveLineReview, saveReview, setReviewStatus } from "../src/lib/reviews.ts";
import { saveOrder, setRedisForTest, type OrderRecord } from "../src/lib/store.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

/** 브라우저 저장소와 fetch를 잠깐 흉내 낸다 */
async function inBrowser<T>(fetchMock: (url: string, init?: RequestInit) => Promise<Response>, run: (box: Map<string, string>) => Promise<T>): Promise<T> {
  const box = new Map<string, string>();
  const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
  const names = ["localStorage", "sessionStorage", "fetch"] as const;
  const before = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  for (const n of names) Object.defineProperty(globalThis, n, { configurable: true, writable: true, value: n === "fetch" ? (u: unknown, i?: RequestInit) => fetchMock(String(u), i) : store });
  try {
    return await run(box);
  } finally {
    names.forEach((n, i) => (before[i] ? Object.defineProperty(globalThis, n, before[i]) : delete (globalThis as Record<string, unknown>)[n]));
  }
}

const NOW = Date.parse("2027-01-01T20:00:00+09:00");
const MIN = 60_000;
const DAY = 86_400_000;
/** 브라우저에 저장해 두는 번호 */
const visitor = (n: number) => `visitor-number-${n}0`;

describe("첫 화면의 숫자와 '인기'(2027-01-01): 실제로 센 수만", () => {
  let mem: MemoryRedis;
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
  });
  afterEach(() => setRedisForTest(null));

  it("다녀간 사람은 지금까지를 센다: 같은 브라우저는 몇 번을 열어도, 다른 날 다시 와도 한 번. 번호가 없으면 세지 않는다. 세기 전에 다녀간 사람을 늘 더한다", async () => {
    const base = VISIT_BASE.count;
    const visited = async (id: string | undefined, at: number) => (await markVisit(id, null, at)).visited;
    assert.equal(await visited(visitor(1), NOW), base + 1);
    assert.equal(await visited(visitor(1), NOW + MIN), base + 1, "다시 열었다");
    assert.equal(await visited(visitor(2), NOW + 2 * MIN), base + 2);
    assert.equal(await visited(undefined, NOW + 3 * MIN), base + 2, "번호를 보내지 않는 화면은 세지 않는다");
    const later = NOW + 40 * DAY;
    assert.equal(await visited(visitor(1), later), base + 2, "다른 날 다시 와도 한 번");
    assert.equal(await visited(visitor(3), later), base + 3, "날이 바뀌어도 이어서 쌓인다");
    assert.equal(await mem.ttl(VISIT_KEY), -1, "지우지 않는다");
    assert.deepEqual((await mem.keys("*")).sort(), [VISIT_KEY, roomKey("baek"), roomKey("daon"), roomKey("hong")], "적어 두는 것은 몇 명인지 어림하는 값뿐이다");
  });

  it("제자마다 대화창에 들어온 사람: 가입하지 않아도, 질문하지 않아도 센다. 같은 브라우저는 제자마다 한 번이고, 첫 화면만 본 사람은 넣지 않는다", async () => {
    const rooms = async (id: string | undefined, where: "hong" | "daon" | "baek" | null, at: number) => (await markVisit(id, where, at)).rooms;
    assert.deepEqual(await rooms(visitor(1), "hong", NOW), { hong: 1, daon: 0, baek: 0 });
    assert.deepEqual(await rooms(visitor(1), "hong", NOW + MIN), { hong: 1, daon: 0, baek: 0 }, "다시 들어왔다");
    assert.deepEqual(await rooms(visitor(1), "daon", NOW + 2 * MIN), { hong: 1, daon: 1, baek: 0 }, "다른 제자에게도 갔다");
    assert.deepEqual(await rooms(visitor(2), "hong", NOW + 3 * MIN), { hong: 2, daon: 1, baek: 0 });
    assert.deepEqual(await rooms(visitor(3), null, NOW + 4 * MIN), { hong: 2, daon: 1, baek: 0 }, "첫 화면만 본 사람");
    assert.deepEqual(await rooms(undefined, "baek", NOW + 5 * MIN), { hong: 2, daon: 1, baek: 0 }, "번호가 없으면 세지 않는다");
    assert.deepEqual(await rooms(visitor(4), "baek", NOW + 40 * DAY), { hong: 2, daon: 1, baek: 1 }, "날이 바뀌어도 이어서 쌓인다");
    assert.equal(roomKey("hong"), "visit:all:hong");
    assert.equal(await mem.ttl(roomKey("hong")), -1, "지우지 않는다");
  });

  it("날짜별로 세던 때(2027-01-01과 다음 날)의 값은 지워지기 전에 누적으로 옮긴다(제자별로 세던 값도). 사흘이 지나면 더 옮기지 않는다", async () => {
    assert.equal(VISIT_BASE.day, "2027-01-01");
    await mem.pfadd("visit:2027-01-01", visitor(1), visitor(2), visitor(3));
    await mem.pfadd("visit:2027-01-02", visitor(3), visitor(4));
    await mem.pfadd("visit:2027-01-01:hong", visitor(2), visitor(3));
    const first = await markVisit(visitor(1), null, Date.parse("2027-01-03T23:59:00+09:00"));
    assert.equal(first.visited, VISIT_BASE.count + 4, "두 날에 센 네 명(한 명은 이틀 다 왔다)");
    assert.deepEqual(first.rooms, { hong: 2, daon: 0, baek: 0 });
    await mem.del("visit:2027-01-01", "visit:2027-01-02", "visit:2027-01-01:hong");
    assert.equal((await markVisit(visitor(5), null, Date.parse("2027-01-04T00:00:01+09:00"))).visited, VISIT_BASE.count + 5, "옮겨 둔 것은 남는다");
    await mem.pfadd("visit:2027-01-01", visitor(9));
    const last = await markVisit(undefined, null, Date.parse("2027-01-04T00:00:02+09:00"));
    assert.deepEqual([last.visited, last.rooms.hong], [VISIT_BASE.count + 5, 2], "그 뒤로는 옮기지 않는다");
  });

  it("세기 전의 몫: 처음 한 번 그때 대화 기록이 있는 회원 수를 적어 두고, 그 뒤에 회원이 늘어도 바꾸지 않는다(들어온 사람으로 이미 센다)", async () => {
    const atLeast = (n: TalkCount): TalkCount => ({ hong: Math.max(n.hong, ROOM_BASE.hong), daon: Math.max(n.daon, ROOM_BASE.daon), baek: Math.max(n.baek, ROOM_BASE.baek) });
    assert.equal(talkKey("u_1", "hong"), "talk:u_1:hong");
    for (const key of ["talk:u_1:hong", "talk:u_2:hong", "talk:u_2:daon", "talker:u_9:hong", "pouch:u_1:log", "talk:u_4:kim"]) await mem.rpush(key, "x");
    assert.deepEqual(await talkCounts(), { hong: 2, daon: 1, baek: 0 });
    assert.deepEqual(await roomBase(), atLeast({ hong: 2, daon: 1, baek: 0 }));
    const saved = (await mem.hgetall(ROOM_BASE_KEY)) as Record<string, unknown>;
    assert.deepEqual([saved.hong, saved.daon, saved.baek].map(Number), [2, 1, 0]);
    await mem.rpush("talk:u_3:hong", "x");
    await mem.rpush("talk:u_3:baek", "x");
    assert.deepEqual(await roomBase(), atLeast({ hong: 2, daon: 1, baek: 0 }), "한 번 적은 뒤로는 그대로");
  });

  it("브라우저는 저장해 둔 번호와 지금 있는 대화창의 제자만 보낸다. 번호는 다시 열어도 같다", async () => {
    const bodies: Record<string, string | null>[] = [];
    await inBrowser(async (_url, init) => (bodies.push(JSON.parse(String(init?.body))), new Response("{}")), async (box) => {
      await pingOnline(null);
      await pingOnline("hong");
      assert.deepEqual(bodies.map((b) => Object.keys(b)), [["visitor", "where"], ["visitor", "where"]]);
      assert.deepEqual(bodies.map((b) => b.where), [null, "hong"]);
      assert.equal(bodies[0].visitor, bodies[1].visitor);
      assert.equal(box.get("saju-web:visitor"), bodies[0].visitor);
      assert.match(String(bodies[0].visitor), /^[a-z0-9-]{16,40}$/);
    });
  });

  it("'인기'는 최근 7일에 첫 화면에서 가장 많이 눌린 제자에게만. 적게 눌렸거나 똑같이 눌렸으면 없다", async () => {
    const clicks = (ago: number, n: Partial<Record<"hong" | "daon" | "baek", number>>) => mem.hset(metricKey(new Date(NOW - ago * DAY)), Object.fromEntries(Object.entries(n).map(([who, v]) => [`home_click:${who}`, v])));
    assert.equal(await popularDisciple(NOW), null);
    await clicks(0, { hong: 6, daon: 2 });
    assert.equal(await popularDisciple(NOW), null, "아직 열 번이 안 된다");
    await clicks(1, { hong: 5, baek: 11 });
    await clicks(7, { daon: 500 });
    assert.equal(await popularDisciple(NOW), null, "홍련 11 · 백운동자 11");
    await clicks(6, { daon: 30 });
    assert.equal(await popularDisciple(NOW), "daon", "7일 전 것은 세지 않는다");
  });

  it("누른 수는 한 손님이 한 제자에 한 번만 보낸다. 서버는 아는 제자만 센다", async () => {
    const sent: string[] = [];
    await inBrowser(async (url, init) => (sent.push(`${url} ${String(init?.body)}`), new Response("{}")), async () => {
      for (const who of ["hong", "hong", "daon", "hong"] as const) countHomeClick(who);
    });
    assert.deepEqual(sent, ["hong", "daon"].map((who) => `/api/metrics {"event":"home_click","mode":"${who}"}`));
    const post = (mode: string) => METRICS_POST(new Request("http://x/api/metrics", { method: "POST", body: JSON.stringify({ event: "home_click", mode }) })).then((r) => r.status);
    assert.deepEqual([await post("hong"), await post("kim")], [200, 400]);
    assert.equal(Number((await mem.hgetall(metricKey(new Date())))?.["home_click:hong"]), 1);
  });

  it("API: 저장해 둔 번호와 있는 대화창만 읽고 숫자만 돌려준다. 다른 사이트에서 부르면 받지 않고, 번호가 이상하면 세지 않으며, 저장소가 멈추면 조용히 실패한다", async () => {
    const call = (body: unknown, headers: Record<string, string> = {}) => ONLINE_POST(new Request("https://www.hyeanassi.kr/api/online", { method: "POST", headers: { host: "www.hyeanassi.kr", "x-forwarded-for": "9.9.9.1", ...headers }, body: JSON.stringify(body) }));
    // 세기 전에 홍련과 대화한 회원이 한 명 있었다
    await mem.rpush("talk:u_1:hong", "x");
    const before: TalkCount = { hong: Math.max(1, ROOM_BASE.hong), daon: ROOM_BASE.daon, baek: ROOM_BASE.baek };
    const seen = (daon = 0) => ({ visited: VISIT_BASE.count + 1, talks: { ...before, daon: before.daon + daon }, popular: null });
    assert.deepEqual(await (await call({ visitor: visitor(1), where: null })).json(), seen());
    assert.deepEqual(await (await call({ visitor: visitor(1), where: "daon" })).json(), seen(1), "가입하지 않은 사람이 다온의 대화창에 들어왔다");
    // 전에 열어 둔 화면이 함께 보내던 창 번호는 읽지 않는다. 모르는 곳은 어느 제자에도 넣지 않는다
    assert.deepEqual(await (await call({ id: "tab-number-00001", where: "/admin", visitor: visitor(1) })).json(), seen(1));
    for (const body of [{}, { visitor: 3, where: "hong" }, { visitor: "x", where: "hong" }, { visitor: "가".repeat(20) }, { visitor: "a".repeat(60) }, null]) assert.deepEqual(await (await call(body)).json(), seen(1));
    assert.equal((await call({ visitor: visitor(2), where: "hong" }, { origin: "https://evil.example" })).status, 403);
    mem.multi = () => {
      throw new Error("down");
    };
    assert.equal((await call({ visitor: visitor(1) })).status, 503);
  });

  it("운영자 화면은 세지 않는다. 주소로 어느 대화창인지 안다", () => {
    assert.deepEqual(["/", "/ask/hong", "/ask/baek/", "/ask/kim", "/report/o_1", "/asks/hong"].map(placeOf), [null, "hong", "baek", null, null, null]);
    assert.deepEqual(["/", "/ask/hong", "/administrator", "/admin", "/admin/pouch", "/dev/report"].map(countable), [true, true, true, false, false, false]);
    assert.match(fs.readFileSync("src/app/layout.tsx", "utf8"), /<Suspense fallback=\{null\}>\s*<OnlinePing \/>/);
  });

  it("화면의 숫자는 서버가 센 것뿐이다: 지어내는 수(난수)나 정해 둔 수가 없다. 쌓인 수는 '접속 중'이라고 하지 않고, 깜빡이는 불 옆에는 '누적'이라고 적는다", () => {
    const show = fs.readFileSync("src/components/disciple/OnlineNow.tsx", "utf8");
    assert.doesNotMatch(show, /random|Date\.now|getHours/i);
    assert.doesNotMatch(show, /접속 중|오늘/);
    assert.match(show, /\{n \? <Bubble \/> : <Dot \/>\}/);
    assert.match(show, /\{n \? `\$\{n\.toLocaleString\("ko-KR"\)\}명 대화` : "상담 가능"\}/);
    // 한 명부터 적는다(10명부터 적었더니 배포 직후에 안 보였다)
    assert.match(show, /return n > 0 \? \(/);
    assert.match(show, /<Dot blink \/>\s*누적 \{n\.toLocaleString\("ko-KR"\)\}명 접속/);
    const css = fs.readFileSync("src/app/globals.css", "utf8");
    assert.match(css, /\.blink-dot \{\s*animation: dot-pulse 1\.2s ease-in-out infinite;/);
    assert.match(css, /prefers-reduced-motion: reduce\)[\s\S]*\.blink-dot \{\s*animation: none;/);
    assert.match(fs.readFileSync("src/components/disciple/HomeScreen.tsx", "utf8"), /누구한테 물어볼래\?<\/h1>\s*<VisitCount \/>/);
    assert.doesNotMatch(fs.readFileSync("src/lib/online.ts", "utf8"), /random/i);
  });
});

describe("첫 화면의 후기 줄(2027-01-01): 실제 후기만", () => {
  beforeEach(() => setRedisForTest(new MemoryRedis() as never));
  afterEach(() => setRedisForTest(null));

  it("늘 흐르는 줄: 12월 후기에서 글자 그대로 따온 다섯 줄과, 1월에 손님에게 들은 다섯 줄(받은 글자 그대로)", () => {
    SEED_LINES.slice(0, SEED_REVIEWS.length).forEach((l, i) => {
      assert.ok(SEED_REVIEWS[i].text.includes(l.text), l.text);
      assert.ok([...l.text].length <= LINE_MAX, l.text);
      assert.deepEqual([l.who, agoText(l, NOW)], [null, "2026년 12월"]);
    });
    const january = SEED_LINES.slice(SEED_REVIEWS.length);
    assert.deepEqual(january.map((l) => l.text), [
      "신년이라서 재미삼아 했는데 나름 잘맞는 거 같네용ㅎㅎㅎㅎ",
      "제자마다 성격 다른 거 웃긴",
      "혜안 전체풀이 도낭까울까봐 걱정했는데혜자네요",
      "이런거안믿는데 얼추 맞는거같기도하고",
      "저렴해서 고민 생길때마다 함 해보까 시퍼욬ㅋㅋ",
    ]);
    for (const l of january) assert.deepEqual([l.who, agoText(l, NOW)], [null, "2027년 1월"]);
    // 전체 풀이 이야기라고 말한 것만 '전체 사주', 어느 상품인지 모르는 말은 '혜안아씨'
    assert.deepEqual(january.map((l) => Boolean(l.general)), [true, true, false, true, true]);
    assert.match(fs.readFileSync("src/components/disciple/ReviewStrip.tsx", "utf8"), /r\.general \? "혜안아씨" : "혜안아씨 전체 사주"/);
  });

  it("긴 후기는 첫 문장만, 그것도 길면 …으로 줄인다. 짧은 것은 그대로", () => {
    assert.equal(lineOf("잼네요ㅋㅋㅋㅋ"), "잼네요ㅋㅋㅋㅋ");
    assert.equal(lineOf("딱 내 얘기라 놀랐어요. 특히 작년에 힘들었던 이유를 짚어 줘서 위로가 됐습니다."), "딱 내 얘기라 놀랐어요.");
    const cut = lineOf("처음에는 별로 기대를 안 했는데 읽다 보니 제가 평소에 고민하던 부분을 정확히 짚어 줘서 놀랐어요");
    assert.ok([...cut].length <= LINE_MAX && cut.endsWith("…"), cut);
  });

  it("'몇 분 전'은 실제로 쓴 시각에서 센다: 시간이 가면 늘어난다", () => {
    const r = { text: "", who: null, at: new Date(NOW).toISOString() };
    for (const [ms, text] of [[0, "방금 전"], [2 * MIN, "2분 전"], [59 * MIN, "59분 전"], [60 * MIN, "1시간 전"], [DAY, "1일 전"], [29 * DAY, "29일 전"], [40 * DAY, "2027년 1월"]] as const) assert.equal(agoText(r, NOW + ms), text);
  });

  it("같은 때에 들어오면 누구에게나 같은 순서이고, 한 바퀴 안에서는 겹치지 않는다", () => {
    const list = Array.from({ length: 30 }, (_, i) => i);
    assert.deepEqual(shuffled(list, 2982101), shuffled(list, 2982101));
    assert.notDeepEqual(shuffled(list, 2982101), shuffled(list, 2982102));
    assert.deepEqual([...shuffled(list, 7)].sort((a, b) => a - b), list);
  });

  it("관리 화면에서 노출로 바꾸고 본인이 동의한 것만 흐른다. 결제 직전 화면에는 리포트 후기만 나온다", async () => {
    const line = { rating: 5, text: "홍련 말투 너무 웃겨요", consent: true };
    assert.equal(await saveLineReview("m_1", "hong", line, new Date(NOW)), true);
    assert.equal(await saveLineReview("m_1", "daon", line, new Date(NOW)), false, "한 사람에 하나");
    assert.equal(await saveLineReview("m_2", "daon", { ...line, text: "위로가 됐어요", consent: false }, new Date(NOW + 1)), true);
    await saveReview({ orderId: "o_1" }, { rating: 5, name: "김*수", text: "생각보다 훨씬 자세했어요. 다음 해에도 볼게요!! 정말로요", consent: true }, new Date(NOW + 2));
    const strip = async () => ((await (await REVIEWS_GET(new Request("http://x/api/reviews?strip=1"))).json()) as { reviews: unknown[] }).reviews;
    assert.deepEqual(await strip(), [], "확인하기 전에는 흐르지 않는다");
    assert.ok(await setReviewStatus("d_m_1", "approved"));
    assert.ok(await setReviewStatus("o_1", "approved"));
    assert.equal(await setReviewStatus("d_m_2", "approved"), null, "동의하지 않은 것은 노출할 수 없다");
    assert.deepEqual(await strip(), [
      { text: "생각보다 훨씬 자세했어요.", who: null, at: new Date(NOW + 2).toISOString() },
      { text: "홍련 말투 너무 웃겨요", who: "hong", at: new Date(NOW).toISOString() },
    ]);
    assert.deepEqual((await publicReviews()).map((r) => r.name), ["김*수"]);
    await deleteMemberReview("m_1");
    assert.equal((await strip()).length, 1, "탈퇴하면 첫 화면에서도 사라진다");
  });

  it("받아 오기 전에도 자리를 비워 둬 아래가 밀리지 않고, 왼쪽에서 오른쪽으로 흐른다", () => {
    const html = renderToStaticMarkup(createElement(ReviewStrip, { first: SEED_LINES }));
    assert.match(html, /^<section class="mb-3 h-\[46px\][^>]*><\/section>$/);
    const css = fs.readFileSync("src/app/globals.css", "utf8");
    assert.match(css, /\.review-strip \{\s*animation: review-marquee [^;]* reverse;/);
    assert.match(css, /prefers-reduced-motion: reduce\) \{[\s\S]*?\.review-strip,[\s\S]*?animation: none/);
  });
});

describe("'만들던 내 리포트 보기'는 결제한 리포트에만(2027-01-01 사용자 결정)", () => {
  const url = "/report/o_abc?t=tok";
  const order = (p: Partial<OrderRecord>): OrderRecord => ({ orderId: "o_abc", productId: "lifetime", amount: 19900, email: "", status: "sent", viewToken: "tok", yearRoles: {} as never, createdAt: new Date().toISOString(), ...p }) as OrderRecord;
  const api = (path: string) => REPORT_GET(new Request(`http://x${path}`), { params: Promise.resolve({ orderId: "o_abc" }) });
  beforeEach(() => setRedisForTest(new MemoryRedis() as never));
  afterEach(() => setRedisForTest(null));

  it("결제하지 않은 것·초대로 받은 것·환불한 것은 결제한 리포트가 아니다. 만드는 중이거나 실패한 것은 결제한 것이다", () => {
    assert.deepEqual(["paid", "generating", "ready", "sent", "held", "failed"].map((status) => isPaidReport({ status })), Array(6).fill(true));
    assert.deepEqual([{ status: "pending" }, { status: "refunded" }, { status: "sent", free: true }].map(isPaidReport), [false, false, false]);
  });

  it("리포트를 열면 결제한 것만 적는다. 전에 적어 둔 것이 환불됐으면 지우고, 다른 리포트는 그대로 둔다", async () => {
    await inBrowser(async () => new Response("{}"), async () => {
      rememberReport(url, false);
      assert.equal(loadLastReport(), null);
      rememberReport(url, true);
      assert.deepEqual([loadLastReport()?.url, loadLastReport()?.paid], [url, true]);
      rememberReport("/report/o_free?t=x", false);
      assert.equal(loadLastReport()?.url, url);
      assert.equal(loadLastReport(Date.now() + 31 * DAY), null, "보관 기간 30일");
      rememberReport(url, false);
      assert.equal(loadLastReport(), null);
    });
  });

  it("전에 적어 둔 것은 서버에 물어본다: 결제한 것이면 남기고, 초대·환불·없는 주문이면 지운다. 서버가 답하지 못하면 그대로 둔다", async () => {
    const old = { url, savedAt: Date.now() - DAY };
    const ask = (save: Partial<OrderRecord> | null, status?: number) =>
      inBrowser(
        async (u) => (status ? new Response("", { status }) : api(u.replace(/^\/api/, "/api"))),
        async (box) => {
          setRedisForTest(new MemoryRedis() as never);
          if (save) await saveOrder(order(save));
          box.set("saju-web:last-report", JSON.stringify(old));
          const paid = await checkLastReport(old);
          const left = loadLastReport();
          return [paid, left && { ...left }];
        },
      );
    assert.deepEqual(await ask({}), [true, { ...old, paid: true }]);
    assert.deepEqual(await ask({ amount: 0, invite: "mom" }), [false, null]);
    assert.deepEqual(await ask({ status: "refunded" }), [false, null]);
    assert.deepEqual(await ask(null), [false, null]);
    assert.deepEqual(await ask({}, 500), [null, old]);
  });

  it("서버는 결제한 것인지만 답한다(본문은 보내지 않는다). 보기 번호가 틀리면 알려 주지 않는다", async () => {
    await saveOrder(order({}));
    assert.deepEqual(await (await api("/api/report/o_abc?t=tok&brief=1")).json(), { paid: true });
    assert.equal((await api("/api/report/o_abc?t=bad&brief=1")).status, 403);
  });

  it("두 첫 화면이 같은 방법으로 보여 준다", () => {
    for (const f of ["src/components/Landing.tsx", "src/components/disciple/HomeTop.tsx"]) assert.match(fs.readFileSync(f, "utf8"), /= useLastReport\(\)/);
    assert.match(fs.readFileSync("src/components/use-last-report.ts", "utf8"), /setHref\(saved\?\.paid \? saved\.url : null\)/);
  });
});
