"use client";

import { useEffect, useState } from "react";
import { getCharacter } from "@/config/characters";
import { formatProductTitle, getProduct, type ProductId } from "@/config/products";
import {
  INPUT_STORAGE_KEY,
  PREVIEW_STORAGE_KEY,
  toPreviewPayload,
  type BirthFormValues,
} from "@/lib/birth";
import type { PreviewResult } from "@/lib/saju/preview";
import type { ReportYears } from "@/lib/years";
import { AnalyzingLoader } from "./AnalyzingLoader";
import { BirthForm } from "./BirthForm";
import { Checkout } from "./Checkout";
import { Landing } from "./Landing";
import { Preview } from "./Preview";

type Step = "landing" | "form" | "analyzing" | "preview" | "checkout";

type Props = {
  productId: ProductId;
  years: ReportYears;
};

function scrollToTop() {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

function isPreviewResult(data: unknown): data is PreviewResult {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return (
    typeof d.previewText === "string" &&
    d.chart != null &&
    typeof d.chart === "object" &&
    d.open != null &&
    typeof d.open === "object" &&
    d.locks != null &&
    typeof d.locks === "object" &&
    d.payment != null &&
    typeof d.payment === "object"
  );
}

export function ProductFlow({ productId, years }: Props) {
  const product = getProduct(productId);
  const character = product ? getCharacter(product.character) : undefined;
  const productTitle = product ? formatProductTitle(product.title, years) : "";

  const [step, setStep] = useState<Step>("landing");
  const [formValues, setFormValues] = useState<BirthFormValues | null>(null);
  const [previewBody, setPreviewBody] = useState<unknown>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    scrollToTop();
  }, [step]);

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
    setStep("analyzing");
  }

  function handlePreviewDone(data: unknown) {
    if (!isPreviewResult(data)) {
      setError("팔자를 읽는 중 문제가 생겼어. 다시 한번 해볼래?");
      setStep("form");
      return;
    }
    try {
      sessionStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* ignore */
    }
    setPreview(data);
    setStep("preview");
  }

  function handlePreviewError(message: string) {
    setError(message);
    setStep("form");
  }

  return (
    <div className="flex min-h-dvh justify-center" style={{ background: "#1a1228" }}>
      <div className="relative w-full max-w-[375px] min-h-dvh shadow-2xl" style={shellStyle}>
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
              <p className="px-5 pb-6 text-center text-[13px] text-red-300" role="alert">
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
            onError={handlePreviewError}
          />
        ) : null}

        {step === "preview" && preview ? (
          <Preview
            product={product}
            character={character}
            productTitle={productTitle}
            preview={preview}
            onContinue={() => setStep("checkout")}
          />
        ) : null}

        {step === "checkout" && preview ? (
          <Checkout
            product={product}
            character={character}
            productTitle={productTitle}
            preview={preview}
            onBack={() => setStep("preview")}
          />
        ) : null}
      </div>
    </div>
  );
}
