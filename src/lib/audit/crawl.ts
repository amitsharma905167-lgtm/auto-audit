import * as cheerio from 'cheerio';
import { launchPlaywrightBrowser } from '../report/pdf';
import { fetchWithRetry } from './net-checks';
import { CrawlResult, InternalPageSummary } from './types';

function extractJsonLdTypes(html: string): {
  types: string[];
  hasOrgOrLocal: boolean;
  hasReview: boolean;
  hasFaqOrService: boolean;
} {
  const $ = cheerio.load(html);
  const types = new Set<string>();
  let hasOrgOrLocal = false;
  let hasReview = false;
  let hasFaqOrService = false;

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj['@type']) {
      const list = Array.isArray(obj['@type']) ? obj['@type'] : [obj['@type']];
      for (const t of list) {
        if (typeof t === 'string') {
          types.add(t);
          if (/organization|localbusiness|corporation|medicalclinic|dentist|store|professionalservice/i.test(t)) {
            hasOrgOrLocal = true;
          }
          if (/review|aggregaterating/i.test(t)) hasReview = true;
          if (/faqpage|service|product|offer/i.test(t)) hasFaqOrService = true;
        }
      }
    }
    if (obj.aggregateRating || obj.review) hasReview = true;
    Object.values(obj).forEach(walk);
  };

  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const parsed = JSON.parse($(el).text().trim());
      walk(parsed);
    } catch {
      // ignore malformed JSON-LD
    }
  });

  return { types: [...types], hasOrgOrLocal, hasReview, hasFaqOrService };
}

async function checkTextEndpoint(url: string): Promise<boolean> {
  try {
    const res = await fetchWithRetry(url, { method: 'GET', redirect: 'follow' }, { timeoutMs: 5000, retries: 1 });
    if (!res.ok) return false;
    const text = await res.text();
    return text.trim().length > 0 && !/<html/i.test(text.slice(0, 120));
  } catch {
    return false;
  }
}

async function fetchMicrolinkScreenshot(
  targetUrl: string,
  mobile: boolean
): Promise<string | null> {
  try {
    const qs = new URLSearchParams({
      url: targetUrl,
      screenshot: 'true',
      meta: 'true',
      'screenshot.type': 'jpeg',
      'viewport.width': mobile ? '390' : '1280',
      'viewport.height': mobile ? '260' : '800',
    });
    if (mobile) {
      qs.set('viewport.isMobile', 'true');
      qs.set('viewport.deviceScaleFactor', '2');
    }
    const res = await fetch(`https://api.microlink.io/?${qs.toString()}`, {
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      status?: string;
      data?: { statusCode?: number; title?: string; screenshot?: { url?: string } };
    };
    if (typeof json.data?.statusCode === 'number' && json.data.statusCode >= 400) return null;
    if (
      json.data?.title &&
      /403 forbidden|access denied|attention required|just a moment|cloudflare|blocked/i.test(
        json.data.title
      )
    ) {
      return null;
    }
    const imgUrl = json.data?.screenshot?.url;
    if (!imgUrl) return null;
    const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(10000) });
    if (!imgRes.ok) return null;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    // Reject tiny blank/challenge/error screenshots so Page 4 uses clean wireframe fallback
    if (buf.length < 10000) return null;
    const mime = imgRes.headers.get('content-type') || 'image/jpeg';
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

function countNonSearchForms($: cheerio.CheerioAPI): { formsCount: number; hasContactForm: boolean } {
  let formsCount = 0;
  let hasContactForm = false;
  $('form').each((_, el) => {
    const role = ($(el).attr('role') || '').toLowerCase();
    const action = ($(el).attr('action') || '').toLowerCase();
    const hasEmailOrTel = $(el).find('input[type="email"], input[type="tel"], textarea').length > 0;
    const isSearch =
      role === 'search' ||
      action.includes('/search') ||
      ($(el).find('input[type="search"]').length > 0 && !hasEmailOrTel);
    if (!isSearch) {
      formsCount += 1;
      if (hasEmailOrTel || $(el).find('input').length >= 2) hasContactForm = true;
    }
  });
  return { formsCount, hasContactForm };
}

function extractExternalReviewLinks($: cheerio.CheerioAPI): string[] {
  const out = new Set<string>();
  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (/clutch\.co|trustpilot\.com|g2\.com|capterra\.com|google\.com\/maps|g\.page|yelp\.com/i.test(href)) {
      out.add(href);
    }
  });
  return [...out].slice(0, 5);
}

