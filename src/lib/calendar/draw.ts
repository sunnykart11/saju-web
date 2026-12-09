/**
 * 배경화면 달력 한 장(1170×2532, 아이폰 배경화면 비율)을 canvas에 그린다.
 * 리포트 화면(폰 브라우저)과 메일 첨부(서버 chromium)가 같은 함수를 쓴다 — 서버는 이 함수를 문자열로 페이지에 넣어 실행하므로
 * 함수 밖의 값(상수·다른 함수)을 참조하지 않는다. 이모지는 서버에 글꼴이 없어 쓰지 않고 도형으로 그린다.
 */
export type WallpaperDay = { day: number; weekday: number; kind: "love" | "money" | "work" | "study" | "caution"; label: string; line: string };
export type WallpaperMonth = { year: number; month: number; days: WallpaperDay[] };

export const WALLPAPER_W = 1170;
export const WALLPAPER_H = 2532;

/** 배경화면 파일 이름(메일 첨부·화면 저장이 같다) */
export function wallpaperFileName(year: number, month: number): string {
  return `혜안아씨_${year}_${String(month).padStart(2, "0")}월_배경화면.jpg`;
}

export function drawWallpaperMonth(canvas: HTMLCanvasElement, data: WallpaperMonth, fontFamily: string): void {
  const W = 1170;
  const H = 2532;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const COLORS: Record<string, string> = { love: "#F28AB2", money: "#F5C76B", work: "#86BDF2", study: "#8FD6A8", caution: "#E58A6E" };
  const GOLD = "#C9A35B";
  const INK = "#F5F0E8";
  const font = (w: number, px: number) => `${w} ${px}px ${fontFamily}`;
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

  // 배경: 짙은 보라 그라데이션 + 옅은 별
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#140D20");
  bg.addColorStop(0.45, "#221634");
  bg.addColorStop(1, "#2E1F45");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  let seed = data.year * 100 + data.month;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 1 + rnd() * 2.2;
    ctx.globalAlpha = 0.15 + rnd() * 0.35;
    ctx.fillStyle = i % 5 === 0 ? GOLD : INK;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 종류 표시 도형(하트·동전·가방·책·삼각형)
  const symbol = (kind: string, cx: number, cy: number, s: number, color: string) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, s * 0.12);
    if (kind === "love") {
      ctx.beginPath();
      ctx.moveTo(cx, cy + s * 0.45);
      ctx.bezierCurveTo(cx - s * 0.9, cy - s * 0.1, cx - s * 0.45, cy - s * 0.75, cx, cy - s * 0.3);
      ctx.bezierCurveTo(cx + s * 0.45, cy - s * 0.75, cx + s * 0.9, cy - s * 0.1, cx, cy + s * 0.45);
      ctx.fill();
    } else if (kind === "money") {
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(43,30,63,0.85)";
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === "work") {
      ctx.fillRect(cx - s * 0.5, cy - s * 0.22, s, s * 0.62);
      ctx.strokeRect(cx - s * 0.2, cy - s * 0.45, s * 0.4, s * 0.25);
    } else if (kind === "study") {
      ctx.fillRect(cx - s * 0.5, cy - s * 0.38, s * 0.46, s * 0.76);
      ctx.fillRect(cx + s * 0.04, cy - s * 0.38, s * 0.46, s * 0.76);
    } else {
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.5);
      ctx.lineTo(cx + s * 0.55, cy + s * 0.45);
      ctx.lineTo(cx - s * 0.55, cy + s * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#2B1E3F";
      ctx.fillRect(cx - s * 0.05, cy - s * 0.18, s * 0.1, s * 0.34);
      ctx.fillRect(cx - s * 0.05, cy + s * 0.22, s * 0.1, s * 0.1);
    }
    ctx.restore();
  };

  // 머리말(위쪽 약 30%는 잠금화면 시계 자리라 비운다)
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = GOLD;
  ctx.font = font(500, 44);
  ctx.fillText(`${data.year}`, W / 2, 770);
  ctx.fillStyle = INK;
  ctx.font = font(700, 140);
  ctx.fillText(`${data.month}월`, W / 2, 910);
  ctx.fillStyle = "rgba(245,240,232,0.55)";
  ctx.font = font(400, 34);
  ctx.fillText("혜안아씨 운세 달력", W / 2, 970);

  // 달력 칸
  const left = 70;
  const cellW = (W - left * 2) / 7;
  const top = 1050;
  const rowH = 124;
  ctx.font = font(500, 36);
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = i === 0 ? "#E58A8A" : i === 6 ? "#9DB8E8" : "rgba(245,240,232,0.6)";
    ctx.fillText(WEEK[i], left + cellW * (i + 0.5), top);
  }
  const first = new Date(Date.UTC(data.year, data.month - 1, 1)).getUTCDay();
  const last = new Date(Date.UTC(data.year, data.month, 0)).getUTCDate();
  const marks = new Map(data.days.map((d) => [d.day, d]));
  for (let d = 1; d <= last; d++) {
    const idx = first + d - 1;
    const col = idx % 7;
    const row = Math.floor(idx / 7);
    const cx = left + cellW * (col + 0.5);
    const cy = top + 70 + row * rowH;
    const m = marks.get(d);
    if (m) {
      ctx.fillStyle = COLORS[m.kind];
      ctx.beginPath();
      ctx.arc(cx, cy, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#24173A";
      ctx.font = font(700, 50);
      ctx.fillText(String(d), cx, cy + 17);
      // 모서리 표시: 흰 동그라미 안에 종류 도형
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(cx + 42, cy - 40, 21, 0, Math.PI * 2);
      ctx.fill();
      symbol(m.kind, cx + 42, cy - 39, 22, m.kind === "money" ? "#D9A53A" : COLORS[m.kind]);
    } else {
      ctx.fillStyle = col === 0 ? "rgba(229,138,138,0.85)" : col === 6 ? "rgba(157,184,232,0.85)" : "rgba(245,240,232,0.82)";
      ctx.font = font(400, 46);
      ctx.fillText(String(d), cx, cy + 16);
    }
  }
  const rows = Math.ceil((first + last) / 7);

  // 아래 목록: 표시한 날과 한 줄
  ctx.textAlign = "left";
  let y = top + 70 + rows * rowH + 40;
  ctx.strokeStyle = "rgba(201,163,91,0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, y - 30);
  ctx.lineTo(W - left, y - 30);
  ctx.stroke();
  for (const m of [...data.days].sort((a, b) => a.day - b.day)) {
    symbol(m.kind, left + 26, y + 6, 40, COLORS[m.kind]);
    ctx.fillStyle = COLORS[m.kind];
    ctx.font = font(700, 40);
    ctx.fillText(`${m.day}일 (${WEEK[m.weekday]})  ${m.label}`, left + 70, y + 20);
    ctx.fillStyle = "rgba(245,240,232,0.78)";
    ctx.font = font(400, 36);
    ctx.fillText(m.line, left + 70, y + 70);
    y += 104;
  }
}
