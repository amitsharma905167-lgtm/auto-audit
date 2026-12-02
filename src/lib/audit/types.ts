export interface AuditLogEntry {
  step: string;
  status: 'ok' | 'skipped' | 'error';
  message: string;
  durationMs?: number;
  timestamp: string;
}

export interface PageSpeedMetrics {
  strategy: 'mobile' | 'desktop';
  performanceScore: number | null;
  accessibilityScore: number | null;
  bestPracticesScore: number | null;
  seoScore: number | null;
  lcpMs: number | null;
  lcpDisplay: string | null;
  clsValue: number | null;
  clsDisplay: string | null;
  inpMs: number | null;
  fcpMs: number | null;
  fcpDisplay: string | null;
  ttfbMs: number | null;
  opportunities: Array<{ id: string; title: string; displayValue?: string; savingsMs?: number }>;
  screenshotDataUrl?: string | null;
  raw?: unknown;
}

export interface PageSpeedResult {
  available: boolean;
  reason?: string;
  mobile: PageSpeedMetrics | null;
  desktop: PageSpeedMetrics | null;
}

export interface CruxResult {
  available: boolean;
  reason?: string;
  lcpP75Ms: number | null;
  clsP75: number | null;
  inpP75Ms: number | null;
  fcpP75Ms: number | null;
  ttfbP75Ms: number | null;
  raw?: unknown;
}

export interface InternalPageSummary {
  url: string;
  title: string | null;
  h1: string | null;
  hasForm: boolean;
  hasTestimonials: boolean;
  hasCaseStudies: boolean;
  externalReviewLinks: string[];
}

export interface CrawlResult {
  available: boolean;
  reason?: string;
  finalUrl: string;
  httpStatus: number | null;
  title: string | null;
  metaDescription: string | null;
  canonical: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogSiteName: string | null;
  faviconUrl: string | null;
  hasViewport: boolean;
  h1Count: number;
  h1Texts: string[];
  h2Count: number;
  h2Texts: string[];
  bodyExcerpt: string;
  totalImages: number;
  imagesMissingAlt: number;
  formsCount: number;
  internalFormsCount: number;
  hasContactForm: boolean;
  hasStickyCta: boolean;
  hasAboveFoldCta: boolean;
  hasBookingWidget: boolean;
  bookingProviders: string[];
  ctaTexts: string[];
  phones: string[];
  emails: string[];
  whatsappLinks: string[];
  socialLinks: Record<string, string[]>;
  schemaTypes: string[];
  hasOrgOrLocalSchema: boolean;
  hasReviewSchema: boolean;
  hasFaqOrServiceSchema: boolean;
  hasTestimonials: boolean;
  hasCaseStudies: boolean;
  externalReviewLinks: string[];
  hasRobotsTxt: boolean;
  hasSitemapXml: boolean;
  internalPagesCrawled: InternalPageSummary[];
  internalLinksChecked: number;
  brokenInternalLinks: Array<{ url: string; status: number | string }>;
  htmlSizeBytes: number;
  requestCount: number | null;
  measuredTtfbMs: number | null;
  measuredFcpMs: number | null;
  measuredLoadMs: number | null;
  desktopScreenshotDataUrl: string | null;
  mobileScreenshotDataUrl: string | null;
  raw?: unknown;
}

export interface SslResult {
  available: boolean;
  reason?: string;
  valid: boolean;
  issuer: string | null;
  subject: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  httpRedirectsToHttps: boolean | null;
  raw?: unknown;
}

export interface SecurityHeadersResult {
  available: boolean;
  reason?: string;
  present: Record<string, string | null>;
  missing: string[];
  scoreOutOf6: number;
  raw?: unknown;
}

export interface RdapResult {
  available: boolean;
  reason?: string;
  registrar: string | null;
  createdDate: string | null;
  expiryDate: string | null;
  domainAgeYears: number | null;
  raw?: unknown;
}

export interface SafeBrowsingResult {
  available: boolean;
  reason?: string;
  safe: boolean | null;
  threats: string[];
  raw?: unknown;
}

export interface TechStackResult {
  cms: string[];
  analytics: string[];
  frameworks: string[];
  booking: string[];
  other: string[];
}

export interface BusinessProfileContext {
  business_name: string;
  industry: string;
  industry_plural: string;
  main_service: string;
  location: string;
  country_code: string;
  audience: string;
  primary_keyword: string;
  backup_keywords: [string, string];
  usedGemini: boolean;
}

export interface SerperCompetitor {
  position: number;
  domain: string;
  name: string;
  shortType: string;
  title: string;
  link: string;
  snippet: string;
  rating: number | null;
  reviewCount: number | null;
  openNow: boolean | null;
  phone: string | null;
}

export interface SerperResult {
  available: boolean;
  reason?: string;
  query: string;
  clientRank: number | null;
  clientPlacesFound: boolean;
  clientRating: number | null;
  clientReviewCount: number | null;
  clientMapsTitle: string | null;
  topCompetitors: SerperCompetitor[];
  rawSearch?: unknown;
  rawPlaces?: unknown;
}

export interface DeterministicCheck {
  id: string;
  pass: boolean;
  title: string;
  evidence: string;
  impact: number;
  weight: number;
  shortTag: string;
  today: string;
  fix: string;
}

export interface RawAuditData {
  targetUrl: string;
  hostname: string;
  businessNameInput: string;
  targetKeywordInput: string;
  cityInput: string;
  auditedAt: string;
  overallScore: number;
  businessContext: BusinessProfileContext;
  checks: DeterministicCheck[];
  leaksCount: number;
  pagespeed: PageSpeedResult;
  crux: CruxResult;
  crawl: CrawlResult;
  ssl: SslResult;
  headers: SecurityHeadersResult;
  rdap: RdapResult;
  safeBrowsing: SafeBrowsingResult;
  tech: TechStackResult;
  serper: SerperResult;
  logs: AuditLogEntry[];
}
