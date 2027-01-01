"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { countable, pingOnline, PING_MS, placeOf } from "@/lib/online-client";

/** 화면이 보이는 동안 어느 화면에 있는지 60초마다 알린다(첫 화면의 접속자 수, lib/online.ts). 다른 앱으로 넘어가 있는 동안에는 보내지 않는다 */
export function OnlinePing() {
  const pathname = usePathname();
  const on = countable(pathname);
  const where = placeOf(pathname);
  useEffect(() => {
    if (!on) return;
    const ping = () => void (document.visibilityState === "visible" && pingOnline(where));
    ping();
    const timer = setInterval(ping, PING_MS);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [on, where]);
  return null;
}
