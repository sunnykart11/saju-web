/**
 * 후기 두 가지. 리포트를 받은 사람(유료·초대)이 리포트 화면에서 남기는 것(주문 1건에 1개, 다시 쓰면 고쳐진다)과,
 * 제자와의 첫 상담을 마친 회원이 대화창에서 남기는 한 줄(회원마다 1개, 이름 없이, 탈퇴하면 지운다 — 2027-01-01).
 * 본인이 노출에 동의한 것은 쓰자마자 보이고, 운영자가 관리 화면에서 숨긴 것만 내려간다(2027-01-02 사용자 결정. 전에는 운영자가 승인한 것만 보였다).
 * 첫 화면의 후기 줄에는 둘 다, 결제 직전 화면에는 리포트 후기만.
 * 키: `review:{orderId}` 또는 `review:d_{userId}`(JSON), `reviews:index`(정렬 집합, 점수=처음 쓴 시각). 로그에 이름·후기 글을 남기지 않는다.
 */
import type { DiscipleId } from "@/config/disciples";
import { LINE_MAX, lineOf, type StripReview } from "./review-strip";
import type { OrderRecord } from "./store";
import { getRedis } from "./store";
export { maskName } from "./mask-name";

/** pending: 손님이 쓴 그대로(바로 보인다) · approved: 운영자가 노출을 누름 · hidden: 운영자가 숨김 */
export type ReviewStatus = "pending" | "approved" | "hidden";

export type Review = {
  /** 주문번호. 제자 상담의 후기면 d_{회원 번호} */
  orderId: string;
  /** 제자 상담의 후기면 그 제자 */
  who?: DiscipleId;
  rating: number;
  /** 제자 상담의 후기에는 이름을 받지 않는다(빈 글자) */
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

/** 제자 상담 뒤의 한 줄 후기. 통과하면 정리한 값 */
export function parseLineReview(body: Record<string, unknown>): { rating: number; text: string; consent: boolean } | null {
  const rating = Number(body.rating);
  const text = typeof body.text === "string" ? clean(body.text).replace(/\s+/g, " ") : "";
  const len = [...text].length;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || len < 2 || len > LINE_MAX) return null;
  return { rating, text, consent: body.consent === true };
}

export async function getReview(orderId: string): Promise<Review | null> {
  return getRedis().get<Review>(reviewKey(orderId));
}

/** 쓰기·고치기. 바로 보인다. 운영자가 숨긴 것은 고쳐 써도 숨긴 채로 둔다 */
export async function saveReview(order: Pick<OrderRecord, "orderId" | "invite">, input: { rating: number; name: string; text: string; consent: boolean }, now = new Date()): Promise<Review> {
  const prev = await getReview(order.orderId);
  const at = now.toISOString();
  const review: Review = { orderId: order.orderId, ...input, status: prev?.status === "hidden" ? "hidden" : "pending", invited: Boolean(order.invite), createdAt: prev?.createdAt ?? at, updatedAt: at };
  await getRedis().set(reviewKey(order.orderId), review);
  if (!prev) await getRedis().zadd(REVIEW_INDEX_KEY, { score: now.getTime(), member: order.orderId });
  return review;
}

const memberReviewId = (userId: string) => `d_${userId}`;
export const memberReviewed = async (userId: string): Promise<boolean> => (await getReview(memberReviewId(userId))) !== null;

/** 제자 상담 뒤의 한 줄 후기를 적는다. 회원마다 하나이고 고치지 않는다(이미 있으면 false) */
export async function saveLineReview(userId: string, who: DiscipleId, input: { rating: number; text: string; consent: boolean }, now = new Date()): Promise<boolean> {
  const at = now.toISOString();
  const review: Review = { orderId: memberReviewId(userId), who, name: "", ...input, status: "pending", invited: false, createdAt: at, updatedAt: at };
  if (!(await getRedis().set(reviewKey(review.orderId), review, { nx: true }))) return false;
  await getRedis().zadd(REVIEW_INDEX_KEY, { score: now.getTime(), member: review.orderId });
  return true;
}

/** 탈퇴: 그 회원이 남긴 한 줄 후기를 지운다(첫 화면에서도 사라진다) */
export async function deleteMemberReview(userId: string): Promise<void> {
  const id = memberReviewId(userId);
  await Promise.all([getRedis().del(reviewKey(id)), getRedis().zrem(REVIEW_INDEX_KEY, id)]);
}

/** 최근 것부터 */
export async function listReviews(limit = 200): Promise<Review[]> {
  const ids = (await getRedis().zrange(REVIEW_INDEX_KEY, 0, limit - 1, { rev: true })) as string[];
  return ids.length ? (await getRedis().mget<(Review | null)[]>(...ids.map(reviewKey))).filter((r): r is Review => r !== null) : [];
}
const visible = (r: Review) => r.consent && r.status !== "hidden";

/** 첫 화면의 후기 줄: 본인이 동의했고 숨기지 않은 것 중 최근 30개. 이름·별점은 내보내지 않는다 */
export async function stripReviews(): Promise<StripReview[]> {
  return (await listReviews()).filter(visible).slice(0, 30).map((r) => ({ text: lineOf(r.text), who: r.who ?? null, at: r.createdAt }));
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

/** 결제 직전 화면용: 리포트 후기 중 본인이 동의했고 숨기지 않은 것, 최근 것부터 최대 limit개. 주문번호는 내보내지 않는다 */
export async function publicReviews(limit = 6): Promise<PublicReview[]> {
  const all = await listReviews();
  return all
    .filter((r) => visible(r) && !r.who)
    .slice(0, limit)
    .map((r) => ({ name: r.name, rating: r.rating, text: r.text, month: r.createdAt.slice(0, 7).replace("-", ".") }));
}
