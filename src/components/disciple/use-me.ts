"use client";

import { useCallback, useState } from "react";
import type { MeInfo } from "@/app/api/member/me/route";

/** 지금 로그인한 회원 정보. load()를 불러야 읽는다(처음 한 번, 로그인·충전·환불 뒤에 다시) */
export function useMe(withLog = false) {
  const [me, setMe] = useState<MeInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async (): Promise<MeInfo | null> => {
    try {
      const res = await fetch(`/api/member/me${withLog ? "?log=1" : ""}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const info = (await res.json()) as MeInfo;
      setMe(info);
      setFailed(false);
      return info;
    } catch {
      setFailed(true);
      return null;
    }
  }, [withLog]);
  return { me, failed, load };
}
