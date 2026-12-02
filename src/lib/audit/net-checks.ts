import tls from 'node:tls';
import {
  CruxResult,
  PageSpeedMetrics,
  PageSpeedResult,
  RdapResult,
  SafeBrowsingResult,
  SecurityHeadersResult,
  SslResult,
  TechStackResult,
} from './types';

export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  options: { timeoutMs?: number; retries?: number; retryStatuses?: number[] } = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 20000;
  const retries = options.retries ?? 2;
  const retryStatuses = new Set(options.retryStatuses ?? [408, 429, 500, 502, 503, 504]);

  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (retryStatuses.has(res.status) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Request failed after retries');
}

export async function checkSslAndRedirect(targetUrl: string): Promise<SslResult> {
  const parsed = new URL(targetUrl);
  const host = parsed.hostname;
  const port = parsed.port ? Number(parsed.port) : 443;

  const certInfo = await new Promise<Omit<SslResult, 'httpRedirectsToHttps'>>((resolve) => {
    const socket = tls.connect(
      { host, port, servername: host, rejectUnauthorized: false, timeout: 8000 },
      () => {
        try {
          const cert = socket.getPeerCertificate(false);
          const authorized = socket.authorized;
          socket.end();
          if (!cert || Object.keys(cert).length === 0) {
            resolve({
              available: false,
              reason: 'No TLS certificate presented',
              valid: false,
              issuer: null,
              subject: null,
              validFrom: null,
              validTo: null,
              daysRemaining: null,
            });
            return;
          }
          const validToDate = cert.valid_to ? new Date(cert.valid_to) : null;
          const daysRemaining =
            validToDate && !Number.isNaN(validToDate.getTime())
              ? Math.floor((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
              : null;
          const pickStr = (v: string | string[] | undefined): string | null =>
            Array.isArray(v) ? v[0] ?? null : v ?? null;
          resolve({
            available: true,
            valid: authorized && (daysRemaining === null || daysRemaining >= 0),
            issuer: pickStr(cert.issuer?.O) || pickStr(cert.issuer?.CN),
            subject: pickStr(cert.subject?.CN),
            validFrom: cert.valid_from || null,
            validTo: cert.valid_to || null,
            daysRemaining,
          });
        } catch (err) {
          socket.destroy();
          resolve({
            available: false,
            reason: err instanceof Error ? err.message : 'TLS inspection error',
            valid: false,
            issuer: null,
            subject: null,
            validFrom: null,
            validTo: null,
            daysRemaining: null,
          });
        }
      }
    );

    socket.on('timeout', () => {
      socket.destroy();
      resolve({
        available: false,
        reason: 'TLS connection timed out',
        valid: false,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
      });
    });

    socket.on('error', (err) => {
      resolve({
        available: false,
        reason: err.message,
        valid: false,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
      });
    });
  });

  let httpRedirectsToHttps: boolean | null = null;
  try {
    const res = await fetch(`http://${host}/`, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
    });
    const loc = res.headers.get('location') || '';
    httpRedirectsToHttps =
      (res.status >= 300 && res.status < 400 && loc.toLowerCase().startsWith('https://')) ||
      res.url.toLowerCase().startsWith('https://');
  } catch {
    httpRedirectsToHttps = null;
  }

  return { ...certInfo, httpRedirectsToHttps };
}

const CHECKED_HEADERS = [
  'strict-transport-security',
  'content-security-policy',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
] as const;

export async function checkSecurityHeaders(targetUrl: string): Promise<SecurityHeadersResult> {
  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AutoAuditCRM/1.0)' },
      signal: AbortSignal.timeout(10000),
    });
    const present: Record<string, string | null> = {};
    const missing: string[] = [];
    let score = 0;
    for (const h of CHECKED_HEADERS) {
      const val = res.headers.get(h);
      present[h] = val;
      if (val) score += 1;
      else missing.push(h);
    }
    return { available: true, present, missing, scoreOutOf6: score };
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? err.message : 'Failed to fetch security headers',
      present: {},
      missing: [...CHECKED_HEADERS],
      scoreOutOf6: 0,
    };
  }
}

