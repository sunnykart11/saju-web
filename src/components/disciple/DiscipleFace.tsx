import { DISCIPLES, type DiscipleId } from "@/config/disciples";

/** 제자의 동그란 얼굴. 그림이 없으면 이름의 한자 한 글자 */
export function DiscipleFace({ id, size }: { id: DiscipleId; size: number }) {
  const { image, hanja, face } = DISCIPLES[id];
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element -- 정적 얼굴 이미지
    <img src={image} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-serif font-semibold text-white" style={{ width: size, height: size, fontSize: Math.round(size * 0.42), background: face, textShadow: "0 1px 3px rgba(43,30,63,.55)" }}>
      {hanja}
    </span>
  );
}
