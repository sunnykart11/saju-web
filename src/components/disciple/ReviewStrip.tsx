"use client";

import { useEffect, useState } from "react";
import { DISCIPLES } from "@/config/disciples";
import { agoText, shuffled, type StripReview } from "@/lib/review-strip";

/** 이만큼마다 순서를 새로 섞는다 */
const MIX_MS = 10 * 60_000;

/**
 * 제자들 위로 왼쪽에서 오른쪽으로 지나가는 한 줄 후기(2027-01-01). 실제로 받은 후기만, 아래에는 어느 상담인지와 실제로 쓴 때를 적는다.
 * first: 늘 있는 후기(config/seed-reviews.ts). 관리 화면에서 노출로 바꾼 것을 받아 온 다음에 흐르기 시작한다(흐르던 줄이 갑자기 바뀌지 않게)
 */
export function ReviewStrip({ first }: { first: readonly StripReview[] }) {
  const [list, setList] = useState<StripReview[]>([]);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let alive = true;
    void fetch("/api/reviews?strip=1")
      .then((r) => (r.ok ? (r.json() as Promise<{ reviews?: StripReview[] }>) : null))
      .catch(() => null)
      .then((d) => {
        if (!alive) return;
        setNow(Date.now());
        setList(shuffled([...(d?.reviews ?? []), ...first], Math.floor(Date.now() / MIX_MS)));
      });
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      alive = false;
      clearInterval(clock);
    };
  }, [first]);

  return (
    <section className="mb-3 h-[46px] overflow-hidden motion-reduce:overflow-x-auto" aria-label="상담을 받아 본 사람들의 후기" data-testid="home-reviews">
      {list.length ? (
        // 같은 줄을 두 번 이어 붙여 끊김 없이 흐르게 한다(두 번째는 읽어 주는 도구에서 숨긴다)
        <ul className="review-strip flex w-max" style={{ animationDuration: `${list.length * 6}s` }}>
          {[...list, ...list].map((r, i) => (
            <li key={i} aria-hidden={i >= list.length} className="mr-2 shrink-0 rounded-xl bg-white/[.07] px-3 py-1 whitespace-nowrap">
              <p className="text-[13px] leading-[1.5] text-white/90">{r.text}</p>
              <p className="text-[10.5px] leading-[1.5] text-white/50">
                {r.who ? `${DISCIPLES[r.who].name} 상담` : r.general ? "혜안아씨" : "혜안아씨 전체 사주"} · {agoText(r, now)}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
