import fs from 'node:fs';
import path from 'node:path';
import { AgencySettingsData, enforceReportSlotLimits, ReportSlots } from './types';

function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const assetCache = new Map<string, string>();

function toDataUri(relPublicPath: string): string {
  if (!relPublicPath) return '';
  if (relPublicPath.startsWith('data:') || relPublicPath.startsWith('http://') || relPublicPath.startsWith('https://')) {
    return relPublicPath;
  }
  const cleanRel = relPublicPath.replace(/^\/+/, '');
  if (assetCache.has(cleanRel)) return assetCache.get(cleanRel)!;
  const fullPath = path.join(process.cwd(), 'public', cleanRel);
  if (!fs.existsSync(fullPath)) return relPublicPath;
  const ext = path.extname(fullPath).toLowerCase();
  const mime =
    ext === '.png'
      ? 'image/png'
      : ext === '.jpg' || ext === '.jpeg'
      ? 'image/jpeg'
      : ext === '.svg'
      ? 'image/svg+xml'
      : ext === '.ttf'
      ? 'font/ttf'
      : ext === '.woff2'
      ? 'font/woff2'
      : 'application/octet-stream';
  const b64 = fs.readFileSync(fullPath).toString('base64');
  const uri = `data:${mime};base64,${b64}`;
  if (b64.length < 250000) assetCache.set(cleanRel, uri);
  return uri;
}

function buildFontFaces(inlineLocalAssets: boolean, skipFontInlining = false, fontBaseFileUrl?: string): string {
  if (skipFontInlining) return '';
  const fontUrl = (file: string) =>
    fontBaseFileUrl
      ? `${fontBaseFileUrl.replace(/\/+$/, '')}/${file}`
      : inlineLocalAssets
        ? toDataUri(`fonts/${file}`)
        : `/fonts/${file}`;
  return `
    @font-face {
      font-family: 'Liberation Sans';
      src: url('${fontUrl('LiberationSans-Regular.ttf')}') format('truetype');
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: 'Liberation Sans';
      src: url('${fontUrl('LiberationSans-Bold.ttf')}') format('truetype');
      font-weight: 700;
      font-style: normal;
    }
    @font-face {
      font-family: 'Liberation Sans';
      src: url('${fontUrl('LiberationSans-Italic.ttf')}') format('truetype');
      font-weight: 400;
      font-style: italic;
    }
    @font-face {
      font-family: 'Liberation Serif';
      src: url('${fontUrl('LiberationSerif-Regular.ttf')}') format('truetype');
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: 'Liberation Serif';
      src: url('${fontUrl('LiberationSerif-Italic.ttf')}') format('truetype');
      font-weight: 400;
      font-style: italic;
    }
    @font-face {
      font-family: 'Liberation Serif';
      src: url('${fontUrl('LiberationSerif-Bold.ttf')}') format('truetype');
      font-weight: 700;
      font-style: normal;
    }
    @font-face {
      font-family: 'Liberation Serif';
      src: url('${fontUrl('LiberationSerif-BoldItalic.ttf')}') format('truetype');
      font-weight: 700;
      font-style: italic;
    }
  `;
}

function resolveImg(src: string, inlineLocalAssets: boolean): string {
  if (!src) return '';
  if (inlineLocalAssets && src.startsWith('/')) {
    return toDataUri(src);
  }
  return src;
}

function spacedCaps(text: string): string {
  // Subtle letter spacing matching the reference PDF badges
  return escapeHtml(text);
}

function renderImpactDots(impact: number): string {
  const filled = Math.min(10, Math.max(1, Math.round(impact)));
  let html = '';
  for (let i = 0; i < 10; i++) {
    html += `<span class="dot ${i < filled ? 'dot-on' : 'dot-off'}"></span>`;
  }
  return html;
}

