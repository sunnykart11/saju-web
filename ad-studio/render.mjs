// 혜안아씨 숏폼 광고 렌더러
// 기존 영상·이미지 + 무료 FFmpeg만 쓴다. 외부 API·AI 호출은 하나도 없다.
//
//   node ad-studio/render.mjs --ad A          # A 렌더링 + 검증
//   node ad-studio/render.mjs --all           # A·B·C 모두
//   node ad-studio/render.mjs --ad A --check  # 렌더링 없이 output 검증만
//   --config <파일>  다른 설정 파일(ad-studio 기준 경로), --out <폴더>  출력 폴더
//
// FFmpeg 위치: 환경 변수 FFMPEG_PATH, 없으면 PATH의 ffmpeg.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};

const config = JSON.parse(fs.readFileSync(path.join(ROOT, opt("--config") ?? "ads.config.json"), "utf8"));
const { width: W, height: H, fps: FPS } = config.video;
const WORK = path.join(ROOT, ".work");
const TEX = path.join(WORK, "textures");
const OUT = opt("--out") ? path.resolve(opt("--out")) : path.join(ROOT, "output");
const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");

// ───────────────────────── FFmpeg ─────────────────────────
function findFfmpeg() {
  for (const c of [process.env.FFMPEG_PATH, "ffmpeg"].filter(Boolean)) {
    const r = spawnSync(c, ["-version"], { encoding: "utf8" });
    if (r.status === 0) return c;
  }
  throw new Error(
    "FFmpeg를 찾지 못했습니다. `winget install Gyan.FFmpeg`로 설치하거나 FFMPEG_PATH 환경 변수에 ffmpeg.exe 경로를 넣어 주세요.",
  );
}
const FFMPEG = findFfmpeg();

function ff(args, { allowFail = false } = {}) {
  const r = spawnSync(FFMPEG, ["-hide_banner", ...args], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 && !allowFail) {
    throw new Error(`ffmpeg 실패 (${r.status})\n${(r.stderr ?? "").split("\n").slice(-25).join("\n")}`);
  }
  return r.stderr ?? "";
}

