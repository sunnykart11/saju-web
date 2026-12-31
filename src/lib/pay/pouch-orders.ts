/**
 * 복주머니 주문: 결제한 복주머니를 회원에게 넣어 주고(지급), 안 쓴 만큼 거두고 결제를 취소한다(환불).
 *
 * 돈과 복주머니가 어긋나지 않게 지키는 것:
 *  - 지급은 pouch:done:{주문}과 잔액·기록을 한 묶음(MULTI)으로 쓴다 → 새로고침·감시 작업이 여러 번 불러도 한 번만 들어간다
 *  - 환불은 복주머니를 먼저 거두면서 주문에 표시(refunding)를 남긴 뒤 토스를 부른다 → 중간에 끊겨도 같은 멱등 키로 이어서 끝낸다
 *  - 질문과 환불은 같은 회원 잠금(lock:ask)을 쓴다 → 쓰는 중인 복주머니를 환불하지 않는다
 */
import { POUCH_REFUND_DAYS, pouchRefundAmount } from "@/config/pouch";
import { withLock } from "../lock";
import { seoulDay } from "../member/http";
import { getMember } from "../member/members";
import { addPouch, lotsLeft, memberLock, pouchBalance, pouchKey, pouchLog, pouchLogKey, type PouchLog } from "../member/pouch";
import { randomToken } from "../member/secret";
import { opsMail } from "../ops-mail";
import { getOrder, getRedis, getRedisOnce, orderKey, saveOrder, updateOrderStatus, type OrderRecord } from "../store";
import { cancelReasonText, payDeps, type TossResult } from "./toss";

const doneKey = (orderId: string) => `pouch:done:${orderId}`;
const lockKey = (orderId: string) => `lock:pouch:${orderId}`;

/** 결제가 끝난 복주머니를 회원에게 넣어 준다. gone: 그사이 탈퇴한 회원(환불해야 한다) · refunding: 이미 환불하는 중이라 넣지 않는다 · skip: 넣을 주문이 아님 */
export async function creditPouchOrder(orderId: string, now = new Date()): Promise<"credited" | "already" | "gone" | "refunding" | "busy" | "skip"> {
  const done = await withLock(lockKey(orderId), 60, async () => {
    const order = await getOrder(orderId);
    if (!order?.pouch) return "skip" as const;
    if (order.status === "credited" || order.status === "refunded") return "already" as const;
    if (order.status !== "paid") return "skip" as const;
    if (order.refunding) return "refunding" as const;
    const redis = getRedis();
    const given = await redis.get(doneKey(orderId));
    if (!given) {
      const { userId, count } = order.pouch;
      if (!(await getMember(userId))) return "gone" as const;
      await addPouch(userId, { at: now.toISOString(), kind: "buy", n: count, orderId }, doneKey(orderId));
    }
    await updateOrderStatus(orderId, { status: "credited" });
    console.log("pouch credited", orderId);
    return given ? ("already" as const) : ("credited" as const);
  });
  return done ?? "busy";
}

const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** 환불을 신청할 수 있는 마지막 날(산 날 다음 날부터 7일째, 서울 날짜) */
export const refundUntil = (o: Pick<OrderRecord, "approvedAt" | "createdAt">): string => addDays(seoulDay(new Date(o.approvedAt ?? o.createdAt)), POUCH_REFUND_DAYS);

export type RefundablePouch = { orderId: string; at: string; count: number; used: number; amount: number; /** YYYY-MM-DD */ until: string; /** 환불을 진행하는 중 */ pending: boolean };

/** 지금 환불할 수 있는 묶음(산 지 7일 안이고 안 쓴 것이 남은 것) */
export async function refundablePouches(userId: string, log: PouchLog[], now = new Date()): Promise<RefundablePouch[]> {
  const left = lotsLeft(log);
  const recent = log.filter((l) => l.kind === "buy" && l.orderId && now.getTime() - Date.parse(l.at) < (POUCH_REFUND_DAYS + 2) * 86_400_000);
  const orders = await Promise.all(recent.map((l) => getOrder(l.orderId!)));
  const out: RefundablePouch[] = [];
  for (const o of orders) {
    if (!o?.pouch || o.pouch.userId !== userId || o.status !== "credited") continue;
    const used = o.pouch.count - (left.get(o.orderId) ?? 0);
    const amount = o.refunding?.amount ?? pouchRefundAmount(o.amount, o.pouch.count, used);
    if (amount <= 0 || (!o.refunding && seoulDay(now) > refundUntil(o))) continue;
    out.push({ orderId: o.orderId, at: o.approvedAt ?? o.createdAt, count: o.pouch.count, used: o.refunding ? o.pouch.count - o.refunding.n : used, amount, until: refundUntil(o), pending: Boolean(o.refunding) });
  }
  return out.reverse();
}

export type PouchRefundResult = { ok: true; amount: number; already?: boolean } | { ok: false; reason: "not_found" | "no_payment" | "late" | "used" | "busy" | "pending" | "toss"; code?: string };

/**
 * 복주머니 환불: 안 쓴 것을 거두고 낸 돈 − 쓴 개수 × 990원을 취소한다.
 *  - userId: 손님이 직접 누른 환불. 자기 주문이고 산 지 7일 안이어야 한다
 *  - full: 운영자가 전액을 돌려줄 때(미성년자 결제 취소 등)
 */
