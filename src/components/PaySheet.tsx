"use client";

import { useEffect, useRef, useState } from "react";
import { ANONYMOUS, loadTossPayments, type TossPaymentsWidgets } from "@tosspayments/tosspayments-sdk";

export type PayOrder = {
  orderId: string;
  amount: number;
  orderName: string;
  clientKey: string;
};

type Props = {
  order: PayOrder;
  accent: string;
  onClose: () => void;
};

const won = (n: number) => n.toLocaleString("ko-KR");

/**
 * 결제 시트: 결제 전 화면 위에 토스페이먼츠 결제위젯(결제수단·약관)을 띄운다.
 * 금액은 서버가 주문을 만들 때 정한 값만 쓴다. 성공·실패는 토스가 /pay/success, /pay/fail로 보낸다.
 */
export function PaySheet({ order, accent, onClose }: Props) {
  const widgetsRef = useRef<TossPaymentsWidgets | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const toss = await loadTossPayments(order.clientKey);
        const widgets = toss.widgets({ customerKey: ANONYMOUS });
        await widgets.setAmount({ currency: "KRW", value: order.amount });
        await Promise.all([
          widgets.renderPaymentMethods({ selector: "#toss-payment-methods", variantKey: "DEFAULT" }),
          widgets.renderAgreement({ selector: "#toss-agreement", variantKey: "AGREEMENT" }),
        ]);
        if (!alive) return;
        widgetsRef.current = widgets;
        setReady(true);
      } catch {
        if (alive) setError("결제창을 불러오지 못했어. 잠시 뒤 다시 열어 줘.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [order.clientKey, order.amount]);

  async function handleRequest() {
    const widgets = widgetsRef.current;
    if (!widgets || busy) return;
    setBusy(true);
    setError(null);
    try {
      const origin = window.location.origin;
      await widgets.requestPayment({
        orderId: order.orderId,
        orderName: order.orderName,
        successUrl: `${origin}/pay/success`,
        failUrl: `${origin}/pay/fail`,
      });
    } catch {
      // 사용자가 결제창을 닫은 경우 등: 시트는 그대로 두고 다시 누를 수 있게 한다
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
