"use client";

import { useEffect, useRef, useState } from "react";
import { trackCheckoutOpen, trackPaymentFail, trackPaysheetError, trackPaysheetOpen } from "@/lib/analytics-events";
import { trackMeta } from "@/lib/metaPixel";
import { saveRetryUrl } from "@/lib/pay-retry";
import { ANONYMOUS, loadTossPayments, type TossPaymentsWidgets, type WidgetAgreementWidget, type WidgetPaymentMethodWidget } from "@tosspayments/tosspayments-sdk";

export type PayOrder = {
  orderId: string;
  amount: number;
  orderName: string;
  clientKey: string;
};

type Props = {
  order: PayOrder;
  accent: string;
  /** 복주머니 결제면 실패했을 때 돌아올 충전 화면. 리포트 결제 단계를 세는 paysheet_open·paysheet_error·checkout_open은 이때 보내지 않는다 */
  retryUrl?: string;
  onClose: () => void;
};

const won = (n: number) => n.toLocaleString("ko-KR");

type Rendered = { widgets: TossPaymentsWidgets; methods: WidgetPaymentMethodWidget; agreement: WidgetAgreementWidget };

async function renderWidgets(clientKey: string, amount: number): Promise<Rendered> {
  const toss = await loadTossPayments(clientKey);
  const widgets = toss.widgets({ customerKey: ANONYMOUS });
  await widgets.setAmount({ currency: "KRW", value: amount });
  const [methods, agreement] = await Promise.all([
    widgets.renderPaymentMethods({ selector: "#toss-payment-methods", variantKey: "DEFAULT" }),
    widgets.renderAgreement({ selector: "#toss-agreement", variantKey: "AGREEMENT" }),
  ]);
  return { widgets, methods, agreement };
}

/**
 * 결제 시트: 결제 전 화면 위에 토스페이먼츠 결제위젯(결제수단·약관)을 띄운다.
 * 금액은 서버가 주문을 만들 때 정한 값만 쓴다. 성공·실패는 토스가 /pay/success, /pay/fail로 보낸다.
 */
export function PaySheet({ order, accent, retryUrl, onClose }: Props) {
  const widgetsRef = useRef<TossPaymentsWidgets | null>(null);
  /** 위젯은 시트 하나에 한 번만 그린다(토스는 결제수단 위젯을 한 화면에 하나만 허용). 개발 모드 StrictMode의 두 번 실행에도 다시 그리지 않는다 */
  const initRef = useRef<Promise<Rendered> | null>(null);
  const destroyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    // StrictMode의 가짜 정리(cleanup) 직후 다시 실행되면 예약된 제거를 취소한다
    if (destroyTimer.current) {
      clearTimeout(destroyTimer.current);
      destroyTimer.current = null;
    }
    if (!initRef.current) initRef.current = renderWidgets(order.clientKey, order.amount);
    const init = initRef.current;
    init.then(
      (r) => {
        if (!alive) return;
        widgetsRef.current = r.widgets;
        setReady(true);
        if (!retryUrl) trackPaysheetOpen();
      },
      (e: unknown) => {
        const code = (e as { code?: string })?.code;
        console.error("toss widget load failed", code ?? "", e instanceof Error ? e.message : String(e));
        if (!alive) return;
        setError(`결제창을 불러오지 못했어. 잠시 뒤 다시 열어 줘.${code ? ` (${code})` : ""}`);
        if (!retryUrl) trackPaysheetError(e);
      },
    );
    return () => {
      alive = false;
      // 실제로 시트를 닫을 때만 위젯을 지운다(다시 열면 새로 그릴 수 있게)
      destroyTimer.current = setTimeout(() => {
        initRef.current = null;
        widgetsRef.current = null;
        void init.then((r) => Promise.allSettled([r.methods.destroy(), r.agreement.destroy()]), () => undefined);
      }, 0);
    };
  }, [order.clientKey, order.amount, retryUrl]);

  async function handleRequest() {
    const widgets = widgetsRef.current;
    if (!widgets || busy) return;
    setBusy(true);
    setError(null);
    try {
      const origin = window.location.origin;
      saveRetryUrl(retryUrl);
      if (!retryUrl) trackCheckoutOpen();
      trackMeta("InitiateCheckout", { content_name: order.orderName, value: order.amount, currency: "KRW" });
      await widgets.requestPayment({
        orderId: order.orderId,
        orderName: order.orderName,
        successUrl: `${origin}/pay/success`,
        failUrl: `${origin}/pay/fail`,
      });
    } catch (e: unknown) {
      // 사용자가 결제창을 닫은 경우 등: 시트는 그대로 두고 다시 누를 수 있게 한다
      trackPaymentFail((e as { code?: unknown })?.code);
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" role="dialog" aria-modal="true" aria-label="결제">
      <div className="max-h-[92dvh] w-full max-w-[375px] overflow-y-auto rounded-t-2xl bg-white text-[#191f28]">
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <div>
            <p className="text-[12px] text-[#6b7684]">{order.orderName}</p>
            <p className="text-[18px] font-bold">{won(order.amount)}원</p>
          </div>
          <button type="button" onClick={onClose} className="px-2 py-1 text-[14px] text-[#6b7684]" aria-label="닫기">
            닫기
          </button>
        </div>
        <div id="toss-payment-methods" />
        <div id="toss-agreement" />
        <div className="px-5 pt-2 pb-5">
          {error ? <p className="mb-2 text-center text-[12.5px] text-red-500" role="alert">{error}</p> : null}
          <button
            type="button"
            onClick={handleRequest}
            disabled={!ready || busy}
            className="w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] disabled:opacity-50"
            style={{ background: accent }}
            data-testid="toss-pay-button"
          >
            {ready ? `${won(order.amount)}원 결제하기` : "결제창 불러오는 중"}
          </button>
        </div>
      </div>
    </div>
  );
}
