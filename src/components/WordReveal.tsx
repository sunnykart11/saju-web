"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/**
 * 문장을 한 어절씩 나타낸다(결제 후 대기 화면). 어절은 처음부터 자리를 차지하고(투명) 보이기만 해서 줄바꿈·높이가 흔들리지 않는다.
 * 같은 글이 다시 들어와도(2초 폴링) 처음부터 다시 시작하지 않는다. 움직임 줄이기 설정이면 처음부터 전부 보여 준다.
 */
export function WordReveal({ text, msPerWord = 600, className, onDone }: { text: string; msPerWord?: number; className?: string; /** 마지막 어절까지 보이면 한 번 */ onDone?: () => void }) {
  const words = useMemo(() => text.split(/\s+/).filter(Boolean), [text]);
  const [shown, setShown] = useState(0);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  // 다 보이면 한 번 알린다
  useEffect(() => {
    if (words.length && shown >= words.length) doneRef.current?.();
  }, [shown, words.length]);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const t = setTimeout(() => setShown(words.length), 0);
      return () => clearTimeout(t);
    }
    const t = setInterval(() => {
      setShown((n) => {
        if (n + 1 >= words.length) clearInterval(t);
        return Math.min(n + 1, words.length);
      });
    }, msPerWord);
    return () => clearInterval(t);
  }, [words, msPerWord]);

  return (
    <p className={className} aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden style={{ opacity: i < shown ? 1 : 0, transition: "opacity 300ms ease" }}>
          {w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </p>
  );
}
