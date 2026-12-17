import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const load = (rel) =>
  import(pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, `src/lib/${rel}.js`)).href);

const {
  isSafeUrl,
  isTrustedDealUrl,
  safeDealUrl,
  classifyUrlSafety,
  resolveDealOfficialUrl,
  hasTrustedOfficialSource,
  getDealSourceState,
  getDealSourceStatusLabel,
} = await load('safeUrl');
const { isTrustedExternalHost } = await load('trustedDomains');
const { validateDeals } = await load('validate');
const { dealFacts, buildDealSeo } = await load('seoFacts');

let vite;
let DealCard;
let DealDetailPage;
let LanguageContext;

before(async () => {
  vite = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'silent',
  });
  ({ default: DealCard } = await vite.ssrLoadModule('/src/components/DealCard.tsx'));
  ({ default: DealDetailPage } = await vite.ssrLoadModule('/src/pages/DealDetailPage.tsx'));
  ({ LanguageContext } = await vite.ssrLoadModule('/src/context/language.ts'));
});

after(async () => {
  await vite?.close();
});

function makeDeal(overrides = {}) {
  return {
    id: 'deal-test-1',
    slug: 'deal-test-1',
    name_ar: 'عرض تجريبي',
    name_en: 'Test Deal',
    description_ar: 'وصف تجريبي للعرض',
    description_en: 'Test deal description',
    category: { value: 'ai_tool' },
    status: 'active',
    benefits: [
      {
        type: 'credit',
        amount: { unit: 'USD', value: 10, currency: 'USD' },
        description: { ar: 'رصيد تجريبي', en: 'Test credit' },
      },
    ],
    eligibility: {
      countries: { status: 'worldwide', values: [] },
      conditions: { ar: 'غير معلوم', en: 'Unknown' },
      new_account: 'unknown',
      card_required: 'not_required',
      applicant_type: 'any',
      phone_required: 'unknown',
    },
    pricing: { currency: 'USD', offer_price: 0, billing_cycle: 'monthly', original_price: null },
    registration: {
      deadline: { date: null, status: 'unknown' },
      credit_validity: { unit: null, status: 'unknown', duration: null },
    },
    official_sources: [],
    get_offer: { url: '', type: 'official', label: { ar: 'فتح', en: 'Open' } },
    review: {
      notes: { ar: '', en: '' },
      reviewed_on: '2026-12-16',
      verified_on: '2026-12-16',
      offer_status: 'available',
      unknown_fields: [],
      verification_status: 'verified',
      verdict: 'verified',
    },
    ...overrides,
  };
}

function renderWithLang(element, lang = 'ar') {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  return renderToStaticMarkup(
    React.createElement(
      LanguageContext.Provider,
      { value: { lang, dir, setLang: () => {}, toggleLang: () => {} } },
      element
    )
  );
}

// --- 1. safeUrl & classifyUrlSafety -----------------------------------------
test('safeUrl rejects trailing-dot blocked host and classifies safety failures distinctly', () => {
  assert.equal(isSafeUrl('https://studentoffers.co./deal'), false);
  assert.equal(classifyUrlSafety('https://studentoffers.co/deal'), 'blocked_host');
  assert.equal(classifyUrlSafety('https://studentoffers.co./deal'), 'blocked_host');
  assert.equal(classifyUrlSafety('http://supabase.com/pricing'), 'http_not_https');
  assert.equal(classifyUrlSafety('not-a-url'), 'malformed');
  assert.equal(classifyUrlSafety('https://user:pass@supabase.com/pricing'), 'credentials_in_url');
  assert.equal(classifyUrlSafety('https://supabase.com:8443/pricing'), 'invalid_port');
  assert.equal(classifyUrlSafety('https://127.0.0.1/pricing'), 'ip_literal');
  assert.equal(classifyUrlSafety('https://[::1]/pricing'), 'ip_literal');
  assert.equal(classifyUrlSafety('https://localhost/pricing'), 'localhost_target');
  assert.equal(classifyUrlSafety('https://untrusted.example/pricing'), 'valid_but_untrusted');
  assert.equal(classifyUrlSafety('https://supabase.com/pricing'), 'valid_trusted');
});

