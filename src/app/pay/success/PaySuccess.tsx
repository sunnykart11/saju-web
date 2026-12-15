"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { trackPaymentFail, trackPaymentSuccess } from "@/lib/analytics-events";
import { loadLastPrepay, savePrepay, trackOnce } from "@/lib/prepay-cache";

const MESSAGE: Record<string, string> = {
  amount_mismatch: "결제 금액이 주문과 달라서 승인하지 않았어. 결제는 진행되지 않았어.",
  refunded: "환불된 주문이야.",
  not_found: "주문을 찾을 수 없어. 처음부터 다시 해 줘.",
  busy: "결제를 확인하는 중이야. 잠시 뒤 새로고침해 줘.",
  toss: "결제 승인이 되지 않았어. 결제는 진행되지 않았어.",
};

export function PaySuccess() {
  const params = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const paymentKey = params.get("paymentKey") ?? "";
    const orderId = params.get("orderId") ?? "";
    const amount = Number(params.get("amount"));
    if (!paymentKey || !orderId || !Number.isFinite(amount)) {
      queueMicrotask(() => setError("결제 정보가 올바르지 않아. 처음부터 다시 해 줘."));
      return;
    }
    (async () => {
      try {
        const res = await fetch("/api/pay/confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ paymentKey, orderId, amount }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; reportUrl?: string; reason?: string; code?: string | null; already?: boolean };
        if (data.ok && data.reportUrl) {
          // 새로고침 등으로 이미 승인된 주문을 다시 확인한 경우는 세지 않는다
          if (!data.already) trackPaymentSuccess();
          const last = loadLastPrepay();
          if (last) {
            trackOnce(last.hash, "pay_complete", last.firstWords?.mode ?? "code");
            // 결제를 마쳤으니 첫 화면에서 결제 전 화면으로 되돌아가지 않게 한다
            savePrepay({ hash: last.hash, onPrepay: false });
          }
          router.replace(data.reportUrl);
          return;
        }
        trackPaymentFail(data.code ?? data.reason);
        setError(MESSAGE[data.reason ?? ""] ?? "결제를 확인하지 못했어. 잠시 뒤 새로고침해 줘.");
      } catch {
        setError("결제를 확인하지 못했어. 잠시 뒤 새로고침해 줘.");
      }
    })();
  }, [params, router]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-[375px] flex-col items-center justify-center gap-4 bg-[#1A1228] px-6 text-center text-white">
      {error ? (
        <>
          <p className="text-[14px] text-white/80" role="alert">{error}</p>
          <Link href="/" className="rounded-xl border border-white/25 px-5 py-2.5 text-[13px] text-white/80">처음 화면으로</Link>
        </>
      ) : (
        <p className="text-[14px] text-white/70" role="status">결제를 확인하고 있어. 잠깐만 기다려 줘.</p>
      )}
    </main>
  );
}
