/**
 * A4 리포트 HTML → PDF. Vercel(Linux)에서는 @sparticuz/chromium + puppeteer-core, 로컬에서는 설치된 Edge/Chrome을 쓴다.
 * 실패하면 null을 돌려준다 — 호출하는 쪽(메일 조립)이 HTML 첨부로 되돌아간다. 로그에는 단계와 소요 시간만 남긴다.
 */
import fs from "node:fs";

const LOCAL_BROWSERS = [
  // Chrome 먼저: Edge는 puppeteer로 띄우면 연결이 끊기는 경우가 있었다
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];

/** PDF 첨부를 시도할지. MAIL_PDF=0이면 끈다. 단위 테스트(node:test)에서는 브라우저를 띄우지 않는다 */
export function pdfAttachmentEnabled(): boolean {
  if (process.env.MAIL_PDF === "0") return false;
  if (process.env.NODE_TEST_CONTEXT) return false;
  return true;
}

async function launchOptions(): Promise<{ executablePath: string; args: string[] }> {
  const local = process.env.CHROME_PATH || (process.env.VERCEL ? "" : LOCAL_BROWSERS.find((p) => fs.existsSync(p)));
  if (local) return { executablePath: local, args: ["--no-sandbox", "--disable-gpu"] };
  const chromium = (await import("@sparticuz/chromium")).default;
  return { executablePath: await chromium.executablePath(), args: chromium.args };
}

type BrowserPage = {
  setContent: (html: string, o: { waitUntil: "load"; timeout: number }) => Promise<unknown>;
  evaluate: <A extends unknown[], R>(fn: (...args: A) => R | Promise<R>, ...args: A) => Promise<R>;
};

/** 브라우저 하나를 띄워 페이지 하나로 일을 하고 닫는다. 실패하면 null(로그에는 단계만) */
export async function withBrowserPage<T>(step: string, fn: (page: BrowserPage) => Promise<T>): Promise<T | null> {
  let browser: { close: () => Promise<void> } | null = null;
  try {
    const puppeteer = (await import("puppeteer-core")).default;
    const opts = await launchOptions();
    const b = await puppeteer.launch({ ...opts, headless: true });
    browser = b;
    const page = await b.newPage();
    return await fn(page as unknown as BrowserPage);
  } catch (err) {
    console.error(`${step} failed`, err instanceof Error ? err.message.split("\n")[0] : "unknown");
    return null;
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

type PdfResult = { pdf: Buffer; ms: number };

export async function renderPdfFromHtml(html: string): Promise<PdfResult | null> {
  const t0 = Date.now();
  let browser: { close: () => Promise<void> } | null = null;
  try {
    const puppeteer = (await import("puppeteer-core")).default;
    const opts = await launchOptions();
    const b = await puppeteer.launch({ ...opts, headless: true });
    browser = b;
    const page = await b.newPage();
    await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
    // 웹폰트(Noto)가 있으면 글꼴이 다 바뀐 뒤에 찍는다
    await page.evaluate(() => document.fonts?.ready).catch(() => undefined);
    const bytes = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    return { pdf: Buffer.from(bytes), ms: Date.now() - t0 };
  } catch (err) {
    console.error("pdf render failed", err instanceof Error ? err.message.split("\n")[0] : "unknown");
    return null;
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