function extractRegistrableDomain(hostname: string): string {
  const clean = hostname.replace(/^www\./i, '').toLowerCase();
  const parts = clean.split('.');
  if (parts.length <= 2) return clean;
  const slds = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'in', 'au', 'uk']);
  if (parts[parts.length - 1].length === 2 && slds.has(parts[parts.length - 2]) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

export async function checkRdapDomain(hostname: string): Promise<RdapResult> {
  const domain = extractRegistrableDomain(hostname);
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      headers: {
        Accept: 'application/rdap+json, application/json',
        'User-Agent': 'AutoAuditCRM/1.0',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      return {
        available: false,
        reason: `RDAP returned HTTP ${res.status} for ${domain}`,
        registrar: null,
        createdDate: null,
        expiryDate: null,
        domainAgeYears: null,
      };
    }
    const json = (await res.json()) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      entities?: Array<{ roles?: string[]; vcardArray?: unknown[] }>;
    };
    const events = json.events ?? [];
    const createdDate = events.find((e) => e.eventAction === 'registration')?.eventDate ?? null;
    const expiryDate = events.find((e) => e.eventAction === 'expiration')?.eventDate ?? null;

    let registrar: string | null = null;
    for (const ent of json.entities ?? []) {
      if (ent.roles?.includes('registrar') && Array.isArray(ent.vcardArray) && Array.isArray(ent.vcardArray[1])) {
        const rows = ent.vcardArray[1] as Array<unknown[]>;
        const fnRow = rows.find((r) => Array.isArray(r) && r[0] === 'fn');
        if (fnRow && typeof fnRow[3] === 'string') {
          registrar = fnRow[3];
          break;
        }
      }
    }

    let domainAgeYears: number | null = null;
    if (createdDate) {
      const createdMs = Date.parse(createdDate);
      if (!Number.isNaN(createdMs)) {
        domainAgeYears = Math.round(((Date.now() - createdMs) / (1000 * 60 * 60 * 24 * 365.25)) * 10) / 10;
      }
    }
    return { available: true, registrar, createdDate, expiryDate, domainAgeYears };
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? err.message : 'RDAP lookup failed',
      registrar: null,
      createdDate: null,
      expiryDate: null,
      domainAgeYears: null,
    };
  }
}

export async function checkSafeBrowsing(targetUrl: string): Promise<SafeBrowsingResult> {
  const apiKey = process.env.GOOGLE_API_KEY?.trim();
  if (!apiKey) {
    return { available: false, reason: 'GOOGLE_API_KEY not configured', safe: null, threats: [] };
  }
  try {
    const res = await fetch(
      `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client: { clientId: 'auto-audit-crm', clientVersion: '1.0.0' },
          threatInfo: {
            threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
            platformTypes: ['ANY_PLATFORM'],
            threatEntryTypes: ['URL'],
            threatEntries: [{ url: targetUrl }],
          },
        }),
        signal: AbortSignal.timeout(8000),
      }
    );
    const json = (await res.json()) as {
      matches?: Array<{ threatType?: string }>;
      error?: { message?: string };
    };
    if (!res.ok || json.error) {
      return { available: false, reason: json.error?.message || `Safe Browsing HTTP ${res.status}`, safe: null, threats: [] };
    }
    const threats = (json.matches ?? []).map((m) => m.threatType).filter((t): t is string => Boolean(t));
    return { available: true, safe: threats.length === 0, threats };
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? err.message : 'Safe Browsing request failed',
      safe: null,
      threats: [],
    };
  }
}

export async function fetchCruxData(targetUrl: string): Promise<CruxResult> {
  const apiKey = process.env.GOOGLE_API_KEY?.trim();
  if (!apiKey) {
    return {
      available: false,
      reason: 'GOOGLE_API_KEY not configured',
      lcpP75Ms: null,
      clsP75: null,
      inpP75Ms: null,
      fcpP75Ms: null,
      ttfbP75Ms: null,
    };
  }
  try {
    const origin = new URL(targetUrl).origin;
    const res = await fetch(
      `https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin }),
        signal: AbortSignal.timeout(10000),
      }
    );
    const json = (await res.json()) as {
      record?: { metrics?: Record<string, { percentiles?: { p75?: number | string } }> };
      error?: { message?: string };
    };
    if (!res.ok || !json.record?.metrics) {
      return {
        available: false,
        reason: json.error?.message || `No CrUX field data (${res.status})`,
        lcpP75Ms: null,
        clsP75: null,
        inpP75Ms: null,
        fcpP75Ms: null,
        ttfbP75Ms: null,
      };
    }
    const m = json.record.metrics;
    const num = (k: string) => (m[k]?.percentiles?.p75 !== undefined ? Number(m[k].percentiles!.p75) : null);
    return {
      available: true,
      lcpP75Ms: num('largest_contentful_paint'),
      clsP75: num('cumulative_layout_shift'),
      inpP75Ms: num('interaction_to_next_paint'),
      fcpP75Ms: num('first_contentful_paint'),
      ttfbP75Ms: num('experimental_time_to_first_byte'),
    };
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? err.message : 'CrUX lookup failed',
      lcpP75Ms: null,
      clsP75: null,
      inpP75Ms: null,
      fcpP75Ms: null,
      ttfbP75Ms: null,
    };
  }
}

