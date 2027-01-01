import { DISCIPLES, type DiscipleId } from "@/config/disciples";

/** 제자의 동그란 얼굴(첫 화면과 말풍선 옆) */
export function DiscipleFace({ id, size }: { id: DiscipleId; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- 정적 얼굴 이미지
  return <img src={DISCIPLES[id].face} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
}

/** 대화창 맨 위의 상반신 그림. 말투 딱지와 잘 보는 것을 그림 위에 얹는다 */
export function DiscipleBust({ id }: { id: DiscipleId }) {
  const d = DISCIPLES[id];
  return (
    <section className="relative mx-4 mb-4 overflow-hidden rounded-[20px] border border-[#C9A35B]/50 bg-[#382a50]" data-testid="ask-bust">
      {/* eslint-disable-next-line @next/next/no-img-element -- 정적 이미지 */}
      <img src={d.bust} alt={d.name} width={1024} height={576} className="block aspect-video h-auto w-full object-cover" />
      <p className="absolute top-2.5 left-2.5 rounded-full bg-[#2B1E3F]/85 px-2.5 py-0.5 text-[12px] text-[#E9D08A]">{d.chip}</p>
      <p className="absolute inset-x-0 bottom-0 px-4 pt-9 pb-2.5 text-center text-[13px] text-white" style={{ background: "linear-gradient(to top, rgba(43,30,63,.94) 30%, transparent)" }}>
        잘 보는 것: {d.good}
      </p>
    </section>
  );
}