export function renderReportHtml(
  rawSlots: ReportSlots,
  agency: AgencySettingsData,
  options?: { inlineLocalAssets?: boolean; skipFontInlining?: boolean; fontBaseFileUrl?: string }
): string {
  const inline = options?.inlineLocalAssets ?? true;
  const skipFonts = options?.skipFontInlining ?? false;
  const fontBase = options?.fontBaseFileUrl;
  const s = enforceReportSlotLimits(rawSlots);

  const logoSrc = resolveImg(agency.agency_logo_url || '/report-assets/agency-logo.png', inline);
  const footerLeft = escapeHtml(`${agency.agency_name} · ${agency.agency_website}`.slice(0, 62));

  const headerVariantA = (pageNum: string) => `
    <div class="header-a">
      <img class="logo-a" src="${escapeHtml(logoSrc)}" alt="" />
      <div class="agency-text-a">
        <div class="agency-name-a">${escapeHtml(agency.agency_name.slice(0, 36))}</div>
        <div class="agency-tag-a">${escapeHtml(agency.agency_tagline.slice(0, 44))}</div>
      </div>
    </div>
    <div class="footer-a">
      <div class="footer-left-a">${footerLeft}</div>
      <div class="footer-right-a">${pageNum} / 05</div>
    </div>
  `;

  const headerVariantB = (pageNum: string) => `
    <div class="header-b">
      <img class="logo-b" src="${escapeHtml(logoSrc)}" alt="" />
      <div class="agency-text-b">
        <div class="agency-name-b">${escapeHtml(agency.agency_name.slice(0, 36))}</div>
        <div class="agency-tag-b">${escapeHtml(agency.agency_tagline.slice(0, 44))}</div>
      </div>
    </div>
    <div class="footer-b">
      <div class="footer-left-b">${footerLeft}</div>
      <div class="footer-right-b">${pageNum} / 05</div>
    </div>
  `;

  const scoreBg = s.score_is_good ? '#00a651' : '#e74a4e';
  const scoreRing = s.score_is_good ? '#bcecd1' : '#f5c8ca';

  const searchIconSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6b7a90" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`;
  const greenSearchSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#00a651" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`;
  const layersSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#00a651" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/></svg>`;
  const phoneSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#00a651" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
  const phoneSolidSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="#e74a4e" stroke="#e74a4e" stroke-width="1.5"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
  const targetSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#00a651" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="#00a651"/></svg>`;
  const pinSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#00a651" stroke-width="2"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
  const checkCircleSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#00a651" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/></svg>`;
  const checkSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#00a651" stroke-width="2.4"><path d="M20 6 9 17l-5-5"/></svg>`;

  const desktopScreenshotHtml = s.client_desktop_screenshot
    ? `<img src="${escapeHtml(s.client_desktop_screenshot)}" alt="Live desktop preview" class="p4-desktop-img" />`
    : `<div class="p4-hero-placeholder"></div>`;

  const mobileScreenshotHtml = s.client_mobile_screenshot
    ? `<img src="${escapeHtml(s.client_mobile_screenshot)}" alt="Mobile preview" class="p4-mobile-img" />`
    : `<div class="p4-mobile-placeholder"></div>`;

  const teamCardsHtml = agency.team
    .map((member, idx) => {
      const leftPos = idx === 0 ? 42.4 : idx === 1 ? 249.4 : 456.4;
      const memberPhoto = resolveImg(member.photoUrl, inline);
      const supportHtml = member.support
        .map(
          (sup) => `
          <div class="p5-sup-item">
            <div class="p5-sup-ring">
              <img src="${escapeHtml(resolveImg(sup.photoUrl, inline))}" alt="" class="p5-sup-img" />
            </div>
            <div class="p5-sup-label">${escapeHtml(sup.title)}</div>
          </div>
        `
        )
        .join('');
      return `
        <div class="p5-team-card" style="left:${leftPos}pt;">
          <div class="p5-photo-wrap">
            <img src="${escapeHtml(memberPhoto)}" alt="" class="p5-lead-photo" />
            <div class="p5-green-bar"></div>
          </div>
          <div class="p5-card-body">
            <div class="p5-role">${escapeHtml(member.role)}</div>
            <div class="p5-name">${escapeHtml(member.name)}</div>
            <div class="p5-bio">${escapeHtml(member.bio.slice(0, 86))}</div>
          </div>
          <div class="p5-support-box">
            <div class="p5-sup-title">S U P P O R T E D &nbsp; B Y</div>
            <div class="p5-sup-row">${supportHtml}</div>
          </div>
        </div>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="light only" />
<title>${escapeHtml(s.client_name)} — Website Audit Report</title>
<style>
  ${buildFontFaces(inline, skipFonts, fontBase)}
  :root {
    color-scheme: light only;
  }
  @page {
    size: 693.12pt 980.88pt;
    margin: 0;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #fefefe;
    font-family: 'Liberation Sans', Arial, sans-serif;
  }
  .page {
    position: relative;
    width: 693.12pt;
    height: 980.88pt;
    overflow: hidden;
    background: #fefefe;
    page-break-after: always;
  }
  @media print {
    .p1-phone, .p1-float, .p1-phone-cta, .p3-after-card, .p4-pin, .p5-cta {
      box-shadow: none !important;
    }
    .p1-float {
      border-color: #d6dfeb !important;
    }
    .p1-phone {
      border-color: #072a5c !important;
    }
  }
  .page:last-child {
    page-break-after: auto;
  }

  /* Shared Header & Footer Variant A (Pages 1, 2, 4) */
  .header-a .logo-a {
    position: absolute;
    left: 42pt;
    top: 34.5pt;
    width: 32.2pt;
    height: 43.5pt;
    object-fit: contain;
  }
  .header-a .agency-name-a {
    position: absolute;
    left: 86.5pt;
    top: 40pt;
    font-family: 'Liberation Sans', sans-serif;
    font-weight: 700;
    font-size: 14.25pt;
    color: #072a5c;
    line-height: 1.15;
  }
  .header-a .agency-tag-a {
    position: absolute;
    left: 86.5pt;
    top: 58pt;
    font-family: 'Liberation Sans', sans-serif;
    font-weight: 400;
    font-size: 10.5pt;
    color: #6b7a90;
    line-height: 1.15;
  }
  .footer-a {
    position: absolute;
    left: 42pt;
    right: 42pt;
    top: 936pt;
    border-top: 0.75pt solid #dee6ef;
    padding-top: 10.5pt;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .footer-left-a {
    font-size: 10.12pt;
    color: #6b7a90;
  }
  .footer-right-a {
    font-size: 9.5pt;
    font-weight: 700;
    color: #00a651;
    letter-spacing: 0.8pt;
  }

  /* Shared Header & Footer Variant B (Pages 3, 5) */
  .header-b .logo-b {
    position: absolute;
    left: 42pt;
    top: 32.2pt;
    width: 36pt;
    height: 45.8pt;
    object-fit: contain;
  }
  .header-b .agency-name-b {
    position: absolute;
    left: 87.7pt;
    top: 39.5pt;
    font-family: 'Liberation Sans', sans-serif;
    font-weight: 700;
    font-size: 13pt;
    color: #072a5c;
    line-height: 1.15;
  }
  .header-b .agency-tag-b {
    position: absolute;
    left: 87.7pt;
    top: 57.5pt;
    font-family: 'Liberation Sans', sans-serif;
    font-weight: 400;
    font-size: 9pt;
    color: #6b7690;
    line-height: 1.15;
  }
  .footer-b {
    position: absolute;
    left: 42pt;
    right: 42pt;
    top: 940.5pt;
    border-top: 0.75pt solid #e3e7f0;
    padding-top: 9pt;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .footer-left-b {
    font-size: 8.6pt;
    color: #6b7690;
  }
  .footer-right-b {
    font-size: 8.6pt;
    font-weight: 700;
    color: #00a651;
    letter-spacing: 0.5pt;
  }

  /* ==================== PAGE 1 ==================== */
  .p1-pill {
    position: absolute;
    left: 42pt;
    top: 100.5pt;
    height: 21pt;
    padding: 0 11pt;
    background: #07295c;
    border-radius: 10.5pt;
    color: #ffffff;
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 2.1pt;
    white-space: nowrap;
    display: flex;
    align-items: center;
    gap: 6pt;
  }
  .p1-eyebrow {
    position: absolute;
    left: 190pt;
    top: 105.5pt;
    font-size: 8.1pt;
    font-weight: 700;
    color: #00a651;
    letter-spacing: 2pt;
    white-space: nowrap;
  }
  .p1-h1 {
    position: absolute;
    left: 42pt;
    top: 146pt;
    font-family: 'Liberation Serif', serif;
    font-weight: 700;
    font-size: 48pt;
    line-height: 52.5pt;
    color: #072a5c;
  }
  .p1-h1 .italic-green {
    font-style: italic;
    font-weight: 400;
    color: #00a651;
  }
  .p1-sub {
    position: absolute;
    left: 42pt;
    top: 270pt;
    font-family: 'Liberation Serif', serif;
    font-style: italic;
    font-weight: 400;
    font-size: 27pt;
    color: #e84a4f;
  }
  .p1-lead {
    position: absolute;
    left: 42pt;
    top: 317pt;
    width: 560pt;
    font-size: 14.25pt;
    color: #6b7a90;
    line-height: 1.3;
  }
  .p1-lead strong {
    color: #072a5c;
    font-weight: 700;
  }

  .p1-score-outer {
    position: absolute;
    left: 524.2pt;
    top: 345.8pt;
    width: 102pt;
    height: 102pt;
    border-radius: 50%;
    border: 1.5pt solid ${scoreRing};
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
  }
  .p1-score-inner {
    width: 96pt;
    height: 96pt;
    border-radius: 50%;
    background: ${scoreBg};
    border: 4.5pt solid #ffffff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    color: #ffffff;
  }
  .p1-score-num {
    font-size: 40pt;
    font-weight: 700;
    line-height: 1;
    margin-top: 2pt;
  }
  .p1-score-lbl {
    font-size: 6.5pt;
    letter-spacing: 1.8pt;
    margin-top: 3pt;
  }

  .p1-phone {
    position: absolute;
    left: 216.4pt;
    top: 363.4pt;
    width: 260.3pt;
    height: 541.5pt;
    background: #ffffff;
    border: 9.75pt solid #07295c;
    border-radius: 30pt;
    box-shadow: 0 14pt 34pt rgba(7, 41, 92, 0.14);
    overflow: hidden;
  }
  .p1-notch {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    top: -1pt;
    width: 88.5pt;
    height: 18.5pt;
    background: #07295c;
    border-radius: 0 0 11pt 11pt;
  }
  .p1-time {
    position: absolute;
    left: 10pt;
    top: 18pt;
    font-size: 8.25pt;
    font-weight: 700;
    color: #072a5c;
  }
  .p1-searchbar {
    position: absolute;
    left: 9pt;
    right: 9pt;
    top: 37.5pt;
    height: 27.8pt;
    border: 0.75pt solid #e1e7f1;
    border-radius: 14pt;
    background: #ffffff;
    display: flex;
    align-items: center;
    padding: 0 10pt;
    gap: 6pt;
    font-size: 10.2pt;
    color: #072a5c;
  }
  .p1-tabs {
    position: absolute;
    left: 9pt;
    right: 9pt;
    top: 76pt;
    font-size: 9pt;
    color: #6b7a90;
    border-bottom: 0.75pt solid #e1e7f1;
    padding-bottom: 5pt;
    display: flex;
    gap: 12pt;
  }
  .p1-tabs .active {
    color: #00a651;
    font-weight: 700;
  }
  .p1-serp-list {
    position: absolute;
    left: 9pt;
    right: 9pt;
    top: 97pt;
  }
  .p1-serp-row {
    display: flex;
    align-items: flex-start;
    gap: 8pt;
    padding: 7.5pt 0;
    border-bottom: 0.75pt solid #e7edf5;
  }
  .p1-serp-row:last-child {
    border-bottom: none;
  }
  .p1-rank-dot {
    width: 16.5pt;
    height: 16.5pt;
    border-radius: 50%;
    background: #00a651;
    color: #ffffff;
    font-size: 8.5pt;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    margin-top: 4pt;
  }
  .p1-serp-row > div:last-child {
    min-width: 0;
    flex: 1;
    overflow: hidden;
  }
  .p1-comp-domain {
    font-size: 7.5pt;
    color: #6b7a90;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .p1-comp-title {
    font-size: 10.6pt;
    font-weight: 700;
    color: #1c4fb8;
    line-height: 1.2;
    margin: 1pt 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .p1-comp-meta {
    font-size: 7.5pt;
    color: #6b7a90;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .p1-page2-div {
    position: absolute;
    left: 9pt;
    right: 9pt;
    top: 263pt;
    text-align: center;
    font-size: 7.5pt;
    color: #9aa7b8;
    letter-spacing: 1.5pt;
  }
  .p1-client-box {
    position: absolute;
    left: 9pt;
    right: 9pt;
    top: 282pt;
    height: 52.5pt;
    background: #fff1f1;
    border: 0.9pt dashed #e74a4e;
    border-radius: 7pt;
    padding: 7pt 10pt;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .p1-client-dom {
    font-size: 8.25pt;
    color: #6b7a90;
  }
  .p1-client-name {
    font-size: 12pt;
    font-weight: 700;
    color: #072a5c;
    line-height: 1.15;
  }
  .p1-client-stat {
    font-size: 9pt;
    color: #e84a4f;
    margin-top: 1pt;
  }
  .p1-phone-cta {
    position: absolute;
    left: 17.5pt;
    right: 17.5pt;
    bottom: 18pt;
    height: 41.2pt;
    background: #00a650;
    border-radius: 21pt;
    color: #ffffff;
    font-size: 12.2pt;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7pt;
  }

  .p1-float {
    position: absolute;
    background: #ffffff;
    border: 0.75pt solid #e1e7f1;
    border-radius: 10pt;
    box-shadow: 0 6pt 18pt rgba(7, 42, 92, 0.08);
    padding: 12pt 14pt;
  }
  .p1-float-1 {
    left: 26.3pt;
    top: 427.6pt;
    width: 185.9pt;
    height: 81.6pt;
    transform: rotate(-2.2deg);
  }
  .p1-float-2 {
    left: 29.6pt;
    top: 575.2pt;
    width: 185.2pt;
    height: 78.9pt;
    transform: rotate(1.6deg);
  }
  .p1-float-3 {
    left: 487.1pt;
    top: 489.8pt;
    width: 177.8pt;
    height: 80.9pt;
    transform: rotate(-1.8deg);
  }
  .p1-float-title {
    font-size: 11.8pt;
    font-weight: 700;
    color: #072a5c;
    margin-bottom: 4pt;
  }
  .p1-float-body {
    font-size: 10pt;
    color: #6b7a90;
    line-height: 1.32;
  }
  .p1-leaks-badge {
    position: absolute;
    left: 489pt;
    top: 642.4pt;
    width: 117.7pt;
    height: 26.1pt;
    background: #00a650;
    border-radius: 13pt;
    color: #ffffff;
    font-size: 7.8pt;
    font-weight: 700;
    letter-spacing: 1.4pt;
    display: flex;
    align-items: center;
    justify-content: center;
    transform: rotate(3.5deg);
    box-shadow: 0 5pt 14pt rgba(0, 166, 80, 0.25);
  }
  .p1-audit-badge {
    position: absolute;
    left: 42.1pt;
    top: 807.7pt;
    width: 167.1pt;
    height: 28.7pt;
    background: #07295c;
    border-radius: 14pt;
    color: #ffffff;
    font-size: 7.8pt;
    font-weight: 700;
    letter-spacing: 1.4pt;
    display: flex;
    align-items: center;
    justify-content: center;
    transform: rotate(-2.5deg);
  }

  /* ==================== PAGE 2 ==================== */
  .p2-pill {
    position: absolute;
    left: 42pt;
    top: 100.5pt;
    height: 21pt;
    padding: 0 12pt;
    background: #00a650;
    border-radius: 10.5pt;
    color: #ffffff;
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 1.6pt;
    display: flex;
    align-items: center;
    gap: 5pt;
  }
  .p2-h1 {
    position: absolute;
    left: 42pt;
    top: 146pt;
    font-family: 'Liberation Serif', serif;
    font-weight: 700;
    font-size: 45pt;
    line-height: 49.5pt;
    color: #072a5c;
  }
  .p2-h1 .italic-green {
    font-style: italic;
    font-weight: 400;
    color: #00a651;
  }
  .p2-sec-label {
    position: absolute;
    left: 42pt;
    top: 270.8pt;
    font-size: 8.25pt;
    font-weight: 700;
    color: #00a651;
    letter-spacing: 1.7pt;
  }
  .p2-step-card {
    position: absolute;
    top: 291.4pt;
    width: 194.2pt;
    height: 102.8pt;
    background: #ffffff;
    border: 0.75pt solid #e1e7f1;
    border-radius: 10pt;
    padding: 14pt 15pt;
  }
  .p2-step-icon {
    width: 34.5pt;
    height: 34.5pt;
    border-radius: 8pt;
    background: #e3f5e9;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .p2-step-num {
    position: absolute;
    right: 15pt;
    top: 10pt;
    font-size: 21pt;
    font-weight: 700;
    color: #dbe3ee;
  }
  .p2-step-title {
    margin-top: 9pt;
    font-size: 12.75pt;
    font-weight: 700;
    color: #072a5c;
  }
  .p2-step-sub {
    margin-top: 2pt;
    font-size: 9.5pt;
    color: #6b7a90;
  }

  .p2-serp-card {
    position: absolute;
    left: 42.4pt;
    top: 412.9pt;
    width: 608.2pt;
    height: 261.8pt;
    background: #f5f9fb;
    border: 0.75pt solid #e1e7f1;
    border-radius: 12pt;
    padding: 17pt 20pt;
  }
  .p2-illus-pill {
    position: absolute;
    right: 40pt;
    top: 395.2pt;
    height: 21pt;
    padding: 0 12pt;
    background: #07295c;
    border-radius: 10.5pt;
    color: #ffffff;
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 2pt;
    white-space: nowrap;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 2;
  }
  .p2-search-bar {
    width: 100%;
    height: 36.8pt;
    background: #edf6f1;
    border: 0.75pt solid #e1e7f1;
    border-radius: 18pt;
    display: flex;
    align-items: center;
    padding: 0 16pt;
    gap: 10pt;
    font-size: 12pt;
    color: #072a5c;
  }
  .p2-serp-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8pt 4pt;
    border-bottom: 0.75pt solid #edf1f6;
  }
  .p2-serp-dom {
    font-size: 8.25pt;
    color: #6b7a90;
  }
  .p2-serp-title {
    font-size: 13.5pt;
    font-weight: 700;
    color: #1c4fb8;
  }
  .p2-serp-rank {
    font-size: 18pt;
    font-weight: 700;
    color: #00a651;
  }
  .p2-client-row {
    margin-top: 6pt;
    height: 48pt;
    background: #fff1f1;
    border: 0.9pt dashed #e74a4e;
    border-radius: 8pt;
    padding: 0 14pt;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .p2-client-row-dom {
    font-size: 12.75pt;
    font-weight: 700;
    color: #072a5c;
  }
  .p2-client-row-note {
    font-size: 9pt;
    color: #e84a4f;
    margin-top: 1pt;
  }
  .p2-you-badge {
    width: 63pt;
    height: 22.5pt;
    background: #e74a4e;
    border-radius: 11.25pt;
    color: #ffffff;
    font-size: 8.5pt;
    font-weight: 700;
    letter-spacing: 1.6pt;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .p2-kpi-card {
    position: absolute;
    top: 705.4pt;
    width: 142.5pt;
    height: 120.8pt;
    background: #ffffff;
    border: 0.75pt solid #e1e7f1;
    border-radius: 10pt;
    padding: 15pt 12pt;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .p2-kpi-val {
    font-size: 42pt;
    font-weight: 700;
    line-height: 1.05;
  }
  .p2-kpi-lbl {
    margin-top: 6pt;
    font-size: 9.75pt;
    color: #6b7a90;
    line-height: 1.32;
  }

  .p2-quote {
    position: absolute;
    left: 42pt;
    right: 42pt;
    top: 862pt;
    text-align: center;
    font-size: 17.25pt;
    color: #6b7a90;
  }
  .p2-quote .italic-green {
    font-family: 'Liberation Serif', serif;
    font-style: italic;
    color: #00a651;
  }
  .p2-fix-pill {
    position: absolute;
    left: 509.3pt;
    top: 892.2pt;
    width: 146.1pt;
    height: 27.6pt;
    background: #00a650;
    border-radius: 14pt;
    color: #ffffff;
    font-size: 7.8pt;
    font-weight: 700;
    letter-spacing: 1.3pt;
    display: flex;
    align-items: center;
    justify-content: center;
    transform: rotate(-2deg);
  }

  /* ==================== PAGE 3 ==================== */
  .p3-pill {
    position: absolute;
    left: 42pt;
    top: 99.8pt;
    height: 18.8pt;
    padding: 0 11pt;
    background: #07295c;
    border-radius: 9.4pt;
    color: #ffffff;
    font-size: 7pt;
    font-weight: 700;
    letter-spacing: 1.5pt;
    display: flex;
    align-items: center;
    gap: 5pt;
  }
  .p3-h1 {
    position: absolute;
    left: 42pt;
    top: 140pt;
    font-family: 'Liberation Serif', serif;
    font-weight: 700;
    font-size: 40pt;
    line-height: 44pt;
    color: #072a5c;
  }
  .p3-h1 .italic-green {
    font-style: italic;
    font-weight: 400;
    color: #00a651;
  }
  .p3-sub {
    position: absolute;
    left: 42pt;
    top: 239pt;
    font-size: 10.99pt;
    color: #6b7690;
  }
  .p3-sub strong {
    color: #072a5c;
    font-weight: 700;
  }

  .p3-sig-card {
    position: absolute;
    top: 272.6pt;
    width: 195pt;
    height: 114pt;
    background: #ffffff;
    border: 0.75pt solid #e3e7f0;
    border-radius: 10pt;
    padding: 13pt 13pt 10pt 13pt;
  }
  .p3-sig-head {
    display: flex;
    align-items: center;
    gap: 7pt;
  }
  .p3-sig-x {
    width: 20.2pt;
    height: 20.2pt;
    border-radius: 50%;
    background: #fde7e7;
    color: #e5484d;
    font-size: 10pt;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .p3-sig-title {
    font-size: 10pt;
    font-weight: 700;
    color: #072a5c;
    line-height: 1.15;
  }
  .p3-sig-desc {
    margin-top: 7pt;
    font-size: 8.1pt;
    color: #6b7690;
    line-height: 1.38;
    height: 36pt;
    overflow: hidden;
  }
  .p3-sig-foot {
    margin-top: 8pt;
    padding-top: 7pt;
    border-top: 0.75pt solid #e3e7f0;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .p3-impact-lbl {
    font-size: 6.4pt;
    font-weight: 700;
    color: #6b7690;
    letter-spacing: 1pt;
  }
  .p3-dots {
    display: flex;
    gap: 3pt;
    align-items: center;
  }
  .dot {
    width: 6pt;
    height: 3.5pt;
    border-radius: 2pt;
  }
  .dot-on { background: #e5484d; }
  .dot-off { background: #e3e7f0; }
  .p3-impact-val {
    font-size: 8.4pt;
    font-weight: 700;
    color: #e5484d;
  }

  .p3-wgs-lbl {
    position: absolute;
    left: 42pt;
    top: 404.3pt;
    font-size: 7.39pt;
    font-weight: 700;
    color: #00a651;
    letter-spacing: 1.5pt;
  }
  .p3-today-card {
    position: absolute;
    left: 42.4pt;
    top: 420.4pt;
    width: 282pt;
    height: 160.5pt;
    background: #f4f6fa;
    border: 0.75pt solid #e3e7f0;
    border-radius: 10pt;
    padding: 15pt;
  }
  .p3-today-pill {
    display: inline-block;
    background: #e6e9f1;
    color: #6b7690;
    font-size: 6.8pt;
    font-weight: 700;
    letter-spacing: 1.2pt;
    padding: 3pt 8pt;
    border-radius: 7pt;
  }
  .p3-after-card {
    position: absolute;
    left: 368.6pt;
    top: 420.4pt;
    width: 282pt;
    height: 160.5pt;
    background: #ffffff;
    border: 0.75pt solid #00a650;
    border-radius: 10pt;
    padding: 15pt;
    box-shadow: 0 8pt 24pt rgba(0, 166, 80, 0.12);
  }
  .p3-after-pill {
    display: inline-block;
    background: #00a650;
    color: #ffffff;
    font-size: 6.8pt;
    font-weight: 700;
    letter-spacing: 1.2pt;
    padding: 3pt 9pt;
    border-radius: 7pt;
  }
  .p3-arrow-circle {
    position: absolute;
    left: 334.5pt;
    top: 488.5pt;
    width: 24pt;
    height: 24pt;
    border-radius: 50%;
    background: #07295c;
    color: #ffffff;
    font-size: 13pt;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 3;
  }
  .p3-serp-dom {
    margin-top: 8pt;
    font-size: 7.6pt;
    color: #4d5b78;
  }
  .p3-today-title {
    margin-top: 2pt;
    font-size: 12.2pt;
    color: #8a95ab;
  }
  .p3-today-desc {
    margin-top: 4pt;
    font-size: 7.99pt;
    color: #8a95ab;
    line-height: 1.35;
  }
  .p3-today-bad {
    margin-top: 8pt;
    font-size: 7.6pt;
    font-weight: 700;
    color: #e5484d;
  }
  .p3-after-title {
    margin-top: 2pt;
    font-size: 12pt;
    font-weight: 700;
    color: #1a3fb5;
    line-height: 1.22;
  }
  .p3-after-rating {
    margin-top: 4pt;
    font-size: 7.8pt;
    color: #333333;
  }
  .p3-after-rating .stars {
    color: #f5a623;
    margin-right: 3pt;
  }
  .p3-after-desc {
    margin-top: 3pt;
    font-size: 7.9pt;
    color: #4d5b78;
  }
  .p3-after-btn {
    display: inline-block;
    margin-top: 7pt;
    padding: 4.5pt 11pt;
    background: #00a650;
    color: #ffffff;
    font-size: 7.99pt;
    font-weight: 700;
    border-radius: 9.5pt;
  }
  .p3-after-good {
    margin-top: 7pt;
    font-size: 7.6pt;
    font-weight: 700;
    color: #00a651;
  }

  .p3-chart-card {
    position: absolute;
    left: 42.4pt;
    top: 598.1pt;
    width: 608.2pt;
    height: 165pt;
    background: #f4f6fa;
    border: 0.75pt solid #e3e7f0;
    border-radius: 10pt;
    padding: 13pt 16pt;
  }
  .p3-chart-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .p3-chart-left {
    display: flex;
    align-items: center;
    gap: 10pt;
  }
  .p3-chart-title {
    font-size: 10.5pt;
    font-weight: 700;
    color: #072a5c;
  }
  .p3-proj-pill {
    background: #07295c;
    color: #ffffff;
    font-size: 6.4pt;
    font-weight: 700;
    letter-spacing: 1.2pt;
    padding: 3pt 9pt;
    border-radius: 8pt;
  }
  .p3-legend {
    display: flex;
    align-items: center;
    gap: 12pt;
    font-size: 7.6pt;
    color: #6b7690;
  }
  .p3-leg-item {
    display: flex;
    align-items: center;
    gap: 4pt;
  }
  .p3-x-axis {
    display: flex;
    justify-content: space-between;
    margin-top: 4pt;
    font-size: 7pt;
    font-weight: 700;
    color: #6b7690;
    letter-spacing: 0.6pt;
  }

  .p3-val-card {
    position: absolute;
    top: 781.1pt;
    width: 195pt;
    height: 98.2pt;
    background: #ffffff;
    border: 0.75pt solid #e3e7f0;
    border-radius: 10pt;
    padding: 13pt;
  }
  .p3-val-icon {
    width: 26pt;
    height: 26pt;
    border-radius: 7pt;
    background: #e6f5ec;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12pt;
    font-weight: 700;
    color: #00a651;
  }
  .p3-val-title {
    margin-top: 8pt;
    font-size: 10pt;
    font-weight: 700;
    color: #072a5c;
  }
  .p3-val-body {
    margin-top: 4pt;
    font-size: 7.99pt;
    color: #6b7690;
    line-height: 1.35;
  }
  .p3-quote {
    position: absolute;
    left: 42pt;
    right: 42pt;
    top: 899pt;
    text-align: center;
    font-family: 'Liberation Serif', serif;
    font-size: 15pt;
    color: #55607a;
  }
  .p3-quote .italic-green {
    font-style: italic;
    color: #00a651;
  }

  /* ==================== PAGE 4 ==================== */
  .p4-pill {
    position: absolute;
    left: 42pt;
    top: 100.5pt;
    height: 21pt;
    padding: 0 12pt;
    background: #e74a4e;
    border-radius: 10.5pt;
    color: #ffffff;
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 1.6pt;
    display: flex;
    align-items: center;
    gap: 5pt;
  }
  .p4-h1 {
    position: absolute;
    left: 42pt;
    top: 146pt;
    font-family: 'Liberation Serif', serif;
    font-weight: 700;
    font-size: 45pt;
    line-height: 49.5pt;
    color: #072a5c;
  }
  .p4-h1 .italic-green {
    font-style: italic;
    font-weight: 400;
    color: #00a651;
  }
  .p4-browser {
    position: absolute;
    left: 42.4pt;
    top: 264.4pt;
    width: 408.8pt;
    height: 235.5pt;
    background: #f5f9fb;
    border: 0.75pt solid #e1e7f1;
    border-radius: 10pt;
    overflow: hidden;
  }
  .p4-browser-bar {
    height: 30pt;
    border-bottom: 0.75pt solid #e1e7f1;
    padding: 0 12pt;
    display: flex;
    align-items: center;
    font-size: 8.25pt;
    color: #8a97a8;
    background: #f5f9fb;
  }
  .p4-live-pill {
    position: absolute;
    left: 343.5pt;
    top: 258pt;
    height: 21pt;
    padding: 0 12pt;
    background: #07295c;
    border-radius: 10.5pt;
    color: #ffffff;
    font-size: 7.4pt;
    font-weight: 700;
    letter-spacing: 1.9pt;
    white-space: nowrap;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 4;
  }
  .p4-hero-placeholder {
    position: absolute;
    left: 9.4pt;
    top: 61pt;
    width: 189pt;
    height: 105pt;
    border-radius: 8pt;
    background: linear-gradient(135deg, #b8e8ca 0%, #3ecf7e 55%, #00a651 100%);
  }
  .p4-desktop-img {
    position: absolute;
    left: 9.4pt;
    top: 40pt;
    width: 189pt;
    height: 130pt;
    object-fit: cover;
    object-position: top center;
    border-radius: 8pt;
    border: 0.75pt solid #e1e7f1;
  }
  .p4-skel-bar {
    position: absolute;
    left: 208.8pt;
    top: 62.5pt;
    width: 187.5pt;
    height: 7.5pt;
    background: #dee6ef;
    border-radius: 4pt;
  }
  .p4-no-form {
    position: absolute;
    left: 208.8pt;
    top: 98.6pt;
    width: 187.5pt;
    height: 49.5pt;
    background: #fff1f1;
    border: 0.9pt dashed #e74a4e;
    border-radius: 8pt;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #e84a4f;
    font-size: 7.8pt;
    font-weight: 700;
    letter-spacing: 1.6pt;
  }
  .p4-pin {
    position: absolute;
    width: 27pt;
    height: 27pt;
    border-radius: 50%;
    background: #e74a4e;
    border: 2pt solid #ffffff;
    color: #ffffff;
    font-size: 9.75pt;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 3pt 8pt rgba(231, 74, 78, 0.35);
    z-index: 3;
  }

  .p4-fix-pill {
    position: absolute;
    left: 513pt;
    top: 241.5pt;
    height: 21pt;
    padding: 0 12pt;
    background: #00a650;
    border-radius: 10.5pt;
    color: #ffffff;
    font-size: 7.4pt;
    font-weight: 700;
    letter-spacing: 1.9pt;
    white-space: nowrap;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 4;
  }
  .p4-mobile {
    position: absolute;
    left: 484.1pt;
    top: 262.1pt;
    width: 161.2pt;
    height: 270.8pt;
    background: #ffffff;
    border: 8.25pt solid #07295c;
    border-radius: 24pt;
    padding: 9.5pt;
  }
  .p4-mobile-placeholder {
    width: 100%;
    height: 72pt;
    border-radius: 7pt;
    background: linear-gradient(135deg, #b8e8ca 0%, #3ecf7e 55%, #00a651 100%);
  }
  .p4-mobile-img {
    width: 100%;
    height: 82pt;
    object-fit: cover;
    object-position: top center;
    border-radius: 7pt;
    border: 0.5pt solid #e1e7f1;
    display: block;
  }
  .p4-mobile-form {
    margin-top: 9pt;
    background: #f5f9fb;
    border: 0.75pt solid #e1e7f1;
    border-radius: 8pt;
    padding: 9pt;
    text-align: center;
  }
  .p4-skel-input {
    height: 13.5pt;
    background: #e6ecf4;
    border-radius: 4pt;
    margin-bottom: 6pt;
  }
  .p4-mobile-cta {
    height: 21pt;
    background: #00a650;
    border-radius: 10.5pt;
    color: #ffffff;
    font-size: 8pt;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .p4-mobile-rating {
    margin-top: 6pt;
    font-size: 6.6pt;
    color: #6b7a90;
  }
  .p4-mobile-rating .stars {
    color: #f5a623;
    margin-right: 2pt;
  }
  .p4-mobile-btn2 {
    margin-top: 10pt;
    height: 29.2pt;
    background: #07295c;
    border-radius: 15pt;
    color: #ffffff;
    font-size: 9.75pt;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .p4-issue-card {
    position: absolute;
    width: 300.8pt;
    height: 90.8pt;
    background: #ffffff;
    border: 0.75pt solid #e1e7f1;
    border-radius: 10pt;
    padding: 12pt 14pt;
  }
  .p4-issue-head {
    display: flex;
    align-items: center;
    gap: 8pt;
    margin-bottom: 8pt;
  }
  .p4-issue-num {
    width: 21pt;
    height: 21pt;
    border-radius: 50%;
    background: #e74a4e;
    color: #ffffff;
    font-size: 10.5pt;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .p4-issue-title {
    font-size: 12.2pt;
    font-weight: 700;
    color: #072a5c;
  }
  .p4-issue-row {
    display: flex;
    align-items: baseline;
    gap: 8pt;
    margin-top: 3.5pt;
    font-size: 9pt;
    line-height: 1.25;
  }
  .p4-tag-today {
    width: 34pt;
    font-size: 7pt;
    font-weight: 700;
    color: #e84a4f;
    letter-spacing: 0.7pt;
    flex-shrink: 0;
  }
  .p4-tag-fix {
    width: 34pt;
    font-size: 7pt;
    font-weight: 700;
    color: #00a651;
    letter-spacing: 0.7pt;
    flex-shrink: 0;
  }
  .p4-issue-card.passed {
    border-color: #cdebd8;
  }
  .p4-issue-card.passed .p4-issue-num {
    background: #00a651;
  }
  .p4-issue-card.passed .p4-tag-today {
    color: #00a651;
  }
  .p4-txt-today { color: #6b7a90; max-height: 23.5pt; overflow: hidden; }
  .p4-txt-fix { color: #072a5c; max-height: 23.5pt; overflow: hidden; }
  .p4-issue-card { overflow: hidden; }

  .p4-rebuild-pill {
    position: absolute;
    right: 32pt;
    top: 898.6pt;
    height: 26.7pt;
    padding: 0 14pt;
    background: #00a650;
    border-radius: 13.5pt;
    color: #ffffff;
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 1.9pt;
    white-space: nowrap;
    display: flex;
    align-items: center;
    justify-content: center;
    transform: rotate(-2deg);
  }

  /* ==================== PAGE 5 ==================== */
  .p5-pill {
    position: absolute;
    left: 42pt;
    top: 99.8pt;
    height: 18.8pt;
    padding: 0 11pt;
    background: #07295c;
    border-radius: 9.4pt;
    color: #ffffff;
    font-size: 7pt;
    font-weight: 700;
    letter-spacing: 1.5pt;
    display: flex;
    align-items: center;
    gap: 5pt;
  }
  .p5-h1 {
    position: absolute;
    left: 42pt;
    top: 140pt;
    font-family: 'Liberation Serif', serif;
    font-weight: 700;
    font-size: 40pt;
    line-height: 44pt;
    color: #072a5c;
  }
  .p5-h1 .italic-green {
    font-style: italic;
    font-weight: 400;
    color: #00a651;
  }
  .p5-sub {
    position: absolute;
    left: 42pt;
    top: 239pt;
    font-size: 10.99pt;
    color: #6b7690;
  }
  .p5-team-card {
    position: absolute;
    top: 272.6pt;
    width: 194.2pt;
    height: 378pt;
    background: #ffffff;
    border: 0.75pt solid #e3e7f0;
    border-radius: 12pt;
    overflow: hidden;
    box-shadow: 0 10pt 24pt rgba(7, 41, 92, 0.1);
  }
  .p5-photo-wrap {
    position: relative;
    width: 100%;
    height: 199.5pt;
    background: #f2f4f5;
    overflow: hidden;
  }
  .p5-lead-photo {
    width: 100%;
    height: 196.5pt;
    object-fit: cover;
    object-position: top center;
    display: block;
  }
  .p5-green-bar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 3pt;
    background: #00a650;
  }
  .p5-card-body {
    height: 87pt;
    padding: 11pt 12pt 8pt 12pt;
    text-align: center;
  }
  .p5-role {
    font-size: 6.6pt;
    font-weight: 700;
    color: #00a651;
    letter-spacing: 1pt;
  }
  .p5-name {
    margin-top: 2pt;
    font-family: 'Liberation Serif', serif;
    font-weight: 700;
    font-size: 16.99pt;
    color: #072a5c;
  }
  .p5-bio {
    margin-top: 4pt;
    font-size: 7.9pt;
    color: #6b7690;
    line-height: 1.35;
  }
  .p5-support-box {
    height: 91.5pt;
    background: #f4f6fa;
    border-top: 0.75pt solid #e3e7f0;
    padding: 9pt 10pt;
    text-align: center;
  }
  .p5-sup-title {
    font-size: 6.2pt;
    font-weight: 700;
    color: #6b7690;
    letter-spacing: 1pt;
  }
  .p5-sup-row {
    margin-top: 8pt;
    display: flex;
    justify-content: space-around;
    align-items: flex-start;
  }
  .p5-sup-item {
    width: 52pt;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .p5-sup-ring {
    width: 36pt;
    height: 36pt;
    border-radius: 50%;
    border: 1.5pt solid #00a650;
    padding: 1pt;
    background: #ffffff;
  }
  .p5-sup-img {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    object-fit: cover;
  }
  .p5-sup-label {
    margin-top: 4pt;
    font-size: 6.4pt;
    font-weight: 700;
    color: #072a5c;
    line-height: 1.18;
  }

  .p5-trust-card {
    position: absolute;
    top: 671.6pt;
    width: 194.2pt;
    height: 57.8pt;
    background: #ffffff;
    border: 0.75pt solid #e3e7f0;
    border-radius: 10pt;
    padding: 0 12pt;
    display: flex;
    align-items: center;
    gap: 10pt;
  }
  .p5-trust-icon {
    width: 26pt;
    height: 26pt;
    border-radius: 7pt;
    background: #e6f5ec;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .p5-trust-title {
    font-size: 9pt;
    font-weight: 700;
    color: #072a5c;
  }
  .p5-trust-sub {
    margin-top: 2pt;
    font-size: 7.4pt;
    color: #6b7690;
    line-height: 1.25;
  }

  .p5-cta-banner {
    position: absolute;
    left: 42pt;
    top: 759.8pt;
    width: 609pt;
    height: 123.8pt;
    background: #07295c;
    border-radius: 14pt;
    padding: 23pt 26pt;
    display: flex;
    align-items: center;
    justify-content: space-between;
    overflow: hidden;
  }
  .p5-cta-glow {
    position: absolute;
    right: -30pt;
    top: -30pt;
    width: 130pt;
    height: 130pt;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.05);
  }
  .p5-free-pill {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    top: 752pt;
    height: 15.8pt;
    padding: 0 12pt;
    background: #00a650;
    border-radius: 8pt;
    color: #ffffff;
    font-size: 6.6pt;
    font-weight: 700;
    letter-spacing: 1.7pt;
    white-space: nowrap;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 3;
  }
  .p5-cta-h2 {
    font-family: 'Liberation Serif', serif;
    font-weight: 700;
    font-size: 21pt;
    color: #ffffff;
  }
  .p5-cta-h2 .and-green {
    font-style: italic;
    color: #3ccf7a;
  }
  .p5-cta-sub {
    margin-top: 6pt;
    font-size: 8.6pt;
    color: #c3cee3;
  }
  .p5-contact-box {
    width: 185.4pt;
    height: 77.4pt;
    border: 0.75pt dashed rgba(255, 255, 255, 0.25);
    border-radius: 9pt;
    background: rgba(255, 255, 255, 0.04);
    padding: 11pt 14pt;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    z-index: 2;
  }
  .p5-contact-row {
    display: flex;
    align-items: center;
    gap: 10pt;
  }
  .p5-contact-lbl {
    width: 32pt;
    font-size: 6.4pt;
    font-weight: 700;
    color: #8fd9ae;
    letter-spacing: 1pt;
  }
  .p5-contact-val {
    font-size: 8.8pt;
    color: #ffffff;
  }
</style>
</head>
<body>

<!-- ==================== PAGE 1 ==================== -->
<div class="page" id="page-1">
  ${headerVariantA('01')}
  <div class="p1-pill"><span>●</span><span>STOP SCROLLING</span></div>
  <div class="p1-eyebrow">${escapeHtml(s.p1_eyebrow_domain)}</div>

  <div class="p1-h1">
    POV: a customer<br/>
    just searched for <span class="italic-green">you.</span>
  </div>
  <div class="p1-sub">…and found someone else.</div>
  <div class="p1-lead">
    ${escapeHtml(s.p1_lead_pre)} <strong>${escapeHtml(s.p1_lead_bold)}</strong> ${escapeHtml(s.p1_lead_post)}
  </div>

  <div class="p1-score-outer">
    <div class="p1-score-inner">
      <div class="p1-score-num">${escapeHtml(s.overall_score)}</div>
      <div class="p1-score-lbl">OUT OF 100</div>
    </div>
  </div>

  <div class="p1-phone">
    <div class="p1-notch"></div>
    <div class="p1-time">9:41</div>
    <div class="p1-searchbar">${searchIconSvg}<span>${escapeHtml(s.p1_search_query)}</span></div>
    <div class="p1-tabs">
      <span class="active">All</span><span>Maps</span><span>Images</span><span>Reviews</span>
    </div>
    <div class="p1-serp-list">
      <div class="p1-serp-row">
        <div class="p1-rank-dot">1</div>
        <div>
          <div class="p1-comp-domain">${escapeHtml(s.comp1.domain)}</div>
          <div class="p1-comp-title">${escapeHtml(s.comp1.title)}</div>
          <div class="p1-comp-meta">${s.comp1.stars ? `<span style="color:#6b7a90">${escapeHtml(s.comp1.stars)}</span> ` : ''}${escapeHtml(s.comp1.meta)}</div>
        </div>
      </div>
      <div class="p1-serp-row">
        <div class="p1-rank-dot">2</div>
        <div>
          <div class="p1-comp-domain">${escapeHtml(s.comp2.domain)}</div>
          <div class="p1-comp-title">${escapeHtml(s.comp2.title)}</div>
          <div class="p1-comp-meta">${s.comp2.stars ? `<span style="color:#6b7a90">${escapeHtml(s.comp2.stars)}</span> ` : ''}${escapeHtml(s.comp2.meta)}</div>
        </div>
      </div>
      <div class="p1-serp-row">
        <div class="p1-rank-dot">3</div>
        <div>
          <div class="p1-comp-domain">${escapeHtml(s.comp3.domain)}</div>
          <div class="p1-comp-title">${escapeHtml(s.comp3.title)}</div>
          <div class="p1-comp-meta">${s.comp3.stars ? `<span style="color:#6b7a90">${escapeHtml(s.comp3.stars)}</span> ` : ''}${escapeHtml(s.comp3.meta)}</div>
        </div>
      </div>
    </div>
    <div class="p1-page2-div">· · · P a g e &nbsp; 2 · · ·</div>
    <div class="p1-client-box">
      <div class="p1-client-dom">${escapeHtml(s.client_domain)}</div>
      <div class="p1-client-name">${escapeHtml(s.client_name)}</div>
      <div class="p1-client-stat">${escapeHtml(s.p1_client_status)}</div>
    </div>
    <div class="p1-phone-cta">${phoneSolidSvg}<span>${escapeHtml(s.p1_phone_cta)}</span></div>
  </div>

  <div class="p1-float p1-float-1">
    <div class="p1-float-title" data-slot="p1_float_1_title">${escapeHtml(s.p1_float_1_title)}</div>
    <div class="p1-float-body" data-slot="p1_float_1_body">${escapeHtml(s.p1_float_1_body)}</div>
  </div>
  <div class="p1-float p1-float-2">
    <div class="p1-float-title" data-slot="p1_float_2_title">${escapeHtml(s.p1_float_2_title)}</div>
    <div class="p1-float-body" data-slot="p1_float_2_body">${escapeHtml(s.p1_float_2_body)}</div>
  </div>
  <div class="p1-float p1-float-3">
    <div class="p1-float-title" data-slot="p1_float_3_title">${escapeHtml(s.p1_float_3_title)}</div>
    <div class="p1-float-body" data-slot="p1_float_3_body">${escapeHtml(s.p1_float_3_body)}</div>
  </div>

  <div class="p1-leaks-badge">${escapeHtml(s.p1_leaks_badge)}</div>
  <div class="p1-audit-badge">${escapeHtml(s.audit_month_year)}</div>
</div>

<!-- ==================== PAGE 2 ==================== -->
<div class="page" id="page-2">
  ${headerVariantA('02')}
  <div class="p2-pill"><span>●</span><span>N O B O D Y &nbsp; T E L L S &nbsp; Y O U &nbsp; T H I S</span></div>

  <div class="p2-h1">
    ${escapeHtml(s.p2_headline_line1)}<br/>
    They just <span class="italic-green">show up first.</span>
  </div>

  <div class="p2-sec-label">A &nbsp; C U S T O M E R ’ S &nbsp; N E X T &nbsp; 1 0 &nbsp; S E C O N D S</div>

  <div class="p2-step-card" style="left:42.4pt;">
    <div class="p2-step-icon">${greenSearchSvg}</div>
    <div class="p2-step-num">1</div>
    <div class="p2-step-title">Searches</div>
    <div class="p2-step-sub">${escapeHtml(s.p2_step1_sub)}</div>
  </div>
  <div class="p2-step-card" style="left:249.4pt;">
    <div class="p2-step-icon">${layersSvg}</div>
    <div class="p2-step-num">2</div>
    <div class="p2-step-title">Scrolls</div>
    <div class="p2-step-sub">${escapeHtml(s.p2_step2_sub)}</div>
  </div>
  <div class="p2-step-card" style="left:456.4pt;">
    <div class="p2-step-icon">${phoneSvg}</div>
    <div class="p2-step-num">3</div>
    <div class="p2-step-title">Calls #1</div>
    <div class="p2-step-sub">${escapeHtml(s.p2_step3_sub)}</div>
  </div>

  <div class="p2-illus-pill">ILLUSTRATIVE</div>
  <div class="p2-serp-card">
    <div class="p2-search-bar">${searchIconSvg}<span>${escapeHtml(s.p1_search_query)}</span></div>
    <div class="p2-serp-item">
      <div><div class="p2-serp-dom">${escapeHtml(s.comp1.domain)}</div><div class="p2-serp-title">${escapeHtml(s.comp1.title)}</div></div>
      <div class="p2-serp-rank">#1</div>
    </div>
    <div class="p2-serp-item">
      <div><div class="p2-serp-dom">${escapeHtml(s.comp2.domain)}</div><div class="p2-serp-title">${escapeHtml(s.comp2.title)}</div></div>
      <div class="p2-serp-rank">#2</div>
    </div>
    <div class="p2-serp-item" style="border-bottom:none;">
      <div><div class="p2-serp-dom">${escapeHtml(s.comp3.domain)}</div><div class="p2-serp-title">${escapeHtml(s.comp3.title)}</div></div>
      <div class="p2-serp-rank">#3</div>
    </div>
    <div class="p2-client-row">
      <div>
        <div class="p2-client-row-dom">${escapeHtml(s.client_domain)}</div>
        <div class="p2-client-row-note">${escapeHtml(s.p2_client_serp_note)}</div>
      </div>
      <div class="p2-you-badge">Y O U</div>
    </div>
  </div>

  <div class="p2-kpi-card" style="left:42.4pt;">
    <div class="p2-kpi-val" style="color:${s.kpi1_bad ? '#e84a4f' : '#00a651'};">${escapeHtml(s.kpi1_value)}</div>
    <div class="p2-kpi-lbl">${escapeHtml(s.kpi1_label)}</div>
  </div>
  <div class="p2-kpi-card" style="left:197.6pt;">
    <div class="p2-kpi-val" style="color:${s.kpi2_bad ? '#e84a4f' : '#00a651'};">${escapeHtml(s.kpi2_value)}</div>
    <div class="p2-kpi-lbl">${escapeHtml(s.kpi2_label)}</div>
  </div>
  <div class="p2-kpi-card" style="left:352.9pt;">
    <div class="p2-kpi-val" style="color:${s.kpi3_bad ? '#e84a4f' : '#00a651'};">${escapeHtml(s.kpi3_value)}</div>
    <div class="p2-kpi-lbl">${escapeHtml(s.kpi3_label)}</div>
  </div>
  <div class="p2-kpi-card" style="left:508.1pt;">
    <div class="p2-kpi-val" style="color:${s.kpi4_bad ? '#e84a4f' : '#00a651'};">${escapeHtml(s.kpi4_value)}</div>
    <div class="p2-kpi-lbl">${escapeHtml(s.kpi4_label)}</div>
  </div>

  <div class="p2-quote">Visitors don’t complain. <span class="italic-green">They just call someone else.</span></div>
  <div class="p2-fix-pill">${escapeHtml(s.p2_timeline_badge)}</div>
</div>

<!-- ==================== PAGE 3 ==================== -->
<div class="page" id="page-3">
  ${headerVariantB('03')}
  <div class="p3-pill"><span>●</span><span>P L O T &nbsp; T W I S T</span></div>

  <div class="p3-h1">
    Google can’t <span class="italic-green">find</span><br/>
    what you don’t <span class="italic-green">tell</span> it.
  </div>
  <div class="p3-sub">
    ${escapeHtml(s.p3_subtitle_pre)} <strong>${escapeHtml(s.p3_subtitle_domain)}</strong> ${escapeHtml(s.p3_subtitle_post)}
  </div>

  <div class="p3-sig-card" style="left:42.4pt;${s.sig1.hidden ? 'visibility:hidden;' : ''}">
    <div class="p3-sig-head">
      <div class="p3-sig-x">✕</div>
      <div class="p3-sig-title" data-slot="sig1_title">${escapeHtml(s.sig1.title)}</div>
    </div>
    <div class="p3-sig-desc" data-slot="sig1_desc">${escapeHtml(s.sig1.desc)}</div>
    <div class="p3-sig-foot">
      <div class="p3-impact-lbl">I M P A C T</div>
      <div class="p3-dots">${renderImpactDots(s.sig1.impact)}</div>
      <div class="p3-impact-val">${s.sig1.impact}/10</div>
    </div>
  </div>
  <div class="p3-sig-card" style="left:249.4pt;${s.sig2.hidden ? 'visibility:hidden;' : ''}">
    <div class="p3-sig-head">
      <div class="p3-sig-x">✕</div>
      <div class="p3-sig-title" data-slot="sig2_title">${escapeHtml(s.sig2.title)}</div>
    </div>
    <div class="p3-sig-desc" data-slot="sig2_desc">${escapeHtml(s.sig2.desc)}</div>
    <div class="p3-sig-foot">
      <div class="p3-impact-lbl">I M P A C T</div>
      <div class="p3-dots">${renderImpactDots(s.sig2.impact)}</div>
      <div class="p3-impact-val">${s.sig2.impact}/10</div>
    </div>
  </div>
  <div class="p3-sig-card" style="left:456.4pt;${s.sig3.hidden ? 'visibility:hidden;' : ''}">
    <div class="p3-sig-head">
      <div class="p3-sig-x">✕</div>
      <div class="p3-sig-title" data-slot="sig3_title">${escapeHtml(s.sig3.title)}</div>
    </div>
    <div class="p3-sig-desc" data-slot="sig3_desc">${escapeHtml(s.sig3.desc)}</div>
    <div class="p3-sig-foot">
      <div class="p3-impact-lbl">I M P A C T</div>
      <div class="p3-dots">${renderImpactDots(s.sig3.impact)}</div>
      <div class="p3-impact-val">${s.sig3.impact}/10</div>
    </div>
  </div>

  <div class="p3-wgs-lbl">W H A T &nbsp; G O O G L E &nbsp; S H O W S</div>
  <div class="p3-today-card">
    <div class="p3-today-pill">T O D A Y</div>
    <div class="p3-serp-dom">${escapeHtml(s.client_domain)}</div>
    <div class="p3-today-title" data-slot="p3_today_title">${escapeHtml(s.p3_today_title)}</div>
    <div class="p3-today-desc" data-slot="p3_today_desc">${escapeHtml(s.p3_today_desc)}</div>
    <div class="p3-today-bad" data-slot="p3_today_issues">✕ ${escapeHtml(s.p3_today_issues)}</div>
  </div>
  <div class="p3-arrow-circle">→</div>
  <div class="p3-after-card">
    <div class="p3-after-pill">A F T E R &nbsp; O U R &nbsp; F I X</div>
    <div class="p3-serp-dom">${escapeHtml(s.client_domain)}</div>
    <div class="p3-after-title" data-slot="p3_after_title">${escapeHtml(s.p3_after_title)}</div>
    <div class="p3-after-rating" data-slot="p3_after_rating">${s.p3_after_stars ? `<span class="stars">${escapeHtml(s.p3_after_stars)}</span>` : ''}${escapeHtml(s.p3_after_rating)}</div>
    <div class="p3-after-desc" data-slot="p3_after_desc">${escapeHtml(s.p3_after_desc)}</div>
    <div class="p3-after-btn" data-slot="p3_after_cta">${escapeHtml(s.p3_after_cta)}</div>
    <div class="p3-after-good" data-slot="p3_after_benefits">✓ ${escapeHtml(s.p3_after_benefits)}</div>
  </div>

  <div class="p3-chart-card">
    <div class="p3-chart-head">
      <div class="p3-chart-left">
        <div class="p3-chart-title">Enquiries &amp; visibility</div>
        <div class="p3-proj-pill">I L L U S T R A T I V E &nbsp; P R O J E C T I O N</div>
      </div>
      <div class="p3-legend">
        <div class="p3-leg-item"><span style="display:inline-block;width:14pt;height:2.5pt;background:#00a651;border-radius:2pt;"></span><span>With fixes</span></div>
        <div class="p3-leg-item"><span style="display:inline-block;width:14pt;border-top:2.5pt dashed #e4484d;"></span><span>Without fixes</span></div>
      </div>
    </div>
    <svg viewBox="0 0 560 88" width="100%" height="88pt" style="margin-top:8pt;overflow:visible;">
      <defs>
        <linearGradient id="projArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#00a651" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#00a651" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      <line x1="0" y1="16" x2="560" y2="16" stroke="#dde3ec" stroke-width="0.7"/>
      <line x1="0" y1="42" x2="560" y2="42" stroke="#dde3ec" stroke-width="0.7"/>
      <line x1="0" y1="68" x2="560" y2="68" stroke="#dde3ec" stroke-width="0.7"/>
      <path d="M 0 80 C 120 79, 200 54, 280 34 C 360 15, 450 11, 555 9 L 555 82 L 0 82 Z" fill="url(#projArea)"/>
      <path d="M 0 80 C 120 79, 200 54, 280 34 C 360 15, 450 11, 555 9" fill="none" stroke="#00a651" stroke-width="2.6"/>
      <line x1="0" y1="80" x2="555" y2="80" stroke="#e4484d" stroke-width="2.2" stroke-dasharray="5 5"/>
      <circle cx="555" cy="9" r="4.5" fill="#ffffff" stroke="#00a651" stroke-width="2.2"/>
      <circle cx="555" cy="80" r="3.8" fill="#e4484d"/>
    </svg>
    <div class="p3-x-axis">
      <span>TODAY</span><span>MONTH 2</span><span>MONTH 4</span><span>MONTH 6</span>
    </div>
  </div>

  <div class="p3-val-card" style="left:42.4pt;">
    <div class="p3-val-icon">${targetSvg}</div>
    <div class="p3-val-title">Marketing</div>
    <div class="p3-val-body" data-slot="p3_val1_body">${escapeHtml(s.p3_val1_body)}</div>
  </div>
  <div class="p3-val-card" style="left:249.4pt;">
    <div class="p3-val-icon">$</div>
    <div class="p3-val-title">Money</div>
    <div class="p3-val-body" data-slot="p3_val2_body">${escapeHtml(s.p3_val2_body)}</div>
  </div>
  <div class="p3-val-card" style="left:455.6pt;">
    <div class="p3-val-icon">${pinSvg}</div>
    <div class="p3-val-title">Google presence</div>
    <div class="p3-val-body" data-slot="p3_val3_body">${escapeHtml(s.p3_val3_body)}</div>
  </div>

  <div class="p3-quote">Fix the foundation. <span class="italic-green">Everything else gets cheaper.</span></div>
</div>

<!-- ==================== PAGE 4 ==================== -->
<div class="page" id="page-4">
  ${headerVariantA('04')}
  <div class="p4-pill"><span>●</span><span>R E D &nbsp; F L A G &nbsp; C H E C K</span></div>

  <div class="p4-h1">
    Where visitors <span class="italic-green">quietly</span><br/>
    leave your site.
  </div>

  <div class="p4-live-pill">LIVE SITE REVIEW</div>
  <div class="p4-browser">
    <div class="p4-browser-bar">● ● ● &nbsp; ${escapeHtml(s.client_domain)}</div>
    ${desktopScreenshotHtml}
    <div class="p4-skel-bar"></div>
    <div class="p4-no-form">${escapeHtml(s.p4_browser_callout)}</div>
    <div class="p4-pin" style="left:184pt;top:57.4pt;${s.visible_leaks_count < 1 ? 'display:none;' : ''}">1</div>
    <div class="p4-pin" style="left:94pt;top:139.8pt;${s.visible_leaks_count < 2 ? 'display:none;' : ''}">2</div>
    <div class="p4-pin" style="left:165.3pt;top:34.8pt;${s.visible_leaks_count < 3 ? 'display:none;' : ''}">3</div>
    <div class="p4-pin" style="left:193.1pt;top:96.4pt;${s.visible_leaks_count < 4 ? 'display:none;' : ''}">4</div>
    <div class="p4-pin" style="left:319.1pt;top:188.6pt;${s.visible_leaks_count < 5 ? 'display:none;' : ''}">5</div>
    <div class="p4-pin" style="left:349.1pt;top:51.4pt;${s.visible_leaks_count < 6 ? 'display:none;' : ''}">6</div>
  </div>

  <div class="p4-fix-pill">FIX PREVIEW</div>
  <div class="p4-mobile">
    ${mobileScreenshotHtml}
    <div class="p4-mobile-form">
      <div class="p4-skel-input"></div>
      <div class="p4-skel-input"></div>
      <div class="p4-mobile-cta">${escapeHtml(s.p4_fix_cta)}</div>
      <div class="p4-mobile-rating">${s.p4_fix_stars ? `<span class="stars">${escapeHtml(s.p4_fix_stars)}</span>` : ''}${escapeHtml(s.p4_fix_rating)}</div>
    </div>
    <div class="p4-mobile-btn2">${escapeHtml(s.p4_fix_btn2)}</div>
  </div>

  ${[
    { n: 1, x: 42.4, y: 568.9, data: s.issue1 },
    { n: 2, x: 349.9, y: 568.9, data: s.issue2 },
    { n: 3, x: 42.4, y: 672.4, data: s.issue3 },
    { n: 4, x: 349.9, y: 672.4, data: s.issue4 },
    { n: 5, x: 42.4, y: 775.9, data: s.issue5 },
    { n: 6, x: 349.9, y: 775.9, data: s.issue6 },
  ]
    .map(
      (item) => `
      <div class="p4-issue-card${item.data.passed ? ' passed' : ''}" style="left:${item.x}pt;top:${item.y}pt;${item.data.hidden ? 'visibility:hidden;' : ''}">
        <div class="p4-issue-head">
          <div class="p4-issue-num">${item.data.passed ? '✓' : item.n}</div>
          <div class="p4-issue-title" data-slot="issue${item.n}_title">${escapeHtml(item.data.title)}</div>
        </div>
        <div class="p4-issue-row">
          <div class="p4-tag-today">${item.data.passed ? 'PASS' : 'TODAY'}</div>
          <div class="p4-txt-today" data-slot="issue${item.n}_today">${escapeHtml(item.data.today)}</div>
        </div>
        <div class="p4-issue-row">
          <div class="p4-tag-fix">${item.data.passed ? 'NOTE' : 'FIX'}</div>
          <div class="p4-txt-fix" data-slot="issue${item.n}_fix">${escapeHtml(item.data.fix)}</div>
        </div>
      </div>
    `
    )
    .join('')}

  <div class="p4-rebuild-pill">ALL FIXED IN ONE REBUILD</div>
</div>

<!-- ==================== PAGE 5 ==================== -->
<div class="page" id="page-5">
  ${headerVariantB('05')}
  <div class="p5-pill"><span>●</span><span>Y O U R &nbsp; M O V E</span></div>

  <div class="p5-h1">
    The people behind<br/>
    <span class="italic-green">your results.</span>
  </div>
  <div class="p5-sub">${escapeHtml(agency.p5_team_subtitle.slice(0, 92))}</div>

  ${teamCardsHtml}

  <div class="p5-trust-card" style="left:42.4pt;">
    <div class="p5-trust-icon">${greenSearchSvg}</div>
    <div>
      <div class="p5-trust-title">Free 20-min walkthrough</div>
      <div class="p5-trust-sub">We screen-share this audit with you</div>
    </div>
  </div>
  <div class="p5-trust-card" style="left:249.4pt;">
    <div class="p5-trust-icon">${checkSvg}</div>
    <div>
      <div class="p5-trust-title">Priority fix list</div>
      <div class="p5-trust-sub">Quick wins first, so you see results early</div>
    </div>
  </div>
  <div class="p5-trust-card" style="left:456.4pt;">
    <div class="p5-trust-icon">${checkCircleSvg}</div>
    <div>
      <div class="p5-trust-title">No lock-in</div>
      <div class="p5-trust-sub">Keep every fix, whatever you decide</div>
    </div>
  </div>

  <div class="p5-free-pill">FREE · NO LOCK-IN</div>
  <div class="p5-cta-banner">
    <div class="p5-cta-glow"></div>
    <div style="z-index:2;">
      <div class="p5-cta-h2">Ready to be found <span class="and-green">and</span> chosen?</div>
      <div class="p5-cta-sub">Book a 20-minute walkthrough of this audit.</div>
    </div>
    <div class="p5-contact-box">
      <div class="p5-contact-row">
        <div class="p5-contact-lbl">EMAIL</div>
        <div class="p5-contact-val">${escapeHtml(agency.agency_email.slice(0, 32))}</div>
      </div>
      <div class="p5-contact-row">
        <div class="p5-contact-lbl">PHONE</div>
        <div class="p5-contact-val">${escapeHtml(agency.agency_phone.slice(0, 22))}</div>
      </div>
      <div class="p5-contact-row">
        <div class="p5-contact-lbl">WEB</div>
        <div class="p5-contact-val">${escapeHtml(agency.agency_website.slice(0, 32))}</div>
      </div>
    </div>
  </div>
</div>

</body>
</html>`;
}