/** ffmpeg -i 출력에서 길이·크기·fps·코덱·오디오 유무를 읽는다(ffprobe 없이). */
function probe(file) {
  const s = ff(["-i", file], { allowFail: true });
  const d = s.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  const v = s.match(/Stream #[^\n]*Video: (\w+)[^\n]*?, (\d{2,5})x(\d{2,5})/);
  const fps = s.match(/Stream #[^\n]*Video:[^\n]*?, ([\d.]+) fps/);
  return {
    duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0,
    codec: v?.[1],
    w: v ? +v[2] : 0,
    h: v ? +v[3] : 0,
    fps: fps ? +fps[1] : undefined,
    hasAudio: /Stream #[^\n]*Audio:/.test(s),
    isImage: /Video: (mjpeg|png|webp|bmp)/.test(s) && (!d || +d[3] < 0.1),
  };
}

// ───────────────────────── 텍스처(자체 생성) ─────────────────────────
function writePng(name, w, h, pixel) {
  const file = path.join(TEX, `${name}.png`);
  if (fs.existsSync(file)) return file;
  const buf = Buffer.alloc(w * h * 4);
  pixel(buf, w, h);
  const pam = path.join(TEX, `${name}.pam`);
  const head = `P7\nWIDTH ${w}\nHEIGHT ${h}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`;
  fs.writeFileSync(pam, Buffer.concat([Buffer.from(head, "ascii"), buf]));
  ff(["-y", "-v", "error", "-i", rel(pam), rel(file)]);
  fs.unlinkSync(pam);
  return file;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeTextures() {
  fs.mkdirSync(TEX, { recursive: true });
  const lerp = (a, b, k) => a + (b - a) * k;
  // 밤하늘 배경: 위 짙은 남보라 → 가운데 보라 → 아래 짙게 + 가장자리 비네팅
  writePng("bg-night", W, H, (b, w, h) => {
    const stops = [
      [0, [16, 11, 34]],
      [0.5, [44, 31, 78]],
      [1, [20, 14, 40]],
    ];
    for (let y = 0; y < h; y++) {
      const k = y / (h - 1);
      const i = k < 0.5 ? 0 : 1;
      const t = (k - stops[i][0]) / (stops[i + 1][0] - stops[i][0]);
      const c = stops[i][1].map((v, j) => lerp(v, stops[i + 1][1][j], t));
      for (let x = 0; x < w; x++) {
        const dx = (x - w / 2) / (w / 2);
        const dy = (y - h * 0.45) / (h / 2);
        const vig = 1 - 0.38 * Math.min(1, (dx * dx + dy * dy) / 1.6);
        const o = (y * w + x) * 4;
        b[o] = c[0] * vig;
        b[o + 1] = c[1] * vig;
        b[o + 2] = c[2] * vig;
        b[o + 3] = 255;
      }
    }
  });
  // 별 두 겹(서로 다른 속도로 흐른다)
  const stars = (name, seed, count, rMax) =>
    writePng(name, W, H + 600, (b, w, h) => {
      const r = rng(seed);
      for (let n = 0; n < count; n++) {
        const cx = r() * w;
        const cy = r() * h;
        const rad = 0.6 + Math.pow(r(), 3) * rMax;
        const peak = 0.35 + r() * 0.65;
        const gold = r() < 0.35;
        const col = gold ? [255, 222, 160] : [235, 230, 255];
        const reach = Math.ceil(rad * 3.2);
        for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(h, cy + reach); y++) {
          for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(w, cx + reach); x++) {
            const d2 = (x - cx) ** 2 + (y - cy) ** 2;
            const a = peak * Math.exp(-d2 / (2 * (rad / 1.3) ** 2));
            const o = (y * w + x) * 4;
            const prev = b[o + 3] / 255;
            if (a > prev) {
              b[o] = col[0];
              b[o + 1] = col[1];
              b[o + 2] = col[2];
              b[o + 3] = Math.round(a * 255);
            }
          }
        }
      }
    });
  stars("stars-a", 7, 420, 1.6);
  stars("stars-b", 31, 130, 3.2);
  // 빛 번짐: 따뜻한 금빛 원형 글로우
  writePng("glow", 1024, 1024, (b, w, h) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x - w / 2, y - h / 2) / (w / 2);
        const a = d >= 1 ? 0 : Math.pow(1 - d, 2.2) * 0.55;
        const o = (y * w + x) * 4;
        b[o] = 255;
        b[o + 1] = 205 + 30 * (1 - d);
        b[o + 2] = 170 + 60 * (1 - d);
        b[o + 3] = Math.round(Math.max(0, a) * 255);
      }
  });
  // 반짝이(네 갈래 별빛) — 흰빛·금빛
  const sparkle = (name, col) =>
    writePng(name, 256, 256, (b, w, h) => {
      const c = w / 2;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const dx = Math.abs(x - c);
          const dy = Math.abs(y - c);
          const ray = (u, v) => Math.exp(-(v * v) / (2 * 2.4 * 2.4)) * Math.pow(Math.max(0, 1 - u / c), 2.4);
          const core = Math.exp(-(dx * dx + dy * dy) / (2 * 10 * 10));
          const halo = 0.35 * Math.exp(-(dx * dx + dy * dy) / (2 * 34 * 34));
          const a = Math.min(1, ray(dx, dy) + ray(dy, dx) + core + halo);
          const o = (y * w + x) * 4;
          b[o] = col[0];
          b[o + 1] = col[1];
          b[o + 2] = col[2];
          b[o + 3] = Math.round(a * 255);
        }
    });
  sparkle("sparkle", [255, 244, 214]);
  sparkle("sparkle-gold", [214, 168, 82]);
  // 흰 배경 영상 아래 가장자리를 흰색으로 녹이는 그라데이션
  writePng("fade-white", 16, 256, (b, w, h) => {
    for (let y = 0; y < h; y++) {
      const k = y / (h - 1);
      const a = k * k * (3 - 2 * k);
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        b[o] = b[o + 1] = b[o + 2] = 255;
        b[o + 3] = Math.round(a * 255);
      }
    }
  });
}

