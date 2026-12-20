import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { buildMailSummaryHtml } from "../src/lib/mail/template.ts";

const read = (p: string) => fs.readFileSync(p, "utf8");

describe("혜안아씨 영상", () => {
  it("영상 3개는 mp4·webm·poster가 모두 있고 각각 1MB 이하(소리 없음은 변환 때 -an)", () => {
    for (const n of ["greet", "writing", "letter"]) {
      for (const f of [`${n}.mp4`, `${n}.webm`, `${n}-poster.jpg`]) {
        const size = fs.statSync(`public/videos/${f}`).size;
        assert.ok(size > 1000 && size < 1_000_000, `${f} ${size}`);
      }
    }
  });

  it("영상 태그는 muted·playsInline·preload=metadata·poster를 쓴다", () => {
    const src = read("src/components/HyeanVideo.tsx");
    for (const k of ["muted", "playsInline", 'preload="metadata"', "poster={poster}", "prefers-reduced-motion", "IntersectionObserver"]) {
      assert.ok(src.includes(k), k);
    }
  });

  it("배치: 첫 화면은 정지 이미지(영상 없음, 2026-12-20), 작성 중 writing(반복), 편지 letter(화면 진입 1회)", () => {
    const landing = read("src/components/Landing.tsx");
    assert.ok(landing.includes("<HeroStill"));
    assert.ok(read("src/components/HeroStill.tsx").includes("/characters/hyean/hanbok-still.webp"));
    assert.ok(!landing.includes("HyeanVideo"), "첫 화면에서 영상을 받지 않는다");
    assert.ok(fs.statSync("public/characters/hyean/hanbok-still.webp").size < 100_000);
    const rv = read("src/components/ReportView.tsx");
    assert.ok(rv.includes("<WaitingPanel"));
    assert.match(read("src/components/WaitingPanel.tsx"), /name="writing"\s+mode="loop"/);
    assert.ok(rv.includes("letterTop={<LetterVideo />}"));
    assert.match(read("src/components/LetterVideo.tsx"), /name="letter"\s+mode="viewport"/);
  });

  it("첫 질문(고민 버튼)은 처음부터 보인다(영상 상태를 보지 않는다)", () => {
    const src = read("src/components/Landing.tsx");
    assert.ok(src.includes("onPickConcern"));
    assert.ok(!/ended|onEnded/.test(src));
  });

  it("메일 첨부 HTML·메일 본문에는 영상이 없다(메일 헤더는 정지 이미지 1장)", () => {
    assert.ok(!read("src/lib/mail/template.ts").includes("<video"));
    assert.ok(!read("src/components/report/ReportDocument.tsx").includes("<video"));
    assert.ok(!read("src/components/report/ReportDocument.tsx").includes("HyeanVideo"));
    const html = buildMailSummaryHtml({ name: "가나", chart: { yearRoles: { main: 2027, review: 2026 }, asOf: "2026-12-08T12:00:00+09:00", gaewoon: { colors: ["a"], directions: ["b"], season: "c" } } as never, core: { months: [], oneLine: "x" } as never, headerSrc: "cid:hyean-header" });
    // 머리 그림은 메일 안에 넣은 그림(cid)을 쓴다(사이트 주소에서 불러오지 않는다)
    assert.ok(html.includes('src="cid:hyean-header"'));
    assert.ok(!html.includes("/mail/mail-header.jpg"));
    assert.ok(!html.includes("<video"));
    assert.ok(fs.existsSync("public/mail/mail-header.jpg"));
  });

  it("링크 미리보기 이미지는 /og.jpg(1200×630)이고 메타에 연결돼 있다", () => {
    const layout = read("src/app/layout.tsx");
    assert.ok(layout.includes('"/og.jpg"') && !layout.includes("/og.png"));
    assert.match(layout, /width: 1200, height: 630/);
    const b = fs.readFileSync("public/og.jpg");
    // JPEG SOF0/SOF2에서 크기를 읽는다
    let i = 2;
    let w = 0;
    let h = 0;
    while (i < b.length) {
      if (b[i] !== 0xff) break;
      const m = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (m === 0xc0 || m === 0xc2) {
        h = b.readUInt16BE(i + 5);
        w = b.readUInt16BE(i + 7);
        break;
      }
      i += 2 + len;
    }
    assert.deepEqual([w, h], [1200, 630]);
  });

  it("편지 카드는 data-folded가 없으면 펼쳐진 채다(메일·인쇄), 화면 쪽만 접는다", () => {
    const css = read("src/components/report/report-doc-css.ts");
    assert.ok(css.includes('.rd-fold[data-folded="true"]'));
    assert.ok(!read("src/components/report/ReportDocument.tsx").includes("data-folded"));
  });
});

describe("D13·D14 held 주문 고객 화면", () => {
  it("held·발송 전에는 API가 본문을 비우고(withheld), 화면은 확인 중 안내만 보인다", async () => {
    const fsm = await import("node:fs");
    const route = fsm.readFileSync("src/app/api/report/[orderId]/route.ts", "utf8");
    assert.match(route, /const withheld = refunded \|\| order\.status === "held" \|\| \(!isDev && order\.status !== "sent"\)/);
    assert.match(route, /sections: withheld \? \{\} : sections/);
    const view = fsm.readFileSync("src/components/ReportView.tsx", "utf8");
    assert.match(view, /꼼꼼히 확인하는 중이야\. 늦어도 24시간 안에 메일로 보내 줄게\./);
    assert.match(view, /!data\?\.withheld/);
  });
});
