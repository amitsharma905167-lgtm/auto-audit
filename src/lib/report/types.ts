export interface ReportTeamMember {
  role: string;
  name: string;
  bio: string;
  photoUrl: string;
  support: Array<{
    title: string;
    photoUrl: string;
  }>;
}

export interface AgencySettingsData {
  agency_name: string;
  agency_tagline: string;
  agency_logo_url: string;
  agency_email: string;
  agency_phone: string;
  agency_website: string;
  p5_team_subtitle: string;
  team: [ReportTeamMember, ReportTeamMember, ReportTeamMember];
}

export interface CompetitorSlot {
  domain: string;
  title: string;
  meta: string;
  stars?: string;
}

export interface SignalCardSlot {
  title: string;
  desc: string;
  impact: number; // 0..10 (0 = hidden)
  hidden?: boolean;
}

export interface IssueFixSlot {
  title: string;
  today: string;
  fix: string;
  hidden?: boolean;
  passed?: boolean;
}

export interface ReportSlots {
  // Meta & Client
  client_name: string;
  client_domain: string;
  client_domain_upper: string;
  audit_month_year: string;

  // Page 1
  p1_eyebrow_domain: string;
  leaks_count: string;
  visible_leaks_count: number;
  p1_lead_pre: string;
  p1_lead_bold: string;
  p1_lead_post: string;
  overall_score: string;
  score_is_good: boolean;
  p1_search_query: string;
  comp1: CompetitorSlot;
  comp2: CompetitorSlot;
  comp3: CompetitorSlot;
  p1_client_status: string;
  p1_phone_cta: string;
  p1_float_1_title: string;
  p1_float_1_body: string;
  p1_float_2_title: string;
  p1_float_2_body: string;
  p1_float_3_title: string;
  p1_float_3_body: string;
  p1_leaks_badge: string;

  // Page 2
  p2_headline_line1: string;
  p2_industry_plural: string;
  p2_step1_sub: string;
  p2_step2_sub: string;
  p2_step3_sub: string;
  p2_client_serp_note: string;
  kpi1_value: string;
  kpi1_label: string;
  kpi1_bad: boolean;
  kpi2_value: string;
  kpi2_label: string;
  kpi2_bad: boolean;
  kpi3_value: string;
  kpi3_label: string;
  kpi3_bad: boolean;
  kpi4_value: string;
  kpi4_label: string;
  kpi4_bad: boolean;
  p2_timeline_badge: string;

  // Page 3
  p3_subtitle_pre: string;
  p3_subtitle_domain: string;
  p3_subtitle_post: string;
  sig1: SignalCardSlot;
  sig2: SignalCardSlot;
  sig3: SignalCardSlot;
  p3_today_title: string;
  p3_today_desc: string;
  p3_today_issues: string;
  p3_after_title: string;
  p3_after_stars: string;
  p3_after_rating: string;
  p3_after_desc: string;
  p3_after_cta: string;
  p3_after_benefits: string;
  p3_val1_body: string;
  p3_val2_body: string;
  p3_val3_body: string;

  // Page 4
  client_desktop_screenshot: string; // data URL or empty for clean gradient fallback
  client_mobile_screenshot: string;  // data URL or empty for clean gradient fallback
  p4_browser_callout: string;
  p4_fix_cta: string;
  p4_fix_stars: string;
  p4_fix_rating: string;
  p4_fix_btn2: string;
  issue1: IssueFixSlot;
  issue2: IssueFixSlot;
  issue3: IssueFixSlot;
  issue4: IssueFixSlot;
  issue5: IssueFixSlot;
  issue6: IssueFixSlot;
}

