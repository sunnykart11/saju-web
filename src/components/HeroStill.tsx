/** 아씨 정지 이미지(영상 마지막 장면, 흰 바탕을 지운 WebP 약 22KB — scripts/make-hero-still.py). 첫 화면과 입력 단계가 같은 크기로 쓴다 */
export const HERO_STILL = "/characters/hyean/hanbok-still.webp";

export function HeroStill({ alt, className = "" }: { alt: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 정적 이미지(가볍게)
    <img
      src={HERO_STILL}
      alt={alt}
      width={576}
      height={432}
      fetchPriority="high"
      className={`mx-auto block h-auto w-full max-w-[300px] ${className}`}
      style={{ maskImage: "linear-gradient(to bottom, #000 82%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, #000 82%, transparent)" }}
    />
  );
}
