/**
 * Vercel Web Analytics 커스텀 이벤트(브라우저 전용).
 * 속성은 payment_fail·paysheet_error의 오류 코드 하나뿐이다. 이름·생년월일·이메일·질문·주문번호 등은 이벤트에 넣지 않는다.
 * 보내기 실패는 화면·결제 흐름을 막지 않는다.
 */
import { track } from "@vercel/analytics";

/** 입력 단계(한 화면 한 액션, 2026-12-20): 각 화면을 마치고 다음으로 넘어갈 때 */
export const INTAKE_STEPS = ["step_concern", "step_birth", "step_time", "step_gender", "step_name", "step_question"] as const;
export type IntakeStepEvent = (typeof INTAKE_STEPS)[number];

/** 무료 대화 단계(2026-12-22): 첫 답을 받음·두 번째 답을 받음·대화 없이 건너뜀·[응, 알려줘]를 누름 */
export const CHAT_STEPS = ["chat_turn1", "chat_turn2", "chat_skip", "chat_cta"] as const;
export type ChatStepEvent = (typeof CHAT_STEPS)[number];

/** 새 첫 화면(2027-01-01): 봄 → 제자를 누름 / 혜안아씨 전체 사주를 누름. 어느 제자인지는 페이지 조회의 주소(/ask/{제자})로 본다 */
export const HOME_STEPS = ["home_view", "home_disciple", "home_full"] as const;
export type HomeStepEvent = (typeof HOME_STEPS)[number];

/**
 * 제자 상담소 단계(2026-12-31): 생일을 처음 알려 줌(2027-01-01) → 질문을 보냄 → 가입 전에 답의 앞부분을 다 들음(2027-01-01) → 가입 화면을 봄 → 새로 가입함 → 답을 끝까지 받음 → 충전 화면을 봄 → 복주머니를 삼.
 * wait_join_view(2027-01-01): 가입 화면이지만 대화창이 아니라, 전체 사주를 결제하고 리포트를 기다리는 동안 본 것.
 * ask_pay(2027-01-02): 가입하지 않은 손님이 질문 하나를 바로 결제함.
 * member_join·pouch_buy·ask_pay는 일어날 때마다, 나머지는 세션당 1회 센다
 */
export const ASK_STEPS = ["ask_birth", "ask_send", "ask_preview", "join_view", "wait_join_view", "ask_answer", "pouch_view"] as const;
export type AskStepEvent = (typeof ASK_STEPS)[number];

/** 가입한 때부터 24시간 복주머니 할인(2027-01-01): 할인 창을 봄 → 창에서 사러 감. 세션당 1회 */
export const DEAL_STEPS = ["deal_view", "deal_click"] as const;
export type DealStepEvent = (typeof DEAL_STEPS)[number];

/** 결제 단계(2026-12-31): 결제 버튼을 누름 → (동의하지 않았으면) 동의 창이 뜸 → 토스 결제 시트가 뜸·못 뜸 → 시트의 [결제하기]를 누름 → 승인·실패 */
export type PayStepEvent = "pay_click" | "agree_prompt" | "paysheet_open" | "paysheet_error" | "checkout_open" | "payment_success" | "payment_fail";

export type AnalyticsEvent = "cta_click" | "form_start" | "form_submit" | "email_entered" | "prepay_ask_click" | "member_join" | "pouch_buy" | "ask_pay" | IntakeStepEvent | ChatStepEvent | HomeStepEvent | AskStepEvent | DealStepEvent | PayStepEvent;

const FORM_START_KEY = "va:form_start";
const CTA_CLICK_KEY = "va:cta_click";

/** 토스 오류 코드 형태(영문·숫자·밑줄, 64자 이하)만 그대로 보내고 그 밖은 UNKNOWN */
export function safeErrorCode(raw: unknown): string {
  return typeof raw === "string" && /^[A-Za-z0-9_]{1,64}$/.test(raw) ? raw : "UNKNOWN";
}

/*
 * window.va는 Vercel의 <Analytics />(SiteAnalytics)가 붙은 뒤에야 생긴다. 그 컴포넌트는 Suspense 안에 있어(useSearchParams) 화면보다 늦게 붙고,
 * 그전에 track()을 부르면 조용히 버려진다. 화면이 열리자마자 보내는 것이 그랬다(카카오에서 돌아온 member_join, 결제 실패 화면의 payment_fail, 첫 화면의 home_view).
 * 그래서 없으면 모아 뒀다가 생기면 보낸 차례대로 보낸다(2027-01-01). WAIT_MS가 지나도 안 생기면 버린다.
 */
const WAIT_MS = 10_000;
const POLL_MS = 100;
let waiting: (() => void)[] = [];
let poll: ReturnType<typeof setInterval> | null = null;

const ready = (): boolean => typeof window !== "undefined" && typeof window.va === "function";

function deliver(name: AnalyticsEvent, props?: { code: string }): void {
  try {
    track(name, props);
  } catch {
    // 무시
  }
}

function flushWhenReady(): ReturnType<typeof setInterval> {
  const started = Date.now();
  const timer = setInterval(() => {
    if (!ready() && Date.now() - started < WAIT_MS) return;
    clearInterval(timer);
    poll = null;
    const list = waiting;
    waiting = [];
    if (ready()) for (const run of list) run();
  }, POLL_MS);
  return timer;
}

