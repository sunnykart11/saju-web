/**
 * Meta 픽셀 래퍼(브라우저 전용). window.fbq가 없으면(픽셀 꺼짐·차단·로드 전) 아무것도 하지 않고 넘어간다.
 * 이벤트 값은 상품명·금액·통화·분류만 받는다(타입으로 막는다). 이름·생년월일·태어난 시각·이메일·질문·풀이 내용은 넣지 않는다.
 *
 * 픽셀은 이벤트마다 현재 주소 전체를 Meta로 보낸다. 그래서
 * - /report(열람 토큰 t가 주소에 있다)·/dev에서는 픽셀을 아예 불러오지 않고,
 * - /pay에서는 불러오되 PageView를 자동으로 보내지 않는다(결제 완료 화면은 주소의 결제 키를 지운 뒤에 보낸다).
 * - 주소가 바뀔 때 자동 PageView(disablePushState)와 버튼·페이지 정보 자동 수집(autoConfig)은 끈다.
 */

type Fbq = ((...args: unknown[]) => void) & { callMethod?: unknown };

declare global {
  interface Window {
    fbq?: Fbq;
  }
}

export type MetaContentParams = {
  content_name: string;
  value: number;
  currency: "KRW";
  content_category?: "saju";
};

export type MetaEvent = "PageView" | "ViewContent" | "AddToCart" | "InitiateCheckout" | "Purchase" | "Lead" | "CompleteRegistration";

/** Lead(정보 입력 완료) 값: 상품명·분류만(금액 없음) */
export type MetaLeadParams = { content_name: string; content_category: "saju" };

/** 픽셀을 아예 불러오지 않는 경로 */
const NO_PIXEL_PATH = /^\/(report|dev)(\/|$)/;
/** 불러오되 PageView는 자동으로 보내지 않는 경로 */
const NO_AUTO_PAGEVIEW_PATH = /^\/(report|dev|pay)(\/|$)/;

export const metaPixelLoadAllowed = (pathname: string): boolean => !NO_PIXEL_PATH.test(pathname);
export const metaPixelPageViewAllowed = (pathname: string): boolean => !NO_AUTO_PAGEVIEW_PATH.test(pathname);

/** 픽셀 ID는 숫자만(스크립트에 그대로 들어가므로 다른 문자는 받지 않는다) */
export function validMetaPixelId(raw: string | undefined): string | null {
  const id = raw?.trim() ?? "";
  return /^\d{6,20}$/.test(id) ? id : null;
}

/** Meta 기본 코드 + 위 제한. id는 validMetaPixelId를 거친 값만 넣는다 */
export function metaPixelBaseCode(id: string): string {
  return [
    `if(!${NO_PIXEL_PATH}.test(location.pathname)){`,
    "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};",
    "if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;",
    "s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');",
    "fbq.disablePushState=true;",
    `fbq('set','autoConfig',false,'${id}');`,
    `fbq('init','${id}');`,
    `if(!${NO_AUTO_PAGEVIEW_PATH}.test(location.pathname))fbq('track','PageView');`,
    "}",
  ].join("");
}

/** 보냈으면 true. fbq가 없으면 조용히 false */
export function trackMeta(event: "PageView"): boolean;
export function trackMeta(event: "Lead" | "CompleteRegistration", params: MetaLeadParams): boolean;
export function trackMeta(event: Exclude<MetaEvent, "PageView" | "Lead" | "CompleteRegistration">, params: MetaContentParams, opts?: { eventID: string }): boolean;
export function trackMeta(event: MetaEvent, params?: MetaContentParams | MetaLeadParams, opts?: { eventID: string }): boolean {
  try {
    if (typeof window === "undefined" || typeof window.fbq !== "function") return false;
    if (!params) window.fbq("track", event);
    else if (opts) window.fbq("track", event, params, opts);
    else window.fbq("track", event, params);
    return true;
  } catch {
    return false;
  }
}

/** fbevents.js까지 불러와 바로 보낼 수 있는 상태(대기열에 쌓이지 않는다) */
export function metaPixelReady(): boolean {
  return typeof window !== "undefined" && typeof window.fbq?.callMethod === "function";
}

/** 준비될 때까지 기다린다. 픽셀이 아예 없으면(꺼짐) 짧게만 기다리고 false */
export async function waitMetaPixelReady(timeoutMs = 2000, absentMs = 500): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (metaPixelReady()) return true;
    if (typeof window.fbq !== "function" && Date.now() - start >= absentMs) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
  return metaPixelReady();
}

