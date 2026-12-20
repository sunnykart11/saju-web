"""첫 화면 아씨 정지 이미지: hanbok.mp4 마지막 장면(영상이 멈추는 장면)을 뽑아 흰 바탕을 투명하게 만든 WebP.
KeyedWhiteVideo와 같은 기준(246 이상 투명, 232 이하 불투명, 사이는 선형). 한 번만 돌린다.
  python scripts/make-hero-still.py
"""
import subprocess, tempfile, os
from PIL import Image

SRC = "public/videos/hanbok.mp4"
OUT = "public/characters/hyean/hanbok-still.webp"
ZERO_AT, FULL_AT, WIDTH = 246, 232, 576

with tempfile.TemporaryDirectory() as d:
    png = os.path.join(d, "last.png")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-sseof", "-0.1", "-i", SRC, "-frames:v", "1", "-update", "1", png], check=True)
    im = Image.open(png).convert("RGB")
im = im.resize((WIDTH, round(im.height * WIDTH / im.width)), Image.LANCZOS)
px = im.load()
out = Image.new("RGBA", im.size)
op = out.load()
for y in range(im.height):
    for x in range(im.width):
        r, g, b = px[x, y]
        m = min(r, g, b)
        a = 255 if m <= FULL_AT else 0 if m >= ZERO_AT else round(255 * (ZERO_AT - m) / (ZERO_AT - FULL_AT))
        op[x, y] = (r, g, b, a)
out.save(OUT, "WEBP", quality=82, method=6)
print(OUT, os.path.getsize(OUT), out.size)
