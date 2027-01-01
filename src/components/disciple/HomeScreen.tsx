import { HERO_STILL } from "@/components/HeroStill";
import { LivePrice, SaleCountdown } from "@/components/SaleCountdown";
import { DISCIPLE_IDS, DISCIPLES } from "@/config/disciples";
import { QUESTION_WON } from "@/config/pouch";
import { firstPrice, priceInfo } from "@/config/pricing";
import { getReportYears } from "@/lib/years";
import { DiscipleFace } from "./DiscipleFace";
import { DiscipleLink, HomeMember, HomeTop, LastReportLink, MasterSays } from "./HomeTop";
import { MasterLink } from "./PeopleSheet";

/** 아직 만들지 않은 상품(흑백으로만 보여 준다) */
const SOON = ["재회운", "나의 매력 알아보기"] as const;

/**
 * 새 첫 화면(2026-12-31 사용자 결정): 가입 선물 띠 → 제자 셋(질문 하나에 복주머니 1개, 값을 숫자로) → 스승 혜안아씨의 전체 사주(따로 결제) → 오픈 준비 중.
 * 제자가 AI라는 안내는 이 화면에서 빼고 가입 창의 동의 칸 아래로 옮겼다(2027-01-01 사용자 결정, LoginPanel).
 * 제자 셋이 폰 첫 화면 안에 다 보이게 한다. 해와 가격은 now(손님이 들어온 시각)로 정한다.
 * 전체 사주 카드를 누르면 등록한 사람들의 사주 목록이 뜬다(PeopleSheet).
 */
export function HomeScreen({ now }: { now: Date }) {
  const price = priceInfo("lifetime", now);
  // 처음 팔던 값이 지금보다 비싸면 줄을 그어 함께 보여 준다(2027-01-01 사용자 결정)
  const first = firstPrice("lifetime");
  const was = price && first && first > price.amount ? first : null;
  const h2 = "mt-5 text-[15px] font-semibold tracking-tight";
  return (
    <HomeMember>
      <div className="flex min-h-dvh justify-center bg-[#1a1228]">
        <main className="w-full max-w-[375px] bg-[#2B1E3F] pb-8 text-[#F7EFDC]" data-testid="home">
          <HomeTop />
          <div className="px-4">
            <LastReportLink />
            <h1 className="font-serif text-[21px] leading-snug font-semibold tracking-tight">누구한테 물어볼래?</h1>
            <p className="mt-0.5 text-[13px] text-white/70">
              질문 하나에 <span className="font-semibold text-[#E9D08A]">복주머니 1개 · {QUESTION_WON}</span>
            </p>

            <ul className="mt-3 space-y-2.5">
              {DISCIPLE_IDS.map((id) => {
                const d = DISCIPLES[id];
                return (
                  <li key={id}>
                    <DiscipleLink href={`/ask/${id}`} className="pressable flex items-center gap-3 rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-3" data-testid="home-disciple" data-who={id}>
                      <DiscipleFace id={id} size={62} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <b className="text-[16px] font-semibold tracking-tight">{d.name}</b>
                          <span className="rounded-full bg-[#C9A35B]/18 px-2 py-0.5 text-[11px] whitespace-nowrap text-[#ECCF94]">{d.chip}</span>
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-snug break-keep text-white/85">{d.quote}</span>
                        <span className="mt-0.5 block text-[11.5px] text-white/60">{d.good}</span>
                      </span>
                      <span aria-hidden className="shrink-0 text-[18px] text-[#C9A35B]">
                        ›
                      </span>
                    </DiscipleLink>
                  </li>
                );
              })}
            </ul>

            <h2 className={h2}>스승에게 전부 맡기기</h2>
            <MasterLink className="pressable mt-2.5 block overflow-hidden rounded-[18px] border border-[#C9A35B]/50" style={{ background: "linear-gradient(120deg,#43305f,#2f2146)" }}>
              <span className="flex items-stretch">
                {/* eslint-disable-next-line @next/next/no-img-element -- 정적 이미지(다음 화면에서 그대로 다시 쓴다) */}
                <img src={HERO_STILL} alt="혜안아씨" width={112} height={150} className="w-[112px] shrink-0 object-cover" style={{ objectPosition: "50% 12%" }} />
                <span className="min-w-0 flex-1 py-3.5 pr-3.5 pl-3">
                  <b className="block text-[16px] leading-snug font-semibold tracking-tight">혜안아씨의 전체 사주</b>
                  <span className="mt-1.5 inline-block rounded-[10px] rounded-bl-[2px] bg-[#F7EFDC] px-2.5 py-0.5 text-[13px] font-semibold text-[#2B1E3F]">
                    <MasterSays />
                  </span>
                  <span className="mt-1.5 block text-[12.5px] leading-normal break-keep text-white/75">평생 흐름과 {getReportYears(now).main}년 열두 달까지 리포트 한 권으로</span>
                  <span className="mt-2 flex items-end justify-between">
                    <span className="leading-tight">
                      {was ? (
                        <s className="block text-[12.5px] text-white/50" data-testid="home-was">
                          {was.toLocaleString("ko-KR")}원
                        </s>
                      ) : null}
                      <b className="text-[17px] font-semibold text-[#E9D08A]" data-testid="home-price">
                        {price ? <LivePrice price={price} start={now.getTime()} /> : null}
                      </b>
                    </span>
                    <span className="rounded-[10px] bg-[#C9A35B] px-3 py-2 text-[13px] font-semibold text-[#2B1E3F]">물어보기</span>
                  </span>
                </span>
              </span>
              {price ? <SaleCountdown price={price} start={now.getTime()} look="strip" /> : null}
            </MasterLink>

            <h2 className={h2}>곧 열려</h2>
            <ul className="mt-2.5 grid grid-cols-2 gap-2.5">
              {SOON.map((name) => (
                <li key={name} className="flex min-h-[104px] flex-col justify-between rounded-2xl border border-white/14 p-3 opacity-60 grayscale" style={{ background: "linear-gradient(160deg,#6b4a5c,#3a2b4e)" }} data-testid="home-soon">
                  <b className="text-[15px] leading-snug font-semibold tracking-tight break-keep">{name}</b>
                  <span className="text-[11.5px]">오픈 준비 중</span>
                </li>
              ))}
            </ul>
          </div>
        </main>
      </div>
    </HomeMember>
  );
}
