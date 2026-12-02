import { fetchWithRetry } from './net-checks';
import { BusinessProfileContext, SerperCompetitor, SerperResult } from './types';

const EXCLUDED_DOMAINS = new Set([
  'justdial.com',
  'indiamart.com',
  'sulekha.com',
  'clutch.co',
  'goodfirms.co',
  'designrush.com',
  'sortlist.com',
  'yelp.com',
  'yellowpages.com',
  'zocdoc.com',
  'practo.com',
  'lybrate.com',
  'healthgrades.com',
  'trustpilot.com',
  'g2.com',
  'capterra.com',
  'upwork.com',
  'fiverr.com',
  'freelancer.com',
  'wikipedia.org',
  'en.wikipedia.org',
  'reddit.com',
  'quora.com',
  'youtube.com',
  'facebook.com',
  'instagram.com',
  'linkedin.com',
  'x.com',
  'twitter.com',
  'pinterest.com',
  'medium.com',
  'forbes.com',
  'timesofindia.indiatimes.com',
  'google.com',
  'sites.google.com',
  'business.site',
  'linktr.ee',
  'wixsite.com',
  'play.google.com',
  'apps.apple.com',
]);

function isDirectoryOrListicle(domain: string, title: string): boolean {
  const clean = domain.replace(/^www\./i, '').toLowerCase();
  if (EXCLUDED_DOMAINS.has(clean)) return true;
  if ([...EXCLUDED_DOMAINS].some((d) => clean.endsWith(`.${d}`))) return true;
  if (/\b(top\s+\d+|best\s+\d+|\d+\s+best|list\s+of|directory|near\s+me\s*-\s*yelp)\b/i.test(title)) {
    return true;
  }
  return false;
}

function cleanCompetitorName(rawTitle: string, domain: string): string {
  const part = rawTitle.split(/\s*[|\-–—:]\s*/)[0]?.trim();
  if (part && part.length >= 2 && part.length <= 24) return part;
  if (part && part.length > 24) {
    const words = part.split(/\s+/).slice(0, 3).join(' ');
    if (words.length <= 24) return words;
  }
  const hostCore = domain.split('.')[0];
  return hostCore.charAt(0).toUpperCase() + hostCore.slice(1);
}

