/**
 * 초대 링크(결제 없이 리포트 받기). 코드와 쓸 수 있는 횟수는 환경변수 INVITE_CODES 하나로 정한다(예: "mom:1,friends2026:10").
 * 사용 횟수만 Redis `invite:used:{code}`(INCR)로 센다. 초대 주문은 0원·paid로 만들고 결제 승인 뒤와 같은 경로로 생성을 시작한다.
 * 로그에는 주문번호와 단계만 남긴다(코드·이메일·입력값 없음).
 */
import { getProduct } from "@/config/products";
import type { ComputeInput } from "./saju/compute";
import { createPendingOrder, reportUrlOf, startOrderGeneration } from "./pay/orders";
import { getRedis, markOrderFailed, saveOrder } from "./store";

const CODE_RE = /^[A-Za-z0-9_-]{3,40}$/;

/** INVITE_CODES → 코드별 최대 횟수(형식이 틀린 항목은 버린다) */
export function parseInviteCodes(raw: string | undefined): Map<string, number> {
  const out = new Map<string, number>();
  for (const part of (raw ?? "").split(",")) {
    const [code, max] = part.trim().split(":");
    const n = Number(max);
    if (code && CODE_RE.test(code) && Number.isInteger(n) && n > 0) out.set(code, n);
  }
  return out;
}

export const inviteUsedKey = (code: string) => `invite:used:${code}`;

export type InviteState = { ok: true; remaining: number } | { ok: false; reason: "unknown" | "used_up" };

/** 남은 횟수 확인(쓰지는 않는다) */
export async function inviteState(code: string, env = process.env): Promise<InviteState> {
  const max = parseInviteCodes(env.INVITE_CODES).get(code);
  if (!max) return { ok: false, reason: "unknown" };
  const used = Number((await getRedis().get<number>(inviteUsedKey(code))) ?? 0);
  return used >= max ? { ok: false, reason: "used_up" } : { ok: true, remaining: max - used };
}

/** 한 번 쓰기(INCR). 횟수를 넘으면 되돌리고 거절한다 */
export async function claimInvite(code: string, env = process.env): Promise<InviteState> {
  const max = parseInviteCodes(env.INVITE_CODES).get(code);
  if (!max) return { ok: false, reason: "unknown" };
  const n = await getRedis().incr(inviteUsedKey(code));
  if (n > max) {
    await getRedis().decr(inviteUsedKey(code));
    return { ok: false, reason: "used_up" };
  }
  return { ok: true, remaining: max - n };
}

export type InviteOrderResult = { ok: true; orderId: string; reportUrl: string } | { ok: false; reason: "unknown" | "used_up" | "failed" };

/** 초대 주문: 코드 한 번 쓰기 → 0원 paid 주문 → 생성 시작. 시작하지 못하면 실패로 두고 코드 횟수를 돌려준다(환불할 결제는 없다) */
export async function createInviteOrder(args: { code: string; productId: string; input: ComputeInput; email?: string; now?: Date }): Promise<InviteOrderResult> {
  if (!getProduct(args.productId)?.enabled) return { ok: false, reason: "failed" };
  const claim = await claimInvite(args.code);
  if (!claim.ok) return claim;
  const now = args.now ?? new Date();
  const { order } = await createPendingOrder({ productId: args.productId, input: args.input, email: args.email, now });
  const paid = { ...order, amount: 0, status: "paid" as const, approvedAt: now.toISOString(), invite: args.code };
  await saveOrder(paid);
  try {
    await startOrderGeneration(order.orderId, now.toISOString());
  } catch (e) {
    console.error("invite start failed", order.orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown");
    await markOrderFailed(order.orderId, "invite start failed");
    await getRedis().decr(inviteUsedKey(args.code));
    return { ok: false, reason: "failed" };
  }
  console.log("invite order started", order.orderId);
  return { ok: true, orderId: order.orderId, reportUrl: reportUrlOf(paid) };
}