export function detectTechStack(
  html: string,
  headers: Record<string, string | null | undefined> = {}
): TechStackResult {
  const lower = html.toLowerCase();
  const headerStr = Object.entries(headers)
    .map(([k, v]) => `${k.toLowerCase()}:${(v ?? '').toLowerCase()}`)
    .join('\n');

  const cms: string[] = [];
  const analytics: string[] = [];
  const frameworks: string[] = [];
  const booking: string[] = [];
  const other: string[] = [];

  if (/wp-content|wp-includes|name="generator" content="wordpress/i.test(lower)) cms.push('WordPress');
  if (/cdn\.shopify\.com|shopify\.theme|x-shopify-stage/i.test(lower + headerStr)) cms.push('Shopify');
  if (/static\.wixstatic\.com|wix\.com/i.test(lower)) cms.push('Wix');
  if (/webflow\.com|data-wf-site/i.test(lower)) cms.push('Webflow');
  if (/squarespace\.com|static1\.squarespace/i.test(lower)) cms.push('Squarespace');
  if (/elementor/i.test(lower)) other.push('Elementor');
  if (/woocommerce/i.test(lower)) other.push('WooCommerce');

  if (/gtag\/js\?id=g-|googletagmanager\.com\/gtag/i.test(lower)) analytics.push('Google Analytics 4');
  if (/googletagmanager\.com\/gtm\.js|gtm-[a-z0-9]+/i.test(lower)) analytics.push('Google Tag Manager');
  if (/connect\.facebook\.net|fbq\(/i.test(lower)) analytics.push('Meta Pixel');
  if (/clarity\.ms\/tag/i.test(lower)) analytics.push('Microsoft Clarity');
  if (/hotjar\.com/i.test(lower)) analytics.push('Hotjar');

  if (/__next_data__|_next\/static/i.test(lower)) frameworks.push('Next.js');
  if (/data-reactroot|__react/i.test(lower)) frameworks.push('React');
  if (/__nuxt|nuxt/i.test(lower)) frameworks.push('Nuxt');
  if (/jquery/i.test(lower)) frameworks.push('jQuery');

  if (/calendly\.com/i.test(lower)) booking.push('Calendly');
  if (/cal\.com/i.test(lower)) booking.push('Cal.com');
  if (/acuityscheduling\.com/i.test(lower)) booking.push('Acuity Scheduling');
  if (/tidycal\.com/i.test(lower)) booking.push('TidyCal');
  if (/hubspot\.com\/meetings|hs-script-loader/i.test(lower)) booking.push('HubSpot');

  return {
    cms: [...new Set(cms)],
    analytics: [...new Set(analytics)],
    frameworks: [...new Set(frameworks)],
    booking: [...new Set(booking)],
    other: [...new Set(other)],
  };
}

interface LhrAudit {
  numericValue?: number;
  displayValue?: string;
  title?: string;
  details?: { overallSavingsMs?: number; data?: string };
}

interface PsiResponse {
  lighthouseResult?: {
    categories?: Record<string, { score?: number | null }>;
    audits?: Record<string, LhrAudit>;
  };
  error?: { message?: string; code?: number };
}

function parseLhr(
  lhr: NonNullable<PsiResponse['lighthouseResult']>,
  strategy: 'mobile' | 'desktop'
): PageSpeedMetrics {
  const cats = lhr.categories ?? {};
  const audits = lhr.audits ?? {};
  const toPct = (v?: number | null) => (typeof v === 'number' ? Math.round(v * 100) : null);

  const opportunities = Object.entries(audits)
    .filter(([, a]) => (a.details?.overallSavingsMs ?? 0) > 150 && a.title)
    .sort((a, b) => (b[1].details?.overallSavingsMs ?? 0) - (a[1].details?.overallSavingsMs ?? 0))
    .slice(0, 5)
    .map(([id, a]) => ({
      id,
      title: a.title || id,
      displayValue: a.displayValue,
      savingsMs: a.details?.overallSavingsMs,
    }));

  return {
    strategy,
    performanceScore: toPct(cats.performance?.score),
    accessibilityScore: toPct(cats.accessibility?.score),
    bestPracticesScore: toPct(cats['best-practices']?.score),
    seoScore: toPct(cats.seo?.score),
    lcpMs: audits['largest-contentful-paint']?.numericValue ?? null,
    lcpDisplay: audits['largest-contentful-paint']?.displayValue ?? null,
    clsValue: audits['cumulative-layout-shift']?.numericValue ?? null,
    clsDisplay: audits['cumulative-layout-shift']?.displayValue ?? null,
    inpMs: audits['interaction-to-next-paint']?.numericValue ?? null,
    fcpMs: audits['first-contentful-paint']?.numericValue ?? null,
    fcpDisplay: audits['first-contentful-paint']?.displayValue ?? null,
    ttfbMs: audits['server-response-time']?.numericValue ?? null,
    opportunities,
    screenshotDataUrl: audits['final-screenshot']?.details?.data ?? null,
  };
}

async function runPsiStrategy(
  targetUrl: string,
  strategy: 'mobile' | 'desktop',
  apiKey?: string
): Promise<{ metrics: PageSpeedMetrics | null; error?: string }> {
  const params = new URLSearchParams({ url: targetUrl, strategy });
  params.append('category', 'performance');
  params.append('category', 'accessibility');
  params.append('category', 'best-practices');
  params.append('category', 'seo');
  if (apiKey) params.set('key', apiKey);

  let endpoint = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params.toString()}`;
  let res = await fetchWithRetry(endpoint, undefined, { timeoutMs: 20000, retries: 2 });
  let data = (await res.json()) as PsiResponse;

  if ((!res.ok || data.error) && apiKey && res.status === 403) {
    params.delete('key');
    endpoint = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params.toString()}`;
    res = await fetchWithRetry(endpoint, undefined, { timeoutMs: 20000, retries: 2 });
    data = (await res.json()) as PsiResponse;
  }

  if (!res.ok || data.error || !data.lighthouseResult) {
    return { metrics: null, error: data.error?.message || `PSI HTTP ${res.status}` };
  }
  return { metrics: parseLhr(data.lighthouseResult, strategy) };
}

export async function fetchPageSpeed(targetUrl: string): Promise<PageSpeedResult> {
  const apiKey = process.env.GOOGLE_API_KEY?.trim() || undefined;
  try {
    const [mobileRes, desktopRes] = await Promise.all([
      runPsiStrategy(targetUrl, 'mobile', apiKey).catch((e) => ({
        metrics: null,
        error: e instanceof Error ? e.message : 'Mobile PSI failed',
      })),
      runPsiStrategy(targetUrl, 'desktop', apiKey).catch((e) => ({
        metrics: null,
        error: e instanceof Error ? e.message : 'Desktop PSI failed',
      })),
    ]);

    if (!mobileRes.metrics && !desktopRes.metrics) {
      return {
        available: false,
        reason: mobileRes.error || desktopRes.error || 'PageSpeed Insights unavailable',
        mobile: null,
        desktop: null,
      };
    }

    return {
      available: true,
      mobile: mobileRes.metrics,
      desktop: desktopRes.metrics,
      reason:
        !mobileRes.metrics || !desktopRes.metrics
          ? mobileRes.error || desktopRes.error
          : undefined,
    };
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? err.message : 'PageSpeed request failed',
      mobile: null,
      desktop: null,
    };
  }
}
