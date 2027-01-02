/**
 * 토스페이먼츠 서버 API(새 라이브러리 없이 fetch). 키는 환경변수 TOSS_SECRET_KEY에서만 읽고 로그·오류 메시지에 넣지 않는다.
 * 로그에는 주문번호·단계·토스 오류 코드만 남긴다.
 */
const API = "https://api.tosspayments.com/v1";

export type TossResult = { ok: true; approvedAt?: string; /** 결제 상태. DONE이면 승인이 끝난 것 */ state?: string } | { ok: false; code: string; message: string; status: number };
/** 토스에 남아 있는 결제 한 건에서 확인에 쓰는 것만 */
export type TossPayment = { orderId: string; totalAmount: number; state: string; approvedAt?: string };

/** 승인·조회를 기다리는 시간. 넘으면 응답을 못 받은 것으로 보고 결제를 찾아본다 */
const CONFIRM_MS = 40_000;
const FIND_MS = 10_000;

function authHeader(): string {
  const key = process.env.TOSS_SECRET_KEY;
  if (!key) throw new Error("TOSS_SECRET_KEY missing");
  return `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
}

async function call(path: string, body: unknown, extraHeaders: Record<string, string>, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<TossResult> {
  const res = await fetchImpl(`${API}${path}`, {
    method: "POST",
    headers: { authorization: authHeader(), "content-type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
    signal,
  });
  const json = (await res.json().catch(() => ({}))) as { code?: string; message?: string; approvedAt?: string; status?: string };
  if (res.ok) return { ok: true, approvedAt: json.approvedAt, state: json.status };
  return { ok: false, code: json.code ?? `HTTP_${res.status}`, message: (json.message ?? "").slice(0, 200), status: res.status };
}

/** 결제 승인(/v1/payments/confirm). 같은 결제를 두 번 부르면 ALREADY_PROCESSED_PAYMENT가 온다(어느 주문의 결제인지는 알려 주지 않으므로 findPayment로 확인한다) */
export function confirmPayment(args: { paymentKey: string; orderId: string; amount: number }, fetchImpl: typeof fetch = fetch): Promise<TossResult> {
  return call("/payments/confirm", args, {}, fetchImpl, AbortSignal.timeout(CONFIRM_MS));
}

/** 결제 조회(GET /v1/payments/{paymentKey}): 어느 주문의 결제이고 승인이 끝났는지. 없는 결제면 null, 알 수 없으면 던진다 */
export async function findPayment(paymentKey: string, fetchImpl: typeof fetch = fetch): Promise<TossPayment | null> {
  const res = await fetchImpl(`${API}/payments/${encodeURIComponent(paymentKey)}`, { headers: { authorization: authHeader() }, signal: AbortSignal.timeout(FIND_MS) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`toss find ${res.status}`);
  const p = (await res.json()) as { orderId?: string; totalAmount?: number; status?: string; approvedAt?: string | null };
  return { orderId: String(p.orderId ?? ""), totalAmount: Number(p.totalAmount), state: String(p.status ?? ""), approvedAt: p.approvedAt ?? undefined };
}

/** 결제 취소(환불, /v1/payments/{paymentKey}/cancel). 멱등 키로 같은 환불을 두 번 하지 않는다. cancelAmount를 주면 그만큼만, 없으면 전액 취소 */
export function cancelPayment(args: { paymentKey: string; cancelReason: string; idempotencyKey: string; cancelAmount?: number }, fetchImpl: typeof fetch = fetch): Promise<TossResult> {
  const body = { cancelReason: args.cancelReason, ...(args.cancelAmount !== undefined ? { cancelAmount: args.cancelAmount } : {}) };
  return call(`/payments/${encodeURIComponent(args.paymentKey)}/cancel`, body, { "Idempotency-Key": args.idempotencyKey }, fetchImpl);
}

/** 테스트에서 토스 호출을 바꿔 끼운다 */
export const payDeps = { confirm: confirmPayment, cancel: cancelPayment, find: findPayment };

/** 환불 사유 코드 → 토스 취소 사유(고객 정보 없음) */
const REASON_TEXT: Record<string, string> = {
  TOSS_CONSOLE: "토스 상점관리자에서 취소",
  GENERATION_FAILED: "리포트 생성 실패",
  HELD_TIMEOUT: "24시간 내 발송 불가",
  CUSTOMER_REQUEST: "고객 요청",
  MEMBER_GONE: "탈퇴한 회원의 주문",
  NO_DEPOSIT: "가상계좌는 받지 않음",
  NO_ANSWER: "질문의 답을 만들지 못함",
  CRISIS: "상담 전화를 안내한 질문",
  ERROR: "내용 오류",
};
export const cancelReasonText = (code: string): string => REASON_TEXT[code] ?? code.slice(0, 50);
