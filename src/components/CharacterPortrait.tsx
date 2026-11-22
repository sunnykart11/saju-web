"use client";

import { useState } from "react";

type Props = {
  src: string;
  alt: string;
  size?: number;
  className?: string;
};

/** 캐릭터 이미지가 없으면 회색 원 자리표시로 대체한다. */
export function CharacterPortrait({ src, alt, size = 168, className = "" }: Props) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`shrink-0 rounded-full bg-white/20 ring-1 ring-white/10 ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- 자리표시 폴백을 위해 img 사용
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className={`shrink-0 rounded-full object-cover ${className}`}
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  );
}
