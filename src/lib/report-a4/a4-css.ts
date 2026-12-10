/**
 * 리포트 A4 인쇄 레이아웃(미리보기 썸네일·메일 PDF 공용). 종이 바탕(밝은 색)으로 화면용 다크 문서를 덮어쓴다.
 * 쪽 번호는 @page 여백 상자(Chromium 131+)로 넣는다. 표지에는 쪽 번호를 넣지 않는다.
 */
import { REPORT_DOC_CSS } from "@/components/report/report-doc-css";

const A4_CSS = `
@page{size:A4;margin:20mm 18mm 22mm;background:#fff;
  @bottom-center{content:counter(page) " / " counter(pages);font:9pt 'Noto Sans KR','Malgun Gothic',sans-serif;color:#8a7f6d}}
@page :first{margin:0;@bottom-center{content:none}}
html,body{margin:0;background:#fff}
.a4{--paper:#fff;--ink:#2b2233;--gold:#8a6b2b;--mute:#6f6558;--line:rgba(60,45,20,.16);color:var(--ink);background:var(--paper);
  font-family:'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif;font-size:10.5pt;line-height:1.8;word-break:keep-all;overflow-wrap:anywhere;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.a4 *{box-sizing:border-box}
.a4-serif{font-family:'Noto Serif KR','Nanum Myeongjo',Batang,serif}
.a4-cover{height:297mm;width:210mm;break-after:page;display:flex;flex-direction:column;justify-content:space-between;padding:34mm 24mm 26mm;color:#f5f0e8;
  background:radial-gradient(120% 70% at 50% 0%,#3b2a5c 0,#2B1E3F 55%,#1a1228 100%)}
.a4-cover .eyebrow{letter-spacing:.3em;font-size:10pt;color:#C9A35B;margin:0}
.a4-cover h1{font-size:30pt;line-height:1.35;margin:10mm 0 4mm;font-weight:700}
.a4-cover .for{font-size:13pt;color:rgba(245,240,232,.78);margin:0}
.a4-cover .pillars{display:flex;gap:4mm;margin-top:14mm}
.a4-cover .pillar{width:26mm;text-align:center;border:1px solid rgba(201,163,91,.5);border-radius:3mm;padding:3mm 0}
.a4-cover .pillar small{display:block;font-size:8pt;color:rgba(245,240,232,.6)}
.a4-cover .pillar b{font-size:20pt;font-weight:600}
.a4-cover .core{font-size:14pt;line-height:1.7;color:#f5f0e8;border-left:2px solid #C9A35B;padding-left:5mm;margin:0}
.a4-cover .brand{font-size:9.5pt;color:rgba(245,240,232,.55);margin:0}
.a4-toc{break-after:page;page:toc;padding-top:6mm}
.a4-toc h2{font-size:20pt;margin:0 0 8mm;color:var(--ink)}
.a4-toc ol{list-style:none;margin:0;padding:0}
.a4-toc li{display:flex;align-items:baseline;gap:4mm;padding:3.2mm 0;border-bottom:1px dotted var(--line);font-size:12pt}
.a4-toc li em{font-style:normal;width:9mm;color:var(--gold);font-weight:700;text-align:right}
.a4-toc li span{flex:1}
.a4-toc li i{font-style:normal;color:var(--mute);font-size:10pt}
.a4-ch{break-before:page}
.a4-ch-head{margin:0 0 7mm;padding:8mm 0 5mm;border-bottom:2px solid var(--gold)}
.a4-ch-head small{display:block;letter-spacing:.25em;font-size:9pt;color:var(--gold)}
.a4-ch-head h2{font-size:22pt;line-height:1.35;margin:2mm 0 0;color:var(--ink)}
.a4 .rd{--bg:transparent;--card:#faf5e8;--card2:#f3ecd8;--gold:#8a6b2b;--ink:#2b2233;--mute:#6f6558;--line:rgba(60,45,20,.16);
  --good:#8a6b2b;--build:#5d4fa8;--rest:#3f7590;--caution:#b34a4a;max-width:none;margin:0;background:transparent;color:var(--ink);font-size:10.5pt;line-height:1.8}
.a4 .rd-month,.a4 .rd-evidence,.a4 .rd-dw .rd-dwbox,.a4 .rd-dw .rd-age{background:rgba(60,45,20,.045)}
.a4 .rd-dw li.rd-now .rd-age{background:var(--gold);color:#fff}
.a4 .rd-pick{background:var(--card2)}
.a4 .rd-quote{background:var(--card2)}
.a4 .rd-h3,.a4 .rd-label,.a4 .rd-month,.a4 .rd-pick,.a4 .rd-quote,.a4 .rd-one,.a4 .rd-dw li,.a4 .rd-years li{break-inside:avoid}
.a4 .rd-h3,.a4 .rd-kicker,.a4 .rd-label{break-after:avoid}
/* 근거·아씨의 한마디가 쪽 맨 위에 혼자 남지 않게 앞 문단과 붙이고, 문단 첫·끝 줄이 한 줄만 넘어가지 않게 한다 */
.a4 .rd-evidence,.a4 .rd-one{break-before:avoid}
.a4 .rd-body p,.a4 p{orphans:3;widows:3}
.a4 .rd-letter{box-shadow:none;border:1px solid rgba(138,107,43,.4);border-top:4px solid var(--gold)}
.a4 .rd-fold{display:block!important;opacity:1!important}
.a4-gloss{break-before:page;padding-top:6mm}
.a4-gloss h2{font-size:20pt;margin:0 0 2mm;color:var(--ink)}
.a4-gloss .lead{margin:0 0 6mm;color:var(--mute);font-size:9.5pt}
.a4-gloss dl{margin:0;column-count:2;column-gap:8mm}
.a4-gloss dl>div{break-inside:avoid;margin:0 0 3.2mm}
.a4-gloss dt{font-weight:700;color:var(--gold);font-size:10pt}
.a4-gloss dt small{font-weight:400;color:var(--mute);font-size:8.5pt;margin-left:1mm}
.a4-gloss dd{margin:.5mm 0 0;font-size:9pt;line-height:1.65;color:var(--ink)}
.a4-sinsal{margin:0 0 7mm}
.a4-sinsal h3{font-size:12pt;margin:0 0 3mm;color:var(--ink)}
.a4-sinsal>div{break-inside:avoid;border-left:2px solid var(--gold);padding:.5mm 0 .5mm 3.5mm;margin:0 0 3.2mm}
.a4-sinsal .name{margin:0;font-weight:700;color:var(--gold);font-size:10.5pt}
.a4-sinsal .name small{font-weight:400;color:var(--mute);font-size:8.5pt;margin-left:1mm}
.a4-sinsal .name em{font-style:normal;font-weight:500;font-size:8pt;color:#fff;background:var(--gold);border-radius:3mm;padding:.3mm 2mm;margin-left:2mm;vertical-align:1px}
.a4-sinsal .more{margin:1mm 0 0;font-size:9.3pt;line-height:1.7;color:var(--ink)}
.a4 .rd-term{text-decoration:none;cursor:auto}
.a4-end{break-before:page;text-align:center;padding-top:80mm;color:var(--mute);font-size:10pt;line-height:2}
.a4-end b{display:block;font-size:14pt;color:var(--gold);margin-bottom:4mm}
`;

export const A4_DOC_CSS = REPORT_DOC_CSS + A4_CSS;
