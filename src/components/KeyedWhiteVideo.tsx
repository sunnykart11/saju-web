"use client";

import { useEffect, useRef } from "react";

type Props = {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  onEnded?: () => void;
};

/** 흰 바탕 → 투명(가장자리는 흰색을 걷어 내 테두리가 하얗게 남지 않게). 값은 0~255 */
const ALPHA_ZERO_AT = 246;
const ALPHA_FULL_AT = 232;
const WORK_WIDTH = 576;

/**
 * 흰 바탕 영상을 화면 배경색 위에 바로 올린다: 영상 프레임을 캔버스에 그리며 흰 바탕만 투명하게 만든다.
 * 한 번 재생하고 마지막 장면에서 멈춘다. 자동 재생이 막히거나 움직임 줄이기를 켠 사람에게는 첫 장면만 보인다.
 */
export function KeyedWhiteVideo({ src, alt, className, style, onEnded }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const endedRef = useRef(onEnded);
  useEffect(() => {
    endedRef.current = onEnded;
  }, [onEnded]);

  useEffect(() => {
    const v = videoRef.current;
    const c = canvasRef.current;
    if (!v || !c) return;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    let raf = 0;
    let stopped = false;

    const draw = () => {
      if (!v.videoWidth) return;
      const w = WORK_WIDTH;
      const h = Math.round((w * v.videoHeight) / v.videoWidth);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      ctx.drawImage(v, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const m = Math.min(d[i], d[i + 1], d[i + 2]);
        if (m >= ALPHA_ZERO_AT) {
          d[i + 3] = 0;
          continue;
        }
        if (m > ALPHA_FULL_AT) {
          const a = (ALPHA_ZERO_AT - m) / (ALPHA_ZERO_AT - ALPHA_FULL_AT);
          const back = 255 * (1 - a);
          d[i] = Math.max(0, Math.min(255, (d[i] - back) / a));
          d[i + 1] = Math.max(0, Math.min(255, (d[i + 1] - back) / a));
          d[i + 2] = Math.max(0, Math.min(255, (d[i + 2] - back) / a));
          d[i + 3] = Math.round(a * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
    };
    const loop = () => {
      if (stopped) return;
      draw();
      if (!v.paused && !v.ended) raf = requestAnimationFrame(loop);
    };
    const onLoaded = () => draw();
    const onPlay = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    };
    const onEnd = () => {
      draw();
      endedRef.current?.();
    };
    v.addEventListener("loadeddata", onLoaded);
    v.addEventListener("seeked", onLoaded);
    v.addEventListener("play", onPlay);
    v.addEventListener("ended", onEnd);
    if (v.readyState >= 2) draw();
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      endedRef.current?.();
    } else {
      v.play().catch(() => endedRef.current?.());
    }
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      v.removeEventListener("loadeddata", onLoaded);
      v.removeEventListener("seeked", onLoaded);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("ended", onEnd);
    };
  }, [src]);

  return (
    <div className={className} style={{ position: "relative", ...style }}>
      {/* 화면에는 캔버스만 보인다. 영상 요소는 디코딩만 하도록 보이지 않게 둔다 */}
      <video
        ref={videoRef}
        src={src}
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
      />
      <canvas ref={canvasRef} role="img" aria-label={alt} style={{ display: "block", width: "100%", height: "100%" }} />
    </div>
  );
}