export async function fetchSerperResearch(
  ctx: BusinessProfileContext,
  auditHostname: string
): Promise<SerperResult> {
  const apiKey = (process.env.SERPER_API_KEY || '').trim();
  const cleanHost = auditHostname.replace(/^www\./i, '').toLowerCase();
  const query = ctx.primary_keyword || `${ctx.main_service} ${ctx.location}`.trim();

  if (!apiKey) {
    return {
      available: false,
      reason: 'SERPER_API_KEY not configured',
      query,
      clientRank: null,
      clientPlacesFound: false,
      clientRating: null,
      clientReviewCount: null,
      clientMapsTitle: null,
      topCompetitors: [],
    };
  }

  const headers = {
    'X-API-KEY': apiKey,
    'Content-Type': 'application/json',
  };

  try {
    const searchPayload: Record<string, unknown> = { q: query, num: 100 };
    if (ctx.country_code) searchPayload.gl = ctx.country_code.toLowerCase();
    if (ctx.location) searchPayload.location = ctx.location;

    const clientPlacesQuery = [ctx.business_name, ctx.location].filter(Boolean).join(' ').trim();
    const nichePlacesQuery = query;

    // Run organic search (top 100) + niche places + client places lookup in parallel
    const [searchRes, nichePlacesRes, clientPlacesRes] = await Promise.all([
      fetchWithRetry(
        'https://google.serper.dev/search',
        { method: 'POST', headers, body: JSON.stringify(searchPayload) },
        { timeoutMs: 20000, retries: 2 }
      ),
      fetchWithRetry(
        'https://google.serper.dev/places',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            q: nichePlacesQuery,
            ...(ctx.country_code ? { gl: ctx.country_code.toLowerCase() } : {}),
          }),
        },
        { timeoutMs: 20000, retries: 1 }
      ).catch(() => null),
      fetchWithRetry(
        'https://google.serper.dev/places',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ q: clientPlacesQuery }),
        },
        { timeoutMs: 20000, retries: 1 }
      ).catch(() => null),
    ]);

    const searchJson = (await searchRes.json()) as {
      organic?: Array<{ position?: number; title?: string; link?: string; snippet?: string }>;
      message?: string;
    };

    const nichePlacesJson = nichePlacesRes?.ok
      ? ((await nichePlacesRes.json()) as {
          places?: Array<{
            position?: number;
            title?: string;
            website?: string;
            rating?: number;
            ratingCount?: number;
            category?: string;
            phoneNumber?: string;
            openingHours?: string;
          }>;
        })
      : { places: [] };

    const clientPlacesJson = clientPlacesRes?.ok
      ? ((await clientPlacesRes.json()) as {
          places?: Array<{
            title?: string;
            website?: string;
            rating?: number;
            ratingCount?: number;
          }>;
        })
      : { places: [] };

    if (!searchRes.ok) {
      return {
        available: false,
        reason: searchJson.message || `Serper HTTP ${searchRes.status}`,
        query,
        clientRank: null,
        clientPlacesFound: false,
        clientRating: null,
        clientReviewCount: null,
        clientMapsTitle: null,
        topCompetitors: [],
        rawSearch: searchJson,
      };
    }

    // Match client's own Google Business Profile cleanly
    const matchedClientPlace = (clientPlacesJson.places ?? []).find((p) => {
      if (p.website) {
        try {
          const ph = new URL(p.website).hostname.replace(/^www\./i, '').toLowerCase();
          if (ph === cleanHost || ph.endsWith(`.${cleanHost}`)) return true;
        } catch {
          // ignore
        }
      }
      return Boolean(
        p.title &&
          ctx.business_name &&
          p.title.toLowerCase().includes(ctx.business_name.toLowerCase().split(' ')[0]) &&
          ctx.business_name.length >= 3
      );
    });

    // Find client rank in top 100 organic results
    const organic = searchJson.organic ?? [];
    let clientRank: number | null = null;
    for (const item of organic) {
      if (!item.link) continue;
      try {
        const d = new URL(item.link).hostname.replace(/^www\./i, '').toLowerCase();
        if (d === cleanHost || d.endsWith(`.${cleanHost}`)) {
          clientRank = item.position ?? null;
          break;
        }
      } catch {
        continue;
      }
    }

    // Build places lookup map by domain for enriching organic competitors with real ratings
    const placesByDomain = new Map<string, NonNullable<typeof nichePlacesJson.places>[number]>();
    for (const p of nichePlacesJson.places ?? []) {
      if (!p.website) continue;
      try {
        const pd = new URL(p.website).hostname.replace(/^www\./i, '').toLowerCase();
        placesByDomain.set(pd, p);
      } catch {
        // ignore
      }
    }

    const topCompetitors: SerperCompetitor[] = [];
    const seen = new Set<string>();

    const isOnlineOnlyModel = /saas|software|platform|fintech|payment|ecommerce|e-commerce|store|shop|blog|publisher|media|news|app/i.test(
      `${ctx.industry} ${ctx.main_service}`
    );

    // First prefer places results only if this is a local/physical service business with city
    if (!isOnlineOnlyModel && ctx.location && (nichePlacesJson.places?.length ?? 0) >= 3) {
      for (const p of nichePlacesJson.places ?? []) {
        if (!p.website || !p.title) continue;
        let domain = '';
        try {
          domain = new URL(p.website).hostname.replace(/^www\./i, '').toLowerCase();
        } catch {
          continue;
        }
        if (domain === cleanHost || seen.has(domain) || isDirectoryOrListicle(domain, p.title)) continue;
        seen.add(domain);
        topCompetitors.push({
          position: p.position ?? topCompetitors.length + 1,
          domain,
          name: cleanCompetitorName(p.title, domain),
          shortType: p.category || ctx.main_service || 'Business',
          title: p.title,
          link: p.website,
          snippet: p.category || '',
          rating: typeof p.rating === 'number' ? p.rating : null,
          reviewCount: typeof p.ratingCount === 'number' ? p.ratingCount : null,
          openNow: p.openingHours ? /open/i.test(p.openingHours) : null,
          phone: p.phoneNumber ?? null,
        });
        if (topCompetitors.length >= 3) break;
      }
    }

    // Fill remaining slots from filtered Google organic results
    for (const item of organic) {
      if (topCompetitors.length >= 3) break;
      if (!item.link || !item.title) continue;
      let domain = '';
      try {
        domain = new URL(item.link).hostname.replace(/^www\./i, '').toLowerCase();
      } catch {
        continue;
      }
      if (domain === cleanHost || seen.has(domain) || isDirectoryOrListicle(domain, item.title)) continue;
      seen.add(domain);
      const placeMatch = placesByDomain.get(domain);
      const titleParts = item.title.split(/\s*[|\-–—:]\s*/).map((s) => s.trim()).filter(Boolean);
      const organicSubtitle = titleParts[1] && titleParts[1].length <= 20 ? titleParts[1] : ctx.industry;
      topCompetitors.push({
        position: item.position ?? topCompetitors.length + 1,
        domain,
        name: cleanCompetitorName(item.title, domain),
        shortType: placeMatch?.category || organicSubtitle || 'Competitor',
        title: item.title,
        link: item.link,
        snippet: item.snippet || '',
        rating: typeof placeMatch?.rating === 'number' ? placeMatch.rating : null,
        reviewCount: typeof placeMatch?.ratingCount === 'number' ? placeMatch.ratingCount : null,
        openNow: placeMatch?.openingHours ? /open/i.test(placeMatch.openingHours) : null,
        phone: placeMatch?.phoneNumber ?? null,
      });
    }

    return {
      available: true,
      query,
      clientRank,
      clientPlacesFound: Boolean(matchedClientPlace),
      clientRating: typeof matchedClientPlace?.rating === 'number' ? matchedClientPlace.rating : null,
      clientReviewCount:
        typeof matchedClientPlace?.ratingCount === 'number' ? matchedClientPlace.ratingCount : null,
      clientMapsTitle: matchedClientPlace?.title ?? null,
      topCompetitors,
      rawSearch: { ...searchJson, organic: organic.slice(0, 15) },
      rawPlaces: { nichePlaces: nichePlacesJson, clientPlaces: clientPlacesJson },
    };
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? err.message : 'Serper search failed',
      query,
      clientRank: null,
      clientPlacesFound: false,
      clientRating: null,
      clientReviewCount: null,
      clientMapsTitle: null,
      topCompetitors: [],
    };
  }
}