/** 둥근 금색 버튼(크기별로 만든다). */
function buttonTexture(w, h) {
  return writePng(`button-${w}x${h}`, w, h, (b) => {
    const r = h / 2;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const cx = Math.min(Math.max(x, r), w - r);
        const d = Math.hypot(x - cx, y - r);
        const a = Math.min(1, Math.max(0, r - d + 0.5));
        const k = y / h;
        const o = (y * w + x) * 4;
        b[o] = 226 - 26 * k;
        b[o + 1] = 190 - 30 * k;
        b[o + 2] = 120 - 30 * k;
        b[o + 3] = Math.round(a * 255);
      }
  });
}

// ───────────────────────── 글꼴 ─────────────────────────
function ensureFonts() {
  const dir = path.join(ROOT, "assets", "fonts");
  fs.mkdirSync(dir, { recursive: true });
  for (const f of new Set(Object.values(config.fonts).filter((v) => v?.file).map((v) => v.file))) {
    const dst = path.join(dir, f);
    if (fs.existsSync(dst)) continue;
    const src = path.join(process.env.WINDIR ?? "C:/Windows", "Fonts", f);
    if (!fs.existsSync(src)) throw new Error(`글꼴 ${f}이 없습니다. assets/fonts/에 넣어 주세요(SIL OFL 등 상업 사용 가능 글꼴).`);
    fs.copyFileSync(src, dst);
  }
}
const fontRel = (key) => `assets/fonts/${config.fonts[key].file}`;

// ───────────────────────── 자막 줄 나누기 ─────────────────────────
function wrapLines(text) {
  const max = config.subtitle.maxCharsPerLine;
  let lines = text.split("\n").map((s) => s.trim());
  if (lines.length === 1 && lines[0].length > max) {
    const words = lines[0].split(" ");
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" ");
      const c = words.slice(i).join(" ");
      const score = Math.max(a.length, c.length);
      if (!best || score < best.score) best = { score, lines: [a, c] };
    }
    if (best) lines = best.lines;
  }
  if (lines.length > 2) throw new Error(`자막은 최대 두 줄입니다: "${text}"`);
  for (const l of lines) if (l.length > max + 2) console.warn(`  ! 자막 한 줄이 깁니다(${l.length}자): ${l}`);
  return lines;
}

// ───────────────────────── 나레이션 타이밍 ─────────────────────────
function detectSpeech(file, n) {
  const t = config.timing;
  const s = ff(["-i", file, "-af", `silencedetect=noise=${t.silenceNoiseDb}dB:d=${t.silenceMinSec}`, "-f", "null", "-"]);
  const total = probe(file).duration;
  const sil = [];
  for (const line of s.split("\n")) {
    const a = line.match(/silence_start: (-?[\d.]+)/);
    const b = line.match(/silence_end: ([\d.]+)/);
    if (a) sil.push({ s: Math.max(0, +a[1]), e: total });
    if (b && sil.length) sil[sil.length - 1].e = +b[1];
  }
  const lead = sil.find((x) => x.s <= 0.05);
  const trail = sil.find((x) => x.e >= total - 0.2 && x.s > 0.05);
  const speechStart = lead ? lead.e : 0;
  const speechEnd = trail ? trail.s : total;
  const inner = sil.filter((x) => x !== lead && x !== trail && x.s > speechStart && x.e < speechEnd);
  const result = { total, speechStart, speechEnd, gaps: inner.length, method: "" };
  if (inner.length >= n - 1) {
    const cut = [...inner].sort((a, b) => b.e - b.s - (a.e - a.s)).slice(0, n - 1).sort((a, b) => a.s - b.s);
    const segs = [];
    let st = speechStart;
    for (const g of cut) {
      segs.push([st, g.s]);
      st = g.e;
    }
    segs.push([st, speechEnd]);
    return { ...result, segs, method: `무음 구간 감지(문장 사이 쉼 ${cut.map((g) => (g.e - g.s).toFixed(2)).join("/")}초)` };
  }
  return { ...result, segs: null, method: `무음 구간 ${inner.length}개뿐 — 글자 수 비례 추정` };
}

function proportionalSegs(lines, start, end) {
  const weights = lines.map((l) => l.text.replace(/\s|\n/g, "").length + 2);
  const sum = weights.reduce((a, b) => a + b, 0);
  const segs = [];
  let t = start;
  for (const w of weights) {
    const d = ((end - start) * w) / sum;
    segs.push([t, t + d * 0.9]);
    t += d;
  }
  return segs;
}

