"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  /** 문단 배열. 각 문단은 줄 배열(줄 끝에서 줄바꿈) */
  paragraphs: string[][];
  className?: string;
  /** 글자당 밀리초 */
  speed?: number;
};

/**
 * 타자 치듯 한 글자씩 나타나는 문구 블록. 화면에 보이기 시작할 때 한 번 시작한다.
 * 글자는 처음부터 자리를 차지하고(투명) 보이기만 하므로 줄바꿈·높이가 흔들리지 않는다.
 * 움직임 줄이기 설정이면 처음부터 전부 보여 준다. 읽어 주는 도구에는 전체 문장을 한 번에 준다.
 */
export function TypewriterBlock({ paragraphs, className, speed = 45 }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const total = paragraphs.reduce((n, p) => n + p.reduce((m, l) => m + [...l].length, 0), 0);
  const [shown, setShown] = useState(0);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const t = setTimeout(() => setShown(total), 0);
      return () => clearTimeout(t);
    }
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setStarted(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStarted(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [total]);

  useEffect(() => {
    if (!started || shown >= total) return;
    // 줄·문단이 끝난 직후에는 잠깐 쉰다
    let pause = 0;
    let idx = 0;
    outer: for (const p of paragraphs) {
      for (const l of p) {
        idx += [...l].length;
        if (idx === shown) {
          pause = l === p[p.length - 1] ? 450 : 220;
          break outer;
        }
      }
    }
    const t = setTimeout(() => setShown((n) => n + 1), speed + pause);
    return () => clearTimeout(t);
  }, [started, shown, total, speed, paragraphs]);

  let idx = 0;
  return (
    <div ref={rootRef} className={className} aria-label={paragraphs.map((p) => p.join(" ")).join(" ")} role="text">
      {paragraphs.map((p, pi) => (
        <p key={pi} aria-hidden="true">
          {p.map((line, li) => (
            <span key={li}>
              {li > 0 ? <br /> : null}
              {[...line].map((ch, ci) => {
                const on = idx++ < shown;
                return (
                  <span key={ci} style={{ opacity: on ? 1 : 0, transition: "opacity 120ms" }}>
                    {ch}
                  </span>
                );
              })}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}
