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

/**
 * 혜안아씨 아바타.
 * 지금은 정적 PNG + 은은한 숨쉬기. motion.blink / motion.loop 경로만 채우면
 * 깜빡임 이미지·짧은 반복 영상으로 바뀐다. 동작 줄이기면 애니메이션 없음.
 */
export function HyeanAvatar({
  pose = "default",
  size = 168,
  className = "",
  alt = CHARACTERS.hyean.name,
}: Props) {
  const stillSrc = CHARACTERS.hyean.images[pose];
  const slot = CHARACTERS.hyean.motion[pose];
  const [failed, setFailed] = useState(false);
  const reduceMotion = usePrefersReducedMotion();
  const motion = resolveMotion(pose, reduceMotion);
  const breathe = !reduceMotion && motion === "still";

  const boxClass = `relative shrink-0 overflow-hidden rounded-full ${
    breathe ? "hyean-breathe" : ""
  } ${className}`;
  const boxStyle = { width: size, height: size };

  if (failed) {
    return (
      <div role="img" aria-label={alt} className={`${boxClass} bg-white/20 ring-1 ring-white/10`} style={boxStyle} />
    );
  }

  if (motion === "loop" && slot.loop) {
    return (
      <div className={boxClass} style={boxStyle}>
        <video
          src={slot.loop}
          width={size}
          height={size}
          className="h-full w-full object-cover"
          autoPlay
          muted
          loop
          playsInline
          aria-label={alt}
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  const src = motion === "blink" && slot.blink ? slot.blink : stillSrc;

  return (
    <div className={boxClass} style={boxStyle}>
      {/* eslint-disable-next-line @next/next/no-img-element -- 자리표시 폴백을 위해 img 사용 */}
      <img
        src={src}
        alt={alt}
        width={size}
        height={size}
        className="h-full w-full object-cover"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
