"use client";

import { useState } from "react";
import { getCharacter } from "@/config/characters";
import { formatProductTitle, getProduct, type ProductId } from "@/config/products";
import {
  INPUT_STORAGE_KEY,
  PREVIEW_STORAGE_KEY,
  toPreviewPayload,
  type BirthFormValues,
} from "@/lib/birth";
import type { ReportYears } from "@/lib/years";
import { AnalyzingLoader } from "./AnalyzingLoader";
import { BirthForm } from "./BirthForm";
import { Landing } from "./Landing";

type Step = "landing" | "form" | "analyzing" | "ready";

type Props = {
  productId: ProductId;
  years: ReportYears;
};

export function ProductFlow({ productId, years }: Props) {
  const product = getProduct(productId);
  const character = product ? getCharacter(product.character) : undefined;
  const productTitle = product ? formatProductTitle(product.title, years) : "";

  const [step, setStep] = useState<Step>("landing");
  const [formValues, setFormValues] = useState<BirthFormValues | null>(null);
  const [previewBody, setPreviewBody] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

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
    try {
      sessionStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* ignore */
    }
    setStep("ready");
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

        {step === "ready" && (
          <div
            className="flex min-h-dvh flex-col items-center justify-center px-5 text-center"
            style={{ color: "#F5F0E8" }}
          >
            <p className="absolute top-5 left-0 right-0 text-[11px] tracking-wide text-white/55">
              {productTitle}
            </p>
            <p className="font-serif text-[18px]" style={{ color: product.theme.accent }}>
              흠… 이거 재밌는 팔자네.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
