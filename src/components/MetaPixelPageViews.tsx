"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { metaPixelPageViewAllowed, trackMeta } from "@/lib/metaPixel";

/** 페이지를 옮길 때마다 PageView(첫 페이지는 기본 코드가 보낸다). /report·/pay·/dev는 보내지 않는다 */
export function MetaPixelPageViews() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (last.current === null || last.current === pathname) {
      last.current = pathname;
      return;
    }
    last.current = pathname;
    if (metaPixelPageViewAllowed(pathname)) trackMeta("PageView");
  }, [pathname]);
  return null;
}
