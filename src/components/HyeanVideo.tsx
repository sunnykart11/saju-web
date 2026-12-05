"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { KeyedWhiteVideo } from "./KeyedWhiteVideo";

export type HyeanVideoName = "greet" | "writing" | "letter" | "hanbok";

/** once: 자동 재생 1회 후 마지막 장면에서 멈춤 · loop: 반복 · viewport: 화면에 들어오면 1회 */
export type HyeanVideoMode = "once" | "loop" | "viewport";

type Props = {
  name: HyeanVideoName;
  mode: HyeanVideoMode;
  /** 영상 바탕색(영상 가장자리와 화면 배경을 맞춘다) */
  background: string;
  alt: string;
  /** 가장자리를 화면 배경으로 부드럽게 녹인다(영상 색과 화면 색이 미세하게 달라도 테두리가 안 보이게) */
  feather?: boolean;
  className?: string;
  style?: React.CSSProperties;
  /** 한 번 재생이 끝났을 때(또는 재생을 못 할 때) */
  onEnded?: () => void;
  /** 값이 바뀌면 처음부터 다시 재생(다시 보기) */
  replayKey?: number;
  /** 흰 바탕 영상의 바탕을 투명하게 해 화면 배경색 위에 올린다(mp4 한 개만 쓴다) */
  keyOutWhite?: boolean;
};

function subscribeReduced(onChange: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const getReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * 혜안아씨 영상. muted·playsInline·preload="metadata"·poster.
 * 자동 재생이 막히거나(저전력 모드 등) 움직임 줄이기를 켠 사람에게는 첫 장면 그림만 보여 준다.
 * 영상은 이 컴포넌트가 화면에 있을 때만 받는다(화면별 지연 로딩).
 */
export function HyeanVideo({ name, mode, background, alt, feather, className, style, onEnded, replayKey = 0, keyOutWhite }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const endedRef = useRef(onEnded);
  // 재생이 막힌 때의 replayKey. 다시 보기(replayKey 변경)를 누르면 다시 시도한다
  const [stillAt, setStillAt] = useState<number | null>(null);
  const still = stillAt === replayKey;
  const reduced = useSyncExternalStore(subscribeReduced, getReduced, () => true);

  useEffect(() => {
    endedRef.current = onEnded;
  }, [onEnded]);

  // 재생을 못 하는 환경에서도 "끝났을 때 할 일"(편지 펼치기)은 일어나야 한다
  useEffect(() => {
    if (reduced && mode !== "loop") endedRef.current?.();
  }, [reduced, mode]);

  useEffect(() => {
    const v = ref.current;
    if (!v || reduced) return;
    let cancelled = false;
    const play = () => {
      v.currentTime = 0;
      v.play().then(
        () => {},
        () => {
          if (cancelled) return;
          setStillAt(replayKey);
          if (mode !== "loop") endedRef.current?.();
        },
      );
    };
    if (mode !== "viewport") {
      if (replayKey > 0 || v.paused) play();
      return () => {
        cancelled = true;
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          play();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(v);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [mode, reduced, replayKey, still]);

  if (keyOutWhite) return <KeyedWhiteVideo src={`/videos/${name}.mp4`} alt={alt} className={className} style={style} onEnded={onEnded} />;
  const poster = `/videos/${name}-poster.jpg`;
  const mask: React.CSSProperties = feather
    ? {
        maskImage:
          "linear-gradient(to right, transparent, #000 12%, #000 88%, transparent), linear-gradient(to bottom, transparent, #000 8%, #000 92%, transparent)",
        maskComposite: "intersect",
        WebkitMaskImage:
          "linear-gradient(to right, transparent, #000 12%, #000 88%, transparent), linear-gradient(to bottom, transparent, #000 8%, #000 92%, transparent)",
        WebkitMaskComposite: "source-in",
      }
    : {};
  if (reduced || still) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={poster} alt={alt} className={className} style={{ background, display: "block", ...mask, ...style }} />
    );
  }
  return (
    <video
      ref={ref}
      className={className}
      style={{ background, display: "block", ...mask, ...style }}
      muted
      playsInline
      preload="metadata"
      poster={poster}
      loop={mode === "loop"}
      autoPlay={mode !== "viewport" && replayKey === 0}
      aria-label={alt}
      onEnded={() => endedRef.current?.()}
    >
      <source src={`/videos/${name}.mp4`} type="video/mp4" />
      <source src={`/videos/${name}.webm`} type="video/webm" />
    </video>
  );
}
