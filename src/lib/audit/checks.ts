import {
  BusinessProfileContext,
  CrawlResult,
  DeterministicCheck,
  PageSpeedResult,
  SecurityHeadersResult,
  SerperResult,
  SslResult,
} from './types';

export const AUDIT_SCORE_WEIGHTS = {
  missing_or_weak_title: 7,
  missing_meta_description: 7,
  h1_missing_or_multiple: 8,
  h1_typo_or_missing_keyword: 7,
  no_org_or_local_schema: 6,
  no_review_schema: 8,
  images_missing_alt: 6,
  no_homepage_enquiry_form: 10,
  weak_cta_or_no_phone_whatsapp: 6,
  no_booking_widget: 7,
  weak_trust_signals: 7,
  no_gbp_presence: 8,
  slow_pagespeed_mobile: 9,
  ssl_or_https_issue: 10,
  missing_viewport: 8,
  missing_canonical: 4,
  missing_robots_or_sitemap: 5,
  broken_internal_links: 6,
  weak_security_headers: 4,
} as const;

function detectJoinedWordTypo(text: string): string | null {
  const words = text.split(/\s+/);
  for (const w of words) {
    const clean = w.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '');
    if (
      /^[A-Z][a-z]{1,}[A-Z][a-z]{1,}$/.test(clean) &&
      !/^(WordPress|YouTube|JavaScript|LinkedIn|HubSpot|iPhone|eCommerce)$/i.test(clean)
    ) {
      return clean;
    }
  }
  return null;
}