export async function crawlWebsite(targetUrl: string): Promise<{
  crawl: CrawlResult;
  rawHtml: string;
  responseHeaders: Record<string, string>;
}> {
  const origin = new URL(targetUrl).origin;
  const targetHost = new URL(targetUrl).hostname.replace(/^www\./i, '').toLowerCase();

  let html = '';
  let finalUrl = targetUrl;
  let httpStatus: number | null = null;
  let measuredTtfbMs: number | null = null;
  let responseHeaders: Record<string, string> = {};

  // 1) Fast HTTP fetch with 20s timeout + 2 retries
  try {
    const t0 = Date.now();
    const res = await fetchWithRetry(
      targetUrl,
      {
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
      { timeoutMs: 20000, retries: 2 }
    );
    measuredTtfbMs = Date.now() - t0;
    httpStatus = res.status;
    finalUrl = res.url;
    responseHeaders = Object.fromEntries(res.headers.entries());
    if (res.ok) html = await res.text();
  } catch {
    html = '';
  }

  // 2) Headless fallback ONLY in non-memory-constrained environments when WAF/403/503 or empty JS SPA shell
  const disableBrowserCrawl =
    process.env.DISABLE_BROWSER_CRAWL === 'true' || process.env.RENDER === 'true';
  const needsBrowser =
    !disableBrowserCrawl &&
    (!html ||
      html.length < 400 ||
    (httpStatus !== null && (httpStatus === 403 || httpStatus === 503)));

  let browserDesktopShot: string | null = null;
  let browserMobileShot: string | null = null;

  if (needsBrowser) {
    let browser: Awaited<ReturnType<typeof launchPlaywrightBrowser>> | null = null;
    try {
      browser = await launchPlaywrightBrowser();
      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      });
      const page = await ctx.newPage();
      const t0 = Date.now();
      const resp = await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 18000 });
      measuredTtfbMs = Date.now() - t0;
      httpStatus = resp?.status() ?? httpStatus;
      finalUrl = page.url();
      responseHeaders = resp ? resp.headers() : responseHeaders;
      await page.waitForTimeout(1200);
      html = await page.content();
      const dBuf = await page.screenshot({ type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: 1280, height: 800 } });
      browserDesktopShot = `data:image/jpeg;base64,${dBuf.toString('base64')}`;
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(400);
      const mBuf = await page.screenshot({ type: 'jpeg', quality: 85, clip: { x: 0, y: 0, width: 390, height: 260 } });
      browserMobileShot = `data:image/jpeg;base64,${mBuf.toString('base64')}`;
      await ctx.close();
    } catch {
      // ignore if browser fallback also blocked
    } finally {
      if (browser) await browser.close().catch(() => {});
    }
  }

  if (!html) {
    return {
      rawHtml: '',
      responseHeaders,
      crawl: {
        available: false,
        reason: httpStatus ? `Target returned HTTP ${httpStatus}` : 'Website unreachable or DNS failed',
        finalUrl,
        httpStatus,
        title: null,
        metaDescription: null,
        canonical: null,
        ogTitle: null,
        ogDescription: null,
        ogSiteName: null,
        faviconUrl: null,
        hasViewport: false,
        h1Count: 0,
        h1Texts: [],
        h2Count: 0,
        h2Texts: [],
        bodyExcerpt: '',
        totalImages: 0,
        imagesMissingAlt: 0,
        formsCount: 0,
        internalFormsCount: 0,
        hasContactForm: false,
        hasStickyCta: false,
        hasAboveFoldCta: false,
        hasBookingWidget: false,
        bookingProviders: [],
        ctaTexts: [],
        phones: [],
        emails: [],
        whatsappLinks: [],
        socialLinks: {},
        schemaTypes: [],
        hasOrgOrLocalSchema: false,
        hasReviewSchema: false,
        hasFaqOrServiceSchema: false,
        hasTestimonials: false,
        hasCaseStudies: false,
        externalReviewLinks: [],
        hasRobotsTxt: false,
        hasSitemapXml: false,
        internalPagesCrawled: [],
        internalLinksChecked: 0,
        brokenInternalLinks: [],
        htmlSizeBytes: 0,
        requestCount: null,
        measuredTtfbMs,
        measuredFcpMs: null,
        measuredLoadMs: measuredTtfbMs,
        desktopScreenshotDataUrl: null,
        mobileScreenshotDataUrl: null,
      },
    };
  }

  const $ = cheerio.load(html);
  const title = $('title').first().text().replace(/\s+/g, ' ').trim() || null;
  const metaDescription =
    $('meta[name="description"]').attr('content')?.replace(/\s+/g, ' ').trim() || null;
  const canonical = $('link[rel="canonical"]').attr('href')?.trim() || null;
  const ogTitle = $('meta[property="og:title"]').attr('content')?.trim() || null;
  const ogDescription = $('meta[property="og:description"]').attr('content')?.trim() || null;
  const ogSiteName = $('meta[property="og:site_name"]').attr('content')?.trim() || null;
  const faviconHref =
    $('link[rel="icon"]').attr('href') || $('link[rel="shortcut icon"]').attr('href') || null;
  let faviconUrl: string | null = null;
  if (faviconHref) {
    try {
      faviconUrl = new URL(faviconHref, finalUrl).toString();
    } catch {
      faviconUrl = null;
    }
  }
  const hasViewport = $('meta[name="viewport"]').length > 0;

  const h1Texts = $('h1')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get()
    .filter(Boolean);
  const h2Texts = $('h2')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get()
    .filter(Boolean)
    .slice(0, 15);

  let totalImages = 0;
  let imagesMissingAlt = 0;
  $('img').each((_, el) => {
    totalImages += 1;
    const alt = $(el).attr('alt');
    if (!alt || alt.trim().length === 0) imagesMissingAlt += 1;
  });

  const { formsCount, hasContactForm } = countNonSearchForms($);

  const bookingProviders: string[] = [];
  const htmlLower = html.toLowerCase();
  if (/calendly\.com/.test(htmlLower)) bookingProviders.push('Calendly');
  if (/cal\.com/.test(htmlLower)) bookingProviders.push('Cal.com');
  if (/acuityscheduling\.com/.test(htmlLower)) bookingProviders.push('Acuity');
  if (/tidycal\.com/.test(htmlLower)) bookingProviders.push('TidyCal');
  if (/hubspot\.com\/meetings/.test(htmlLower)) bookingProviders.push('HubSpot Meetings');
  if (/zoho\.com\/bookings|setmore\.com|simplybook/.test(htmlLower)) bookingProviders.push('Booking Widget');
  const hasBookingWidget = bookingProviders.length > 0;

  const ctaTexts = $('a, button')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get()
    .filter(
      (t) =>
        t.length >= 3 &&
        t.length <= 42 &&
        /book|call|quote|contact|audit|demo|start|shop|buy|enquir|appoint|consult|schedule|get/i.test(t)
    )
    .slice(0, 12);

  const hasAboveFoldCta = ctaTexts.length > 0;
  const hasStickyCta =
    /position:\s*(fixed|sticky)/i.test(htmlLower) &&
    /call|book|quote|whatsapp|contact|enquir/i.test(htmlLower);

  const phones = new Set<string>();
  const emails = new Set<string>();
  const whatsappLinks: string[] = [];
  const socialLinks: Record<string, string[]> = {};
  const internalUrls = new Set<string>();
  const externalReviewLinks = new Set<string>(extractExternalReviewLinks($));

  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
    if (href.startsWith('tel:')) {
      phones.add(href.replace(/^tel:/i, '').trim());
      return;
    }
    if (href.startsWith('mailto:')) {
      emails.add(href.replace(/^mailto:/i, '').split('?')[0].trim());
      return;
    }
    try {
      const abs = new URL(href, finalUrl);
      const h = abs.hostname.replace(/^www\./i, '').toLowerCase();
      if (h === 'wa.me' || h === 'api.whatsapp.com') whatsappLinks.push(abs.toString());
      if (h.includes('facebook.com')) (socialLinks.facebook ??= []).push(abs.toString());
      if (h.includes('instagram.com')) (socialLinks.instagram ??= []).push(abs.toString());
      if (h.includes('linkedin.com')) (socialLinks.linkedin ??= []).push(abs.toString());
      if (h.includes('youtube.com')) (socialLinks.youtube ??= []).push(abs.toString());
      if (h.includes('x.com') || h.includes('twitter.com')) (socialLinks.twitter ??= []).push(abs.toString());
      if (h === targetHost && (abs.protocol === 'http:' || abs.protocol === 'https:')) {
        const clean = abs.toString().split('#')[0];
        if (clean !== finalUrl && !/\.(png|jpg|jpeg|webp|gif|svg|pdf|css|js|xml)$/i.test(abs.pathname)) {
          internalUrls.add(clean);
        }
      }
    } catch {
      // ignore invalid href
    }
  });

  const bodyClean = $('body').clone();
  bodyClean.find('script, style, noscript').remove();
  const bodyText = bodyClean.text().replace(/\s+/g, ' ').trim();
  const bodyExcerpt = bodyText.slice(0, 1800);

  const emailMatches = bodyText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
  for (const em of emailMatches.slice(0, 5)) emails.add(em);

  const schemaInfo = extractJsonLdTypes(html);
  let hasOrgOrLocalSchema = schemaInfo.hasOrgOrLocal;
  let hasReviewSchema = schemaInfo.hasReview;
  let hasFaqOrServiceSchema = schemaInfo.hasFaqOrService;
  const schemaTypesSet = new Set<string>(schemaInfo.types);

  let hasTestimonials = /testimonial|client review|what our clients say|happy customers|reviews/i.test(bodyText);
  let hasCaseStudies = /case stud|portfolio|our work|results achieved/i.test(bodyText);

  // Prioritize key business internal pages (up to 10): about, services, contact, case-studies, portfolio, reviews, pricing, book
  const sortedInternal = [...internalUrls].sort((a, b) => {
    const score = (u: string) =>
      /about|service|contact|case|portfolio|testimonial|review|pricing|book|work|shop|product/i.test(u)
        ? 0
        : 1;
    return score(a) - score(b);
  });
  const pagesToCrawl = sortedInternal.slice(0, 10);
  const internalPagesCrawled: InternalPageSummary[] = [];
  const brokenInternalLinks: Array<{ url: string; status: number | string }> = [];
  let internalFormsCount = 0;

  const robotsText = await (async () => {
    try {
      const r = await fetch(`${origin}/robots.txt`, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(4500),
      });
      return r.ok ? await r.text() : '';
    } catch {
      return '';
    }
  })();
  const hasRobotsTxt = robotsText.trim().length > 0;
  const robotsHasSitemap = /^sitemap:\s*https?:\/\//im.test(robotsText);

  const [hasDirectSitemapXml, hasSitemapIndexXml, desktopMicrolink, mobileMicrolink] = await Promise.all([
    robotsHasSitemap ? Promise.resolve(true) : checkTextEndpoint(`${origin}/sitemap.xml`),
    robotsHasSitemap ? Promise.resolve(false) : checkTextEndpoint(`${origin}/sitemap_index.xml`),
    browserDesktopShot ? Promise.resolve(browserDesktopShot) : fetchMicrolinkScreenshot(finalUrl, false),
    browserMobileShot ? Promise.resolve(browserMobileShot) : fetchMicrolinkScreenshot(finalUrl, true),
    ...pagesToCrawl.map(async (u) => {
      try {
        const r = await fetch(u, {
          method: 'GET',
          redirect: 'follow',
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VictorGrowthAudit/1.0)' },
          signal: AbortSignal.timeout(6000),
        });
        if (r.status >= 400) {
          brokenInternalLinks.push({ url: u, status: r.status });
          return;
        }
        const subHtml = await r.text();
        const $s = cheerio.load(subHtml);
        const subForms = countNonSearchForms($s);
        if (subForms.formsCount > 0) internalFormsCount += subForms.formsCount;
        const subBody = $s('body').text().replace(/\s+/g, ' ');
        const subTesti = /testimonial|client review|happy client/i.test(subBody);
        const subCases = /case stud|portfolio|our work/i.test(subBody) || /case|portfolio/i.test(u);
        const subReviews = extractExternalReviewLinks($s);
        const subSchema = extractJsonLdTypes(subHtml);

        if (subTesti) hasTestimonials = true;
        if (subCases) hasCaseStudies = true;
        subReviews.forEach((l) => externalReviewLinks.add(l));
        if (subSchema.hasOrgOrLocal) hasOrgOrLocalSchema = true;
        if (subSchema.hasReview) hasReviewSchema = true;
        if (subSchema.hasFaqOrService) hasFaqOrServiceSchema = true;
        subSchema.types.forEach((t) => schemaTypesSet.add(t));

        internalPagesCrawled.push({
          url: u,
          title: $s('title').first().text().trim() || null,
          h1: $s('h1').first().text().replace(/\s+/g, ' ').trim() || null,
          hasForm: subForms.formsCount > 0,
          hasTestimonials: subTesti,
          hasCaseStudies: subCases,
          externalReviewLinks: subReviews,
        });
      } catch (err) {
        brokenInternalLinks.push({ url: u, status: err instanceof Error ? err.name : 'error' });
      }
    }),
  ]);

  return {
    rawHtml: html,
    responseHeaders,
    crawl: {
      available: true,
      finalUrl,
      httpStatus,
      title,
      metaDescription,
      canonical,
      ogTitle,
      ogDescription,
      ogSiteName,
      faviconUrl,
      hasViewport,
      h1Count: h1Texts.length,
      h1Texts,
      h2Count: h2Texts.length,
      h2Texts,
      bodyExcerpt,
      totalImages,
      imagesMissingAlt,
      formsCount,
      internalFormsCount,
      hasContactForm: hasContactForm || internalFormsCount > 0,
      hasStickyCta,
      hasAboveFoldCta,
      hasBookingWidget,
      bookingProviders,
      ctaTexts,
      phones: [...phones].slice(0, 5),
      emails: [...emails].slice(0, 5),
      whatsappLinks: [...new Set(whatsappLinks)].slice(0, 3),
      socialLinks,
      schemaTypes: [...schemaTypesSet],
      hasOrgOrLocalSchema,
      hasReviewSchema,
      hasFaqOrServiceSchema,
      hasTestimonials,
      hasCaseStudies,
      externalReviewLinks: [...externalReviewLinks],
      hasRobotsTxt,
      hasSitemapXml: robotsHasSitemap || hasDirectSitemapXml || hasSitemapIndexXml,
      internalPagesCrawled,
      internalLinksChecked: pagesToCrawl.length,
      brokenInternalLinks,
      htmlSizeBytes: Buffer.byteLength(html, 'utf8'),
      requestCount: null,
      measuredTtfbMs,
      measuredFcpMs: null,
      measuredLoadMs: measuredTtfbMs,
      desktopScreenshotDataUrl: desktopMicrolink,
      mobileScreenshotDataUrl: mobileMicrolink,
    },
  };
}