// --- 2. Newly audited trusted provider domains ------------------------------
const NEWLY_VERIFIED_URLS = [
  'https://appwrite.io/blog/post/introducing-appwrite-cloud-start-plan',
  'https://auth0.com/pricing',
  'https://startups.aws.com/lp/aws-activate-credits',
  'https://api-dashboard.search.brave.com/documentation/pricing',
  'https://www.cerebras.ai/pricing',
  'https://docs.cockroachlabs.com/docs/cockroachcloud/free-trial',
  'https://www.convex.dev/pricing',
  'https://www.firecrawl.dev/pricing',
  'https://grafana.com/products/cloud/free-tier/',
  'https://www.inngest.com/pricing',
  'https://www.kinde.com/pricing/',
  'https://www.langchain.com/pricing',
  'https://neon.com/pricing',
  'https://www.openhands.dev/blog/openhands-cloud-oss-credit-program-supporting-open-source-maintainers',
  'https://docs.pingcap.com/tidbcloud/serverless-faqs.md',
  'https://qdrant.tech/pricing/',
  'https://redis.io/docs/latest/operate/rc/subscriptions/view-essentials-subscription/essentials-plan-details/',
  'https://docs.sambanova.ai/docs/en/models/rate-limits.md',
  'https://cloud.sambanova.ai/plans/pricing',
  'https://www.snowflake.com/en/snowflake-trial/',
  'https://supabase.com/pricing',
  'https://www.together.ai/startup-accelerator',
  'https://trigger.dev/pricing',
];

for (const url of NEWLY_VERIFIED_URLS) {
  test(`trustedDomains accepts verified provider URL: ${url}`, () => {
    assert.equal(isTrustedDealUrl(url), true);
    assert.equal(safeDealUrl(url), url);
  });
}

test('trustedDomains rejects lookalike, suffix spoofing, IDN homographs, and multi-tenant auth/umbrella subdomains', () => {
  assert.equal(isTrustedExternalHost('supabase.com.attacker.test'), false);
  assert.equal(isTrustedExternalHost('neon.com.evil.example'), false);
  assert.equal(isTrustedExternalHost('evilsupabase.com'), false);
  assert.equal(isTrustedExternalHost('amazonaws.com'), false);
  assert.equal(isTrustedExternalHost('s3.amazonaws.com'), false);
  // Multi-tenant & umbrella subdomains must be rejected
  assert.equal(isTrustedExternalHost('attacker.us.auth0.com'), false);
  assert.equal(isTrustedExternalHost('attacker.auth0.com'), false);
  assert.equal(isTrustedExternalHost('attacker.kinde.com'), false);
  assert.equal(isTrustedExternalHost('unrelated.aws.com'), false);
  assert.equal(isTrustedExternalHost('community.brave.com'), false);
  // Exact-host & trailing-dot normalization
  assert.equal(isTrustedExternalHost('auth0.com.'), true);
  assert.equal(isTrustedExternalHost('www.kinde.com'), true);
  assert.equal(isTrustedExternalHost('startups.aws.com'), true);
  assert.equal(isTrustedExternalHost('api-dashboard.search.brave.com'), true);
  // IDN / Punycode lookalike
  assert.equal(isTrustedDealUrl('https://xn--gthub-81a.com/deal'), false);
  assert.equal(isTrustedDealUrl('https://gіthub.com/deal'), false);
  assert.equal(isTrustedExternalHost('sub..supabase.com'), false);
});

