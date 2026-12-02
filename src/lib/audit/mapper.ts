import { CompetitorSlot, enforceReportSlotLimits, IssueFixSlot, ReportSlots, SignalCardSlot } from '../report/types';
import { GeminiSlotCopy } from './gemini';
import { DeterministicCheck, RawAuditData, SerperCompetitor } from './types';

function formatCompetitor(c: SerperCompetitor | undefined, serperAvailable: boolean): CompetitorSlot {
  if (!c) {
    return {
      domain: serperAvailable ? 'Not available' : 'Search unavailable',
      title: serperAvailable ? 'No verified competitor returned' : 'Serper API data unavailable',
      meta: 'Unavailable',
      stars: '',
    };
  }

  const hasRating = typeof c.rating === 'number' && !Number.isNaN(c.rating);
  const stars = hasRating ? '★★★★★' : '';
  const ratingPart = hasRating
    ? `${c.rating!.toFixed(1)}${c.reviewCount ? ` (${c.reviewCount})` : ''}`
    : '';
  const openPart = c.openNow === true ? 'Open now' : '';
  const meta =
    [ratingPart, openPart].filter(Boolean).join(' · ') || 'Top organic search result';

  return {
    domain: c.domain,
    title: `${c.name} · ${c.shortType}`,
    meta,
    stars,
  };
}

function buildSignalSlot(
  leak: DeterministicCheck | undefined,
  geminiSig: { title: string; desc: string } | undefined
): SignalCardSlot {
  if (!leak) {
    return { title: '', desc: '', impact: 0, hidden: true };
  }
  return {
    title: geminiSig?.title?.trim() || leak.title,
    desc: geminiSig?.desc?.trim() || leak.today,
    impact: leak.impact,
    hidden: false,
  };
}

const PASSED_CHECK_DISPLAY: Record<string, { title: string; passNote: string }> = {
  missing_or_weak_title: { title: 'SEO page title optimized', passNote: 'Clear, search-ready homepage title tag active.' },
  missing_meta_description: { title: 'Meta description active', passNote: 'Well-sized summary shown cleanly in Google snippets.' },
  h1_missing_or_multiple: { title: 'Single H1 structure clean', passNote: 'Proper single main H1 heading structure in place.' },
  h1_typo_or_missing_keyword: { title: 'Clear H1 headline focus', passNote: 'Primary headline reads cleanly without typos.' },
  no_org_or_local_schema: { title: 'Organization schema active', passNote: 'Structured Schema.org entity markup detected.' },
  no_review_schema: { title: 'Rich Schema markup active', passNote: 'Structured rich-snippet markup configured cleanly.' },
  images_missing_alt: { title: 'Image alt attributes clean', passNote: 'Core homepage images include descriptive alt text.' },
  no_homepage_enquiry_form: { title: 'Lead capture path ready', passNote: 'Conversion forms available directly for prospects.' },
  weak_cta_or_no_phone_whatsapp: { title: 'Clear conversion CTAs', passNote: 'Strong above-the-fold calls to action detected.' },
  no_booking_widget: { title: 'Action flow configured', passNote: 'Direct buyer action steps present on site.' },
  weak_trust_signals: { title: 'Social proof present', passNote: 'Customer proof or verification signals active.' },
  no_gbp_presence: { title: 'Google profile verified', passNote: 'Matched cleanly on Google Business Profile.' },
  slow_pagespeed_mobile: { title: 'Mobile speed healthy', passNote: 'Mobile performance passes threshold cleanly.' },
  ssl_or_https_issue: { title: 'HTTPS & SSL secured', passNote: 'Valid TLS certificate and clean HTTPS redirect.' },
  missing_viewport: { title: 'Mobile viewport responsive', passNote: 'Mobile scaling viewport tag properly configured.' },
  missing_canonical: { title: 'Canonical URL tag active', passNote: 'Self-referencing canonical tag prevents duplicates.' },
  missing_robots_or_sitemap: { title: 'Robots & XML sitemap ready', passNote: 'Crawl directives and sitemap properly published.' },
  broken_internal_links: { title: 'Internal links healthy', passNote: 'All crawled internal navigation links returned 200 OK.' },
  weak_security_headers: { title: 'Security headers configured', passNote: 'Key HTTP security response headers active.' },
};