/** 장면 경계·자막 시간을 만든다. 나레이션이 있으면 음성에 맞춘다. */
function buildTimeline(ad) {
  const t = config.timing;
  const n = ad.lines.length;
  const trans = ad.lines.map((l) => l.transition?.sec ?? 0);
  const narrationFile = ad.narration && fs.existsSync(path.resolve(ROOT, ad.narration)) ? ad.narration : null;
  let mode = "silent";
  let note = "나레이션 파일 없음 — 무음 시안(자막 시간은 읽기 시간 기준 임의 배정)";
  let segs = null;
  let audio = null;
  if (ad.timingOverride) {
    segs = ad.timingOverride;
    mode = "narration";
    note = "config의 timingOverride(사람이 적은 시간) 사용";
  } else if (narrationFile) {
    const det = detectSpeech(narrationFile, n);
    audio = det;
    segs = det.segs ?? proportionalSegs(ad.lines, det.speechStart, det.speechEnd);
    mode = "narration";
    note = `나레이션 ${det.total.toFixed(2)}초, ${det.method}`;
  }

  const starts = [0];
  const subs = [];
  let end;
  if (segs) {
    const lead = t.leadSec - (audio?.speechStart ?? 0);
    const sh = segs.map(([a, b]) => [a + lead, b + lead]);
    for (let i = 1; i < n; i++) {
      const want = sh[i][0] - trans[i - 1] - 0.05;
      starts.push(Math.min(sh[i][0], Math.max(sh[i - 1][1] + 0.02, want)));
    }
    end = Math.max(sh[n - 1][1] + t.tailSec, starts[n - 1] + trans[n - 2] + t.ctaMinSec);
    for (let i = 0; i < n; i++) {
      const a = Math.max(starts[i], sh[i][0] - 0.12);
      const b = i === n - 1 ? end - 0.1 : Math.min(sh[i][1] + 0.35, starts[i + 1] - 0.05);
      subs.push([a, b]);
    }
    if (audio) audio.offset = lead;
  } else {
    for (let i = 1; i < n; i++) starts.push(starts[i - 1] + ad.lines[i - 1].silentSec);
    end = starts[n - 1] + ad.lines[n - 1].silentSec;
    for (let i = 0; i < n; i++) subs.push([starts[i] + 0.2, i === n - 1 ? end - 0.1 : starts[i + 1] - 0.1]);
  }
  const durs = starts.map((s, i) => (i === n - 1 ? end : starts[i + 1]) - s);
  return { mode, note, starts, durs, end, subs, trans, narrationFile, audioOffset: audio?.offset ?? t.leadSec };
}

// ───────────────────────── 장면 렌더링 ─────────────────────────
const expr = (v) => (typeof v === "number" ? v.toFixed(4) : `(${v})`);

function pickSource(scene) {
  for (const s of scene.sources) if (fs.existsSync(path.resolve(ROOT, s))) return s;
  throw new Error(`장면 원본이 하나도 없습니다: ${scene.sources.join(", ")}`);
}