function send(name: AnalyticsEvent, props?: { code: string }): void {
  if (typeof window === "undefined") return;
  // 기다리는 것이 남아 있으면 그 뒤에 붙인다(보낸 차례가 바뀌지 않게)
  if (ready() && !waiting.length) return deliver(name, props);
  waiting.push(() => deliver(name, props));
  poll ??= flushWhenReady();
}

/** 브라우저 세션(sessionStorage)당 1회만 보낸다 */
function sendOncePerSession(name: AnalyticsEvent, key: string): void {
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // sessionStorage를 못 쓰면 보내고 끝(중복 가능)
  }
  send(name);
}

/** 랜딩 하단 "무료로 먼저 맛보기" 버튼을 누를 때. 세션당 1회 */
export const trackCtaClick = (): void => sendOncePerSession("cta_click", CTA_CLICK_KEY);
/** 정보 입력 필드에 처음 포커스할 때. 세션당 1회 */
export const trackFormStart = (): void => sendOncePerSession("form_start", FORM_START_KEY);

/** 입력 단계를 마칠 때. 단계마다 세션당 1회(뒤로 갔다 다시 넘어가도 한 번) */
export const trackIntakeStep = (step: IntakeStepEvent): void => sendOncePerSession(step, `va:${step}`);

/** 무료 대화 단계. 세션당 1회(저장된 대화를 다시 보여 줄 때는 부르지 않는다) */
export const trackChatStep = (step: ChatStepEvent): void => sendOncePerSession(step, `va:${step}`);

/** 새 첫 화면에서 누른 것. 세션당 1회 */
export const trackHomeStep = (step: HomeStepEvent): void => sendOncePerSession(step, `va:${step}`);
/** 새 첫 화면을 봄. 화면이 그려지자마자 부른다(send가 window.va를 기다린다). 세션당 1회 */
export const trackHomeView = (): void => trackHomeStep("home_view");

/** 제자 상담소 단계. 세션당 1회 */
export const trackAskStep = (step: AskStepEvent): void => sendOncePerSession(step, `va:${step}`);
/** 24시간 할인 창. 세션당 1회 */
export const trackDeal = (step: DealStepEvent): void => sendOncePerSession(step, `va:${step}`);
/** 새로 가입한 회원(로그인은 세지 않는다). 가입 방법·연락처는 보내지 않는다 */
export const trackMemberJoin = (): void => send("member_join");
/** 복주머니 결제 완료. 금액·개수는 보내지 않는다 */
export const trackPouchBuy = (): void => send("pouch_buy");
export const trackAskPay = (): void => send("ask_pay");

/** 입력 완료(결제 전 화면으로). 세션당 1회 — 결제 전 화면에서 뒤로 와 [응, 알려줘]를 다시 눌러도 두 번 세지 않는다(2026-12-22) */
export const trackFormSubmit = (): void => sendOncePerSession("form_submit", "va:form_submit");
/** 이메일을 저장했을 때(2026-12-24부터 결제 뒤 결제 완료·리포트 화면, 그 전에는 결제 직전 화면). 세션당 1회, 이메일 값은 보내지 않는다 */
export const trackEmailEntered = (): void => sendOncePerSession("email_entered", "va:email_entered");
/**
 * 결제 직전 화면 '내 {신년}년 전체 풀이 받기'를 누름(2026-12-23). 이메일을 안 적었어도 센다(눌렀는데 이메일 안내에서 멈췄는지 가르려고). 세션당 1회.
 * 이메일 안 씀 → pay_click은 있고 email_entered 없음 / 금액에서 멈춤 → pay_click 자체가 없음
 */
export const trackPayClick = (): void => sendOncePerSession("pay_click", "va:pay_click");
/** 결제 직전 화면의 결제 버튼 밑 '이 질문 하나만 먼저 물어볼래?'를 누름(2026-12-31). 제자 고르는 화면으로 간다. 세션당 1회, 값 없음(Meta 픽셀에는 보내지 않는다) */
export const trackPrepayAsk = (): void => sendOncePerSession("prepay_ask_click", "va:prepay_ask_click");
/** 필수 동의 없이 결제 버튼을 눌러 동의 창이 뜸. 세션당 1회 */
export const trackAgreePrompt = (): void => sendOncePerSession("agree_prompt", "va:agree_prompt");
/** 리포트 결제의 토스 결제수단이 화면에 그려짐. 뜰 때마다(복주머니 결제는 부르지 않는다 — checkout_open과 같다) */
export const trackPaysheetOpen = (): void => send("paysheet_open");
/** 리포트 결제의 토스 위젯을 불러오지 못함. 오류 코드만 보내고, 코드가 없는 오류(스크립트를 못 받음 등)는 오류의 종류 이름을 보낸다 */
export const trackPaysheetError = (e: unknown): void => {
  const { code, name } = (e ?? {}) as { code?: unknown; name?: unknown };
  send("paysheet_error", { code: safeErrorCode(code ?? name) });
};
/** 토스 시트 안의 [결제하기]를 누름 */
export const trackCheckoutOpen = (): void => send("checkout_open");
export const trackPaymentSuccess = (): void => send("payment_success");
export const trackPaymentFail = (code: unknown): void => send("payment_fail", { code: safeErrorCode(code) });
