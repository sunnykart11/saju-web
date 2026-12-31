"use client";

import { useEffect, useRef, useState } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import {
  ANALYZING_ERROR_MESSAGE,
  ANALYZING_LINE_MS,
  ANALYZING_LINES,
  ANALYZING_MIN_MS,
  ANALYZING_RETRY_LABEL,
  ANALYZING_TIMEOUT_MS,
  canLeaveAnalyzing,
  nextAnalyzingLineIndex,
} from "@/lib/analyzing";
import { HyeanVideo } from "./HyeanVideo";

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  requestBody: unknown;
  /** 답이 빨라도 최소로 보여 주는 시간. 사주 목록에서 고른 사람은 0(기다리게 하지 않는다) */
  minMs?: number;
  onDone: (data: unknown) => void;
};

type AnalyzingPhase = "loading" | "error";

/** 테스트·화면 공용 프레젠테이션. */
export function AnalyzingView({
  productTitle,
  characterName,
  accent,
  phase,
  line,
  onRetry,
}: {
  productTitle: string;
  characterName: string;
  accent: string;
  phase: AnalyzingPhase;
  line: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center px-5 text-center"
      style={{ color: "#F5F0E8", background: "#1b1229" }}
      data-analyzing-phase={phase}
    >
      <p className="absolute top-5 left-0 right-0 text-[11px] tracking-wide text-white/55">
        {productTitle}
      </p>
      <div className="fade-up relative">
        <HyeanVideo
          name="writing"
          mode="loop"
          background="#1b1229"
          feather
          alt={characterName}
          className="h-auto w-[170px]"
          style={{ aspectRatio: "3 / 4" }}
        />
      </div>
      {phase === "error" ? (
        <>
          <p
            className="mt-8 max-w-[18rem] font-serif text-[17px] leading-relaxed"
            style={{ color: accent }}
            role="alert"
          >
            {ANALYZING_ERROR_MESSAGE}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-6 rounded-xl px-6 py-3 text-[14px] font-semibold text-[#2B1E3F]"
            style={{ background: accent }}
          >
            {ANALYZING_RETRY_LABEL}
          </button>
        </>
      ) : (
        <p
          key={line}
          className="screen-enter mt-6 min-h-[3rem] font-serif text-[18px] leading-relaxed"
          style={{ color: accent }}
          aria-live="polite"
        >
          {line}
        </p>
      )}
    </div>
  );
}

export function AnalyzingLoader({
  product,
  character,
  productTitle,
  requestBody,
  minMs = ANALYZING_MIN_MS,
  onDone,
}: Props) {
  const [phase, setPhase] = useState<AnalyzingPhase>("loading");
  const [lineIndex, setLineIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const onDoneRef = useRef(onDone);
  const { theme } = product;

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  // 문구 타이머 — Strict Mode remount에도 매번 새로 건다. started ref로 막지 않는다.
  useEffect(() => {
    if (phase !== "loading") return;
    const lineTimer = window.setInterval(() => {
      setLineIndex((i) => nextAnalyzingLineIndex(i));
    }, ANALYZING_LINE_MS);
    return () => window.clearInterval(lineTimer);
  }, [phase, attempt]);

  // API + 최소 3초 + 10초 타임아웃
  useEffect(() => {
    if (phase !== "loading") return;

    const startedAt = Date.now();
    let cancelled = false;
    let preview: unknown = null;
    let previewError = false;
    let previewSettled = false;

    const clearWait = () => {
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    };

    const finishIfReady = () => {
      if (cancelled) return;
      if (
        !canLeaveAnalyzing({
          previewSettled,
          startedAt,
          now: Date.now(),
          minMs,
        })
      ) {
        return;
      }
      clearWait();
      if (previewError) {
        setPhase("error");
        return;
      }
      onDoneRef.current(preview);
    };

    const pollTimer = window.setInterval(finishIfReady, 100);

    const timeoutTimer = window.setTimeout(() => {
      if (cancelled || previewSettled) return;
      previewSettled = true;
      previewError = true;
      console.error("preview client timeout");
      clearWait();
      setPhase("error");
    }, ANALYZING_TIMEOUT_MS);

    (async () => {
      try {
        const res = await fetch("/api/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        });
        if (!res.ok) throw new Error(`preview_http_${res.status}`);
        preview = await res.json();
      } catch (err) {
        previewError = true;
        const message = err instanceof Error ? err.message : "preview_fetch_failed";
        console.error("preview client failed", message);
      } finally {
        previewSettled = true;
        finishIfReady();
      }
    })();

    return () => {
      cancelled = true;
      clearWait();
    };
  }, [requestBody, phase, attempt, minMs]);

  function handleRetry() {
    setLineIndex(0);
    setPhase("loading");
    setAttempt((n) => n + 1);
  }

  return (
    <AnalyzingView
      productTitle={productTitle}
      characterName={character.name}
      accent={theme.accent}
      phase={phase}
      line={ANALYZING_LINES[lineIndex]}
      onRetry={handleRetry}
    />
  );
}