function renderScene({ sceneId, scene, len, file, tagline, adWork, idx }) {
  const src = pickSource(scene);
  const info = probe(src);
  const isImage = info.isImage || /\.(jpe?g|png|webp)$/i.test(src);
  const inputs = [];
  const input = (...a) => {
    inputs.push(a);
    return inputs.length - 1;
  };
  const g = [];
  const L = len.toFixed(3);

  // 배경
  let last;
  if (scene.bg === "night") {
    const bg = input("-loop", "1", "-framerate", `${FPS}`, "-t", L, "-i", rel(path.join(TEX, "bg-night.png")));
    const sa = input("-loop", "1", "-framerate", `${FPS}`, "-t", L, "-i", rel(path.join(TEX, "stars-a.png")));
    const sb = input("-loop", "1", "-framerate", `${FPS}`, "-t", L, "-i", rel(path.join(TEX, "stars-b.png")));
    g.push(`[${bg}:v]format=rgba[bg]`);
    g.push(`[${sa}:v]crop=${W}:${H}:0:'540-t*12'[sa]`);
    g.push(`[${sb}:v]crop=${W}:${H}:0:'420-t*24'[sb]`);
    g.push(`[bg][sa]overlay=0:0[b1]`, `[b1][sb]overlay=0:0[b2]`);
    last = "b2";
    if (scene.glow) {
      const gi = input("-loop", "1", "-framerate", `${FPS}`, "-t", L, "-i", rel(path.join(TEX, "glow.png")));
      const s = scene.glow.size;
      g.push(`[${gi}:v]scale=w='${s}*(1+0.05*sin(t*1.7))':h=-2:eval=frame[gl]`);
      g.push(`[${last}][gl]overlay=x='${scene.glow.x}-overlay_w/2':y='${scene.glow.y}-overlay_h/2'[b3]`);
      last = "b3";
    }
  } else {
    const bg = input("-f", "lavfi", "-t", L, "-i", `color=c=white:s=${W}x${H}:r=${FPS}`);
    g.push(`[${bg}:v]format=rgba[bg]`);
    last = "bg";
  }

  // 원본 영상/이미지
  let ci;
  let pre;
  if (isImage) {
    ci = input("-loop", "1", "-framerate", `${FPS}`, "-t", L, "-i", src);
    pre = `[${ci}:v]fps=${FPS}`;
  } else {
    const start = scene.in ?? 0;
    const avail = info.duration - start;
    const speed = Math.min(1, Math.max(scene.minSpeed ?? 1, avail / len));
    const played = avail / speed;
    const hold = Math.max(0, len - played + 0.1);
    ci = input("-i", src);
    pre = `[${ci}:v]trim=start=${start}:duration=${avail.toFixed(3)},setpts=(PTS-STARTPTS)/${speed.toFixed(4)},fps=${FPS}`;
    if (hold > 0) pre += `,tpad=stop_mode=clone:stop_duration=${hold.toFixed(3)}`;
  }
  pre += ",format=rgba";
  if (scene.key === "black") pre += ",colorkey=0x000000:0.10:0.08";
  g.push(`${pre}[c0]`);
  let clip = "c0";
  if (scene.edgeFade?.bottom) {
    const fh = Math.round(info.h * scene.edgeFade.bottom);
    const fi = input("-loop", "1", "-framerate", `${FPS}`, "-t", L, "-i", rel(path.join(TEX, "fade-white.png")));
    g.push(`[${fi}:v]scale=${info.w}:${fh}[fw]`);
    g.push(`[${clip}][fw]overlay=0:${info.h - fh}:shortest=1:format=auto,format=rgba[c1]`);
    clip = "c1";
  }
  const [w0, w1] = scene.width;
  g.push(`[${clip}]crop=iw:ih-4:0:0,scale=w='trunc((${w0}+(${w1 - w0})*min(t/${L},1))/2)*2':h=-2:eval=frame:flags=lanczos[cs]`);
  const a = scene.anchor;
  g.push(
    `[${last}][cs]overlay=x='${a.x}-${expr(a.px)}*overlay_w':y='${a.y}-${expr(a.py)}*overlay_h':shortest=1:format=auto[v0]`,
  );
  last = "v0";

  // 반짝이
  (scene.sparkles ?? []).forEach((s, k) => {
    if (s.t + 0.9 > len) return;
    const tex = s.color === "gold" ? "sparkle-gold.png" : "sparkle.png";
    const si = input("-loop", "1", "-framerate", `${FPS}`, "-t", L, "-i", rel(path.join(TEX, tex)));
    g.push(
      `[${si}:v]scale=${s.size}:${s.size},format=rgba,fade=in:st=${s.t}:d=0.35:alpha=1,fade=out:st=${(s.t + 0.45).toFixed(2)}:d=0.5:alpha=1[sp${k}]`,
    );
    g.push(`[${last}][sp${k}]overlay=${Math.round(s.x - s.size / 2)}:${Math.round(s.y - s.size / 2)}[sv${k}]`);
    last = `sv${k}`;
  });

  // CTA 글자·버튼
  if (scene.cta) {
    const c = scene.cta;
    const font = fontRel("brand");
    const txt = (key, text) => {
      const f = path.join(adWork, `s${idx}-${key}.txt`);
      fs.writeFileSync(f, text, "utf8");
      return rel(f);
    };
    const fadeA = (t0) => `alpha='min(1,max(0,(t-${t0})/0.4))'`;
    const draw = (key, text, o) =>
      `drawtext=fontfile=${font}:textfile=${txt(key, text)}:fontsize=${o.size}:fontcolor=${o.color}:x=(w-text_w)/2:y=${o.y}:${fadeA(o.t)}:shadowcolor=0x000000@0.45:shadowx=0:shadowy=3`;
    const chain = [draw("title", c.title.text, c.title)];
    if (tagline) chain.push(draw("tag", tagline, { size: 46, color: "#EDE6FF", y: c.title.y + c.title.size + 34, t: c.title.t + 0.15 }));
    g.push(`[${last}]${chain.join(",")}[ct]`);
    last = "ct";
    const b = c.button;
    const bi = input("-loop", "1", "-framerate", `${FPS}`, "-t", L, "-i", rel(buttonTexture(b.w, b.h)));
    g.push(`[${bi}:v]format=rgba,fade=in:st=${b.t}:d=0.4:alpha=1[btn]`);
    g.push(`[${last}][btn]overlay=${(W - b.w) / 2}:${b.y}[cb]`);
    const by = Math.round(b.y + (b.h - b.size) / 2 - b.size * 0.08);
    g.push(
      `[cb]drawtext=fontfile=${font}:textfile=${txt("btn", b.text)}:fontsize=${b.size}:fontcolor=#2A1E46:x=(w-text_w)/2:y=${by}:${fadeA(b.t)},` +
        `${draw("url", c.url.text, c.url)}[cu]`,
    );
    last = "cu";
  }

  g.push(`[${last}]format=yuv420p,setsar=1[out]`);
  const script = path.join(adWork, `s${idx}-${sceneId}.filter`);
  fs.writeFileSync(script, g.join(";\n"), "utf8");
  ff([
    "-y",
    "-v",
    "error",
    ...inputs.flat(),
    "-filter_complex_script",
    rel(script),
    "-map",
    "[out]",
    "-t",
    L,
    "-r",
    `${FPS}`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "14",
    "-pix_fmt",
    "yuv420p",
    "-an",
    rel(file),
  ]);
  return src;
}

