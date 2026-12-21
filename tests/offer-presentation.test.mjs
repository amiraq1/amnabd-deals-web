import config from '../tailwind.config.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const {
  offerInitial,
  offerTone,
  categoryDecoration,
  primaryBenefit,
  eligibilitySummary,
  searchMatchReason,
} = await import(
  pathToFileURL(
    join(process.env.AMN_TEST_BUILD_DIR, 'src/lib/offerPresentation.js'),
  )
);

test('local initials preserve a real Unicode letter and never invent a provider', () => {
  for (const [name, expected] of [
    ['عمار', 'ع'],
    ['  Example', 'E'],
    ['--Cloud', 'C'],
    ['😀 منصة', 'م'],
    ['', '·'],
    ['123', '1'],
    ['𐐀abc', '𐐀'],
  ])
    assert.equal(offerInitial(name), expected);
});
test('monogram tone is deterministic, NFC-stable and bounded to six tones', () => {
  for (const name of ['عمار', 'Example', '𐐀', '', 'e\u0301', 'é']) {
    assert.equal(offerTone(name), offerTone(name));
    assert.ok(offerTone(name) >= 0 && offerTone(name) < 6);
  }
  assert.equal(offerTone('e\u0301'), offerTone('é'));
});
test('category decorations do not translate, merge, infer or accept prototype keys', () => {
  assert.equal(categoryDecoration(' Cloud '), 'cloud');
  for (const value of [
    'New Category',
    'cloud hosting',
    '__proto__',
    'constructor',
    'unknown',
    'سحابة',
  ])
    assert.equal(categoryDecoration(value), 'neutral');
});
test('first benefit uses existing formatter, including zero; never another benefit or reference price', () => {
  const benefit = {
    amount: { value: 200, unit: 'credits', currency: 'USD' },
    description: { ar: 'وصف حرفي', en: 'Literal description' },
  };
  assert.equal(
    primaryBenefit({ benefits: [benefit] }, 'en'),
    'USD 200 usage credits',
  );
  assert.equal(
    primaryBenefit(
      { benefits: [{ ...benefit, amount: { ...benefit.amount, value: 0 } }] },
      'en',
    ),
    'USD 0 usage credits',
  );
  assert.equal(
    primaryBenefit(
      {
        benefits: [{ ...benefit, amount: { ...benefit.amount, value: null } }],
      },
      'ar',
    ),
    'وصف حرفي',
  );
  assert.equal(primaryBenefit({ benefits: [] }, 'en'), 'Unknown');
  assert.equal(
    primaryBenefit(
      {
        benefits: [
          { description: { ar: 'غير معلوم', en: 'Unknown' } },
          benefit,
        ],
      },
      'en',
    ),
    'Unknown',
  );
});
test('universal eligibility reuses exactly the existing conservative predicate', () => {
  const e = {
    applicant_type: 'any',
    open_to_all: 'yes',
    new_account: 'not_required',
    countries: { status: 'worldwide', values: [] },
  };
  assert.equal(eligibilitySummary({ eligibility: e }, 'en'), 'Open to all');
  for (const patch of [
    { open_to_all: 'unknown' },
    { applicant_type: 'unknown' },
    { new_account: 'required' },
    { countries: { status: 'worldwide', values: ['X'] } },
  ])
    assert.equal(
      eligibilitySummary({ eligibility: { ...e, ...patch } }, 'en'),
      'Unknown',
    );
  assert.equal(
    eligibilitySummary(
      { eligibility: { ...e, applicant_type: 'individual' } },
      'en',
    ),
    'Individuals',
  );
});
const read = (p) => readFileSync(p, 'utf8');
function luminance(hex) {
  const c = hex
    .match(/\w\w/g)
    .map((v) => parseInt(v, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}
function contrast(a, b) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
test('every local monogram pair and the brand action pass AA normal-text contrast', () => {
  const colors = config.theme.extend.colors;
  const tones = Object.values(colors.identity);
  assert.equal(tones.length, 6);
  for (const { ink, surface } of tones)
    assert.ok(
      contrast(ink.slice(1), surface.slice(1)) >= 4.5,
      `${ink}/${surface}`,
    );
  assert.ok(
    contrast(colors.brand.DEFAULT.slice(1), colors.surface.DEFAULT.slice(1)) >=
      4.5,
  );
  assert.ok(
    contrast(colors.ink.muted.slice(1), colors.surface.raised.slice(1)) >= 4.5,
  );
});
test('meaningful control borders pass non-text AA on raised and base surfaces', () => {
  const colors = config.theme.extend.colors;
  for (const surface of [colors.surface.DEFAULT, colors.surface.raised])
    assert.ok(contrast(colors.line.control.slice(1), surface.slice(1)) >= 3);
});
test('CSP keeps external sources scoped and audited surfaces avoid remote assets or urgency claims', () => {
  const policy = read('index.html').match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1] ?? '';
  for (const directive of [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    "script-src 'self' https://static.cloudflareinsights.com",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data:;",
    "connect-src 'self' https://*.supabase.co https://cloudflareinsights.com",
    "worker-src 'self'",
  ]) assert.ok(policy.includes(directive), `CSP includes ${directive}`);
  assert.doesNotMatch(policy, /frame-ancestors|unsafe-inline|unsafe-eval/i);
  assert.doesNotMatch(
    policy,
    /cdn\.simpleicons\.org|google\.com\/s2\//,
    'CSP must not permit remote icon or favicon hosts',
  );
  assert.doesNotMatch(policy, /fonts\.googleapis\.com|fonts\.gstatic\.com/i);
  assert.ok(
    read('index.html').includes(
      `<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "1daed75ec24743258a24f8e1ce9356c7"}'></script><!-- End Cloudflare Web Analytics -->`,
    ),
    'index includes the exact Cloudflare Web Analytics beacon',
  );
  assert.doesNotMatch(read('src/pages/DealDetailPage.tsx'), /<style>|style\.(?:setProperty|removeProperty)/);
  assert.doesNotMatch(read('src/components/ScrollToTop.tsx'), /style\s*=/);
  assert.doesNotMatch(read('index.html'), /<link\b[^>]*(?:fonts\.google|fonts\.gstatic)/i);
  assert.doesNotMatch(read('index.html'), /<link\b[^>]*rel=["']?preconnect/i);
  assert.doesNotMatch(read('src/index.css'), /fonts\.google|fonts\.gstatic/i);
  assert.doesNotMatch(
    read('src/components/DealIcon.tsx'),
    /<img|getDealIconSources|https:\/\//,
  );
  assert.doesNotMatch(read('src/components/Footer.tsx'), /<img|src="https:/);
  assert.doesNotMatch(
    read('src/components/DealCard.tsx'),
    /endsLabel|animate-ping|isRecentlyReviewed|ending_soon|isNew/,
  );
  // FIX-01 (AUD-01): the detail page must read ended offers from the timing
  // model. This replaces an earlier guard that forbade it.
  assert.match(
    read('src/pages/DealDetailPage.tsx'),
    /offerTimingLabel\(\s*getTimingState\(/,
  );
  assert.match(
    read('src/components/OfferFacts.tsx'),
    /recordedPrice\(deal.pricing, lang\)/,
  );
  // Card redesign: deadline/card/eligibility facts are no longer rendered.
  assert.doesNotMatch(
    read('src/components/OfferFacts.tsx'),
    /registrationDeadline|card_required|eligibilitySummary/,
  );
});

test('searchMatchReason explains matches on hidden fields and stays quiet on visible fields', () => {
  const dummyDeal = {
    id: 'itera',
    slug: 'qwen38-27b-itera',
    name: 'IteraCompute',
    name_en: 'IteraCompute Qwen3.8-27B — up to 30M tokens/month',
    name_ar: 'IteraCompute Qwen3.8-27B',
    category: { value: 'برمجة وتطوير' },
    headline_value: '30 مليون توكن شهريًا مجانًا',
    key_condition: 'بدون بطاقة ائتمان',
    benefits: [
      {
        type: 'credits',
        amount: { value: 30000000, unit: 'tokens', currency: null },
        description: { ar: 'توكنات شهرية مجانية', en: 'Free monthly tokens' },
      },
      {
        type: 'features',
        description: { ar: 'دعم نموذج DeepSeek', en: 'DeepSeek model support' },
      },
    ],
    description_ar: 'واجهة برمجة تطبيقات مجانية لنموذج Qwen',
    description_en: 'Free API access for Qwen model',
    use_cases: ['برمجة'],
    review: { verification_status: 'verified', reviewed_on: '2026-10-20' },
  };

  // 1. Matches visible title "IteraCompute" -> null (no redundant badge)
  assert.equal(searchMatchReason(dummyDeal, 'IteraCompute', 'ar'), null);
  assert.equal(searchMatchReason(dummyDeal, 'IteraCompute', 'en'), null);

  // 2. Matches visible condition "بطاقة" -> null
  assert.equal(searchMatchReason(dummyDeal, 'بطاقة', 'ar'), null);

  // 3. Matches hidden model name "Qwen" -> explains match truthfully
  const arReason = searchMatchReason(dummyDeal, 'Qwen', 'ar');
  assert.ok(arReason && arReason.includes('Qwen3.8-27B'), `Arabic reason: ${arReason}`);
  const enReason = searchMatchReason(dummyDeal, 'Qwen', 'en');
  assert.ok(enReason && enReason.includes('Qwen3.8-27B'), `English reason: ${enReason}`);

  // 4. Matches hidden second benefit "DeepSeek" -> explains benefit match
  const benefitReason = searchMatchReason(dummyDeal, 'DeepSeek', 'ar');
  assert.ok(benefitReason && benefitReason.includes('DeepSeek'), `Benefit reason: ${benefitReason}`);

  // 5. Empty query -> null
  assert.equal(searchMatchReason(dummyDeal, '', 'ar'), null);
  assert.equal(searchMatchReason(dummyDeal, '   ', 'en'), null);
});
