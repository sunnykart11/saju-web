import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { getPouchPack, POUCH_PACKS, POUCH_UNIT_PRICE, pouchRefundAmount } from "../src/config/pouch.ts";
import { addPouch, givePouchBack, pouchBalance, pouchLog, takePouch } from "../src/lib/member/pouch.ts";
import { getRedis, getRedisOnce, setRedisForTest } from "../src/lib/store.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

describe("복주머니 가격", () => {
  it("1개 990원, 3개 2,900원, 5개 4,800원, 11개 9,900원. 많이 살수록 1개 값이 싸다", () => {
    assert.deepEqual(POUCH_PACKS.map((p) => [p.count, p.price]), [[1, 990], [3, 2900], [5, 4800], [11, 9900]]);
    const each = POUCH_PACKS.map((p) => p.price / p.count);
    assert.deepEqual(each, [...each].sort((a, b) => b - a));
    assert.equal(getPouchPack("p5")?.count, 5);
    assert.equal(getPouchPack("p99"), undefined);
  });
  it("환불: 낸 돈에서 쓴 개수 × 990원을 뺀다. 0원 아래로는 내려가지 않고, 다 쓰면 0원", () => {
    assert.equal(pouchRefundAmount(4800, 5, 0), 4800);
    assert.equal(pouchRefundAmount(4800, 5, 2), 2820);
    assert.equal(pouchRefundAmount(9900, 11, 10), 0);
    assert.equal(pouchRefundAmount(990, 1, 1), 0);
    for (const p of POUCH_PACKS) for (let used = 0; used <= p.count; used++) assert.ok(pouchRefundAmount(p.price, p.count, used) <= p.price - Math.min(p.price, used * POUCH_UNIT_PRICE) + 1e-9);
  });
});

describe("복주머니 통장", () => {
  let mem: MemoryRedis;
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
  });
  afterEach(() => setRedisForTest(null));

  it("넣고, 하나 쓰고, 답이 실패하면 돌려받는다. 기록이 남는다", async () => {
    await addPouch("m_1", { at: "2027-01-01T00:00:00.000Z", kind: "gift", n: 1 });
    assert.deepEqual(await takePouch("m_1", "hong"), { ok: true, left: 0 });
    assert.deepEqual(await takePouch("m_1", "hong"), { ok: false, left: 0 });
    assert.equal(await pouchBalance("m_1"), 0);
    await givePouchBack("m_1", "hong");
    assert.equal(await pouchBalance("m_1"), 1);
    assert.deepEqual((await pouchLog("m_1")).map((l) => [l.kind, l.n]), [["gift", 1], ["use", -1], ["back", 1]]);
  });

  it("하나뿐일 때 동시에 두 번 눌러도 한 번만 쓰인다", async () => {
    await addPouch("m_1", { at: "2027-01-01T00:00:00.000Z", kind: "gift", n: 1 });
    const r = await Promise.all([takePouch("m_1", "hong"), takePouch("m_1", "daon"), takePouch("m_1", "baek")]);
    assert.equal(r.filter((x) => x.ok).length, 1);
    assert.equal(await pouchBalance("m_1"), 0);
    assert.equal((await pouchLog("m_1")).filter((l) => l.kind === "use").length, 1);
  });

  it("가진 적 없는 손님은 0개", async () => {
    assert.equal(await pouchBalance("m_none"), 0);
    assert.deepEqual(await pouchLog("m_none"), []);
    assert.deepEqual(await takePouch("m_none", "hong"), { ok: false, left: 0 });
    assert.deepEqual(await mem.keys("*"), [], "없는 손님의 통장을 만들지 않는다");
  });

  it("저장소의 답을 못 받아도 한 번만 바뀐다(들어갔으면 그대로, 안 들어갔으면 다시)", async () => {
    const multi = mem.multi.bind(mem);
    /** 다음 묶음 하나가 끊긴다. applied: 들어간 뒤에 끊겼는가 */
    const cut = (applied: boolean) => {
      mem.multi = () => {
        mem.multi = multi;
        const tx = multi();
        const exec = tx.exec;
        tx.exec = async () => {
          if (applied) await exec();
          throw new Error("fetch failed");
        };
        return tx;
      };
    };
    for (const applied of [true, false]) {
      const id = `m_${applied}`;
      cut(applied);
      await addPouch(id, { at: "2027-01-01T00:00:00.000Z", kind: "buy", n: 5, orderId: "p_1" }, `pouch:done:${id}`);
      assert.equal(await pouchBalance(id), 5);
      assert.ok(await mem.get(`pouch:done:${id}`));
      cut(applied);
      assert.deepEqual(await takePouch(id, "hong"), { ok: true, left: 4 });
      assert.deepEqual((await pouchLog(id)).map((l) => l.n), [5, -1]);
    }
  });

  it("잔액을 바꾸는 저장소는 끊긴 명령을 저절로 다시 보내지 않는다", async () => {
    setRedisForTest(null);
    const env = { url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN };
    const realFetch = globalThis.fetch;
    let sent = 0;
    try {
      process.env.UPSTASH_REDIS_REST_URL = "https://test.upstash.io";
      process.env.UPSTASH_REDIS_REST_TOKEN = "test";
      globalThis.fetch = (async () => {
        sent++;
        throw new Error("socket hang up");
      }) as typeof fetch;
      await assert.rejects(getRedisOnce().multi().incrby("k", 1).exec());
      assert.equal(sent, 1);
      assert.notEqual(getRedis(), getRedisOnce());
    } finally {
      globalThis.fetch = realFetch;
      for (const [k, v] of [["UPSTASH_REDIS_REST_URL", env.url], ["UPSTASH_REDIS_REST_TOKEN", env.token]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});
