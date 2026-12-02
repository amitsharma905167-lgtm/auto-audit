import dns from 'node:dns/promises';
import { ReportSlots } from '../report/types';
import { runDeterministicChecks } from './checks';
import { crawlWebsite } from './crawl';
import { generateGroundedCopy, understandBusinessFromCrawl } from './gemini';
import { mapAuditToReportSlots } from './mapper';
import {
  checkRdapDomain,
  checkSafeBrowsing,
  checkSecurityHeaders,
  checkSslAndRedirect,
  detectTechStack,
  fetchCruxData,
  fetchPageSpeed,
} from './net-checks';
import { fetchSerperResearch } from './serper';
import { AuditLogEntry, RawAuditData } from './types';

export function normalizeUrl(input: string): { url: string; hostname: string } {
  let raw = input.trim();
  if (!raw) {
    throw new Error('Please enter a website URL');
  }
  if (!/^https?:\/\//i.test(raw)) {
    raw = `https://${raw}`;
  }
  const parsed = new URL(raw);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported');
  }
  if (!parsed.hostname.includes('.')) {
    throw new Error(`Invalid domain name: "${parsed.hostname}"`);
  }
  return {
    url: parsed.toString(),
    hostname: parsed.hostname.replace(/^www\./i, '').toLowerCase(),
  };
}

export interface RunAuditInput {
  url: string;
  businessName?: string;
  targetKeyword?: string;
  city?: string;
  onProgress?: (message: string, progress: number) => void;
}

export interface RunAuditOutput {
  rawData: RawAuditData;
  slots: ReportSlots;
  usedGemini: boolean;
}

