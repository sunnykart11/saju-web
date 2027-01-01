"use client";

import { useEffect, useState } from "react";
import { checkLastReport, loadLastReport } from "@/lib/last-report";

/** 이 브라우저에서 만들던 내 리포트 주소. 결제한 것으로 알고 있으면 바로 보여 주고, 그사이 환불됐는지는 뒤에서 확인한다 */
export function useLastReport(): string | null {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const saved = loadLastReport();
    queueMicrotask(() => alive && setHref(saved?.paid ? saved.url : null));
    if (saved) void checkLastReport(saved).then((paid) => alive && paid !== null && setHref(paid ? saved.url : null));
    return () => {
      alive = false;
    };
  }, []);
  return href;
}
