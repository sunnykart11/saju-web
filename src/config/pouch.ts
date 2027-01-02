/**
 * 복주머니 가격표와 환불 셈(제자 상담소, 2026-12-31 사용자 결정). 화면·주문·환불·약관이 모두 이 값만 쓴다.
 * 질문 하나에 복주머니 1개. 유효기간은 없다. 산 지 7일 안이면 안 쓴 만큼 돌려준다: 낸 돈 − 쓴 개수 × 990원. 선물은 환불하지 않고 먼저 쓴다.
 */
export type PouchPack = { id: string; count: number; price: number; note?: string; /** 가입 뒤 24시간 할인가로 바꾼 묶음(POUCH_DEAL) */ deal?: true };

export const POUCH_UNIT_PRICE = 990;
/** 화면에 적는 질문 하나의 값 */
export const QUESTION_WON = `${POUCH_UNIT_PRICE.toLocaleString("ko-KR")}원`;
export const POUCH_PACKS: readonly PouchPack[] = [
  { id: "p1", count: 1, price: 990 },
  { id: "p3", count: 3, price: 2900 },
  { id: "p5", count: 5, price: 4800 },
  { id: "p11", count: 11, price: 9900, note: "10개 + 1개 더" },
];
/** 새로 가입한 때부터 24시간 동안만 파는 값(2027-01-01 사용자 결정). 시간은 서버가 재고(member/deal.ts) 지나면 정말 원래 값으로 돌아간다 */
export const POUCH_DEAL = { pack: "p11", price: 7900, hours: 24 } as const;
/** 가입 선물 */
export const SIGNUP_GIFT = 1;
/** 가입 선물로 할 수 있는 질문을 부르는 말(질문 하나에 복주머니 1개). 선물 개수를 바꾸면 화면도 함께 바뀐다 */
export const giftQuestions = (n: number = SIGNUP_GIFT): string => (n === 1 ? "첫 질문 무료" : `질문 ${n}개 무료`);
export const POUCH_REFUND_DAYS = 7;

export const getPouchPack = (id: unknown): PouchPack | undefined => POUCH_PACKS.find((p) => p.id === id);
/** 할인하는 묶음(원래 값)과 몇 퍼센트 싼지(부풀리지 않게 내림) */
export const DEAL_PACK = getPouchPack(POUCH_DEAL.pack)!;
export const DEAL_PERCENT = Math.floor((1 - POUCH_DEAL.price / DEAL_PACK.price) * 100);
/** 결제창·카드 전표에 보이는 상품명 */
export const pouchOrderName = (count: number): string => `복주머니 ${count}개`;
/** 가입하지 않은 손님이 질문 하나를 바로 사는 주문(복주머니가 아니다, 2027-01-02 사용자 결정). 값은 질문 하나의 값과 같다 */
export const ASK_ORDER_NAME = "제자에게 질문 1개";
export const ASK_PRODUCT_ID = "ask-1";
/** 주문 기록의 상품 번호(리포트 상품과 겹치지 않게) */
export const pouchProductId = (count: number): string => `pouch-${count}`;

/** 산 묶음 하나의 환불 금액. used = 그 묶음에서 쓴 개수 */
export function pouchRefundAmount(paid: number, count: number, used: number): number {
  if (used >= count) return 0;
  return Math.max(0, paid - Math.max(0, used) * POUCH_UNIT_PRICE);
}
