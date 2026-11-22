"use client";

import { useState, useSyncExternalStore } from "react";
import { CHARACTERS } from "@/config/characters";

export type HyeanPose = "default" | "focus" | "hand";

type Props = {
  pose?: HyeanPose;
  size?: number;
  className?: string;
  alt?: string;
};

type MotionKind = "still" | "blink" | "loop";
type LoadStatus = "loading" | "ok" | "fail";

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribeReducedMotion, getReducedMotion, () => true);
}

function resolveMotion(pose: HyeanPose, reduce: boolean): MotionKind {
  if (reduce) return "still";
  const slot = CHARACTERS.hyean.motion[pose];
  if (slot.loop) return "loop";
  if (slot.blink) return "blink";
  return "still";
}

function Placeholder({
  alt,
  boxClass,
  boxStyle,
}: {
  alt: string;
  boxClass: string;
  boxStyle: { width: number; height: number };
}) {
  return (
    <div
      role="img"
      aria-label={alt}
      className={`${boxClass} bg-white/20 ring-1 ring-white/10`}
      style={boxStyle}
    />
  );
}

/**
 * 혜안아씨 아바타.
 * 파일이 없으면 깨진 아이콘 대신 원형 자리표시.
 * motion.blink / motion.loop 경로만 채우면 깜빡임·루프 영상으로 바뀐다.
 */
export function HyeanAvatar({
  pose = "default",
  size = 168,
  className = "",
  alt = CHARACTERS.hyean.name,
}: Props) {
  const stillSrc = CHARACTERS.hyean.images[pose];
  const slot = CHARACTERS.hyean.motion[pose];
  const reduceMotion = usePrefersReducedMotion();
  const motion = resolveMotion(pose, reduceMotion);
  const mediaKey =
    motion === "loop" && slot.loop
      ? slot.loop
      : motion === "blink" && slot.blink
        ? slot.blink
        : stillSrc;

  const [status, setStatus] = useState<LoadStatus>("loading");
  const [seenKey, setSeenKey] = useState(mediaKey);
  if (seenKey !== mediaKey) {
    setSeenKey(mediaKey);
    setStatus("loading");
  }

  const breathe = !reduceMotion && motion === "still" && status === "ok";

  const boxClass = `relative shrink-0 overflow-hidden rounded-full ${
    breathe ? "hyean-breathe" : ""
  } ${className}`;
  const boxStyle = { width: size, height: size };

  if (status === "fail") {
    return <Placeholder alt={alt} boxClass={boxClass} boxStyle={boxStyle} />;
  }

  if (motion === "loop" && slot.loop) {
    return (
      <div className={boxClass} style={boxStyle}>
        {status === "loading" ? (
          <div className="absolute inset-0 bg-white/20 ring-1 ring-white/10" aria-hidden />
        ) : null}
        <video
          src={slot.loop}
          width={size}
          height={size}
          className={`h-full w-full object-cover ${status === "ok" ? "opacity-100" : "opacity-0"}`}
          autoPlay
          muted
          loop
          playsInline
          aria-label={alt}
          onLoadedData={() => setStatus("ok")}
          onError={() => setStatus("fail")}
        />
      </div>
    );
  }

  const src = motion === "blink" && slot.blink ? slot.blink : stillSrc;

  return (
    <div className={boxClass} style={boxStyle}>
      {status === "loading" ? (
        <div className="absolute inset-0 bg-white/20 ring-1 ring-white/10" aria-hidden />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- 자리표시 폴백을 위해 img 사용 */}
      <img
        src={src}
        alt={alt}
        width={size}
        height={size}
        className={`h-full w-full object-cover ${status === "ok" ? "opacity-100" : "opacity-0"}`}
        onLoad={() => setStatus("ok")}
        onError={() => setStatus("fail")}
      />
    </div>
  );
}
