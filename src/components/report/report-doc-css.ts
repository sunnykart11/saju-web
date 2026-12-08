/**
 * 고객용 리포트 문서(화면·메일 첨부 공용) 스타일. 일반 CSS 한 벌이라 Tailwind 없이도 같게 보인다.
 * 모바일 375px 한 열 기준. 접두어 rd-
 */
export const REPORT_DOC_CSS = `
.rd{--bg:#1A1228;--card:#241a38;--card2:#2c2145;--gold:#C9A35B;--ink:#F5F0E8;--mute:rgba(245,240,232,.62);--line:rgba(255,255,255,.1);
  --good:#C9A35B;--build:#9C8FD6;--rest:#7FA3B8;--caution:#E58C8C;
  max-width:375px;margin:0 auto;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif;line-height:1.75;font-size:15px;word-break:keep-all;overflow-wrap:anywhere;-webkit-text-size-adjust:100%}
.rd *{box-sizing:border-box}
.rd a{color:inherit;text-decoration:none}
.rd-serif{font-family:'Noto Serif KR','Nanum Myeongjo',Batang,serif}
.rd-hero{padding:28px 18px 18px;border-bottom:1px solid var(--line);text-align:center;background:linear-gradient(180deg,#2a1d45 0,var(--bg) 100%)}
.rd-eyebrow{font-size:12px;letter-spacing:.12em;color:var(--gold);margin:0}
.rd-title{font-size:20px;line-height:1.4;margin:6px 0 2px;color:var(--ink)}
.rd-sub{font-size:13px;color:var(--mute);margin:0}
.rd-pillars{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:16px 0 0}
.rd-pillar{background:rgba(255,255,255,.06);border-radius:8px;padding:6px 0}
.rd-pillar small{display:block;font-size:10px;color:var(--mute)}
.rd-pillar b{font-size:18px;font-weight:600}
.rd-core{padding:18px;border-bottom:1px solid var(--line)}
.rd-core-label{font-size:11px;color:var(--gold);margin:0}
.rd-core-line{font-size:17px;line-height:1.65;margin:4px 0 0}
.rd-year-label{font-size:11px;color:var(--mute);margin:14px 0 6px}
.rd-stars12{display:grid;grid-template-columns:repeat(6,1fr);gap:5px}
.rd-stars12 div{background:rgba(255,255,255,.06);border-radius:6px;padding:4px 0;text-align:center}
.rd-stars12 small{display:block;font-size:9px;color:var(--mute)}
.rd-stars12 span{font-size:11px;color:var(--gold);letter-spacing:-1px}
.rd-year-hint{font-size:11px;color:var(--gold);margin:-2px 0 8px;opacity:.9}
.rd-stars12 .rd-m-cell{cursor:pointer;-webkit-tap-highlight-color:transparent;border:1px solid rgba(201,163,91,.28)}
.rd-stars12 .rd-m-cell:focus-visible{outline:1px solid var(--gold);outline-offset:2px}
.rd-profile{margin:14px 0 0;font-size:13px;color:var(--ink);display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline}
.rd-profile b{font-size:15px;color:var(--gold)}
.rd-profile span{color:var(--mute)}
.rd-toc{padding:14px 18px;border-bottom:1px solid var(--line)}
.rd-toc-head{display:flex;justify-content:space-between;align-items:center}
.rd-toc-head p{margin:0;font-size:12px;color:var(--mute)}
.rd-toc-btns button{background:none;border:1px solid var(--line);color:var(--mute);border-radius:99px;font-size:11px;padding:3px 10px;margin-left:6px;cursor:pointer;font-family:inherit}
.rd-toc ol{list-style:none;margin:8px 0 0;padding:0}
.rd-toc li{display:flex;align-items:center;gap:8px}
.rd-toc li a.rd-toc-title{flex:1;min-width:0;display:flex;gap:10px;align-items:baseline;padding:6px 0;font-size:15px}
.rd-toc li em{font-style:normal;width:20px;color:rgba(255,255,255,.3);font-size:13px;text-align:right}
.rd-toc li.rd-wait a{color:rgba(255,255,255,.35)}
.rd-toc li i{font-style:normal;font-size:11px;color:rgba(255,255,255,.28)}
.rd-toc li a.rd-toc-go{flex:none;border:1px solid rgba(201,163,91,.55);color:var(--gold);border-radius:99px;font-size:12px;line-height:1;padding:6px 11px;text-decoration:none;-webkit-tap-highlight-color:transparent}
.rd-gloss-hint{margin:8px 0 2px;font-size:12px;color:var(--mute)}
.rd-chapters{padding:10px 12px 8px}
.rd-ch{margin:10px 0;border:1px solid var(--line);border-radius:14px;background:var(--card);overflow:hidden;scroll-margin-top:12px}
.rd-ch>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;padding:14px;font-size:17px;color:var(--gold);-webkit-tap-highlight-color:transparent}
.rd-ch>summary::-webkit-details-marker{display:none}
.rd-ch>summary .rd-no{flex:none;width:24px;height:24px;border-radius:50%;background:rgba(201,163,91,.16);font-size:12px;display:flex;align-items:center;justify-content:center;font-family:inherit}
.rd-ch>summary .rd-name{flex:1}
.rd-ch>summary::after{content:'';flex:none;width:8px;height:8px;border-right:2px solid var(--gold);border-bottom:2px solid var(--gold);transform:rotate(45deg);margin:-4px 4px 0 0;transition:transform .2s}
.rd-ch[open]>summary::after{transform:rotate(-135deg);margin-top:4px}
.rd-ch[open]>summary{border-bottom:1px solid var(--line)}
.rd-body{padding:6px 16px 18px}
.rd-body p{margin:10px 0}
.rd-h3{font-size:14px;color:var(--gold);margin:22px 0 2px;padding-left:9px;border-left:3px solid var(--gold);line-height:1.4}
.rd-label{margin:16px 0 6px;font-size:13px;font-weight:700;color:var(--ink)}
.rd-label small{display:block;font-weight:400;color:var(--mute);font-size:11px;line-height:1.5}
.rd-kicker{font-size:12px;color:var(--mute);margin:12px 0 0}
.rd-quote{margin:12px 0;padding:12px 14px;border-radius:12px;background:var(--card2);font-size:16px;line-height:1.6;text-align:center;color:var(--ink)}
.rd-evidence{margin:12px 0;padding:9px 11px;border-radius:10px;background:rgba(255,255,255,.04);border:1px dashed var(--line);font-size:12.5px;line-height:1.65;color:var(--mute)}
.rd-evidence b{color:var(--gold);font-weight:600;margin-right:4px}
.rd-one{margin:14px 0 4px;padding:12px 14px;border-radius:12px;background:rgba(201,163,91,.13);border:1px solid rgba(201,163,91,.4);font-size:14.5px;line-height:1.65}
.rd-one b{display:block;font-size:11px;color:var(--gold);font-weight:600;margin-bottom:2px}
.rd-bullets{margin:8px 0;padding:0;list-style:none}
.rd-bullets li{padding:4px 0 4px 14px;position:relative}
.rd-bullets li::before{content:'';position:absolute;left:2px;top:14px;width:5px;height:5px;border-radius:50%;background:var(--gold)}
.rd-dw{margin:8px 0;padding:0;list-style:none;position:relative}
.rd-dw li{display:grid;grid-template-columns:44px 1fr;gap:0 10px;padding:0 0 12px 0;position:relative}
.rd-dw li::before{content:'';position:absolute;left:21px;top:30px;bottom:0;width:1px;background:var(--line)}
.rd-dw li:last-child::before{display:none}
.rd-dw .rd-age{align-self:start;text-align:center;border-radius:99px;background:rgba(255,255,255,.07);font-size:12px;padding:3px 0;font-weight:600}
.rd-dw .rd-dwbox{border-radius:10px;background:rgba(255,255,255,.04);padding:7px 10px;border:1px solid transparent}
.rd-dw .rd-gj{font-size:16px;font-weight:600}
.rd-dw .rd-meta{font-size:12px;color:var(--mute);line-height:1.55}
.rd-dw .rd-lab{font-size:12px;color:var(--gold)}
.rd-dw li.rd-now .rd-age{background:var(--gold);color:#2B1E3F}
.rd-dw li.rd-now .rd-dwbox{border-color:rgba(201,163,91,.7);background:rgba(201,163,91,.12)}
.rd-now-chip{display:inline-block;margin-left:6px;font-size:10px;background:var(--gold);color:#2B1E3F;border-radius:99px;padding:0 7px;vertical-align:middle}
.rd-foot{font-size:12px;color:var(--mute);margin:2px 0 0}
.rd-years{margin:8px 0;padding:0;list-style:none}
.rd-years li{display:flex;justify-content:space-between;gap:8px;align-items:baseline;padding:8px 0;border-bottom:1px solid var(--line);font-size:13.5px}
.rd-years li b{font-weight:600}
.rd-years li span{color:var(--gold);font-size:12px;white-space:nowrap}
.rd-months{display:grid;gap:8px;margin:8px 0}
.rd-month{border-radius:12px;background:rgba(255,255,255,.045);padding:10px 12px 11px;border-left:4px solid var(--c)}
.rd-month.rd-good{--c:var(--good)}.rd-month.rd-build{--c:var(--build)}.rd-month.rd-rest{--c:var(--rest)}.rd-month.rd-caution{--c:var(--caution)}.rd-month.rd-other{--c:var(--mute)}
.rd-month-top{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap}
.rd-month-top b{font-size:14px}
.rd-month-top .rd-chip{font-size:11px;color:var(--c);border:1px solid var(--c);border-radius:99px;padding:0 8px}
.rd-month-top .rd-st{margin-left:auto;font-size:11px;color:var(--c);letter-spacing:-1px}
.rd-month p{margin:5px 0 0;font-size:14px;line-height:1.7}
.rd-pick{margin:10px 0;border-radius:12px;background:var(--card2);padding:11px 13px}
.rd-pick-top{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.rd-pick-top b{font-size:16px;color:var(--gold)}
.rd-pick-top span{font-size:12px;color:var(--mute)}
.rd-pick dl{margin:6px 0 0}
.rd-pick dt{font-size:11px;color:var(--gold);margin-top:5px}
.rd-pick dd{margin:0;font-size:14px;line-height:1.65}
.rd-letter{margin:14px 0 6px;padding:22px 20px 20px;border-radius:6px 6px 14px 14px;background:linear-gradient(180deg,#f7efdc 0,#f1e6cc 100%);color:#3a2d1e;box-shadow:0 6px 18px rgba(0,0,0,.35);position:relative;border-top:4px solid var(--gold)}
.rd-letter::before{content:'✉';position:absolute;top:-16px;left:50%;transform:translateX(-50%);width:30px;height:30px;line-height:30px;text-align:center;border-radius:50%;background:var(--gold);color:#2B1E3F;font-size:15px}
.rd-fold{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows .9s ease,opacity .9s ease}.rd-fold[data-folded="true"]{grid-template-rows:0fr;opacity:0}.rd-fold-in{min-height:0;overflow:hidden;padding-top:18px;margin-top:-18px}@media (prefers-reduced-motion:reduce){.rd-fold{transition:none}}@media print{.rd-fold[data-folded="true"]{grid-template-rows:1fr;opacity:1}}
.rd-letter-to{font-size:11px;letter-spacing:.1em;color:#8a6f3b;text-align:center;margin:6px 0 0}
.rd-letter h4{font-size:17px;line-height:1.5;text-align:center;margin:4px 0 12px;font-weight:700;color:#2f2416}
.rd-letter .rd-meta-cap{font-size:12px;color:#8a6f3b;text-align:center;border-bottom:1px solid rgba(138,111,59,.3);padding-bottom:10px;margin:0 0 12px}
.rd-letter p{font-size:15.5px;line-height:1.95;margin:0 0 12px;color:#3a2d1e}
.rd-letter p:last-of-type{margin-bottom:0}
.rd-letter .rd-sign{margin-top:16px;text-align:right;font-size:13px;color:#8a6f3b}
.rd-wait-body{padding:14px 16px}
.rd-sk{height:11px;border-radius:6px;background:rgba(255,255,255,.1);margin:9px 0}
.rd-foot-area{padding:18px;text-align:center;font-size:12.5px;color:var(--mute);border-top:1px solid var(--line)}
.rd-cal{margin-bottom:6px}.rd-cal-note{margin:6px auto 12px;max-width:300px;font-size:11.5px;line-height:1.6;color:var(--mute)}
.rd-btn{text-decoration:none;display:inline-block;margin-top:8px;border:1px solid rgba(201,163,91,.55);background:none;color:var(--gold);border-radius:99px;padding:8px 20px;font-size:14px;cursor:pointer;font-family:inherit}
.rd-term{text-decoration:underline dotted rgba(201,163,91,.6);text-underline-offset:4px;text-decoration-thickness:1px;cursor:pointer;-webkit-tap-highlight-color:transparent}
.rd-term:focus-visible{outline:1px solid var(--gold);outline-offset:2px;border-radius:2px}
.rd-gloss{position:absolute;z-index:1000;background:#2f2448;border:1px solid rgba(201,163,91,.55);border-radius:12px;padding:10px 13px 12px;box-shadow:0 10px 28px rgba(0,0,0,.5);color:#F5F0E8;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif;line-height:1.7;word-break:keep-all;box-sizing:border-box}
.rd-gloss::before{content:'';position:absolute;top:-6px;left:var(--ax,50%);width:10px;height:10px;background:#2f2448;border-left:1px solid rgba(201,163,91,.55);border-top:1px solid rgba(201,163,91,.55);transform:translateX(-50%) rotate(45deg)}
.rd-gloss.rd-gloss-up::before{top:auto;bottom:-6px;border:none;border-right:1px solid rgba(201,163,91,.55);border-bottom:1px solid rgba(201,163,91,.55)}
.rd-gloss-head{display:flex;align-items:baseline;gap:8px;margin:0 0 4px}
.rd-gloss-head b{font-size:16px;color:#C9A35B}
.rd-gloss-head span{font-size:12px;color:rgba(245,240,232,.62);flex:1}
.rd-gloss-x{background:none;border:none;color:rgba(245,240,232,.62);font-size:20px;line-height:1;padding:0 2px;cursor:pointer;font-family:inherit}
.rd-gloss p{margin:0;font-size:14px;line-height:1.7}
@media print{.rd{max-width:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}.rd-toc-btns,.rd-toc-go,.rd-gloss-hint,.rd-btn,.rd-gloss{display:none}.rd-term{text-decoration:none}.rd-month,.rd-pick{break-inside:avoid}}
`;