function buildIssueSlot(
  leak: DeterministicCheck | undefined,
  geminiIssue: { title: string; today: string; fix: string } | undefined,
  passedCheck?: DeterministicCheck
): IssueFixSlot {
  if (!leak) {
    if (passedCheck) {
      const cleanPass = PASSED_CHECK_DISPLAY[passedCheck.id];
      return {
        title: cleanPass?.title || 'Technical check passed',
        today: cleanPass?.passNote || 'Configured cleanly on live site.',
        fix: 'Passing cleanly — maintain current setup.',
        hidden: false,
        passed: true,
      };
    }
    return { title: '', today: '', fix: '', hidden: true };
  }
  return {
    title: geminiIssue?.title?.trim() || leak.title,
    today: geminiIssue?.today?.trim() || leak.today,
    fix: geminiIssue?.fix?.trim() || leak.fix,
    hidden: false,
    passed: false,
  };
}

export function mapAuditToReportSlots(raw: RawAuditData, gemini: GeminiSlotCopy): ReportSlots {
  const ctx = raw.businessContext;
  const c = raw.crawl;
  const leaks = raw.checks.filter((chk) => !chk.pass);
  const leaksCount = raw.leaksCount;
  const visibleLeaksCount = Math.min(6, leaksCount);

  const clientName = ctx.business_name || raw.businessNameInput || raw.hostname;
  const now = new Date(raw.auditedAt || Date.now());
  const monthYear = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();

  const comps = raw.serper.topCompetitors || [];
  const comp1Raw = comps[0];
  const comp1 = formatCompetitor(comp1Raw, raw.serper.available);
  const comp2 = formatCompetitor(comps[1], raw.serper.available);
  const comp3 = formatCompetitor(comps[2], raw.serper.available);

  const searchQuery = raw.serper.query || ctx.primary_keyword || raw.hostname;

  const clientRank = raw.serper.clientRank;
  const p1ClientStatus = !raw.serper.available
    ? 'Live search ranking unavailable'
    : clientRank === null
      ? 'Not in top 100 · buyers miss you'
      : clientRank <= 3
        ? `Ranking #${clientRank} on Google`
        : `Ranked #${clientRank} · below top 3 pack`;

  const p2ClientSerpNote = !raw.serper.available
    ? 'Live search visibility unavailable'
    : clientRank === null
      ? 'Not visible for this search · page 2+'
      : clientRank <= 3
        ? `Visible at #${clientRank} for target search`
        : `Ranked #${clientRank} · competitors win clicks`;

  const p1PhoneCta = comp1Raw
    ? comp1Raw.phone
      ? `Call ${comp1Raw.name}`
      : `Visit ${comp1Raw.domain}`
    : 'Competitor unavailable';

  const compWithRating = comps.find((x) => typeof x.rating === 'number');
  const p1Float1Title = leaksCount > 0 ? 'Missed enquiry' : 'Search presence';
  const p1Float1Body =
    leaksCount > 0 && comp1Raw
      ? comp1Raw.phone
        ? `A customer called ${comp1Raw.name} instead.`
        : `A customer visited ${comp1Raw.domain} instead.`
      : leaksCount > 0
        ? `${leaksCount} conversion gaps slow down enquiries.`
        : `${clientName} captures core enquiries cleanly.`;

  const p1Float3Title = compWithRating
    ? 'Competitor proof'
    : raw.serper.clientRating !== null
      ? 'Google rating'
      : 'Trust signal check';
  const p1Float3Body = compWithRating
    ? `${compWithRating.name} · ${compWithRating.rating!.toFixed(1)}★${compWithRating.reviewCount ? ` (${compWithRating.reviewCount} reviews)` : ''}`
    : raw.serper.clientRating !== null
      ? `${clientName} · ${raw.serper.clientRating.toFixed(1)}★ (${raw.serper.clientReviewCount ?? 0} reviews)`
      : c.hasReviewSchema
        ? `Review schema active · ${ctx.location || raw.hostname}`
        : `No Review schema · ${ctx.location || raw.hostname}`;

  const timelineBadge =
    leaksCount === 0
      ? 'WELL OPTIMIZED'
      : leaksCount <= 3
        ? 'FIXABLE IN 4 WEEKS'
        : leaksCount <= 6
          ? 'FIXABLE IN 6 WEEKS'
          : 'FIXABLE IN 8 WEEKS';

  // Real Page 2 KPI cards derived from deterministic checks + crawl
  const h1CountCheck = raw.checks.find((x) => x.id === 'h1_missing_or_multiple');
  const h1KwCheck = raw.checks.find((x) => x.id === 'h1_typo_or_missing_keyword');
  const h1Failed =
    (h1CountCheck && !h1CountCheck.pass ? h1CountCheck : null) ||
    (h1KwCheck && !h1KwCheck.pass ? h1KwCheck : null);
  const kpi1Value = c.available ? String(c.formsCount) : 'N/A';
  const kpi1Label = c.available
    ? c.formsCount === 0
      ? 'quote / contact forms on homepage'
      : 'lead capture forms on homepage'
    : 'crawl data unavailable';
  const kpi1Bad = c.available ? c.formsCount === 0 : true;

  const kpi2Value = c.available ? String(c.h1Count) : 'N/A';
  const kpi2Label = !c.available
    ? 'crawl data unavailable'
    : h1Failed
      ? h1Failed.evidence
      : 'clean H1 heading on homepage';
  const kpi2Bad = c.available ? Boolean(h1Failed) : true;

  const kpi3Value = c.available
    ? String(c.hasReviewSchema ? Math.max(1, c.schemaTypes.length) : 0)
    : 'N/A';
  const kpi3Label = c.available
    ? c.hasReviewSchema
      ? 'Schema.org blocks incl. Review'
      : 'Review / AggregateRating schema markup'
    : 'crawl data unavailable';
  const kpi3Bad = c.available ? !c.hasReviewSchema : true;

  const kpi4Value = c.available ? String(c.imagesMissingAlt) : 'N/A';
  const kpi4Label = c.available
    ? 'homepage images missing alt text'
    : 'crawl data unavailable';
  const kpi4Bad = c.available ? c.imagesMissingAlt > 2 : true;

  // Page 3 SERP preview (strictly factual ratings)
  const hasRealClientRating = typeof raw.serper.clientRating === 'number';
  const p3AfterStars = hasRealClientRating ? '★★★★★' : '';
  const p3AfterRating = hasRealClientRating
    ? `${raw.serper.clientRating!.toFixed(1)} · ${raw.serper.clientReviewCount ?? 0} Google reviews · Verified`
    : `Verified ${ctx.industry} · ${ctx.location || raw.hostname}`;

  const p4FixStars = hasRealClientRating ? '★★★★★' : '';
  const p4FixRating = hasRealClientRating
    ? `${raw.serper.clientRating!.toFixed(1)} · ${raw.serper.clientReviewCount ?? 0} Google reviews`
    : c.hasTestimonials
      ? 'Client testimonials verified'
      : `Verified ${raw.hostname}`;

  const p4FixCta = /clinic|dentist|doctor|medical/i.test(ctx.industry)
    ? 'Book Appointment'
    : /shop|store|ecommerce|brand/i.test(ctx.industry)
      ? 'Shop Bestsellers Now'
      : 'Book Free Strategy Call';

  const p4FixBtn2 = c.phones.length > 0 ? 'Call now' : c.whatsappLinks.length > 0 ? 'WhatsApp' : 'Contact us';

  const rawSlots: ReportSlots = {
    client_name: clientName,
    client_domain: raw.hostname,
    client_domain_upper: raw.hostname.toUpperCase(),
    audit_month_year: `AUDIT · ${monthYear}`,

    p1_eyebrow_domain: `WEBSITE & SEO AUDIT · ${raw.hostname.toUpperCase()}`,
    leaks_count: String(leaksCount),
    visible_leaks_count: visibleLeaksCount,
    p1_lead_pre: 'We found',
    p1_lead_bold: `${leaksCount} ${leaksCount === 1 ? 'leak' : 'leaks'}`,
    p1_lead_post:
      leaksCount === 0
        ? `across ${clientName}'s site checks. Core SEO and conversion basics pass.`
        : `quietly costing ${clientName} enquiries every week. All fixable.`,
    overall_score: String(raw.overallScore),
    score_is_good: raw.overallScore >= 75,
    p1_search_query: searchQuery,
    comp1,
    comp2,
    comp3,
    p1_client_status: p1ClientStatus,
    p1_phone_cta: p1PhoneCta,
    p1_float_1_title: p1Float1Title,
    p1_float_1_body: p1Float1Body,
    p1_float_2_title: leaksCount > 0 ? 'Enquiry lost' : 'Conversion path',
    p1_float_2_body: gemini.p1_float_2_body,
    p1_float_3_title: p1Float3Title,
    p1_float_3_body: p1Float3Body,
    p1_leaks_badge: `${leaksCount} ${leaksCount === 1 ? 'LEAK FOUND' : 'LEAKS FOUND'}`,

    p2_headline_line1: `They aren't better ${ctx.industry_plural}.`,
    p2_industry_plural: ctx.industry_plural,
    p2_step1_sub: `“${searchQuery}”`,
    p2_step2_sub: 'Sees 3 results and a map',
    p2_step3_sub: 'Never reaches page 2',
    p2_client_serp_note: p2ClientSerpNote,
    kpi1_value: kpi1Value,
    kpi1_label: kpi1Label,
    kpi1_bad: kpi1Bad,
    kpi2_value: kpi2Value,
    kpi2_label: kpi2Label,
    kpi2_bad: kpi2Bad,
    kpi3_value: kpi3Value,
    kpi3_label: kpi3Label,
    kpi3_bad: kpi3Bad,
    kpi4_value: kpi4Value,
    kpi4_label: kpi4Label,
    kpi4_bad: kpi4Bad,
    p2_timeline_badge: timelineBadge,

    p3_subtitle_pre:
      leaksCount >= 3
        ? 'Three missing signals are keeping'
        : leaksCount > 0
          ? 'Key missing signals are holding'
          : 'Strong technical signals keep',
    p3_subtitle_domain: raw.hostname,
    p3_subtitle_post: leaksCount > 0 ? 'out of the results.' : 'competitive in search.',
    sig1: buildSignalSlot(leaks[0], gemini.signals[0]),
    sig2: buildSignalSlot(leaks[1], gemini.signals[1]),
    sig3: buildSignalSlot(leaks[2], gemini.signals[2]),
    p3_today_title: c.title || clientName,
    p3_today_desc:
      c.metaDescription ||
      (c.bodyExcerpt ? c.bodyExcerpt.slice(0, 112) : 'No meta description found on homepage.'),
    p3_today_issues:
      leaksCount > 0
        ? leaks
            .slice(0, 3)
            .map((l) => l.shortTag.toLowerCase())
            .join(' · ')
        : 'title & meta active · clean snippet',
    p3_after_title: gemini.p3_after_title,
    p3_after_stars: p3AfterStars,
    p3_after_rating: p3AfterRating,
    p3_after_desc: gemini.p3_after_desc,
    p3_after_cta: gemini.p3_after_cta,
    p3_after_benefits: `${ctx.main_service} · instant action · trust proof`,
    p3_val1_body: gemini.p3_val1_body,
    p3_val2_body: gemini.p3_val2_body,
    p3_val3_body: gemini.p3_val3_body,

    client_desktop_screenshot: c.desktopScreenshotDataUrl || '',
    client_mobile_screenshot: c.mobileScreenshotDataUrl || '',
    p4_browser_callout: leaks[0]?.shortTag || 'SEO CHECK PASSED',
    p4_fix_cta: p4FixCta,
    p4_fix_stars: p4FixStars,
    p4_fix_rating: p4FixRating,
    p4_fix_btn2: p4FixBtn2,
    issue1: buildIssueSlot(leaks[0], gemini.issues[0], raw.checks.filter((x) => x.pass)[0]),
    issue2: buildIssueSlot(leaks[1], gemini.issues[1], raw.checks.filter((x) => x.pass)[Math.max(0, 1 - leaks.length)]),
    issue3: buildIssueSlot(leaks[2], gemini.issues[2], raw.checks.filter((x) => x.pass)[Math.max(0, 2 - leaks.length)]),
    issue4: buildIssueSlot(leaks[3], gemini.issues[3], raw.checks.filter((x) => x.pass)[Math.max(0, 3 - leaks.length)]),
    issue5: buildIssueSlot(leaks[4], gemini.issues[4], raw.checks.filter((x) => x.pass)[Math.max(0, 4 - leaks.length)]),
    issue6: buildIssueSlot(leaks[5], gemini.issues[5], raw.checks.filter((x) => x.pass)[Math.max(0, 5 - leaks.length)]),
  };

  return enforceReportSlotLimits(rawSlots);
}