// ───────────────────────── 자막 파일 ─────────────────────────
const srtTime = (s) => {
  const ms = Math.round(s * 1000);
  const p = (n, k = 2) => String(n).padStart(k, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
const assTime = (s) => {
  const cs = Math.round(s * 100);
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};
const assColor = (hex) => {
  const h = hex.replace("#", "");
  return `&H00${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
};

function writeSubtitles(ad, tl, srtFile, assFile) {
  const st = config.subtitle;
  const srt = [];
  const ev = [];
  ad.lines.forEach((l, i) => {
    const lines = wrapLines(l.text);
    const [a, b] = tl.subs[i];
    srt.push(`${i + 1}\n${srtTime(a)} --> ${srtTime(b)}\n${lines.join("\n")}\n`);
    ev.push(
      `Dialogue: 0,${assTime(a)},${assTime(b)},Sub,,0,0,0,,{\\an2\\pos(${W / 2},${st.bottomY})\\fad(${st.fadeInMs},${st.fadeOutMs})}${lines.join("\\N")}`,
    );
  });
  fs.writeFileSync(srtFile, srt.join("\n"), "utf8");
  const ass = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,${config.fonts.subtitle.family},${st.size},${assColor(st.color)},&H00FFFFFF,${assColor(st.outline)},&H96000000,0,0,0,0,100,100,0,0,1,5,3,2,60,60,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${ev.join("\n")}
`;
  fs.writeFileSync(assFile, ass, "utf8");
}

// ───────────────────────── 광고 하나 ─────────────────────────
function renderAd(id) {
  const ad = config.ads[id];
  if (!ad) throw new Error(`config에 광고 ${id}가 없습니다.`);
  console.log(`\n▶ 광고 ${id} — ${ad.concept}`);
  const adWork = path.join(WORK, id);
  fs.mkdirSync(adWork, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  const tl = buildTimeline(ad);
  console.log(`  ${tl.note}`);

  const segFiles = [];
  const used = [];
  ad.lines.forEach((l, i) => {
    const len = tl.durs[i] + (tl.trans[i] ?? 0);
    const file = path.join(adWork, `seg${i}.mp4`);
    const src = renderScene({
      sceneId: l.scene,
      scene: config.scenes[l.scene],
      len,
      file,
      tagline: ad.tagline,
      adWork,
      idx: i,
    });
    used.push(src);
    segFiles.push(file);
    console.log(`  장면 ${i + 1}/${ad.lines.length} ${l.scene} ${len.toFixed(2)}초 ← ${src}`);
  });

  const srtFile = path.join(OUT, `ad-${id}.srt`);
  const assFile = path.join(adWork, "subs.ass");
  writeSubtitles(ad, tl, srtFile, assFile);

  // 장면 잇기(xfade) + 자막 + 오디오
  const inputs = segFiles.flatMap((f) => ["-i", rel(f)]);
  const g = [];
  let last = "0:v";
  for (let i = 0; i < segFiles.length - 1; i++) {
    const tr = ad.lines[i].transition ?? { type: "fade", sec: 0.01 };
    g.push(`[${last}][${i + 1}:v]xfade=transition=${tr.type}:duration=${tr.sec}:offset=${tl.starts[i + 1].toFixed(3)}[x${i}]`);
    last = `x${i}`;
  }
  g.push(`[${last}]ass=filename=${rel(assFile)}:fontsdir=assets/fonts,format=yuv420p[vout]`);
  let ai = segFiles.length;
  const audioArgs = [];
  let amap = null;
  const total = tl.end.toFixed(3);
  if (tl.narrationFile) {
    audioArgs.push("-i", tl.narrationFile);
    const ms = Math.round(tl.audioOffset * 1000);
    const shift = ms >= 0 ? `adelay=${ms}:all=1` : `atrim=start=${(-ms / 1000).toFixed(3)},asetpts=PTS-STARTPTS`;
    g.push(`[${ai}:a]aresample=48000,${shift},apad,atrim=0:${total}[nar]`);
    amap = "nar";
    ai++;
  }
  const bgmFile = ad.bgm && fs.existsSync(path.resolve(ROOT, ad.bgm)) ? ad.bgm : null;
  if (bgmFile) {
    audioArgs.push("-stream_loop", "-1", "-i", bgmFile);
    g.push(
      `[${ai}:a]aresample=48000,volume=${amap ? "0.12" : "0.5"},atrim=0:${total},afade=t=in:d=0.6,afade=t=out:st=${(tl.end - 1.2).toFixed(2)}:d=1.2[bgm]`,
    );
    if (amap) {
      g.push(`[nar][bgm]amix=inputs=2:duration=first:normalize=0[aout]`);
      amap = "aout";
    } else amap = "bgm";
  }
  const filter = path.join(adWork, "final.filter");
  fs.writeFileSync(filter, g.join(";\n"), "utf8");
  const mp4 = path.join(OUT, `ad-${id}.mp4`);
  ff([
    "-y",
    "-v",
    "error",
    ...inputs,
    ...audioArgs,
    "-filter_complex_script",
    rel(filter),
    "-map",
    "[vout]",
    ...(amap ? ["-map", `[${amap}]`, "-c:a", "aac", "-b:a", "192k", "-ar", "48000"] : ["-an"]),
    "-t",
    total,
    "-r",
    `${FPS}`,
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "18",
    "-profile:v",
    "high",
    "-level",
    "4.1",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    rel(mp4),
  ]);
  console.log(`  → ${rel(mp4)} (${tl.end.toFixed(2)}초)`);

  const check = verify(id, tl);
  writeScriptTxt(id, ad, tl, used, bgmFile, check);
  return check;
}

// ───────────────────────── 검증 ─────────────────────────
function verify(id, tl) {
  const mp4 = path.join(OUT, `ad-${id}.mp4`);
  const p = probe(rel(mp4));
  const decode = ff(["-v", "error", "-i", rel(mp4), "-f", "null", "-"], { allowFail: true }).trim();
  const ad = config.ads[id];
  const n = ad.lines.length;
  const ctaVisible = tl.end - (tl.starts[n - 1] + (tl.trans[n - 2] ?? 0));
  const res = [
    ["영상 크기 1080×1920", p.w === W && p.h === H, `${p.w}×${p.h}`],
    ["30fps", Math.abs((p.fps ?? 0) - FPS) < 0.01, `${p.fps}fps`],
    ["H.264", p.codec === "h264", p.codec],
    ["전체 디코딩 오류 없음", decode === "", decode ? decode.split("\n")[0] : "오류 0건"],
    ["길이 15~20초", p.duration >= 15 && p.duration <= 20.5, `${p.duration.toFixed(2)}초`],
    ["마지막 CTA 2초 이상(전환 뒤 온전히 보이는 시간)", ctaVisible >= 2, `${ctaVisible.toFixed(2)}초`],
    [
      "음성 트랙",
      tl.narrationFile ? p.hasAudio : !p.hasAudio,
      tl.narrationFile ? (p.hasAudio ? "나레이션 포함" : "누락!") : "나레이션 파일 없음 → 무음 시안(오디오 트랙 없음)",
    ],
  ];
  // 사람 눈 확인용: 문장마다 자막 가운데 프레임 + CTA 끝 프레임
  const times = [...tl.subs.map(([a, b]) => (a + b) / 2), tl.end - 0.3];
  const sheet = path.join(WORK, id, "check-sheet.png");
  const sel = times.map((t) => `lt(prev_t,${t.toFixed(3)})*gte(t,${t.toFixed(3)})`).join("+");
  ff([
    "-y",
    "-v",
    "error",
    "-i",
    rel(mp4),
    "-vf",
    `select='${sel}',scale=360:640,tile=${times.length}x1:padding=8:color=0x222222`,
    "-frames:v",
    "1",
    "-fps_mode",
    "passthrough",
    rel(sheet),
  ]);
  console.log("  검증:");
  for (const [k, ok, v] of res) console.log(`   ${ok ? "✓" : "✗"} ${k}: ${v}`);
  console.log(`   (눈 확인용 프레임: ${rel(sheet)})`);
  return { res, sheet };
}

function writeScriptTxt(id, ad, tl, used, bgmFile, check) {
  const n = ad.lines.length;
  const rows = ad.lines.map((l, i) => {
    const [a, b] = tl.subs[i];
    return `${i + 1}. [${a.toFixed(2)}–${b.toFixed(2)}초] ${l.text.replace(/\n/g, " ")}\n   장면 ${l.scene} (${tl.starts[i].toFixed(2)}–${(i === n - 1 ? tl.end : tl.starts[i + 1]).toFixed(2)}초) ← ${used[i]}`;
  });
  const txt = `혜안아씨 숏폼 광고 ${id} — ${ad.concept}
만든 시각: ${new Date().toISOString()}
규격: ${W}×${H} 9:16, ${FPS}fps, H.264 MP4, 길이 ${tl.end.toFixed(2)}초

[나레이션 대본]
${ad.lines.map((l) => l.text.replace(/\n/g, " ")).join("\n")}

[타이밍 모드] ${tl.mode === "silent" ? "무음 시안" : "나레이션 맞춤"}
${tl.note}
${tl.mode === "silent" ? "※ 음성이 없어서 자막 시간은 읽기 시간 기준으로 정한 값이다. 음성과의 동기화는 확인되지 않았다." : "※ 문장 경계는 무음 구간 감지로 잡은 값이다. 최종본은 사람이 들으면서 확인해야 한다."}

[문장별 자막·장면]
${rows.join("\n")}

[배경음악] ${bgmFile ? `${bgmFile} (나레이션 아래 -18dB 정도)` : "없음(상업 사용 가능한 음원 파일이 assets/에 없어 음악 없이 출력)"}
[글꼴] ${config.fonts.subtitle.file} (SIL Open Font License — 상업 사용 가능)
[유료 AI 호출] 0회 — 기존 영상·이미지 + FFmpeg(무료 오픈소스)만 사용

[자동 검증]
${check.res.map(([k, ok, v]) => `${ok ? "✓" : "✗"} ${k}: ${v}`).join("\n")}
`;
  fs.writeFileSync(path.join(OUT, `ad-${id}-script.txt`), txt, "utf8");
}

// ───────────────────────── 실행 ─────────────────────────
makeTextures();
ensureFonts();
const ids = flag("--all") ? Object.keys(config.ads) : [opt("--ad") ?? "A"];
let failed = false;
for (const id of ids) {
  if (flag("--check")) {
    const ad = config.ads[id];
    const r = verify(id, buildTimeline(ad));
    failed ||= r.res.some(([, ok]) => !ok);
  } else {
    const r = renderAd(id);
    failed ||= r.res.some(([, ok]) => !ok);
  }
}
process.exitCode = failed ? 1 : 0;