export async function refundPouchOrder(orderId: string, reasonCode: string, opts: { userId?: string; full?: boolean; now?: Date } = {}): Promise<PouchRefundResult> {
  const now = opts.now ?? new Date();
  const first = await getOrder(orderId);
  if (!first?.pouch || (opts.userId !== undefined && first.pouch.userId !== opts.userId)) return { ok: false, reason: "not_found" };
  if (first.status === "refunded") return { ok: true, already: true, amount: first.refundAmount ?? 0 };
  if (!first.paymentKey) return { ok: false, reason: "no_payment" };
  if (opts.userId !== undefined && !first.refunding && seoulDay(now) > refundUntil(first)) return { ok: false, reason: "late" };
  const { userId, count } = first.pouch;
  const redis = getRedis();
  const done = await withLock(memberLock(userId), 120, () =>
    withLock(lockKey(orderId), 120, async (): Promise<PouchRefundResult> => {
      let order = (await getOrder(orderId))!;
      if (order.status === "refunded") return { ok: true, already: true, amount: order.refundAmount ?? 0 };
      if (!order.refunding) {
        // 아직 넣어 주지 않은 주문(회원이 사라짐)은 거둘 것이 없다
        const given = Boolean(await redis.get(doneKey(orderId)));
        const unused = given ? Math.min(lotsLeft(await pouchLog(userId)).get(orderId) ?? 0, await pouchBalance(userId)) : 0;
        const amount = opts.full || !given ? order.amount : pouchRefundAmount(order.amount, count, count - unused);
        if (amount <= 0) return { ok: false, reason: "used" };
        order = { ...order, refunding: { n: unused, amount, key: randomToken(9), at: now.toISOString(), reason: reasonCode } };
        await takeBack(order, userId);
      }
      const hold = order.refunding!;
      const r = await payDeps
        .cancel({
          paymentKey: order.paymentKey!,
          cancelReason: cancelReasonText(hold.reason),
          idempotencyKey: `refund-${orderId}-${hold.key}`,
          ...(hold.amount < order.amount ? { cancelAmount: hold.amount } : {}),
        })
        .catch((e): TossResult => ({ ok: false, code: "NETWORK", message: e instanceof Error ? e.message.slice(0, 80) : "", status: 0 }));
      if (r.ok || r.code === "ALREADY_CANCELED_PAYMENT") {
        await saveOrder({ ...order, status: "refunded", refunding: undefined, refundAmount: hold.amount, refundedAt: new Date().toISOString(), refundReason: hold.reason });
        console.log("pouch refunded", orderId, hold.reason);
        await opsMail(orderId, `[복주머니 환불] 주문 ${orderId}`, [`주문 ${orderId}의 복주머니 ${hold.n}개를 거두고 ${hold.amount.toLocaleString("ko-KR")}원을 환불했습니다.`, `사유 코드: ${hold.reason}`], "refunded");
        return { ok: true, amount: hold.amount };
      }
      console.error("pouch refund failed", orderId, r.code);
      // 토스가 분명히 거절했으면(4xx) 거둔 것을 되돌린다. 끊기거나 토스 쪽 오류면 이미 취소됐을 수도 있어, 표시를 남기고 같은 멱등 키로 다시 한다
      const refused = r.status >= 400 && r.status < 500 && r.code !== "IDEMPOTENT_REQUEST_PROCESSING";
      if (refused) await putBack(order, userId);
      await opsMail(
        orderId,
        `[복주머니 환불 실패] 주문 ${orderId}`,
        [`주문 ${orderId} 환불(${hold.amount.toLocaleString("ko-KR")}원)이 실패했습니다.`, `토스 오류 코드: ${r.code}`, refused ? "거둔 복주머니는 손님에게 되돌렸습니다. 토스 상점관리자에서 확인해 주세요." : "10분마다 다시 시도합니다."],
        `refundfail-${hold.key}`,
      );
      return refused ? { ok: false, reason: "toss", code: r.code } : { ok: false, reason: "pending", code: r.code };
    }),
  );
  return done ?? { ok: false, reason: "busy" };
}

const refundEntry = (o: OrderRecord): PouchLog => ({ at: o.refunding!.at, kind: "refund", n: -o.refunding!.n, orderId: o.orderId });

/** 안 쓴 복주머니를 거두고, 같은 묶음에서 주문에 표시를 남긴다. 저장소의 답을 못 받으면 멈추고, 거뒀는지는 주문에 남은 표시가 알려 준다(감시 작업이 이어서 한다) */
async function takeBack(order: OrderRecord, userId: string): Promise<void> {
  const tx = getRedisOnce().multi().set(orderKey(order.orderId), order);
  if (order.refunding!.n > 0) tx.decrby(pouchKey(userId), order.refunding!.n).rpush(pouchLogKey(userId), refundEntry(order));
  await tx.exec();
}

/** 토스가 거절하면 거둔 것과 표시를 없던 일로 한다. 그사이 탈퇴한 회원의 통장은 다시 만들지 않는다 */
async function putBack(order: OrderRecord, userId: string): Promise<void> {
  const alive = Boolean(await getMember(userId));
  const tx = getRedisOnce().multi().set(orderKey(order.orderId), { ...order, refunding: undefined });
  if (alive && order.refunding!.n > 0) tx.incrby(pouchKey(userId), order.refunding!.n).lrem(pouchLogKey(userId), -1, refundEntry(order));
  await tx.exec();
}
