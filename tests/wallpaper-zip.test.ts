import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { buildZip, crc32 } from "../src/lib/calendar/zip.ts";

describe("배경화면 12장 ZIP(한 파일로 받기)", () => {
  it("CRC-32 표준 값", () => {
    assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  });

  it("압축 없이 묶고, 한글 이름은 UTF-8 플래그, 끝 레코드에 항목 수", () => {
    const a = new Uint8Array([1, 2, 3, 4, 5]);
    const b = new Uint8Array(1000).fill(7);
    const zip = buildZip([{ name: "혜안아씨_2027_01월_배경화면.jpg", data: a }, { name: "b.jpg", data: b }]);
    const v = new DataView(zip.buffer);
    assert.equal(v.getUint32(0, true), 0x04034b50);
    assert.equal(v.getUint16(6, true), 0x0800);
    assert.equal(v.getUint16(8, true), 0, "압축 없음");
    assert.equal(v.getUint32(14, true), crc32(a));
    const end = zip.length - 22;
    assert.equal(v.getUint32(end, true), 0x06054b50);
    assert.equal(v.getUint16(end + 10, true), 2);
    const cdOffset = v.getUint32(end + 16, true);
    assert.equal(v.getUint32(cdOffset, true), 0x02014b50);
    const nameLen = v.getUint16(26, true);
    assert.equal(new TextDecoder().decode(zip.subarray(30, 30 + nameLen)), "혜안아씨_2027_01월_배경화면.jpg");
    assert.deepEqual([...zip.subarray(30 + nameLen, 30 + nameLen + 5)], [...a]);
  });

  it("화면: 공유 창이 안 되면 한 장씩 12번이 아니라 ZIP 한 번", () => {
    const src = fs.readFileSync(new URL("../src/components/report/WallpaperCalendar.tsx", import.meta.url), "utf8");
    const saveAll = src.slice(src.indexOf("const saveAll"), src.indexOf("const ready"));
    assert.match(saveAll, /navigator\.share\(\{ files \}\)/);
    assert.match(saveAll, /buildZip\(entries\)/);
    assert.ok(!/for \(let i = 0; i < urls\.length/.test(saveAll), "한 장씩 차례로 내려받지 않는다");
  });
});
