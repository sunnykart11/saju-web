"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * 떠났다가 돌아온 화면을 처음부터 다시 읽게 한다.
 * Next는 링크로 떠난 화면을 지우지 않고 숨겨 두었다가 그대로 다시 보여 준다(cacheComponents). 그대로 두면 로그인·잔액·대화가 옛것이고,
 * 떠난 사이에 끝난 답은 화면에 영영 나오지 않는다.
 */
export function Fresh({ children }: { children: ReactNode }) {
  const [visit, setVisit] = useState(0);
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      // 개발 모드는 처음 그릴 때 한 번 껐다 바로 켠다. 그것은 떠난 것이 아니다
      queueMicrotask(() => {
        if (!here.current) setVisit((n) => n + 1);
      });
    };
  }, []);
  return <Fragment key={visit}>{children}</Fragment>;
}