/**
 * 픽셀 기본 코드(next/script afterInteractive)가 실행돼 fbq가 생길 때까지 기다렸다 보낸다(최대 timeoutMs).
 * 첫 화면이 그려지자마자 보내면 fbq가 아직 없어 버려졌다(2026-12-22: ViewContent가 PageView의 18%뿐이던 원인).
 * fbq가 생기면 fbevents.js가 다 받아지기 전이어도 대기열에 쌓였다가 나간다.
 */
export async function trackMetaWhenLoaded(event: "ViewContent", params: MetaContentParams, timeoutMs = 5000): Promise<boolean> {
  return (await waitFbq(timeoutMs)) && trackMeta(event, params);
}

async function waitFbq(timeoutMs: number): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (typeof window !== "undefined" && typeof window.fbq === "function") return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

/** 제자 상담소에 새로 가입함(2026-12-31). 가입 방법·연락처는 보내지 않는다. 카카오에서 막 돌아온 화면에서도 부르므로 픽셀을 기다린다 */
export async function trackMetaRegistration(timeoutMs = 5000): Promise<boolean> {
  return (await waitFbq(timeoutMs)) && trackMeta("CompleteRegistration", { content_name: "제자 상담소", content_category: "saju" });
}

const PURCHASE_KEY = (orderId: string) => `meta:purchase:${orderId}`;

/**
 * 결제 완료 Purchase를 주문마다 한 번만 보낸다(sessionStorage에 주문번호 기록). 픽셀 준비를 최대 5초 기다린다.
 * 픽셀이 준비되지 않았으면 보내지 않는다: 대기열에 쌓인 채 리포트 화면(주소에 열람 토큰)으로 넘어가면 그 주소가 함께 전송되기 때문.
 */
export async function trackMetaPurchaseOnce(args: { orderId: string; contentName: string; value: number }): Promise<boolean> {
  try {
    if (sessionStorage.getItem(PURCHASE_KEY(args.orderId))) return false;
  } catch {
    // sessionStorage를 못 쓰면 아래 confirm의 already 검사에만 맡긴다
  }
  // 느린 폰에서도 놓치지 않게 5초까지 기다린다(2026-12-22, 이전 2초)
  if (!(await waitMetaPixelReady(5000))) return false;
  try {
    sessionStorage.setItem(PURCHASE_KEY(args.orderId), "1");
  } catch {
    // 무시
  }
  trackMeta("PageView");
  return trackMeta("Purchase", { content_name: args.contentName, value: args.value, currency: "KRW" }, { eventID: args.orderId });
}

const LEAD_KEY = "meta:lead";

/**
 * 정보 입력 완료 Lead: 브라우저 세션당 한 번(둘 다 해도 한 번). 상품명·분류만 보낸다.
 *  - 전체 사주(2026-12-21): 입력 단계를 마치고(무료 상담 [응, 알려줘] 또는 건너뛰기) 결제 전 화면으로 넘어갈 때
 *  - 제자 상담소(2027-01-01): 생일을 알려 주고 그 제자에게 첫 질문을 보낼 때. 질문 내용과 제자는 보내지 않는다
 * 결제가 적어 구매 전환만으로는 광고 학습이 안 되므로 그 앞 단계를 알린다.
 */
export function trackMetaLeadOnce(contentName: string): boolean {
  try {
    if (sessionStorage.getItem(LEAD_KEY)) return false;
  } catch {
    // 못 쓰면 그냥 보낸다(중복 가능)
  }
  const sent = trackMeta("Lead", { content_name: contentName, content_category: "saju" });
  if (sent) {
    try {
      sessionStorage.setItem(LEAD_KEY, "1");
    } catch {
      // 무시
    }
  }
  return sent;
}

const ATC_KEY = "meta:atc";

/**
 * 전체 풀이 선택 AddToCart(2026-12-25): 무료 대화의 '내 풀이 먼저 보기' 또는 [응, 알려줘]를 눌러 결제 전 화면으로 갈 때,
 * 브라우저 세션당 한 번. 상품명·금액·통화만 보낸다(질문·대화 내용은 보내지 않는다). 처리방침 4차 개정에 반영.
 */
export function trackMetaAddToCartOnce(contentName: string, value: number): boolean {
  try {
    if (sessionStorage.getItem(ATC_KEY)) return false;
  } catch {
    // 못 쓰면 그냥 보낸다(중복 가능)
  }
  const sent = trackMeta("AddToCart", { content_name: contentName, content_category: "saju", value, currency: "KRW" });
  if (sent) {
    try {
      sessionStorage.setItem(ATC_KEY, "1");
    } catch {
      // 무시
    }
  }
  return sent;
}