export const SLOT_LIMITS = {
  agency_name: 36,
  agency_tagline: 44,
  agency_email: 32,
  agency_phone: 22,
  agency_website: 32,
  p5_team_subtitle: 92,
  team_bio: 86,
  client_name: 28,
  client_domain: 30,
  p1_eyebrow_domain: 48,
  p1_search_query: 34,
  comp_domain: 28,
  comp_title: 40,
  comp_meta: 30,
  p1_client_status: 34,
  p1_phone_cta: 24,
  p1_float_1_title: 20,
  p1_float_1_body: 48,
  p1_float_2_title: 22,
  p1_float_2_body: 52,
  p1_float_3_title: 20,
  p1_float_3_body: 46,
  p1_leaks_badge: 16,
  audit_month_year: 24,
  p2_headline_line1: 32,
  p2_step_sub: 38,
  p2_client_serp_note: 45,
  kpi_value: 4,
  kpi_label: 44,
  p2_timeline_badge: 20,
  sig_title: 26,
  sig_desc: 105,
  p3_today_title: 48,
  p3_today_desc: 115,
  p3_today_issues: 46,
  p3_after_title: 62,
  p3_after_rating: 52,
  p3_after_desc: 75,
  p3_after_cta: 15,
  p3_after_benefits: 46,
  p3_val_body: 88,
  p4_browser_callout: 20,
  p4_fix_cta: 24,
  p4_fix_rating: 28,
  p4_fix_btn2: 14,
  issue_title: 32,
  issue_today: 68,
  issue_fix: 68,
} as const;

