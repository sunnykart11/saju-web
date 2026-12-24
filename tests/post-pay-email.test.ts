/** 결제 뒤 이메일(2026-12-24): 이메일 없이 생성·공개, 완성 전/후 이메일 → 한 번만 발송, 웹 PDF 받기 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Client } from "@upstash/qstash";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { setQstashForTest } from "../src/lib/queue.ts";
import { createViewToken, getOrder, getOrderEmail, initReport, saveJob, saveOrder, setRedisForTest, type OrderRecord } from "../src/lib/store.ts";
import { handleGenerate, handleSend, mailLockKey } from "../src/lib/jobs/handlers.ts";
import { createPendingOrder } from "../src/lib/pay/orders.ts";
import { GET } from "../src/app/api/report/[orderId]/route.ts";
import { GET as GET_PDF } from "../src/app/api/report/[orderId]/pdf/route.ts";
import { POST as POST_EMAIL } from "../src/app/api/order/email/route.ts";
import { maskEmail } from "../src/lib/mask-name.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const base: ComputeInput = { name: "가명", gender: "F", calendar: "solar", year: 1995, month: 3, day: 7, hour: 9, minute: 0, concern: "사랑", question: null, maritalStatus: "single", asOf: "2027-02-10T12:00:00+09:00" };

describe("결제 뒤 이메일 흐름", () => {
  let mem: MemoryRedis;
  const published: string[] = [];
  let ip = 0;
  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    process.env.MOCK_AI = "1";
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    published.length = 0;
    setQstashForTest({ publishJSON: async (o: { url: string }) => (published.push(o.url), { messageId: "m" }) } as unknown as Client);
  });
  afterEach(() => {
    setRedisForTest(null);
    setQstashForTest(null);
    delete process.env.MOCK_AI;
  });

  async function seed(orderId: string): Promise<OrderRecord> {
    const order: OrderRecord = { orderId, productId: "lifetime", amount: 14900, email: "", status: "paid", viewToken: createViewToken(), yearRoles: computeChart(base).yearRoles, createdAt: new Date().toISOString() };
    await saveOrder(order);
    await saveJob({ orderId, productId: "lifetime", input: base, email: "" });
    await initReport(orderId, computeChart(base));
    return order;
  }
  const postEmail = async (orderId: string, t: string, email: string) => {
    const res = await POST_EMAIL(new Request("http://x/api/order/email", { method: "POST", headers: { "x-forwarded-for": `10.0.0.${++ip}` }, body: JSON.stringify({ orderId, t, email }) }));
    return { status: res.status, body: (await res.json()) as { ok?: boolean; state?: string; email?: string; error?: string } };
  };

  it("주문은 이메일 없이 만든다", async () => {
    const { order } = await createPendingOrder({ productId: "lifetime", input: base });
    assert.equal(order.email, "");
    assert.equal(await getOrderEmail(order), "");
  });

  it("이메일 없이 생성 → 완성되면 화면에 공개(ready), 메일은 안 보낸다", async () => {
    const order = await seed("p-1");
    await handleGenerate("p-1");
    await handleSend("p-1");
    assert.equal((await getOrder("p-1"))?.status, "ready");
    const prev = process.env.NODE_ENV;
    (process.env as Record<string, string>).NODE_ENV = "production";
    try {
      const r = await (await GET(new Request(`http://x/api/report/p-1?t=${order.viewToken}`), { params: Promise.resolve({ orderId: "p-1" }) })).json();
      assert.equal(r.withheld, false, "운영에서도 메일 없이 본문이 열린다");
      assert.ok(Object.keys(r.sections).length > 0);
      assert.deepEqual(r.mail, { email: null, sent: false });
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prev;
    }
  });

  it("완성 전에 이메일이 오면 저장만 하고, 생성이 끝나면 send가 보낸다(한 번만)", async () => {
    const order = await seed("p-2");
    const r = await postEmail("p-2", order.viewToken, "name@example.test");
    assert.deepEqual(r.body, { ok: true, state: "saved", email: "n***@example.test" });
    assert.ok(!published.some((u) => u.endsWith("/api/jobs/send")), "완성 전에는 발송을 걸지 않는다");
    await handleGenerate("p-2");
    await handleSend("p-2");
    assert.equal((await getOrder("p-2"))?.status, "sent");
    assert.equal((await handleSend("p-2")).skipped, true, "두 번째 send는 건너뛴다");
    const again = await postEmail("p-2", order.viewToken, "other@example.test");
    assert.equal(again.body.state, "sent", "보낸 뒤에는 이메일을 바꾸지 않는다");
    assert.equal(again.body.email, "n***@example.test");
  });

  it("완성 뒤에 이메일이 오면 바로 send를 건다", async () => {
    const order = await seed("p-3");
    await handleGenerate("p-3");
    await handleSend("p-3");
    published.length = 0;
    const r = await postEmail("p-3", order.viewToken, "name@example.test");
    assert.equal(r.body.state, "sending");
    assert.ok(published.some((u) => u.endsWith("/api/jobs/send")));
    await handleSend("p-3");
    assert.equal((await getOrder("p-3"))?.status, "sent");
  });

  it("발송 잠금이 걸려 있으면 동시에 두 번 보내지 않는다", async () => {
    const order = await seed("p-4");
    await handleGenerate("p-4");
    await handleSend("p-4");
    await postEmail("p-4", order.viewToken, "name@example.test");
    await mem.set(mailLockKey("p-4"), "1", { nx: true, ex: 600 });
    assert.equal((await handleSend("p-4")).skipped, true);
    assert.equal((await getOrder("p-4"))?.status, "ready");
  });

  it("토큰·형식·상태를 확인한다", async () => {
    const order = await seed("p-5");
    assert.equal((await postEmail("p-5", "wrong", "name@example.test")).status, 403);
    assert.equal((await postEmail("p-5", order.viewToken, "name@gmail")).status, 400);
    await saveOrder({ ...order, status: "refunded" });
    assert.equal((await postEmail("p-5", order.viewToken, "name@example.test")).status, 409);
  });

  it("웹 PDF 받기: 토큰 필요, 공개 뒤에만(테스트에서는 브라우저를 띄우지 않아 503)", async () => {
    const order = await seed("p-6");
    const pdf = (t: string) => GET_PDF(new Request(`http://x/api/report/p-6/pdf?t=${t}`, { headers: { "x-forwarded-for": `10.1.0.${++ip}` } }), { params: Promise.resolve({ orderId: "p-6" }) });
    assert.equal((await pdf("wrong")).status, 403);
    assert.equal((await pdf(order.viewToken)).status, 404, "공개 전");
    await handleGenerate("p-6");
    await handleSend("p-6");
    assert.equal((await pdf(order.viewToken)).status, 503);
  });

  it("메일 첨부와 웹 PDF가 같은 함수를 쓴다", async () => {
    const fs = await import("node:fs");
    const send = fs.readFileSync("src/lib/mail/send.ts", "utf8");
    assert.ok((send.match(/renderReportPdf\(\{/g) ?? []).length >= 2, "메일(composeOrderMail)과 웹(orderPdf) 둘 다");
    assert.equal(maskEmail("ab@c.kr"), "a***@c.kr");
  });
});