export async function runFullAudit(input: RunAuditInput): Promise<RunAuditOutput> {
  const { url, hostname } = normalizeUrl(input.url);
  const businessNameInput = (input.businessName || '').trim();
  const targetKeywordInput = (input.targetKeyword || '').trim();
  const cityInput = (input.city || '').trim();
  const logs: AuditLogEntry[] = [];

  const log = (
    step: string,
    status: AuditLogEntry['status'],
    message: string,
    durationMs?: number
  ) => {
    logs.push({
      step,
      status,
      message,
      durationMs,
      timestamp: new Date().toISOString(),
    });
  };

  const progress = (msg: string, pct: number) => {
    input.onProgress?.(msg, pct);
  };

  // Pre-flight DNS verification so broken domains fail fast with a clear message
  progress('Verifying domain reachability…', 5);
  try {
    await dns.lookup(hostname);
  } catch {
    throw new Error(
      `Domain "${hostname}" could not be resolved (DNS lookup failed). Please check the URL and try again.`
    );
  }

  // Stage 1: Multi-page direct crawl
  progress('Crawling website & internal pages…', 15);
  const tCrawl = Date.now();
  const crawlPack = await crawlWebsite(url);
  if (!crawlPack.crawl.available) {
    throw new Error(
      crawlPack.crawl.reason ||
        `Unable to reach ${url}. Verify the site is online and accessible.`
    );
  }
  log(
    'crawl',
    'ok',
    `Crawled ${crawlPack.crawl.finalUrl} (HTTP ${crawlPack.crawl.httpStatus}), +${crawlPack.crawl.internalPagesCrawled.length} internal pages, checked ${crawlPack.crawl.internalLinksChecked} links`,
    Date.now() - tCrawl
  );

  const tech = detectTechStack(crawlPack.rawHtml, crawlPack.responseHeaders);
  log(
    'tech',
    'ok',
    `Detected CMS=[${tech.cms.join(',')}], Analytics=[${tech.analytics.join(',')}]`
  );

  // Stage 2: Gemini Business Understanding (from real crawled text)
  progress('Understanding business profile & search niche…', 35);
  const tUnderstand = Date.now();
  const businessContext = await understandBusinessFromCrawl({
    hostname,
    crawl: crawlPack.crawl,
    businessNameInput,
    targetKeywordInput,
    cityInput,
  });
  log(
    'understand',
    businessContext.usedGemini ? 'ok' : 'skipped',
    `Industry="${businessContext.industry_plural}", keyword="${businessContext.primary_keyword}", location="${businessContext.location || 'global'}"`,
    Date.now() - tUnderstand
  );

  // Stage 3: Parallel external APIs (Serper Search+Places, PageSpeed, SSL, Headers, CrUX, RDAP, Safe Browsing)
  progress('Fetching live Google SERP, Places, PageSpeed & SSL data…', 55);
  const [serperRes, psiRes, cruxRes, sslRes, headersRes, rdapRes, safeRes] = await Promise.all([
    (async () => {
      const t = Date.now();
      const r = await fetchSerperResearch(businessContext, hostname);
      log(
        'serper',
        r.available ? 'ok' : 'skipped',
        r.available
          ? `Query="${r.query}", rank=${r.clientRank ?? 'not top 100'}, comps=${r.topCompetitors.length}, rating=${r.clientRating ?? 'N/A'}`
          : r.reason || 'Serper unavailable',
        Date.now() - t
      );
      return r;
    })(),
    (async () => {
      const t = Date.now();
      const r = await fetchPageSpeed(url);
      log(
        'pagespeed',
        r.available ? 'ok' : 'skipped',
        r.available
          ? `Mobile perf=${r.mobile?.performanceScore ?? 'N/A'}, SEO=${r.mobile?.seoScore ?? 'N/A'}`
          : r.reason || 'PSI unavailable',
        Date.now() - t
      );
      return r;
    })(),
    (async () => {
      const t = Date.now();
      const r = await fetchCruxData(url);
      log(
        'crux',
        r.available ? 'ok' : 'skipped',
        r.available ? `LCP p75=${r.lcpP75Ms}ms` : r.reason || 'No CrUX data',
        Date.now() - t
      );
      return r;
    })(),
    (async () => {
      const t = Date.now();
      const r = await checkSslAndRedirect(url);
      log(
        'ssl',
        r.available ? 'ok' : 'error',
        r.available
          ? `Valid=${r.valid}, expires in ${r.daysRemaining}d`
          : r.reason || 'SSL failed',
        Date.now() - t
      );
      return r;
    })(),
    (async () => {
      const t = Date.now();
      const r = await checkSecurityHeaders(url);
      log(
        'headers',
        r.available ? 'ok' : 'error',
        r.available ? `Score ${r.scoreOutOf6}/6` : r.reason || 'Headers failed',
        Date.now() - t
      );
      return r;
    })(),
    (async () => {
      const t = Date.now();
      const r = await checkRdapDomain(hostname);
      log(
        'rdap',
        r.available ? 'ok' : 'skipped',
        r.available
          ? `Age=${r.domainAgeYears}y, Registrar=${r.registrar}`
          : r.reason || 'RDAP unavailable',
        Date.now() - t
      );
      return r;
    })(),
    (async () => {
      const t = Date.now();
      const r = await checkSafeBrowsing(url);
      log(
        'safebrowsing',
        r.available ? 'ok' : 'skipped',
        r.available ? `Safe=${r.safe}` : r.reason || 'Skipped',
        Date.now() - t
      );
      return r;
    })(),
  ]);

  // Stage 4: Deterministic weighted checks & scoring
  progress('Calculating deterministic audit score & leaks…', 75);
  const { checks, leaks, score } = runDeterministicChecks({
    crawl: crawlPack.crawl,
    ssl: sslRes,
    headers: headersRes,
    pagespeed: psiRes,
    serper: serperRes,
    businessContext,
  });
  log(
    'checks',
    'ok',
    `Score=${score}/100, failed=${leaks.length}/${checks.length} checks`
  );

  const partialRaw: Omit<RawAuditData, 'logs'> = {
    targetUrl: url,
    hostname,
    businessNameInput,
    targetKeywordInput,
    cityInput,
    auditedAt: new Date().toISOString(),
    overallScore: score,
    businessContext,
    checks,
    leaksCount: leaks.length,
    pagespeed: psiRes,
    crux: cruxRes,
    crawl: crawlPack.crawl,
    ssl: sslRes,
    headers: headersRes,
    rdap: rdapRes,
    safeBrowsing: safeRes,
    tech,
    serper: serperRes,
  };

  // Stage 5: Grounded Gemini copywriting (validated JSON slots)
  progress('Writing grounded report copy & mapping 5-page template…', 90);
  const tGem = Date.now();
  const geminiCopy = await generateGroundedCopy(partialRaw, leaks);
  log(
    'gemini',
    geminiCopy.usedGemini ? 'ok' : 'skipped',
    geminiCopy.usedGemini
      ? `Generated grounded slot copy in ${geminiCopy.attempts} attempt(s)`
      : geminiCopy.reason || 'Grounded deterministic fallback copy used',
    Date.now() - tGem
  );

  const rawData: RawAuditData = { ...partialRaw, logs };
  const slots = mapAuditToReportSlots(rawData, geminiCopy);
  progress('Audit complete!', 100);

  return { rawData, slots, usedGemini: geminiCopy.usedGemini };
}