export function fitText(value: string | undefined | null, maxChars: number, fallback = 'Not available'): string {
  const clean = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback.slice(0, maxChars);
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, Math.max(1, maxChars - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > maxChars * 0.55 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.replace(/[.,;:\-|–—\s]+$/, '')}…`;
}

export function enforceReportSlotLimits(slots: ReportSlots): ReportSlots {
  return {
    ...slots,
    client_name: fitText(slots.client_name, SLOT_LIMITS.client_name, 'Client'),
    client_domain: fitText(slots.client_domain, SLOT_LIMITS.client_domain, 'example.com'),
    client_domain_upper: fitText(slots.client_domain_upper, SLOT_LIMITS.client_domain, 'EXAMPLE.COM'),
    audit_month_year: fitText(slots.audit_month_year, SLOT_LIMITS.audit_month_year, 'AUDIT · CURRENT'),
    p1_eyebrow_domain: fitText(slots.p1_eyebrow_domain, SLOT_LIMITS.p1_eyebrow_domain, 'WEBSITE & SEO AUDIT'),
    leaks_count: fitText(slots.leaks_count, 3, '0'),
    p1_lead_pre: fitText(slots.p1_lead_pre, 20, 'We found'),
    p1_lead_bold: fitText(slots.p1_lead_bold, 15, '0 leaks'),
    p1_lead_post: fitText(slots.p1_lead_post, 82, 'quietly costing enquiries every week. All fixable.'),
    overall_score: fitText(slots.overall_score, 3, 'N/A'),
    p1_search_query: fitText(slots.p1_search_query, SLOT_LIMITS.p1_search_query, 'business search'),
    comp1: {
      domain: fitText(slots.comp1.domain, SLOT_LIMITS.comp_domain, 'Not available'),
      title: fitText(slots.comp1.title, SLOT_LIMITS.comp_title, 'Search preview unavailable'),
      meta: fitText(slots.comp1.meta, SLOT_LIMITS.comp_meta, 'Not available'),
      stars: slots.comp1.stars ?? '',
    },
    comp2: {
      domain: fitText(slots.comp2.domain, SLOT_LIMITS.comp_domain, 'Not available'),
      title: fitText(slots.comp2.title, SLOT_LIMITS.comp_title, 'Search preview unavailable'),
      meta: fitText(slots.comp2.meta, SLOT_LIMITS.comp_meta, 'Not available'),
      stars: slots.comp2.stars ?? '',
    },
    comp3: {
      domain: fitText(slots.comp3.domain, SLOT_LIMITS.comp_domain, 'Not available'),
      title: fitText(slots.comp3.title, SLOT_LIMITS.comp_title, 'Search preview unavailable'),
      meta: fitText(slots.comp3.meta, SLOT_LIMITS.comp_meta, 'Not available'),
      stars: slots.comp3.stars ?? '',
    },
    p1_client_status: fitText(slots.p1_client_status, SLOT_LIMITS.p1_client_status, 'Not in top results'),
    p1_phone_cta: fitText(slots.p1_phone_cta, SLOT_LIMITS.p1_phone_cta, 'Visit Top Result'),
    p1_float_1_title: fitText(slots.p1_float_1_title, SLOT_LIMITS.p1_float_1_title, 'Audit signal'),
    p1_float_1_body: fitText(slots.p1_float_1_body, SLOT_LIMITS.p1_float_1_body, 'Not available'),
    p1_float_2_title: fitText(slots.p1_float_2_title, SLOT_LIMITS.p1_float_2_title, 'Lead capture'),
    p1_float_2_body: fitText(slots.p1_float_2_body, SLOT_LIMITS.p1_float_2_body, 'Not available'),
    p1_float_3_title: fitText(slots.p1_float_3_title, SLOT_LIMITS.p1_float_3_title, 'Google presence'),
    p1_float_3_body: fitText(slots.p1_float_3_body, SLOT_LIMITS.p1_float_3_body, 'Not available'),
    p1_leaks_badge: fitText(slots.p1_leaks_badge, SLOT_LIMITS.p1_leaks_badge, 'AUDIT COMPLETE'),
    p2_headline_line1: fitText(slots.p2_headline_line1, SLOT_LIMITS.p2_headline_line1, "They aren't better businesses."),
    p2_industry_plural: fitText(slots.p2_industry_plural, 24, 'businesses'),
    p2_step1_sub: fitText(slots.p2_step1_sub, SLOT_LIMITS.p2_step_sub, 'Searches your service'),
    p2_step2_sub: fitText(slots.p2_step2_sub, SLOT_LIMITS.p2_step_sub, 'Sees 3 results and a map'),
    p2_step3_sub: fitText(slots.p2_step3_sub, SLOT_LIMITS.p2_step_sub, 'Never reaches page 2'),
    p2_client_serp_note: fitText(slots.p2_client_serp_note, SLOT_LIMITS.p2_client_serp_note, 'Not visible in top 3 results'),
    kpi1_value: fitText(slots.kpi1_value, SLOT_LIMITS.kpi_value, 'N/A'),
    kpi1_label: fitText(slots.kpi1_label, SLOT_LIMITS.kpi_label, 'forms on homepage'),
    kpi2_value: fitText(slots.kpi2_value, SLOT_LIMITS.kpi_value, 'N/A'),
    kpi2_label: fitText(slots.kpi2_label, SLOT_LIMITS.kpi_label, 'H1 headings found'),
    kpi3_value: fitText(slots.kpi3_value, SLOT_LIMITS.kpi_value, 'N/A'),
    kpi3_label: fitText(slots.kpi3_label, SLOT_LIMITS.kpi_label, 'Schema.org blocks'),
    kpi4_value: fitText(slots.kpi4_value, SLOT_LIMITS.kpi_value, 'N/A'),
    kpi4_label: fitText(slots.kpi4_label, SLOT_LIMITS.kpi_label, 'images missing alt text'),
    p2_timeline_badge: fitText(slots.p2_timeline_badge, SLOT_LIMITS.p2_timeline_badge, 'FIXABLE IN 6 WEEKS'),
    p3_subtitle_pre: fitText(slots.p3_subtitle_pre, 40, 'Three missing signals are keeping'),
    p3_subtitle_domain: fitText(slots.p3_subtitle_domain, SLOT_LIMITS.client_domain, 'example.com'),
    p3_subtitle_post: fitText(slots.p3_subtitle_post, 30, 'out of the results.'),
    sig1: slots.sig1.hidden ? { ...slots.sig1, title: '', desc: '', impact: 0 } : { title: fitText(slots.sig1.title, SLOT_LIMITS.sig_title), desc: fitText(slots.sig1.desc, SLOT_LIMITS.sig_desc), impact: Math.min(10, Math.max(1, Math.round(slots.sig1.impact || 7))) },
    sig2: slots.sig2.hidden ? { ...slots.sig2, title: '', desc: '', impact: 0 } : { title: fitText(slots.sig2.title, SLOT_LIMITS.sig_title), desc: fitText(slots.sig2.desc, SLOT_LIMITS.sig_desc), impact: Math.min(10, Math.max(1, Math.round(slots.sig2.impact || 7))) },
    sig3: slots.sig3.hidden ? { ...slots.sig3, title: '', desc: '', impact: 0 } : { title: fitText(slots.sig3.title, SLOT_LIMITS.sig_title), desc: fitText(slots.sig3.desc, SLOT_LIMITS.sig_desc), impact: Math.min(10, Math.max(1, Math.round(slots.sig3.impact || 7))) },
    p3_today_title: fitText(slots.p3_today_title, SLOT_LIMITS.p3_today_title, 'Missing title tag'),
    p3_today_desc: fitText(slots.p3_today_desc, SLOT_LIMITS.p3_today_desc, 'No meta description found on homepage.'),
    p3_today_issues: fitText(slots.p3_today_issues, SLOT_LIMITS.p3_today_issues, 'Missing signals'),
    p3_after_title: fitText(slots.p3_after_title, SLOT_LIMITS.p3_after_title, 'Optimized Title'),
    p3_after_stars: fitText(slots.p3_after_stars, 5, ''),
    p3_after_rating: fitText(slots.p3_after_rating, SLOT_LIMITS.p3_after_rating, 'Verified business profile'),
    p3_after_desc: fitText(slots.p3_after_desc, SLOT_LIMITS.p3_after_desc, 'Clear value proposition and call to action.'),
    p3_after_cta: fitText(slots.p3_after_cta, SLOT_LIMITS.p3_after_cta, 'Book a Call'),
    p3_after_benefits: fitText(slots.p3_after_benefits, SLOT_LIMITS.p3_after_benefits, 'Clear title · schema · 1-click CTA'),
    p3_val1_body: fitText(slots.p3_val1_body, SLOT_LIMITS.p3_val_body, 'Show up where high-intent buyers search without paying per click.'),
    p3_val2_body: fitText(slots.p3_val2_body, SLOT_LIMITS.p3_val_body, 'Every ranking gained turns organic visits into booked enquiries.'),
    p3_val3_body: fitText(slots.p3_val3_body, SLOT_LIMITS.p3_val_body, 'Rich snippets and clear trust signals make you the obvious choice.'),
    p4_browser_callout: fitText(slots.p4_browser_callout, SLOT_LIMITS.p4_browser_callout, 'AUDIT CHECK'),
    p4_fix_cta: fitText(slots.p4_fix_cta, SLOT_LIMITS.p4_fix_cta, 'Book Free Strategy Call'),
    p4_fix_stars: fitText(slots.p4_fix_stars, 5, ''),
    p4_fix_rating: fitText(slots.p4_fix_rating, SLOT_LIMITS.p4_fix_rating, 'Google Business opportunity'),
    p4_fix_btn2: fitText(slots.p4_fix_btn2, SLOT_LIMITS.p4_fix_btn2, 'Call now'),
    issue1: slots.issue1.hidden ? { ...slots.issue1, title: '', today: '', fix: '' } : { title: fitText(slots.issue1.title, SLOT_LIMITS.issue_title), today: fitText(slots.issue1.today, SLOT_LIMITS.issue_today), fix: fitText(slots.issue1.fix, SLOT_LIMITS.issue_fix), passed: Boolean(slots.issue1.passed) },
    issue2: slots.issue2.hidden ? { ...slots.issue2, title: '', today: '', fix: '' } : { title: fitText(slots.issue2.title, SLOT_LIMITS.issue_title), today: fitText(slots.issue2.today, SLOT_LIMITS.issue_today), fix: fitText(slots.issue2.fix, SLOT_LIMITS.issue_fix), passed: Boolean(slots.issue2.passed) },
    issue3: slots.issue3.hidden ? { ...slots.issue3, title: '', today: '', fix: '' } : { title: fitText(slots.issue3.title, SLOT_LIMITS.issue_title), today: fitText(slots.issue3.today, SLOT_LIMITS.issue_today), fix: fitText(slots.issue3.fix, SLOT_LIMITS.issue_fix), passed: Boolean(slots.issue3.passed) },
    issue4: slots.issue4.hidden ? { ...slots.issue4, title: '', today: '', fix: '' } : { title: fitText(slots.issue4.title, SLOT_LIMITS.issue_title), today: fitText(slots.issue4.today, SLOT_LIMITS.issue_today), fix: fitText(slots.issue4.fix, SLOT_LIMITS.issue_fix), passed: Boolean(slots.issue4.passed) },
    issue5: slots.issue5.hidden ? { ...slots.issue5, title: '', today: '', fix: '' } : { title: fitText(slots.issue5.title, SLOT_LIMITS.issue_title), today: fitText(slots.issue5.today, SLOT_LIMITS.issue_today), fix: fitText(slots.issue5.fix, SLOT_LIMITS.issue_fix), passed: Boolean(slots.issue5.passed) },
    issue6: slots.issue6.hidden ? { ...slots.issue6, title: '', today: '', fix: '' } : { title: fitText(slots.issue6.title, SLOT_LIMITS.issue_title), today: fitText(slots.issue6.today, SLOT_LIMITS.issue_today), fix: fitText(slots.issue6.fix, SLOT_LIMITS.issue_fix), passed: Boolean(slots.issue6.passed) },
  };
}
