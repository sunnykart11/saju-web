"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { trackPaymentFail, trackPaymentSuccess, trackPouchBuy } from "@/lib/analytics-events";
import { trackMetaPurchaseOnce } from "@/lib/metaPixel";
import { loadLastPrepay, savePrepay, trackOnce } from "@/lib/prepay-cache";

const MESSAGE: Record<string, string> = {
  amount_mismatch: "결제 금액이 주문과 달라서 승인하지 않았어. 결제는 진행되지 않았어.",
  refunded: "환불된 주문이야.",
  not_found: "주문을 찾을 수 없어. 처음부터 다시 해 줘.",
  toss: "결제 승인이 되지 않았어. 결제는 진행되지 않았어.",
  WAITING_FOR_DEPOSIT: "가상계좌 입금은 받지 않아. 카드나 간편결제로 다시 해 줘. 결제된 금액은 없어.",
  member_gone: "탈퇴한 회원의 주문이라 승인하지 않았어. 결제는 진행되지 않았어.",
};
/** 돈이 나갔는지 아직 모르는 답. '진행되지 않았어'라고 말하지 않고 다시 물어본다(다른 요청이 확인 중·토스의 답을 못 받음·서버 오류) */
const UNSURE = ["busy", "checking", "server"];
/** 다시 물어보는 간격과 횟수(약 40초). 그래도 모르면 기다려 달라고 하고, 서버의 감시 작업이 10분마다 마저 확인한다 */
const RETRY_MS = 4000;
const RETRIES = 10;

type ConfirmReply = { ok?: boolean; reportUrl?: string; orderName?: string; amount?: number; reason?: string; code?: string | null; already?: boolean; pouch?: boolean };
type PaySuccessParams = { paymentKey: string; orderId: string; amount: number };
const PAY_SUCCESS_KEY = "pay:success";

function savePaySuccessParams(p: PaySuccessParams): void {
  try {
    sessionStorage.setItem(PAY_SUCCESS_KEY, JSON.stringify(p));
  } catch {
    // 무시(새로고침 때만 쓰인다)
  }
}

function loadPaySuccessParams(): PaySuccessParams {
  try {
    const p = JSON.parse(sessionStorage.getItem(PAY_SUCCESS_KEY) ?? "null") as Partial<PaySuccessParams> | null;
    return { paymentKey: String(p?.paymentKey ?? ""), orderId: String(p?.orderId ?? ""), amount: Number(p?.amount) };
  } catch {
    return { paymentKey: "", orderId: "", amount: NaN };
  }
}

export function PaySuccess() {
  const params = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  /** 결과를 아직 모른다. slow: 여러 번 물어봐도 몰라서 손님이 다시 누르게 한다 */
  const [unsure, setUnsure] = useState<"no" | "asking" | "slow">("no");
  /** 복주머니 주문(p_로 시작)이면 오류 화면에서 충전 화면으로 돌려보낸다 */
  const [isPouch, setIsPouch] = useState(false);
  const started = useRef(false);
  const askAgain = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // 결제 키·주문번호는 주소창에서 지우고(분석·광고 도구가 현재 주소를 함께 보내므로) 이 탭의 sessionStorage에만 둔다.
    // 새로고침하면 주소에 쿼리가 없으니 저장해 둔 값으로 다시 확인한다
    const fromUrl = { paymentKey: params.get("paymentKey") ?? "", orderId: params.get("orderId") ?? "", amount: Number(params.get("amount")) };
    const { paymentKey, orderId, amount } = fromUrl.paymentKey ? fromUrl : loadPaySuccessParams();
    if (!paymentKey || !orderId || !Number.isFinite(amount)) {
      queueMicrotask(() => setError("결제 정보가 올바르지 않아. 처음부터 다시 해 줘."));
      return;
    }
    savePaySuccessParams({ paymentKey, orderId, amount });
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    /** 서버에 한 번 물어본다. 답이 없거나 연결이 끊기면 server로 본다 */
    const confirm = async (): Promise<ConfirmReply> => {
      try {
        const res = await fetch("/api/pay/confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ paymentKey, orderId, amount }),
        });
        return ((await res.json().catch(() => null)) as ConfirmReply | null) ?? { reason: "server" };
      } catch {
        return { reason: "server" };
      }
    };
    const run = async (retried: boolean) => {
      setIsPouch(orderId.startsWith("p_"));
      let data = await confirm();
      for (let i = 0; i < RETRIES && !data.ok && UNSURE.includes(data.reason ?? ""); i++) {
        setUnsure("asking");
        retried = true;
        await new Promise((r) => setTimeout(r, RETRY_MS));
        data = await confirm();
      }
      if (data.ok && data.reportUrl) {
        // 새로고침 등으로 이미 승인된 주문을 다시 확인한 경우는 세지 않는다(이 화면이 답을 못 받아 다시 물어본 것은 센다)
        if (!data.already || retried) {
          if (data.pouch) trackPouchBuy();
          else trackPaymentSuccess();
          // Meta Purchase: 서버가 확인한 결제 금액, 주문번호로 중복 제거. 픽셀이 준비될 때까지(최대 5초) 리포트로 넘어가지 않는다
          await trackMetaPurchaseOnce({ orderId, contentName: data.orderName ?? "", value: typeof data.amount === "number" ? data.amount : amount });
        }
        // 복주머니를 산 것은 리포트의 결제 전 화면과 상관없다(보던 풀이를 그대로 남겨 둔다)
        const last = data.pouch ? null : loadLastPrepay();
        if (last) {
          trackOnce(last.hash, "pay_complete", last.firstWords?.mode ?? "code");
          // 결제를 마쳤으니 첫 화면에서 결제 전 화면으로 되돌아가지 않게 한다
          savePrepay({ hash: last.hash, onPrepay: false });
        }
        router.replace(data.reportUrl);
        return;
      }
      trackPaymentFail(data.code ?? data.reason);
      if (UNSURE.includes(data.reason ?? "")) {
        setUnsure("slow");
        return;
      }
      setUnsure("no");
      setError(MESSAGE[data.code ?? ""] ?? MESSAGE[data.reason ?? ""] ?? "결제를 확인하지 못했어. 잠시 뒤 새로고침해 줘.");
    };
    askAgain.current = () => {
      setUnsure("asking");
      void run(true);
    };
    void run(false);
  }, [params, router]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-[375px] flex-col items-center justify-center gap-4 bg-[#1A1228] px-6 text-center text-white">
      {error ? (
        <>
          <p className="text-[14px] text-white/80" role="alert">{error}</p>
          <Link href={isPouch ? "/pouch" : "/lifetime"} className="rounded-xl border border-white/25 px-5 py-2.5 text-[13px] text-white/80">{isPouch ? "충전 화면으로" : "처음 화면으로"}</Link>
        </>
      ) : unsure === "slow" ? (
        <>
          <p className="text-[14px] leading-relaxed break-keep text-white/80" role="alert">
            결제 확인이 늦어지고 있어. <b>다시 결제하지 말고</b> 이 창을 그대로 둔 채로 조금 기다렸다가 아래를 눌러 줘. 결제된 게 확인되면 바로 이어져.
          </p>
          <button type="button" onClick={() => askAgain.current()} className="rounded-xl border border-white/25 px-5 py-2.5 text-[13px] text-white/80">다시 확인하기</button>
        </>
      ) : (
        <p className="text-[14px] leading-relaxed text-white/70" role="status">
          결제를 확인하고 있어. {unsure === "asking" ? "조금 오래 걸리네. 창을 닫지 말고 기다려 줘." : "잠깐만 기다려 줘."}
        </p>
      )}
    </main>
  );
}