// --- 3. Multi-source resolver (all 11 mandatory cases) ----------------------
test('resolveDealOfficialUrl evaluates all official_sources in order before get_offer fallback', () => {
  // 1. First source valid
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [
        { url: 'https://supabase.com/pricing', title: '1', claims: [] },
        { url: 'https://neon.com/pricing', title: '2', claims: [] },
      ],
      get_offer: { url: 'https://github.com/pricing', type: 'official', label: { ar: '', en: '' } },
    }),
    'https://supabase.com/pricing'
  );

  // 2. First invalid, second valid
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [
        { url: 'https://untrusted.example/1', title: '1', claims: [] },
        { url: 'https://neon.com/pricing', title: '2', claims: [] },
      ],
      get_offer: { url: 'https://github.com/pricing', type: 'official', label: { ar: '', en: '' } },
    }),
    'https://neon.com/pricing'
  );

  // 3. First two invalid, third valid
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [
        { url: 'http://supabase.com/pricing', title: '1', claims: [] },
        { url: 'https://studentoffers.co/deal', title: '2', claims: [] },
        { url: 'https://auth0.com/pricing', title: '3', claims: [] },
      ],
      get_offer: { url: 'https://github.com/pricing', type: 'official', label: { ar: '', en: '' } },
    }),
    'https://auth0.com/pricing'
  );

  // 4. All official_sources invalid, get_offer valid
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [
        { url: 'https://evil.example/1', title: '1', claims: [] },
        { url: 'http://neon.com/pricing', title: '2', claims: [] },
      ],
      get_offer: { url: 'https://redis.io/pricing', type: 'official', label: { ar: '', en: '' } },
    }),
    'https://redis.io/pricing'
  );

  // 5. All official_sources invalid and get_offer invalid
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [{ url: 'https://evil.example/1', title: '1', claims: [] }],
      get_offer: { url: 'https://evil.example/2', type: 'official', label: { ar: '', en: '' } },
    }),
    null
  );

  // 6. No sources at all
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [],
      get_offer: { url: '', type: 'official', label: { ar: '', en: '' } },
    }),
    null
  );

  // 7. Duplicate sources
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [
        { url: 'https://grafana.com/products/cloud/free-tier/', title: '1', claims: [] },
        { url: 'https://grafana.com/products/cloud/free-tier/', title: '2', claims: [] },
      ],
      get_offer: { url: 'https://grafana.com/products/cloud/free-tier/', type: 'official', label: { ar: '', en: '' } },
    }),
    'https://grafana.com/products/cloud/free-tier/'
  );

  // 8. Multiple sources with different trusted domains (deterministic first)
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [
        { url: 'https://docs.sambanova.ai/docs/en/models/rate-limits.md', title: 'Docs', claims: [] },
        { url: 'https://cloud.sambanova.ai/plans/pricing', title: 'Cloud', claims: [] },
      ],
      get_offer: { url: 'https://cloud.sambanova.ai/plans/pricing', type: 'official', label: { ar: '', en: '' } },
    }),
    'https://docs.sambanova.ai/docs/en/models/rate-limits.md'
  );

  // 9. New unlisted domain rejected
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [{ url: 'https://brandnew-unreviewed.dev/offer', title: '1', claims: [] }],
      get_offer: { url: '', type: 'official', label: { ar: '', en: '' } },
    }),
    null
  );

  // 10. HTTP source rejected, falls back to HTTPS trusted source
  assert.equal(
    resolveDealOfficialUrl({
      official_sources: [
        { url: 'http://supabase.com/pricing', title: 'HTTP', claims: [] },
        { url: 'https://supabase.com/pricing', title: 'HTTPS', claims: [] },
      ],
      get_offer: { url: '', type: 'official', label: { ar: '', en: '' } },
    }),
    'https://supabase.com/pricing'
  );
});

