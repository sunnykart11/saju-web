"use client";

import { useEffect, useState } from "react";
import { getCharacter } from "@/config/characters";
import {
  formatProductTitle,
  getProduct,
  type ProductId,
} from "@/config/products";
import {
  INPUT_STORAGE_KEY,
  toPreviewPayload,
  type BirthFormValues,
} from "@/lib/birth";
import {
  inputHash,
  loadLastPrepay,
  loadPrepay,
  savePrepay,
  trackOnce,
  type PreviewResponse,
} from "@/lib/prepay-cache";
import type { ReportYears } from "@/lib/years";
import { AnalyzingLoader } from "./AnalyzingLoader";
import { BirthForm } from "./BirthForm";
import { Landing } from "./Landing";
import { PaySheet, type PayOrder } from "./PaySheet";
import { PrePayScreen } from "./PrePayScreen";
import { ReportView } from "./ReportView";

type Step = "landing" | "form" | "analyzing" | "prepay" | "report";

type Props = {
  productId: ProductId;
  years: ReportYears;
};

function scrollToTop() {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

function isPreviewResult(data: unknown): data is PreviewResponse {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return (
    d.chart != null &&
    typeof d.chart === "object" &&
    d.prepay != null &&
    typeof (d.prepay as Record<string, unknown>).hook === "string"
  );
}

export function ProductFlow({ productId, years }: Props) {
  const product = getProduct(productId);
  const character = product ? getCharacter(product.character) : undefined;
  const productTitle = product ? formatProductTitle(product.title, years) : "";

  const [step, setStep] = useState<Step>("landing");
  const [formValues, setFormValues] = useState<BirthFormValues | null>(null);
  const [previewBody, setPreviewBody] = useState<unknown>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [hash, setHash] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [devOrder, setDevOrder] = useState<{
    orderId: string;
    viewToken: string;
  } | null>(null);
  const [payOrder, setPayOrder] = useState<PayOrder | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    scrollToTop();
  }, [step]);

  // 새로고침: 결제 직전 화면까지 갔던 입력이면 같은 해시의 저장본으로 그 화면을 복원한다(다시 요청하지 않는다)
  useEffect(() => {
    let alive = true;
    queueMicrotask(() => {
      if (!alive) return;
      try {
        const last = loadLastPrepay();
        const raw = sessionStorage.getItem(INPUT_STORAGE_KEY);
        if (!last?.onPrepay || !raw) return;
        const values = JSON.parse(raw) as BirthFormValues;
        const body = toPreviewPayload(values, new Date());
        const h = inputHash(body);
        if (h !== last.hash) return;
        setFormValues(values);
        setPreviewBody(body);
        setHash(h);
        setPreview(last.preview);
        setStep("prepay");
      } catch {
        /* ignore: 복원 실패는 처음 화면으로 */
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!product || !product.enabled || !character) {
    return (
      <main className="flex min-h-dvh items-center justify-center text-sm text-white/70">
        상품을 찾을 수 없어.
      </main>
    );
  }

  const shellStyle = {
    ["--accent" as string]: product.theme.accent,
    background: product.theme.main,
  };

  function handleFormSubmit(values: BirthFormValues) {
    const body = toPreviewPayload(values, new Date());
    try {
      sessionStorage.setItem(INPUT_STORAGE_KEY, JSON.stringify(values));
    } catch {
      /* ignore quota / private mode */
    }
    setFormValues(values);
    setPreviewBody(body);
    setError(null);
    // 같은 입력값이면 저장된 미리보기를 그대로 쓴다. 입력값이 바뀌면(해시가 다르면) 새로 받는다
    const h = inputHash(body);
    setHash(h);
    const cached = loadPrepay(h);
    if (cached) {
      setPreview(cached.preview);
      savePrepay({ hash: h, onPrepay: true });
      setStep("prepay");
      return;
    }
    setStep("analyzing");
  }

  /** 개발 환경 전용: 결제 단계 대신 입력값으로 바로 리포트 생성을 시작한다(/api/dev/start). 운영에서는 이 함수를 쓰지 않는다 */
  async function handleDevPay(devAsOf?: string) {
    if (!previewBody || typeof previewBody !== "object") return;
    setError(null);
    // asOf: 개발 입력칸 값이 있으면 그 시각, 없으면 서버가 정한다(DEV_NOW가 있으면 그 시각)
    const { asOf: _omit, ...base } = previewBody as Record<string, unknown>;
    void _omit;
    const rest = devAsOf ? { ...base, asOf: devAsOf } : base;
    try {
      const res = await fetch("/api/dev/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(rest),
      });
      if (!res.ok) throw new Error("start failed");
      const data = (await res.json()) as { orderId: string; viewToken: string };
      setDevOrder({ orderId: data.orderId, viewToken: data.viewToken });
      // 개발 모드에서는 이 시작이 결제 완료를 대신한다. 실제 결제에서는 결제 확정 서버 처리에서 같은 이벤트를 기록한다
      trackOnce(
        hash,
        "pay_complete",
        loadPrepay(hash)?.firstWords?.mode ?? "code",
      );
      setStep("report");
    } catch {
      setError("리포트 생성을 시작하지 못했어.");
    }
  }

  /** 결제: 서버에 주문(pending)을 만들고 결제 시트를 연다. 금액·주문번호는 서버가 정한다 */
  async function handlePay(email: string) {
    if (paying || !previewBody || typeof previewBody !== "object") return;
    setError(null);
    setPaying(true);
    const { asOf: _omit, ...base } = previewBody as Record<string, unknown>;
    void _omit;
    try {
      const res = await fetch("/api/order/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...base, productId, email, agreed: true }),
      });
      if (res.status === 429) throw new Error("rate");
      if (!res.ok) throw new Error("create failed");
      const data = (await res.json()) as PayOrder;
      setPayOrder(data);
    } catch (e) {
      setError(e instanceof Error && e.message === "rate" ? "요청이 너무 많아." : "결제를 준비하지 못했어.");
    } finally {
      setPaying(false);
    }
  }

  function handlePreviewDone(data: unknown) {
    if (!isPreviewResult(data)) {
      setError("팔자를 읽는 중 문제가 생겼어. 다시 한번 해볼래?");
      setStep("form");
      return;
    }
    savePrepay({ hash, preview: data, at: Date.now(), onPrepay: true });
    setPreview(data);
    setStep("prepay");
  }

  return (
    <div
      className="flex min-h-dvh justify-center"
      style={{ background: "#1a1228" }}
    >
      <div
        key={step}
        className="screen-enter relative w-full max-w-[375px] min-h-dvh shadow-2xl"
        style={shellStyle}
      >
        {step === "landing" && (
          <Landing
            product={product}
            character={character}
            productTitle={productTitle}
            mainYear={years.main}
            onStart={() => setStep("form")}
          />
        )}

        {step === "form" && (
          <>
            <BirthForm
              product={product}
              character={character}
              productTitle={productTitle}
              initial={formValues ?? undefined}
              onSubmit={handleFormSubmit}
              onBack={() => setStep("landing")}
            />
            {error ? (
              <p
                className="px-5 pb-6 text-center text-[13px] text-red-300"
                role="alert"
              >
                {error}
              </p>
            ) : null}
          </>
        )}

        {step === "analyzing" && previewBody != null ? (
          <AnalyzingLoader
            product={product}
            character={character}
            productTitle={productTitle}
            requestBody={previewBody}
            onDone={handlePreviewDone}
          />
        ) : null}

        {step === "prepay" && preview ? (
          <PrePayScreen
            product={product}
            character={character}
            productTitle={productTitle}
            preview={preview}
            hash={hash}
            requestBody={previewBody}
            onBack={() => {
              savePrepay({ hash, onPrepay: false });
              setStep("form");
            }}
            marital={formValues?.maritalStatus}
            noQuestion={!formValues?.question?.trim()}
            onPay={handlePay}
            onDevPay={process.env.NODE_ENV !== "production" ? handleDevPay : undefined}
            payError={error}
          />
        ) : null}

        {step === "report" && devOrder ? (
          <ReportView
            orderId={devOrder.orderId}
            viewToken={devOrder.viewToken}
          />
        ) : null}
      </div>
      {/* 결제 시트는 화면 전환 애니메이션(transform) 밖에 둬서 화면 전체를 덮게 한다 */}
      {step === "prepay" && payOrder ? (
        <PaySheet
          order={payOrder}
          accent={product.theme.accent}
          onClose={() => setPayOrder(null)}
        />
      ) : null}
    </div>
  );
}
