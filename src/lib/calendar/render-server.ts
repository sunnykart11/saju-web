/**
 * 메일 첨부용 배경화면 달력 12장(JPG). 리포트 화면과 같은 그리기 함수(draw.ts)를 서버 chromium 페이지에서 실행한다.
 * 한글 글꼴이 없는 서버(Vercel)라 Noto Sans KR을 웹에서 받아 쓴다. 실패하면 null(메일은 이미지 없이 나간다).
 */
import { withBrowserPage } from "../mail/pdf";
import { drawWallpaperMonth, wallpaperFileName, type WallpaperMonth } from "./draw";

const FONT = "'Noto Sans KR', sans-serif";
const PAGE =
  '<!doctype html><html><head><meta charset="utf-8">' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&display=block">' +
  // tsx(개발 스크립트)로 실행할 때 함수 문자열에 붙는 __name 도우미
  "<script>window.__name=function(f){return f}</script>" +
  '</head><body style="margin:0"><canvas id="c"></canvas></body></html>';

export type WallpaperImage = { month: number; fileName: string; jpgBase64: string };

export async function renderWallpapers(months: WallpaperMonth[]): Promise<WallpaperImage[] | null> {
  const src = drawWallpaperMonth.toString();
  return withBrowserPage("wallpaper render", async (page) => {
    await page.setContent(PAGE, { waitUntil: "load", timeout: 30_000 });
    await page.evaluate(async () => {
      await Promise.all(["400 40px 'Noto Sans KR'", "500 40px 'Noto Sans KR'", "700 40px 'Noto Sans KR'"].map((f) => document.fonts.load(f, "가1")));
    });
    const out: WallpaperImage[] = [];
    for (const m of months) {
      const jpgBase64 = await page.evaluate(
        (fnSrc: string, data: WallpaperMonth, font: string) => {
          const draw = new Function(`return (${fnSrc})`)() as (c: HTMLCanvasElement, d: WallpaperMonth, f: string) => void;
          const c = document.getElementById("c") as HTMLCanvasElement;
          draw(c, data, font);
          return c.toDataURL("image/jpeg", 0.9).split(",")[1];
        },
        src,
        m,
        FONT,
      );
      out.push({ month: m.month, fileName: wallpaperFileName(m.year, m.month), jpgBase64 });
    }
    return out;
  });
}