// --- 4. Source states & bilingual labels ------------------------------------
test('getDealSourceState distinguishes trusted, missing, untrusted_domain, and blocked states', () => {
  const trusted = makeDeal({
    official_sources: [{ url: 'https://supabase.com/pricing', title: 'Pricing', claims: [] }],
  });
  const missing = makeDeal({ official_sources: [], get_offer: { url: '', type: '', label: { ar: '', en: '' } } });
  const untrusted = makeDeal({
    official_sources: [{ url: 'https://untrusted.example/deal', title: 'Untrusted', claims: [] }],
  });
  const blocked = makeDeal({
    official_sources: [{ url: 'http://supabase.com/pricing', title: 'HTTP', claims: [] }],
  });

  assert.equal(getDealSourceState(trusted), 'trusted');
  assert.equal(getDealSourceState(missing), 'missing');
  assert.equal(getDealSourceState(untrusted), 'untrusted_domain');
  assert.equal(getDealSourceState(blocked), 'blocked');
  assert.equal(hasTrustedOfficialSource(trusted), true);
  assert.equal(hasTrustedOfficialSource(untrusted), false);
  assert.equal(hasTrustedOfficialSource(blocked), false);

  assert.equal(getDealSourceStatusLabel('trusted', 'ar'), 'فتح المصدر الرسمي');
  assert.equal(getDealSourceStatusLabel('trusted', 'en'), 'Open official source');
  assert.equal(getDealSourceStatusLabel('missing', 'ar'), 'لم يُسجّل مصدر رسمي لهذا العرض');
  assert.equal(getDealSourceStatusLabel('missing', 'en'), 'No official source recorded for this deal');
  assert.equal(getDealSourceStatusLabel('untrusted_domain', 'ar'), 'مصدر مسجل لكن نطاقه غير موثوق');
  assert.equal(getDealSourceStatusLabel('untrusted_domain', 'en'), 'Source recorded, but its domain is not in the trusted allowlist');
  assert.equal(getDealSourceStatusLabel('blocked', 'ar'), 'مصدر غير صالح أو غير آمن');
  assert.equal(getDealSourceStatusLabel('blocked', 'en'), 'Source URL is invalid or unsafe');
  assert.equal(getDealSourceStatusLabel('redirect_review', 'ar'), 'وجهة التحويل قيد المراجعة');
  assert.equal(getDealSourceStatusLabel('redirect_review', 'en'), 'Redirect destination under review');
  assert.equal(getDealSourceStatusLabel('unreachable', 'ar'), 'المصدر تعذر التحقق من وصوله');
  assert.equal(getDealSourceStatusLabel('unreachable', 'en'), 'Source reachability could not be verified');
});

// --- 5. Catalog validation & SEO publishability -----------------------------
test('validateDeals preserves original data and does not drop catalog when a source is untrusted', () => {
  const rowA = makeDeal({
    id: 'deal-a',
    slug: 'deal-a',
    official_sources: [{ url: 'https://untrusted.example/a', title: 'A', claims: [] }],
  });
  const rowB = makeDeal({
    id: 'deal-b',
    slug: 'deal-b',
    official_sources: [{ url: 'https://supabase.com/pricing', title: 'B', claims: [] }],
  });
  const report = validateDeals([rowA, rowB]);
  assert.equal(report.invalidCollection, false);
  assert.equal(report.rejectedRows, 0);
  assert.equal(report.values.length, 2);
  assert.equal(report.values[0].official_sources[0].url, 'https://untrusted.example/a');
});

test('dealFacts and buildDealSeo suppress InStock/LimitedAvailability when deal has no valid trusted source', () => {
  const activeNoTrustedSource = makeDeal({
    status: 'active',
    official_sources: [{ url: 'https://untrusted.example/offer', title: 'Untrusted', claims: [] }],
    get_offer: { url: '', type: 'official', label: { ar: '', en: '' } },
  });
  const facts = dealFacts(activeNoTrustedSource);
  assert.equal(facts.hasTrustedSource, false);
  assert.equal(facts.availability, null);

  const seo = buildDealSeo(activeNoTrustedSource, 'https://amnabd.com');
  assert.equal(seo.jsonLd.availability, undefined);
  assert.equal(seo.canonicalUrl, 'https://amnabd.com/deal/deal-test-1');

  const activeWithFallbackTrusted = makeDeal({
    status: 'active',
    official_sources: [
      { url: 'https://untrusted.example/offer', title: 'Untrusted', claims: [] },
      { url: 'https://neon.com/pricing', title: 'Neon', claims: [] },
    ],
  });
  const okFacts = dealFacts(activeWithFallbackTrusted);
  assert.equal(okFacts.hasTrustedSource, true);
  assert.equal(okFacts.availability, 'https://schema.org/InStock');

  const expiredNoSource = makeDeal({
    status: 'expired',
    official_sources: [],
  });
  assert.equal(dealFacts(expiredNoSource).availability, 'https://schema.org/SoldOut');
});

