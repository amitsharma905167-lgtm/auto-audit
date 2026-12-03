import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium, Browser, Page } from 'playwright-core';
import { renderReportHtml } from './template';
import { AgencySettingsData, ReportSlots } from './types';

export const CHROMIUM_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',
  ...(process.platform === 'linux' ? ['--no-zygote'] : []),
  '--no-first-run',
  '--disable-extensions',
  '--disable-background-networking',
  '--disable-sync',
  '--mute-audio',
  '--js-flags=--max-old-space-size=96',
];

export interface SlotOverflowItem {
  slot: string;
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
  currentText: string;
}

async function detectOverflowOnLoadedPage(page: Page): Promise<SlotOverflowItem[]> {
  return page.evaluate(() => {
    const items: Array<{
      slot: string;
      scrollWidth: number;
      clientWidth: number;
      scrollHeight: number;
      clientHeight: number;
      currentText: string;
    }> = [];
    const nodes = document.querySelectorAll<HTMLElement>('[data-slot]');
    nodes.forEach((el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      const sw = el.scrollWidth;
      const sh = el.scrollHeight;
      if ((cw > 0 && sw > cw + 2) || (ch > 0 && sh > ch + 2)) {
        items.push({
          slot: el.getAttribute('data-slot') || 'unknown',
          scrollWidth: sw,
          clientWidth: cw,
          scrollHeight: sh,
          clientHeight: ch,
          currentText: (el.innerText || '').trim().slice(0, 120),
        });
      }
    });
    return items;
  });
}

const execFileAsync = promisify(execFile);

function findSystemChromium(): string | undefined {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  // Fallback to cached ms-playwright shell on Windows dev machines
  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const pwDir = path.join(localApp, 'ms-playwright');
  if (fs.existsSync(pwDir)) {
    const entries = fs.readdirSync(pwDir).filter((d) => d.startsWith('chromium')).sort().reverse();
    for (const dir of entries) {
      const p1 = path.join(pwDir, dir, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
      const p2 = path.join(pwDir, dir, 'chrome-win64', 'chrome.exe');
      if (fs.existsSync(p1)) return p1;
      if (fs.existsSync(p2)) return p2;
    }
  }
  return undefined;
}

export async function launchPlaywrightBrowser(): Promise<Browser> {
  const execPath = findSystemChromium();
  if (execPath) {
    return chromium.launch({ headless: true, executablePath: execPath, args: CHROMIUM_ARGS });
  }
  return chromium.launch({ headless: true, channel: 'chrome', args: CHROMIUM_ARGS });
}

async function flattenPdfWithPyMuPdf(pdfBuffer: Buffer): Promise<Buffer | null> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-pdf-'));
  const inPath = path.join(tmpDir, 'in.pdf');
  const outPath = path.join(tmpDir, 'out.pdf');
  try {
    fs.writeFileSync(inPath, pdfBuffer);
    const pyScript = `
import pymupdf
src = pymupdf.open(r"${inPath}")
dst = pymupdf.open()
for page in src:
    pix = page.get_pixmap(dpi=165, alpha=False)
    img_bytes = pix.tobytes("jpeg", jpg_quality=92)
    new_page = dst.new_page(width=page.rect.width, height=page.rect.height)
    new_page.insert_image(new_page.rect, stream=img_bytes)
dst.save(r"${outPath}", deflate=True)
`;
    await execFileAsync('python', ['-c', pyScript], { timeout: 25000 });
    if (fs.existsSync(outPath)) return fs.readFileSync(outPath);
    return null;
  } catch {
    return null;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup
    }
  }
}

let browserQueue: Promise<void> = Promise.resolve();

function withBrowserLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = browserQueue.then(fn, fn);
  browserQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export async function generateReportPdfBuffer(
  slots: ReportSlots,
  agency: AgencySettingsData,
  options?: {
    flattenJpeg?: boolean;
    onOverflowRetry?: (overflows: SlotOverflowItem[]) => Promise<ReportSlots | null>;
    onSlotsFinalized?: (finalSlots: ReportSlots, remainingOverflows: SlotOverflowItem[]) => void;
  }
): Promise<Buffer> {
  return withBrowserLock(async () => {
    const fontsDir = path.join(process.cwd(), 'public', 'fonts');
    const hasLocalFonts = fs.existsSync(path.join(fontsDir, 'LiberationSans-Regular.ttf'));
    const fontBaseFileUrl = hasLocalFonts ? pathToFileURL(fontsDir).toString() : undefined;
    const renderOpts = {
      inlineLocalAssets: true,
      skipFontInlining: !hasLocalFonts && process.platform === 'linux',
      fontBaseFileUrl,
    };

    const tmpHtmlPath = path.join(os.tmpdir(), `vgds-audit-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
    let activeSlots = slots;
    let html = renderReportHtml(activeSlots, agency, renderOpts);
    const browser = await launchPlaywrightBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 924, height: 1308 },
        deviceScaleFactor: 2,
      });
      await page.emulateMedia({ media: 'print' });

      const loadHtml = async (content: string) => {
        if (fontBaseFileUrl) {
          fs.writeFileSync(tmpHtmlPath, content, 'utf8');
          await page.goto(pathToFileURL(tmpHtmlPath).toString(), { waitUntil: 'load' });
        } else {
          await page.setContent(content, { waitUntil: 'load' });
        }
        await page.evaluate(() => document.fonts.ready);
      };

      await loadHtml(html);

      let overflows = await detectOverflowOnLoadedPage(page);
      if (overflows.length > 0 && options?.onOverflowRetry) {
        for (let attempt = 0; attempt < 3 && overflows.length > 0; attempt++) {
          const nextSlots = await options.onOverflowRetry(overflows);
          if (!nextSlots) break;
          activeSlots = nextSlots;
          html = renderReportHtml(activeSlots, agency, renderOpts);
          await loadHtml(html);
          overflows = await detectOverflowOnLoadedPage(page);
        }
      }
      html = '';
      options?.onSlotsFinalized?.(activeSlots, overflows);

      if (options?.flattenJpeg === true) {
        const rawPdf = Buffer.from(
          await page.pdf({
            width: '9.6267in',
            height: '13.6233in',
            printBackground: true,
            margin: { top: '0in', right: '0in', bottom: '0in', left: '0in' },
            preferCSSPageSize: true,
          })
        );
        const flattened = await flattenPdfWithPyMuPdf(rawPdf);
        if (flattened) return flattened;

        const pageCount = await page.locator('.page').count();
        const jpegs: string[] = [];
        for (let i = 0; i < pageCount; i++) {
          const buf = await page.locator('.page').nth(i).screenshot({ type: 'jpeg', quality: 90 });
          jpegs.push(`data:image/jpeg;base64,${buf.toString('base64')}`);
        }
        if (jpegs.length > 0) {
          const flatHtml = `<!DOCTYPE html><html><head><style>@page{size:9.6267in 13.6233in;margin:0;}html,body{margin:0;padding:0;}img{display:block;width:9.6267in;height:13.6233in;page-break-after:always;}img:last-child{page-break-after:auto;}</style></head><body>${jpegs
            .map((src) => `<img src="${src}" />`)
            .join('')}</body></html>`;
          await page.setContent(flatHtml, { waitUntil: 'load' });
          return Buffer.from(
            await page.pdf({
              width: '9.6267in',
              height: '13.6233in',
              printBackground: true,
              margin: { top: '0in', right: '0in', bottom: '0in', left: '0in' },
              preferCSSPageSize: true,
            })
          );
        }
      }

      return Buffer.from(
        await page.pdf({
          width: '9.6267in',
          height: '13.6233in',
          printBackground: true,
          margin: { top: '0in', right: '0in', bottom: '0in', left: '0in' },
          preferCSSPageSize: true,
        })
      );
    } finally {
      try {
        if (fs.existsSync(tmpHtmlPath)) fs.unlinkSync(tmpHtmlPath);
      } catch {
        // ignore temp html cleanup
      }
      await browser.close();
    }
  });
}