export function runDeterministicChecks(params: {
  crawl: CrawlResult;
  ssl: SslResult;
  headers: SecurityHeadersResult;
  pagespeed: PageSpeedResult;
  serper: SerperResult;
  businessContext: BusinessProfileContext;
}): { checks: DeterministicCheck[]; leaks: DeterministicCheck[]; score: number } {
  const { crawl, ssl, headers, pagespeed, serper, businessContext } = params;
  const checks: DeterministicCheck[] = [];

  if (!crawl.available) {
    checks.push({
      id: 'ssl_or_https_issue',
      pass: ssl.valid,
      title: ssl.valid ? 'SSL certificate valid' : 'Site unreachable or SSL error',
      evidence: crawl.reason || 'Homepage HTML could not be fetched',
      impact: 10,
      weight: AUDIT_SCORE_WEIGHTS.ssl_or_https_issue,
      shortTag: 'SITE UNREACHABLE',
      today: crawl.reason || 'Website returned an HTTP/network error during crawl.',
      fix: 'Verify DNS, SSL certificate, and server availability.',
    });
    const score = ssl.valid ? 50 : 20;
    return { checks, leaks: checks.filter((c) => !c.pass), score };
  }

  const industryStr = `${businessContext.industry} ${businessContext.main_service}`.toLowerCase();
  const isEcommerce = /ecommerce|e-commerce|footwear|apparel|retail|shop|store/.test(industryStr);
  const isSaasOrTech = /saas|software|platform|fintech|payment|api|cloud|tech/.test(industryStr);
  const isPublisherOrBlog = /blog|publisher|media|news|magazine|journal/.test(industryStr);
  const isLocalService = !isEcommerce && !isSaasOrTech && !isPublisherOrBlog;

  // 1. Title tag
  const titleLen = crawl.title?.length ?? 0;
  const titleWeak = !crawl.title || titleLen < 18 || titleLen > 75;
  checks.push({
    id: 'missing_or_weak_title',
    pass: !titleWeak,
    title: !crawl.title ? 'Missing page title tag' : 'Title tag lacks optimization',
    evidence: crawl.title ? `Title is ${titleLen} chars: "${crawl.title.slice(0, 48)}"` : 'No <title> tag found on homepage',
    impact: 8,
    weight: AUDIT_SCORE_WEIGHTS.missing_or_weak_title,
    shortTag: 'WEAK TITLE TAG',
    today: crawl.title ? `Title is ${titleLen} chars: "${crawl.title.slice(0, 42)}"` : 'Homepage has no <title> tag.',
    fix: `Use 50-60 char title with "${businessContext.primary_keyword.slice(0, 26)}".`,
  });

  // 2. Meta description
  const metaLen = crawl.metaDescription?.length ?? 0;
  const metaBad = !crawl.metaDescription || metaLen < 60;
  checks.push({
    id: 'missing_meta_description',
    pass: !metaBad,
    title: !crawl.metaDescription ? 'Missing meta description' : 'Short meta description',
    evidence: crawl.metaDescription
      ? `Meta description is ${metaLen} chars`
      : 'No meta description tag detected on homepage',
    impact: 7,
    weight: AUDIT_SCORE_WEIGHTS.missing_meta_description,
    shortTag: 'NO META DESC',
    today: crawl.metaDescription
      ? `Meta desc only ${metaLen} chars (target 140-155).`
      : 'No meta description tag detected on homepage.',
    fix: 'Write 145-char benefit summary with clear call to action.',
  });

  // 3. H1 count (0 or >1)
  checks.push({
    id: 'h1_missing_or_multiple',
    pass: crawl.h1Count === 1,
    title: crawl.h1Count === 0 ? 'Missing main H1 heading' : 'Multiple H1 headings found',
    evidence: `${crawl.h1Count} H1 heading tag(s) found on homepage`,
    impact: 8,
    weight: AUDIT_SCORE_WEIGHTS.h1_missing_or_multiple,
    shortTag: crawl.h1Count === 0 ? 'MISSING H1 TAG' : 'MULTIPLE H1 TAGS',
    today:
      crawl.h1Count === 0
        ? '0 H1 headings found on homepage.'
        : `${crawl.h1Count} H1 tags compete on homepage (best: 1).`,
    fix: 'Use 1 primary H1 targeting your core service & location.',
  });

  // 4. H1 typo or missing keyword (brand headlines with primary service pass unless joined typo)
  const h1Text = crawl.h1Texts[0] || '';
  const typoWord = h1Text ? detectJoinedWordTypo(h1Text) : null;
  const kwTokens = `${businessContext.primary_keyword} ${businessContext.main_service}`
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3);
  const h1Lower = h1Text.toLowerCase();
  const bodySnippetLower = `${crawl.title || ''} ${crawl.h2Texts.join(' ')}`.toLowerCase();
  const hasKwInH1OrHero =
    kwTokens.length > 0 &&
    (kwTokens.some((tok) => h1Lower.includes(tok)) || kwTokens.some((tok) => bodySnippetLower.includes(tok)));
  const h1ContentBad = Boolean(typoWord) || (crawl.h1Count > 0 && !hasKwInH1OrHero);
  checks.push({
    id: 'h1_typo_or_missing_keyword',
    pass: !h1ContentBad,
    title: typoWord ? 'Copy typo in main H1 tag' : 'H1 lacks target keywords',
    evidence: typoWord
      ? `H1 "${h1Text}" contains joined word "${typoWord}"`
      : `H1 "${h1Text.slice(0, 48)}" lacks keyword "${businessContext.primary_keyword}"`,
    impact: 9,
    weight: AUDIT_SCORE_WEIGHTS.h1_typo_or_missing_keyword,
    shortTag: typoWord ? 'H1 COPY TYPO' : 'WEAK H1 HEADING',
    today: typoWord
      ? `H1 reads '${typoWord}' joined without space.`
      : `H1 lacks "${businessContext.primary_keyword.slice(0, 30)}" search intent.`,
    fix: `Rewrite H1 with clean spacing + "${businessContext.main_service.slice(0, 26)}".`,
  });

  // 5. Organization / LocalBusiness / Product Schema
  checks.push({
    id: 'no_org_or_local_schema',
    pass: crawl.hasOrgOrLocalSchema || (isEcommerce && crawl.schemaTypes.includes('Product')),
    title: isLocalService ? 'No LocalBusiness schema' : 'No Organization schema',
    evidence:
      crawl.schemaTypes.length > 0
        ? `Only ${crawl.schemaTypes.slice(0, 3).join(', ')} schema found`
        : 'No Schema.org Organization or LocalBusiness markup found',
    impact: 7,
    weight: AUDIT_SCORE_WEIGHTS.no_org_or_local_schema,
    shortTag: 'NO ENTITY SCHEMA',
    today: crawl.schemaTypes.length
      ? `Only ${crawl.schemaTypes.slice(0, 2).join(', ')} schema found.`
      : 'No JSON-LD Organization/LocalBusiness schema found.',
    fix: 'Add JSON-LD Organization / LocalBusiness + Service schema.',
  });

  // 6. Review / AggregateRating Schema (expected for local service, clinic & ecommerce; SaaS/B2B can satisfy with FAQ/Org rich schema)
  const reviewSchemaOk =
    crawl.hasReviewSchema || ((isSaasOrTech || isPublisherOrBlog) && crawl.hasOrgOrLocalSchema && crawl.hasFaqOrServiceSchema);
  checks.push({
    id: 'no_review_schema',
    pass: reviewSchemaOk,
    title: 'No Review / Rating schema',
    evidence: crawl.hasTestimonials
      ? 'Testimonials appear on page, but 0 Review schema blocks found'
      : '0 Schema.org Review or AggregateRating tags detected',
    impact: 8,
    weight: AUDIT_SCORE_WEIGHTS.no_review_schema,
    shortTag: 'NO REVIEW SCHEMA',
    today: crawl.hasTestimonials
      ? 'Testimonials exist on site, but Google sees 0 Review schema.'
      : '0 Schema.org Review or AggregateRating tags detected.',
    fix: 'Add Schema.org Review & AggregateRating JSON-LD markup.',
  });

  // 7. Images missing alt text (allow <= 2 minor decorative icons on large pages without failing)
  checks.push({
    id: 'images_missing_alt',
    pass: crawl.imagesMissingAlt <= 2,
    title: 'Missing image Alt text',
    evidence: `${crawl.imagesMissingAlt} of ${crawl.totalImages} homepage images lack alt text`,
    impact: crawl.imagesMissingAlt >= 5 ? 8 : 7,
    weight: AUDIT_SCORE_WEIGHTS.images_missing_alt,
    shortTag: 'MISSING ALT TEXT',
    today: `${crawl.imagesMissingAlt} of ${crawl.totalImages} homepage images lack descriptive alt tags.`,
    fix: 'Add keyword-relevant alt attributes to all site images.',
  });

  // 8. Quote / Enquiry form on homepage (or subpage form/CTA funnel on enterprise SaaS)
  const formOk = crawl.formsCount > 0 || ((isSaasOrTech || isEcommerce) && crawl.internalFormsCount > 0 && crawl.hasAboveFoldCta);
  checks.push({
    id: 'no_homepage_enquiry_form',
    pass: formOk,
    title: 'No quote form on homepage',
    evidence: `${crawl.formsCount} enquiry forms on homepage (${crawl.internalFormsCount} on inner pages)`,
    impact: 10,
    weight: AUDIT_SCORE_WEIGHTS.no_homepage_enquiry_form,
    shortTag: 'NO QUOTE FORM',
    today: '0 enquiry forms on homepage; visitors must hunt to contact.',
    fix: 'Add 3-field hero enquiry form + sticky CTA button.',
  });

  // 9. CTA / Phone / WhatsApp
  const hasContactChannel = crawl.phones.length > 0 || crawl.whatsappLinks.length > 0;
  const ctaPassed = isLocalService
    ? crawl.hasAboveFoldCta && hasContactChannel
    : crawl.hasAboveFoldCta && crawl.ctaTexts.length >= 2;
  checks.push({
    id: 'weak_cta_or_no_phone_whatsapp',
    pass: ctaPassed,
    title: isLocalService ? 'Missing click-to-call / WhatsApp' : 'Weak above-the-fold CTA',
    evidence: !hasContactChannel && isLocalService
      ? `${crawl.ctaTexts.length} buttons found, 0 clickable phone or WhatsApp links`
      : 'Above-the-fold primary conversion CTA is weak or missing',
    impact: 7,
    weight: AUDIT_SCORE_WEIGHTS.weak_cta_or_no_phone_whatsapp,
    shortTag: 'WEAK MOBILE CTA',
    today: !hasContactChannel && isLocalService
      ? 'No clickable tel: phone or WhatsApp link found.'
      : 'No sticky click-to-call CTA above the fold.',
    fix: isLocalService
      ? 'Add sticky click-to-call + WhatsApp quick-chat bar.'
      : 'Add clear high-contrast CTA button above the fold.',
  });

  // 10. Instant booking widget (only expected for service/consultation/clinic/agency sites)
  checks.push({
    id: 'no_booking_widget',
    pass: !isLocalService || crawl.hasBookingWidget,
    title: 'No instant booking widget',
    evidence: 'No Calendly, Cal.com, or instant call scheduler detected on site',
    impact: 8,
    weight: AUDIT_SCORE_WEIGHTS.no_booking_widget,
    shortTag: 'NO BOOKING WIDGET',
    today: 'Prospects have no 1-click booking calendar; must wait for email.',
    fix: 'Embed 1-click Calendly / Cal.com booking widget.',
  });

  // 11. Trust signals (testimonials / case studies / external review links)
  const hasTrust =
    crawl.externalReviewLinks.length > 0 || (crawl.hasTestimonials && crawl.hasCaseStudies);
  checks.push({
    id: 'weak_trust_signals',
    pass: hasTrust,
    title: 'Weak external trust proof',
    evidence:
      crawl.externalReviewLinks.length === 0
        ? 'No external Google, Clutch, or Trustpilot review links detected'
        : 'Missing verified client testimonials or case study proof',
    impact: 7,
    weight: AUDIT_SCORE_WEIGHTS.weak_trust_signals,
    shortTag: 'WEAK TRUST PROOF',
    today:
      crawl.externalReviewLinks.length === 0
        ? 'No external Google/Clutch/Trustpilot verification links found.'
        : 'Missing dedicated case studies or verified testimonials.',
    fix: 'Link verified Google/Clutch reviews + client proof above fold.',
  });

  // 12. Google Business Profile (for local businesses when Serper ran)
  if (serper.available && isLocalService) {
    checks.push({
      id: 'no_gbp_presence',
      pass: serper.clientPlacesFound,
      title: 'No Google Business Profile',
      evidence: serper.clientPlacesFound
        ? `Google Business Profile active (${serper.clientRating ?? 'verified'})`
        : `No Google Business Profile matched for "${businessContext.business_name}"`,
      impact: 8,
      weight: AUDIT_SCORE_WEIGHTS.no_gbp_presence,
      shortTag: 'NO GOOGLE MAPS',
      today: 'Not appearing in Google Maps pack for local/brand searches.',
      fix: 'Claim, verify & optimize Google Business Profile + reviews.',
    });
  }

  // 13. PageSpeed Mobile (evaluated only if real PSI data returned!)
  if (pagespeed.available && pagespeed.mobile && pagespeed.mobile.performanceScore !== null) {
    const perf = pagespeed.mobile.performanceScore;
    const lcp = pagespeed.mobile.lcpDisplay;
    checks.push({
      id: 'slow_pagespeed_mobile',
      pass: perf >= 70,
      title: 'Slow mobile PageSpeed score',
      evidence: `Mobile score ${perf}/100${lcp ? `, LCP ${lcp}` : ''}`,
      impact: perf < 50 ? 9 : 8,
      weight: AUDIT_SCORE_WEIGHTS.slow_pagespeed_mobile,
      shortTag: 'SLOW MOBILE LOAD',
      today: `Mobile PageSpeed is ${perf}/100${lcp ? ` (LCP ${lcp})` : ''}.`,
      fix: 'Optimize hero images, defer unused JS & enable caching.',
    });
  }

  // 14. SSL & HTTPS redirect
  const sslOk = ssl.available ? ssl.valid && ssl.httpRedirectsToHttps !== false : true;
  checks.push({
    id: 'ssl_or_https_issue',
    pass: sslOk,
    title: 'HTTPS / SSL redirect gap',
    evidence: !ssl.valid
      ? 'SSL certificate missing or expired'
      : ssl.httpRedirectsToHttps === false
        ? 'HTTP does not redirect cleanly to HTTPS'
        : 'HTTPS and TLS certificate verified',
    impact: 10,
    weight: AUDIT_SCORE_WEIGHTS.ssl_or_https_issue,
    shortTag: 'SSL / HTTPS ISSUE',
    today: !ssl.valid ? 'SSL certificate is invalid or expired.' : 'HTTP does not cleanly redirect to HTTPS.',
    fix: 'Install valid TLS certificate and enforce 301 HTTPS redirect.',
  });

  // 15. Viewport
  checks.push({
    id: 'missing_viewport',
    pass: crawl.hasViewport,
    title: 'Missing mobile viewport tag',
    evidence: crawl.hasViewport ? 'Responsive viewport tag active' : 'No mobile viewport meta tag detected',
    impact: 8,
    weight: AUDIT_SCORE_WEIGHTS.missing_viewport,
    shortTag: 'NOT MOBILE READY',
    today: 'No <meta name="viewport"> tag detected for mobile screens.',
    fix: 'Add responsive viewport meta tag and fix mobile layout.',
  });

  // 16. Canonical
  checks.push({
    id: 'missing_canonical',
    pass: Boolean(crawl.canonical),
    title: 'Missing canonical URL tag',
    evidence: crawl.canonical ? `Canonical URL set to ${crawl.canonical}` : 'No rel="canonical" link tag found',
    impact: 5,
    weight: AUDIT_SCORE_WEIGHTS.missing_canonical,
    shortTag: 'NO CANONICAL TAG',
    today: 'No rel="canonical" link tag found on homepage.',
    fix: 'Add self-referencing canonical tag to prevent duplicate URLs.',
  });

  // 17. Robots & Sitemap
  checks.push({
    id: 'missing_robots_or_sitemap',
    pass: crawl.hasRobotsTxt && crawl.hasSitemapXml,
    title: 'Missing robots or sitemap',
    evidence: `robots.txt ${crawl.hasRobotsTxt ? 'present' : 'missing'}, XML sitemap ${crawl.hasSitemapXml ? 'present' : 'missing'}`,
    impact: 6,
    weight: AUDIT_SCORE_WEIGHTS.missing_robots_or_sitemap,
    shortTag: 'MISSING SITEMAP',
    today: `robots.txt: ${crawl.hasRobotsTxt ? 'OK' : 'Missing'} · sitemap.xml: ${crawl.hasSitemapXml ? 'OK' : 'Missing'}.`,
    fix: 'Publish XML sitemap & clean robots.txt in Search Console.',
  });

  // 18. Broken internal links
  checks.push({
    id: 'broken_internal_links',
    pass: crawl.brokenInternalLinks.length === 0,
    title: 'Broken internal links found',
    evidence: `${crawl.brokenInternalLinks.length} broken link(s) out of ${crawl.internalLinksChecked} checked`,
    impact: 7,
    weight: AUDIT_SCORE_WEIGHTS.broken_internal_links,
    shortTag: 'BROKEN LINKS',
    today: `${crawl.brokenInternalLinks.length} internal page(s) returned 4xx/error status.`,
    fix: 'Fix or 301-redirect broken internal links.',
  });

  // 19. Security headers
  checks.push({
    id: 'weak_security_headers',
    pass: !headers.available || headers.scoreOutOf6 >= 3,
    title: 'Weak HTTP security headers',
    evidence: `${headers.scoreOutOf6} of 6 recommended security headers present`,
    impact: 5,
    weight: AUDIT_SCORE_WEIGHTS.weak_security_headers,
    shortTag: 'WEAK HEADERS',
    today: `Only ${headers.scoreOutOf6}/6 security headers set (missing HSTS/CSP).`,
    fix: 'Configure HSTS, CSP, X-Frame-Options & X-Content-Type-Options.',
  });

  const failed = checks
    .filter((c) => !c.pass)
    .sort((a, b) => b.impact - a.impact || b.weight - a.weight);
  const subtracted = failed.reduce((sum, c) => sum + c.weight, 0);
  const score = Math.max(0, Math.min(100, 100 - subtracted));

  return { checks, leaks: failed, score };
}