// --- 6. UI Rendering: DealCard & DealDetailPage -----------------------------
test('DealCard uses valid second source when first is untrusted, and shows review state when none is valid', () => {
  const fallbackDeal = makeDeal({
    official_sources: [
      { url: 'https://untrusted.example/bad', title: 'Bad', claims: [] },
      { url: 'https://neon.com/pricing', title: 'Neon', claims: [] },
    ],
  });
  const htmlFallback = renderWithLang(
    React.createElement(DealCard, { deal: fallbackDeal, referenceNow: new Date('2026-12-16T00:00:00Z') }),
    'ar'
  );
  assert.match(htmlFallback, /href="https:\/\/neon\.com\/pricing"/);
  assert.match(htmlFallback, /rel="noopener noreferrer"/);
  assert.match(htmlFallback, /target="_blank"/);
  assert.doesNotMatch(htmlFallback, /untrusted\.example/);

  const blockedDeal = makeDeal({
    official_sources: [{ url: 'https://untrusted.example/bad', title: 'Bad', claims: [] }],
  });
  const htmlBlockedAr = renderWithLang(
    React.createElement(DealCard, { deal: blockedDeal, referenceNow: new Date('2026-12-16T00:00:00Z') }),
    'ar'
  );
  assert.match(htmlBlockedAr, /المصدر قيد المراجعة/);
  assert.doesNotMatch(htmlBlockedAr, /href="https:\/\/untrusted\.example/);

  const htmlBlockedEn = renderWithLang(
    React.createElement(DealCard, { deal: blockedDeal, referenceNow: new Date('2026-12-16T00:00:00Z') }),
    'en'
  );
  assert.match(htmlBlockedEn, /Source under review/);
});

test('DealDetailPage distinguishes missing vs blocked sources, keeps untrusted links non-clickable, and uses fallback source', () => {
  const fallbackDeal = makeDeal({
    official_sources: [
      { url: 'https://untrusted.example/bad', title: 'Bad Source', claims: [] },
      { url: 'https://supabase.com/pricing', title: 'Supabase Pricing', claims: [] },
    ],
  });
  const htmlFallback = renderWithLang(
    React.createElement(DealDetailPage, {
      deal: fallbackDeal,
      guide: null,
      sectionLabels: {},
      onBack: () => {},
      onToggleComparison: () => {},
      comparisonSelected: false,
      comparisonDisabled: false,
    }),
    'ar'
  );
  assert.match(htmlFallback, /href="https:\/\/supabase\.com\/pricing"/);
  assert.match(htmlFallback, /فتح المصدر الرسمي/);
  assert.doesNotMatch(htmlFallback, /رابط المصدر غير متاح/);
  assert.doesNotMatch(htmlFallback, /href="https:\/\/untrusted\.example/);
  assert.match(htmlFallback, /Bad Source/);
  assert.match(htmlFallback, /تم حجب الرابط لأن النطاق غير مدرج ضمن النطاقات الموثوقة/);

  const missingDeal = makeDeal({
    official_sources: [],
    get_offer: { url: '', type: 'official', label: { ar: '', en: '' } },
  });
  const htmlMissingEn = renderWithLang(
    React.createElement(DealDetailPage, {
      deal: missingDeal,
      guide: null,
      sectionLabels: {},
      onBack: () => {},
      onToggleComparison: () => {},
      comparisonSelected: false,
      comparisonDisabled: false,
    }),
    'en'
  );
  assert.match(htmlMissingEn, /No official source recorded for this deal/);

  const blockedDeal = makeDeal({
    official_sources: [{ url: 'http://supabase.com/pricing', title: 'Insecure HTTP', claims: [] }],
  });
  const htmlBlockedEn = renderWithLang(
    React.createElement(DealDetailPage, {
      deal: blockedDeal,
      guide: null,
      sectionLabels: {},
      onBack: () => {},
      onToggleComparison: () => {},
      comparisonSelected: false,
      comparisonDisabled: false,
    }),
    'en'
  );
  assert.match(htmlBlockedEn, /Source URL is invalid or unsafe/);
  assert.doesNotMatch(htmlBlockedEn, /href="http:\/\/supabase\.com/);
});
