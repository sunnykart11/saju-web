"use client";

import { useEffect, useRef, useState } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import { CharacterPortrait } from "./CharacterPortrait";

const LINES = [
  "자, 눈 떠봐…",
  "네가 태어난 날의 하늘을 읽는 중…",
  "흠… 이거 재밌는 팔자네.",
] as const;

const MIN_MS = 3000;
const LINE_MS = 1000;

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  requestBody: unknown;
  onDone: (data: unknown) => void;
  onError: (message: string) => void;
};

export function AnalyzingLoader({
  product,
  character,
  productTitle,
  requestBody,
  onDone,
  onError,
}: Props) {
  const [lineIndex, setLineIndex] = useState(0);
  const started = useRef(false);
  const onDoneRef = useRef(onDone);
  const onErrorRef = useRef(onError);
  const { theme } = product;

  useEffect(() => {
    onDoneRef.current = onDone;
    onErrorRef.current = onError;
  }, [onDone, onError]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const startedAt = Date.now();
    let cancelled = false;
    let preview: unknown = null;
    let previewError: string | null = null;
    let previewSettled = false;

    const lineTimer = window.setInterval(() => {
      setLineIndex((i) => Math.min(i + 1, LINES.length - 1));
    }, LINE_MS);

    const finish = () => {
      if (cancelled) return;
      if (!previewSettled) return;
      if (Date.now() - startedAt < MIN_MS) return;
      window.clearInterval(lineTimer);
      window.clearInterval(pollTimer);
      if (previewError) onErrorRef.current(previewError);
      else onDoneRef.current(preview);
    };

    const pollTimer = window.setInterval(finish, 100);

    (async () => {
      try {
        const res = await fetch("/api/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        });
        if (!res.ok) throw new Error("preview_failed");
        preview = await res.json();
      } catch {
        previewError = "팔자를 읽는 중 문제가 생겼어. 다시 한번 해볼래?";
      } finally {
        previewSettled = true;
        finish();
      }
    })();

    return () => {
      cancelled = true;
      window.clearInterval(lineTimer);
      window.clearInterval(pollTimer);
    };
  }, [requestBody]);

  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center px-5 text-center"
      style={{ color: "#F5F0E8" }}
    >
      <p className="absolute top-5 left-0 right-0 text-[11px] tracking-wide text-white/55">
        {productTitle}
      </p>
      <CharacterPortrait src={character.images.focus} alt={character.name} size={160} />
      <p
        className="mt-8 min-h-[3rem] font-serif text-[18px] leading-relaxed"
        style={{ color: theme.accent }}
        aria-live="polite"
      >
        {LINES[lineIndex]}
      </p>
    </div>
  );
}
