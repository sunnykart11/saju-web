/** S1용 가짜 월별 운세 달력. 이미지 파일 없이 데이터 + 블러로만 그린다. */

const FAKE_MONTHS = [
  { month: 1, score: 3 },
  { month: 2, score: 4 },
  { month: 3, score: 2 },
  { month: 4, score: 5 },
  { month: 5, score: 3 },
  { month: 6, score: 4 },
  { month: 7, score: 2 },
  { month: 8, score: 5 },
  { month: 9, score: 3 },
  { month: 10, score: 4 },
  { month: 11, score: 2 },
  { month: 12, score: 3 },
] as const;

const SCORE_LABEL = ["", "약", "보", "중", "길", "대"] as const;

type Props = {
  year: number;
  accent: string;
  mainColor: string;
};

export function BlurredMonthCalendar({ year, accent, mainColor }: Props) {
  return (
    <div
      className="relative mt-4 overflow-hidden rounded-2xl p-4"
      style={{ background: "rgba(255,255,255,0.06)" }}
      aria-hidden
    >
      <p className="mb-3 text-center text-[11px] tracking-wide text-white/40 blur-[1.5px] select-none">
        {year} 월별 운세
      </p>
      <div className="pointer-events-none grid grid-cols-4 gap-1.5 blur-[2.5px] select-none">
        {FAKE_MONTHS.map((m) => (
          <div
            key={m.month}
            className="flex h-12 flex-col items-center justify-center rounded-md text-[11px]"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            <span className="text-white/55">{m.month}월</span>
            <span className="mt-0.5 text-[10px]" style={{ color: accent }}>
              {SCORE_LABEL[m.score]}
            </span>
          </div>
        ))}
      </div>
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(to top, ${mainColor}e6, transparent 55%)`,
        }}
      />
    </div>
  );
}
