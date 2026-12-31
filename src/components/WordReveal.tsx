"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/**
 * 문장을 한 어절씩 나타낸다(결제 후 대기 화면). 어절은 처음부터 자리를 차지하고(투명) 보이기만 해서 줄바꿈·높이가 흔들리지 않는다.
 * 같은 글이 다시 들어와도(2초 폴링) 처음부터 다시 시작하지 않고, 글이 늘어나면(스트리밍) 이어서 나타낸다. 움직임 줄이기 설정이면 처음부터 전부 보여 준다.
 * 타이머는 나올 어절이 남아 있는 동안 하나만 돈다(2026-12-31: 글 조각이 올 때마다 타이머를 새로 만들어, 글이 들어오는 6초 동안 아무것도 안 나왔다).
 */
export function WordReveal({
  text,
  msPerWord = 600,
  className,
  onDone,
  hold = false,
  instant = false,
  reserve = true,
}: {
  text: string;
  msPerWord?: number;
  className?: string;
  /** 마지막 어절까지 보이면(hold가 풀린 뒤) 알린다 */
  onDone?: () => void;
  /** 글이 아직 들어오는 중이면 true(다 따라잡아도 끝났다고 알리지 않는다) */
  hold?: boolean;
  /** 처음부터 다 보인다(저장된 대화를 다시 보여 줄 때) */
  instant?: boolean;
  /** true(기본)면 안 보인 어절도 자리를 차지한다. false면 나온 어절만 그려 말풍선이 글과 함께 늘어난다 */
  reserve?: boolean;
}) {
  const words = useMemo(() => text.split(/\s+/).filter(Boolean), [text]);
  const [shown, setShown] = useState(() => (instant ? Number.MAX_SAFE_INTEGER : 0));
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  // 다 보이면 한 번 알린다
  useEffect(() => {
    if (!hold && words.length && shown >= words.length) doneRef.current?.();
  }, [shown, words.length, hold]);

  const count = useRef(words.length);
  useEffect(() => {
    count.current = words.length;
  }, [words.length]);
  /** 아직 안 나온 어절이 있는가. 글이 늘어나도 이 값이 그대로면 타이머를 다시 시작하지 않는다 */
  const behind = shown < words.length;
  useEffect(() => {
    if (!behind) return;
    if (instant || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const t = setTimeout(() => setShown(Number.MAX_SAFE_INTEGER), 0);
      return () => clearTimeout(t);
    }
    const t = setInterval(() => setShown((n) => Math.min(n + 1, count.current)), msPerWord);
    return () => clearInterval(t);
  }, [behind, msPerWord, instant]);

  return (
    <p className={className} aria-label={text}>
      {(reserve ? words : words.slice(0, shown)).map((w, i) => (
        <span key={i} aria-hidden style={{ opacity: i < shown ? 1 : 0, transition: "opacity 300ms ease", ...(reserve ? {} : { animation: "word-in 300ms ease" }) }}>
          {w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </p>
  );
}
