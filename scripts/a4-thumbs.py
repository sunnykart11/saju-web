"""A4 PDF → 쪽마다 JPG 썸네일(public/a4/page-NN.jpg) + 쪽 수 manifest(src/config/a4-pages.json).
개발용 도구(고객 화면·서버와 무관). 필요: pip install pypdfium2 pillow
사용: python scripts/a4-thumbs.py [pdf경로]
앞 CLEAR쪽(표지·목차·첫 장)은 선명하게, 나머지는 본문을 흐리게 구워 넣는다(원본 텍스트가 파일에 남지 않게)."""
import json, pathlib, sys
import pypdfium2 as pdfium
from PIL import ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
pdf_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "docs/compare/ui/a4/golden-a4.pdf"
out = ROOT / "public/a4"
out.mkdir(parents=True, exist_ok=True)
for f in out.glob("page-*.jpg"):
    f.unlink()
CLEAR = 4  # 표지, 목차, 1장 첫 두 쪽
doc = pdfium.PdfDocument(str(pdf_path))
n = len(doc)
for i in range(n):
    img = doc[i].render(scale=1.1).to_pil().convert("RGB")  # A4 ≈ 600×842
    if i >= CLEAR:
        img = img.filter(ImageFilter.GaussianBlur(5))
    img.save(out / f"page-{i + 1:02d}.jpg", quality=72, optimize=True)
manifest = {"pages": n, "clear": CLEAR, "width": img.width, "height": img.height}
(ROOT / "src/config/a4-pages.json").write_text(json.dumps(manifest, indent=2), encoding="utf8")
print(f"{n}쪽 → {out}", manifest)
