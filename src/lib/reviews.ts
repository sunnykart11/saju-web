/**
 * 후기: 리포트를 받은 사람(유료·초대)이 리포트 화면에서 남긴다. 주문 1건에 1개, 다시 쓰면 고쳐지고 다시 승인을 기다린다.
 * 첫 화면에는 관리자가 '노출'로 바꾼 것 중 본인이 노출에 동의한 것만 보인다.
 * 키: `review:{orderId}`(JSON), `reviews:index`(정렬 집합, 점수=처음 쓴 시각). 로그에 이름·후기 글을 남기지 않는다.
 */
import type { OrderRecord } from "./store";
import { getRedis } from "./store";
export { maskName } from "./mask-name";

export type ReviewStatus = "pending" | "approved" | "hidden";

export type Review = {
  orderId: string;
  rating: number;
  name: string;
  text: string;
  /** 첫 화면에 보여 줘도 된다는 본인 동의 */
  consent: boolean;
  status: ReviewStatus;
  /** 초대 링크 주문의 후기(나중에 표시가 필요해지면 쓴다) */
  invited: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PublicReview = { name: string; rating: number; text: string; month: string };

export const reviewKey = (orderId: string) => `review:${orderId}`;
export const REVIEW_INDEX_KEY = "reviews:index";

export const REVIEW_LIMITS = { nameMax: 12, textMin: 10, textMax: 300 } as const;

/** 줄바꿈은 살리고 그 밖의 제어 문자는 지운다 */
const clean = (s: string) => s.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").replace(/\n{3,}/g, "\n\n").trim();

/** 입력 검사. 통과하면 정리한 값 */
export function parseReviewInput(body: Record<string, unknown>): { rating: number; name: string; text: string; consent: boolean } | null {
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
  const name = typeof body.name === "string" ? clean(body.name).replace(/\s+/g, " ") : "";
  if (!name || [...name].length > REVIEW_LIMITS.nameMax) return null;
  const text = typeof body.text === "string" ? clean(body.text) : "";
  const len = [...text].length;
  if (len < REVIEW_LIMITS.textMin || len > REVIEW_LIMITS.textMax) return null;
  return { rating, name, text, consent: body.consent === true };
}

export async function getReview(orderId: string): Promise<Review | null> {
  return getRedis().get<Review>(reviewKey(orderId));
}

/** 쓰기·고치기. 고치면 다시 승인을 기다린다(노출 중이던 것도 내려간다) */
export async function saveReview(order: Pick<OrderRecord, "orderId" | "invite">, input: { rating: number; name: string; text: string; consent: boolean }, now = new Date()): Promise<Review> {
  const prev = await getReview(order.orderId);
  const at = now.toISOString();
  const review: Review = { orderId: order.orderId, ...input, status: "pending", invited: Boolean(order.invite), createdAt: prev?.createdAt ?? at, updatedAt: at };
  await getRedis().set(reviewKey(order.orderId), review);
  if (!prev) await getRedis().zadd(REVIEW_INDEX_KEY, { score: now.getTime(), member: order.orderId });
  return review;
}

/** 최근 것부터 */
export async function listReviews(limit = 200): Promise<Review[]> {
  const ids = (await getRedis().zrange(REVIEW_INDEX_KEY, 0, limit - 1, { rev: true })) as string[];
  const out: Review[] = [];
  for (const id of ids) {
    const r = await getReview(id);
    if (r) out.push(r);
  }
  return out;
}

export async function setReviewStatus(orderId: string, status: ReviewStatus): Promise<Review | null> {
  const r = await getReview(orderId);
  if (!r) return null;
  // 본인이 노출에 동의하지 않은 후기는 노출로 바꿀 수 없다
  if (status === "approved" && !r.consent) return null;
  const next = { ...r, status };
  await getRedis().set(reviewKey(orderId), next);
  return next;
}

/** 첫 화면용: 노출 승인 + 본인 동의, 최근 것부터 최대 limit개. 주문번호는 내보내지 않는다 */
export async function publicReviews(limit = 6): Promise<PublicReview[]> {
  const all = await listReviews(100);
  return all
    .filter((r) => r.status === "approved" && r.consent)
    .slice(0, limit)
    .map((r) => ({ name: r.name, rating: r.rating, text: r.text, month: r.createdAt.slice(0, 7).replace("-", ".") }));
}
