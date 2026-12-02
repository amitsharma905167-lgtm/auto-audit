import { fitText, SLOT_LIMITS } from '../report/types';
import { fetchWithRetry } from './net-checks';
import {
  BusinessProfileContext,
  CrawlResult,
  DeterministicCheck,
  RawAuditData,
} from './types';

const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.8-flash',
  'gemini-3.5-flash',
  'gemini-flash-latest',
];

async function callGeminiJson<T>(prompt: string, temperature = 0.2): Promise<{ data: T | null; error?: string }> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return { data: null, error: 'GEMINI_API_KEY not configured' };

  let lastError = 'Gemini request failed';
  for (const model of GEMINI_MODELS) {
    try {
      const res = await fetchWithRetry(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature,
            },
          }),
        },
        { timeoutMs: 20000, retries: 1 }
      );
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        error?: { message?: string };
      };
      if (!res.ok || json.error) {
        lastError = json.error?.message || `Gemini HTTP ${res.status}`;
        continue;
      }
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
      if (!rawText) {
        lastError = 'Empty Gemini response';
        continue;
      }
      const cleanJson = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      return { data: JSON.parse(cleanJson) as T };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Gemini request failed';
    }
  }
  return { data: null, error: lastError };
}

export async function understandBusinessFromCrawl(params: {
  hostname: string;
  crawl: CrawlResult;
  businessNameInput?: string;
  targetKeywordInput?: string;
  cityInput?: string;
}): Promise<BusinessProfileContext> {
  const { hostname, crawl, businessNameInput, targetKeywordInput, cityInput } = params;
  const fallbackName =
    businessNameInput?.trim() ||
    crawl.ogSiteName ||
    crawl.title?.split(/[|\-–—]/)[0]?.trim() ||
    hostname;
  const fallbackTopic = (
    crawl.title?.split(/[|\-–—]/)[0] ||
    crawl.h1Texts[0] ||
    fallbackName
  )
    .replace(/[^\w\s&]/g, ' ')
    .replace(/\b(home|welcome|official|website)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const fallbackKw =
    targetKeywordInput?.trim() ||
    [fallbackTopic.split(' ').slice(0, 4).join(' '), cityInput?.trim()].filter(Boolean).join(' ').trim() ||
    hostname;

  const fallback: BusinessProfileContext = {
    business_name: fallbackName,
    industry: 'business',
    industry_plural: 'businesses',
    main_service: fallbackTopic || 'services',
    location: cityInput?.trim() || '',
    country_code: cityInput?.toLowerCase().includes('india') ? 'in' : '',
    audience: 'customers',
    primary_keyword: fallbackKw,
    backup_keywords: [fallbackKw, hostname],
    usedGemini: false,
  };

  if (!crawl.available) return fallback;

  const prompt = `Analyze ONLY this crawled website data and identify the business context in strict JSON.
NEVER invent facts not supported by the text.
Return JSON with exact keys:
{
  "business_name": "exact brand/business name (max 28 chars)",
  "industry": "singular noun e.g. dental clinic, ecommerce store, marketing consultant",
  "industry_plural": "plural noun e.g. dentists, stores, consultants, agencies (max 16 chars)",
  "main_service": "concise main product/service (max 30 chars)",
  "location": "city/country if detected or provided, else empty string",
  "country_code": "2-letter lowercase country code e.g. in, us, uk, au or empty string",
  "audience": "who buys from them e.g. patients, shoppers, B2B founders",
  "primary_keyword": "best high-intent Google search keyword buyers type (<= 34 chars)${targetKeywordInput ? ` — MUST BE: ${targetKeywordInput}` : ''}",
  "backup_keywords": ["backup keyword 1", "backup keyword 2"]
}

CRAWLED DATA:
${JSON.stringify({
  hostname,
  userProvidedName: businessNameInput || null,
  userProvidedKeyword: targetKeywordInput || null,
  userProvidedLocation: cityInput || null,
  title: crawl.title,
  metaDescription: crawl.metaDescription,
  h1: crawl.h1Texts.slice(0, 3),
  h2: crawl.h2Texts.slice(0, 6),
  bodyExcerpt: crawl.bodyExcerpt.slice(0, 1200),
})}`;

  const { data } = await callGeminiJson<Partial<BusinessProfileContext>>(prompt, 0.1);
  if (!data) return fallback;

  return {
    business_name: businessNameInput?.trim() || data.business_name?.trim() || fallback.business_name,
    industry: data.industry?.trim() || fallback.industry,
    industry_plural: data.industry_plural?.trim() || fallback.industry_plural,
    main_service: data.main_service?.trim() || fallback.main_service,
    location: cityInput?.trim() || data.location?.trim() || fallback.location,
    country_code: (data.country_code || fallback.country_code || '').toLowerCase().slice(0, 2),
    audience: data.audience?.trim() || fallback.audience,
    primary_keyword: targetKeywordInput?.trim() || data.primary_keyword?.trim() || fallback.primary_keyword,
    backup_keywords:
      Array.isArray(data.backup_keywords) && data.backup_keywords.length >= 2
        ? [String(data.backup_keywords[0]), String(data.backup_keywords[1])]
        : fallback.backup_keywords,
    usedGemini: true,
  };
}

export interface GeminiSlotCopy {
  usedGemini: boolean;
  attempts: number;
  reason?: string;
  p1_float_2_body: string;
  p3_after_title: string;
  p3_after_desc: string;
  p3_after_cta: string;
  p3_val1_body: string;
  p3_val2_body: string;
  p3_val3_body: string;
  signals: Array<{ title: string; desc: string }>;
  issues: Array<{ title: string; today: string; fix: string }>;
}

function validateCopyLengths(copy: Partial<GeminiSlotCopy>): string[] {
  const errs: string[] = [];
  if (!copy.p3_after_title || copy.p3_after_title.length > SLOT_LIMITS.p3_after_title) {
    errs.push(`p3_after_title must be 1..${SLOT_LIMITS.p3_after_title} chars`);
  }
  if (!copy.p3_after_desc || copy.p3_after_desc.length > SLOT_LIMITS.p3_after_desc) {
    errs.push(`p3_after_desc must be 1..${SLOT_LIMITS.p3_after_desc} chars`);
  }
  if (!copy.p1_float_2_body || copy.p1_float_2_body.length > SLOT_LIMITS.p1_float_2_body) {
    errs.push(`p1_float_2_body must be <=${SLOT_LIMITS.p1_float_2_body} chars`);
  }
  if ((copy.p3_val1_body?.length ?? 0) > SLOT_LIMITS.p3_val_body) errs.push(`p3_val1_body <=${SLOT_LIMITS.p3_val_body}`);
  if ((copy.p3_val2_body?.length ?? 0) > SLOT_LIMITS.p3_val_body) errs.push(`p3_val2_body <=${SLOT_LIMITS.p3_val_body}`);
  if ((copy.p3_val3_body?.length ?? 0) > SLOT_LIMITS.p3_val_body) errs.push(`p3_val3_body <=${SLOT_LIMITS.p3_val_body}`);
  if (Array.isArray(copy.signals)) {
    copy.signals.forEach((s, i) => {
      if ((s.title?.length ?? 0) > SLOT_LIMITS.sig_title) errs.push(`signals[${i}].title <=${SLOT_LIMITS.sig_title}`);
      if ((s.desc?.length ?? 0) > SLOT_LIMITS.sig_desc) errs.push(`signals[${i}].desc <=${SLOT_LIMITS.sig_desc}`);
    });
  }
  if (Array.isArray(copy.issues)) {
    copy.issues.forEach((it, i) => {
      if ((it.title?.length ?? 0) > SLOT_LIMITS.issue_title) errs.push(`issues[${i}].title <=${SLOT_LIMITS.issue_title}`);
      if ((it.today?.length ?? 0) > SLOT_LIMITS.issue_today) errs.push(`issues[${i}].today <=${SLOT_LIMITS.issue_today}`);
      if ((it.fix?.length ?? 0) > SLOT_LIMITS.issue_fix) errs.push(`issues[${i}].fix <=${SLOT_LIMITS.issue_fix}`);
    });
  }
  return errs;
}

export async function generateGroundedCopy(
  raw: Omit<RawAuditData, 'logs'>,
  leaks: DeterministicCheck[],
  overflowCorrections?: string[]
): Promise<GeminiSlotCopy> {
  const ctx = raw.businessContext;
  const loc = ctx.location ? ` · ${ctx.location}` : '';
  const fallback: GeminiSlotCopy = {
    usedGemini: false,
    attempts: 0,
    p1_float_2_body: fitText(`${ctx.main_service}${loc} · enquiry lost`, SLOT_LIMITS.p1_float_2_body),
    p3_after_title: fitText(`${ctx.business_name} · ${ctx.main_service}${loc}`, SLOT_LIMITS.p3_after_title),
    p3_after_desc: fitText(`Clear ${ctx.main_service} solutions & quick enquiry.`, SLOT_LIMITS.p3_after_desc),
    p3_after_cta: /clinic|dentist|doctor/i.test(ctx.industry)
      ? 'Book Visit'
      : /shop|store|ecommerce/i.test(ctx.industry)
      ? 'Shop Now'
      : 'Book a Call',
    p3_val1_body: fitText(`Rank where high-intent ${ctx.audience} search without ad spend.`, 80),
    p3_val2_body: fitText(`Higher visibility turns visits into real enquiries and revenue.`, 80),
    p3_val3_body: fitText(`Rich snippets and trust proof make ${ctx.business_name} stand out.`, 80),
    signals: leaks.slice(0, 3).map((l) => ({
      title: fitText(l.title, SLOT_LIMITS.sig_title),
      desc: fitText(l.today, SLOT_LIMITS.sig_desc),
    })),
    issues: leaks.slice(0, 6).map((l) => ({
      title: fitText(l.title, SLOT_LIMITS.issue_title),
      today: fitText(l.today, SLOT_LIMITS.issue_today),
      fix: fitText(l.fix, SLOT_LIMITS.issue_fix),
    })),
  };

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return { ...fallback, reason: 'GEMINI_API_KEY not configured' };
  }

  const factsPayload = {
    hostname: raw.hostname,
    business: ctx,
    score: raw.overallScore,
    leaksCount: leaks.length,
    topLeaks: leaks.slice(0, 6).map((l) => ({
      title: l.title,
      evidence: l.evidence,
      today: l.today,
      fix: l.fix,
      impact: l.impact,
    })),
    crawlTitle: raw.crawl.title,
    crawlMeta: raw.crawl.metaDescription,
    serperRank: raw.serper.clientRank,
    clientRating: raw.serper.clientRating,
    clientReviews: raw.serper.clientReviewCount,
    topCompetitor: raw.serper.topCompetitors[0]?.name || null,
  };

  let validationHint = overflowCorrections?.length
    ? `PREVIOUS RENDER OVERFLOWED IN THESE SLOTS — MAKE THEM SHORTER: ${overflowCorrections.join(', ')}`
    : '';
  let lastReason = '';

  for (let attempt = 1; attempt <= 3; attempt++) {
    const prompt = `You are a sharp digital marketing audit copywriter matching the punchy, direct tone of a high-converting agency audit PDF.
STRICT TRUTH RULES:
1. Use ONLY the facts in COLLECTED_FACTS. NEVER invent numbers, review counts, fake clients, or prices.
2. NEVER mention "Achhar Sharma", "NP Digital", "54", "85+", or "4.9" unless actually in COLLECTED_FACTS.
3. Respect EVERY max character limit strictly. ${validationHint}

Return valid JSON ONLY with these exact keys and max lengths:
{
  "p1_float_2_body": "max 50 chars — short realistic scenario e.g. '${ctx.main_service}${loc} · went elsewhere'",
  "p3_after_title": "max 60 chars — improved SEO title for ${ctx.business_name}",
  "p3_after_desc": "max 74 chars — crisp meta description for ${ctx.business_name}",
  "p3_after_cta": "max 15 chars — e.g. 'Book a Call', 'Get a Quote', or 'Book Visit'",
  "p3_val1_body": "max 80 chars — Marketing benefit tailored to ${ctx.industry}",
  "p3_val2_body": "max 80 chars — Revenue/enquiries benefit tailored to ${ctx.industry}",
  "p3_val3_body": "max 80 chars — Google visibility benefit tailored to ${ctx.industry}",
  "signals": [ exactly ${Math.min(3, leaks.length)} items for topLeaks[0..2], each {"title":"max 26 chars","desc":"max 100 chars citing exact evidence"} ],
  "issues": [ exactly ${Math.min(6, leaks.length)} items for topLeaks[0..5], each {"title":"max 30 chars","today":"max 65 chars factual evidence","fix":"max 65 chars concrete fix"} ]
}

COLLECTED_FACTS:
${JSON.stringify(factsPayload)}`;

    const { data, error } = await callGeminiJson<Partial<GeminiSlotCopy>>(prompt, 0.2);
    if (!data) {
      lastReason = error || 'Gemini JSON parse failed';
      continue;
    }
    const errs = validateCopyLengths(data);
    if (errs.length === 0 && Array.isArray(data.signals) && Array.isArray(data.issues)) {
      return {
        usedGemini: true,
        attempts: attempt,
        p1_float_2_body: data.p1_float_2_body || fallback.p1_float_2_body,
        p3_after_title: data.p3_after_title || fallback.p3_after_title,
        p3_after_desc: data.p3_after_desc || fallback.p3_after_desc,
        p3_after_cta: data.p3_after_cta || fallback.p3_after_cta,
        p3_val1_body: data.p3_val1_body || fallback.p3_val1_body,
        p3_val2_body: data.p3_val2_body || fallback.p3_val2_body,
        p3_val3_body: data.p3_val3_body || fallback.p3_val3_body,
        signals: data.signals,
        issues: data.issues,
      };
    }
    validationHint = `PREVIOUS OUTPUT FAILED LENGTH LIMITS (${errs.join('; ')}). SHORTEN THOSE FIELDS STRICTLY.`;
    lastReason = errs.join('; ');
  }

  return { ...fallback, attempts: 3, reason: lastReason || 'Fallback used after validation retries' };
}
