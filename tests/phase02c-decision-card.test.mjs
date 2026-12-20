// Phase 02C: decision-ready DealCard facts (card requirement, Iraq
// availability, key condition) plus card regression contracts.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const { primaryBenefit, searchMatchReason } = await import(
  pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, 'src/lib/offerPresentation.js'))
);
const { categoryLabel } = await import(
  pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, 'src/lib/discovery.js'))
);

let vite;
let DealCard;
let LanguageProvider;

before(async () => {
  vite = await createServer({
    configFile: resolve(process.cwd(), 'vite.config.ts'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  ({ default: DealCard } = await vite.ssrLoadModule('/src/components/DealCard.tsx'));
  ({ LanguageProvider } = await vite.ssrLoadModule('/src/context/LanguageContext.tsx'));
});

after(async () => {
  await vite?.close();
});

const REFERENCE_NOW = new Date('2026-12-20T00:00:00Z');

function makeDeal(overrides = {}) {
  return {
    id: 'test-deal',
    slug: 'test-deal',
    name_ar: 'عرض اختبار',
    name_en: 'Test offer',
    headline_value: null,
    key_condition: null,
    description_ar: 'وصف عربي مسجل',
    description_en: 'Recorded English description',
    use_cases: [],
    status: 'active',
    ends_at: null,
    category: { value: 'Cloud' },
    benefits: [
      {
        type: 'usage_credits',
        amount: { value: 100, unit: 'credits', currency: 'USD' },
        description: { ar: 'رصيد استخدام', en: 'Usage credits' },
      },
    ],
    eligibility: {
      countries: { status: 'unknown', values: [] },
      conditions: { ar: '', en: '' },
      card_required: 'unknown',
      applicant_type: 'unknown',
      new_account: 'unknown',
      phone_required: 'unknown',
    },
    pricing: {
      currency: 'USD',
      offer_price: null,
      billing_cycle: 'unknown',
      original_price: null,
    },
    registration: {
      deadline: { status: 'unknown', date: null },
      credit_validity: { duration: null, unit: null, status: 'unknown' },
    },
    official_sources: [
      { url: 'https://github.com/example/terms', title: 'Terms', claims: [] },
    ],
    get_offer: {
      url: 'https://github.com/example/offer',
      type: 'direct_link',
      label: { ar: '', en: '' },
    },
    review: {
      notes: { ar: '', en: '' },
      reviewed_on: '2026-10-20',
      verified_on: null,
      offer_status: 'active',
      unknown_fields: [],
      verification_status: 'supported',
    },
    ...overrides,
  };
}

function renderCard(lang, deal, props = {}) {
  const values = new Map();
  globalThis.window = {
    location: {
      search: `?lang=${lang}`,
      pathname: '/',
      hash: '',
      href: `https://amnabd.test/?lang=${lang}`,
    },
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  try {
    return renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(DealCard, {
          deal,
          referenceNow: REFERENCE_NOW,
          ...props,
        })
      )
    );
  } finally {
    delete globalThis.window;
  }
}

function withCardRequirement(value) {
  const base = makeDeal();
  return makeDeal({
    eligibility: { ...base.eligibility, card_required: value },
  });
}

test('credit card requirement: required, not required, and unknown labels in both languages', () => {
  const cases = [
    ['required', 'Credit card required', 'تتطلب بطاقة ائتمان'],
    ['not_required', 'No credit card required', 'لا تتطلب بطاقة ائتمان'],
    ['unknown', 'Card requirement unknown', 'اشتراط البطاقة غير معلوم'],
  ];
  for (const [state, en, ar] of cases) {
    assert.ok(renderCard('en', withCardRequirement(state)).includes(en), `${state} en`);
    assert.ok(renderCard('ar', withCardRequirement(state)).includes(ar), `${state} ar`);
  }
  // Legacy yes/no aliases resolve through requirementState, never by inference.
  assert.ok(renderCard('en', withCardRequirement('yes')).includes('Credit card required'));
  assert.ok(renderCard('en', withCardRequirement('no')).includes('No credit card required'));
  assert.ok(renderCard('en', withCardRequirement(null)).includes('Card requirement unknown'));
  assert.ok(renderCard('en', withCardRequirement('')).includes('Card requirement unknown'));
  // No-label-truth: not_required is not presented as a completely free offer.
  const html = renderCard('en', withCardRequirement('not_required'));
  assert.equal(/completely free|free forever/i.test(html), false);
});

function withIraqSupported() {
  const base = makeDeal();
  return makeDeal({
    eligibility: {
      ...base.eligibility,
      countries: { status: 'specified', values: ['Iraq'] },
    },
    official_sources: [
      {
        url: 'https://github.com/example/terms',
        title: 'Eligibility terms',
        claims: [
          {
            field: 'eligibility.countries.values',
            value: ['Iraq'],
            evidence: 'The official eligible-country list explicitly includes Iraq.',
          },
        ],
      },
    ],
  });
}

function withIraqExcluded() {
  const base = makeDeal();
  return makeDeal({
    eligibility: {
      ...base.eligibility,
      countries: { status: 'restricted', values: ['Iraq'] },
    },
    official_sources: [
      {
        url: 'https://github.com/example/terms',
        title: 'Eligibility terms',
        claims: [
          {
            field: 'eligibility.countries',
            value: 'The offer excludes Iraq.',
            evidence: 'Official terms exclude Iraq from participation.',
          },
        ],
      },
    ],
  });
}

test('Iraq availability: supported and excluded only with reviewed official evidence', () => {
  const supported = withIraqSupported();
  assert.ok(renderCard('en', supported).includes('Iraq availability confirmed'));
  assert.ok(renderCard('ar', supported).includes('التوفر في العراق مثبت بالمصدر'));

  const excluded = withIraqExcluded();
  assert.ok(renderCard('en', excluded).includes('Iraq excluded by source'));
  assert.ok(renderCard('ar', excluded).includes('العراق مستثنى حسب المصدر'));
});

test('Iraq availability: missing review evidence, unknown markers, and missing restrictions stay unconfirmed', () => {
  const base = withIraqSupported();

  const unreviewed = makeDeal({
    ...base,
    review: { ...base.review, reviewed_on: null, verification_status: 'needs_review' },
  });
  assert.ok(renderCard('en', unreviewed).includes('Iraq availability unconfirmed'));

  const markedUnknown = makeDeal({
    ...base,
    review: { ...base.review, unknown_fields: ['eligibility.countries'] },
  });
  assert.ok(renderCard('en', markedUnknown).includes('Iraq availability unconfirmed'));
  assert.ok(renderCard('ar', markedUnknown).includes('التوفر في العراق غير مؤكد'));

  const noRestriction = makeDeal();
  assert.ok(renderCard('en', noRestriction).includes('Iraq availability unconfirmed'));
  assert.equal(renderCard('en', noRestriction).includes('Iraq availability confirmed'), false);
});

test('country prop filter values are never passed as the Iraq availability source', () => {
  const deal = makeDeal();
  for (const country of ['', 'all', 'supported', 'excluded', 'Iraq', 'العراق']) {
    const html = renderCard('en', deal, { country });
    assert.ok(html.includes('Iraq availability unconfirmed'), `country=${country}`);
    assert.equal(html.includes('Iraq availability confirmed'), false, `country=${country}`);
  }
  assert.ok(
    renderCard('en', withIraqSupported(), { country: '' }).includes('Iraq availability confirmed')
  );
});

test('key condition: registered value is trimmed and shown in both languages', () => {
  const deal = makeDeal({ key_condition: '  Only for students with a new account.  ' });
  const en = renderCard('en', deal);
  assert.ok(en.includes('Only for students with a new account.'));
  assert.equal(en.includes('  Only for students with a new account.'), false);
  const ar = renderCard('ar', deal);
  assert.ok(ar.includes('أهم قيد أو شرط'));
  assert.ok(ar.includes('Only for students with a new account.'));
});

test('key condition: missing, empty, and whitespace-only values display Unknown', () => {
  for (const value of [undefined, null, '', '   ', '\t\n']) {
    const en = renderCard('en', makeDeal({ key_condition: value }));
    assert.ok(en.includes('Key condition'), String(value));
    assert.ok(en.includes('Unknown'), String(value));
    const ar = renderCard('ar', makeDeal({ key_condition: value }));
    assert.ok(ar.includes('غير معلوم'), String(value));
  }
  // The title is never used as a fallback condition.
  const html = renderCard('en', makeDeal({ key_condition: '   ', name_en: 'Free forever deal' }));
  assert.ok(html.includes('Unknown'));
});

test('key condition: no duplicate text when it also matches the editorial summary', () => {
  const text = 'One redemption per verified account.';
  const html = renderCard(
    'en',
    makeDeal({ key_condition: text, headline_value: text, description_en: text })
  );
  assert.equal(html.split(text).length - 1, 1);
});

function countOccurrences(html, text) {
  return html.split(text).length - 1;
}

function withKnownCardRequirement(overrides = {}) {
  const base = makeDeal();
  return makeDeal({
    ...overrides,
    eligibility: { ...base.eligibility, card_required: 'required' },
  });
}

test('summary dedupe: Unknown appears exactly once when all editorial fields are empty', () => {
  const deal = withKnownCardRequirement({
    key_condition: null,
    headline_value: null,
    description_ar: '',
    description_en: '',
  });
  const en = renderCard('en', deal);
  assert.equal(countOccurrences(en, 'Unknown'), 1);
  assert.ok(en.includes('Key condition'));
  const ar = renderCard('ar', deal);
  assert.equal(countOccurrences(ar, 'غير معلوم'), 1);
  assert.ok(ar.includes('أهم قيد أو شرط'));
});

test('summary dedupe: description shows without an extra Unknown when the key condition is missing', () => {
  const en = renderCard(
    'en',
    withKnownCardRequirement({
      key_condition: null,
      headline_value: null,
      description_en: 'Recorded English description',
    })
  );
  assert.equal(countOccurrences(en, 'Recorded English description'), 1);
  assert.equal(countOccurrences(en, 'Unknown'), 1);
  const ar = renderCard(
    'ar',
    withKnownCardRequirement({
      key_condition: null,
      headline_value: null,
      description_ar: 'وصف عربي مسجل',
    })
  );
  assert.equal(countOccurrences(ar, 'وصف عربي مسجل'), 1);
  assert.equal(countOccurrences(ar, 'غير معلوم'), 1);
});

test('summary dedupe: key condition shows alone without an extra Unknown when no editorial text exists', () => {
  const condition = 'Only for verified accounts.';
  const en = renderCard(
    'en',
    withKnownCardRequirement({
      key_condition: condition,
      headline_value: null,
      description_en: '',
    })
  );
  assert.equal(countOccurrences(en, condition), 1);
  assert.equal(countOccurrences(en, 'Unknown'), 0);
  const ar = renderCard(
    'ar',
    withKnownCardRequirement({
      key_condition: condition,
      headline_value: null,
      description_ar: '',
    })
  );
  assert.equal(countOccurrences(ar, condition), 1);
  assert.equal(countOccurrences(ar, 'غير معلوم'), 0);
});

test('summary fallback: description shows when headline equals the key condition', () => {
  const condition = 'Only for verified accounts.';
  const description = 'Includes access to the developer dashboard.';
  const html = renderCard(
    'en',
    makeDeal({
      key_condition: condition,
      headline_value: condition,
      description_en: description,
    })
  );
  assert.equal(countOccurrences(html, description), 1);
  assert.equal(countOccurrences(html, condition), 1);
});

test('summary fallback (Arabic): description shows when headline equals the key condition', () => {
  const condition = 'للمستخدمين الموثقين فقط.';
  const description = 'يشمل الوصول إلى لوحة المطور.';
  const html = renderCard(
    'ar',
    makeDeal({
      key_condition: condition,
      headline_value: condition,
      description_ar: description,
    })
  );
  assert.equal(countOccurrences(html, description), 1);
  assert.equal(countOccurrences(html, condition), 1);
});

test('summary fallback: description shows when headline is empty or whitespace and differs from the condition', () => {
  for (const headline of [undefined, null, '', '   ', '\t\n']) {
    const condition = 'Only for verified accounts.';
    const description = 'Includes access to the developer dashboard.';
    const html = renderCard(
      'en',
      makeDeal({
        key_condition: condition,
        headline_value: headline,
        description_en: description,
      })
    );
    assert.equal(countOccurrences(html, description), 1, `headline=${String(headline)}`);
    assert.equal(countOccurrences(html, condition), 1, `headline=${String(headline)}`);
  }
});

test('summary precedence: headline stays before description when it differs from the key condition', () => {
  const condition = 'Only for verified accounts.';
  const headline = 'Student offer.';
  const description = 'Includes access to the developer dashboard.';
  const html = renderCard(
    'en',
    makeDeal({
      key_condition: condition,
      headline_value: headline,
      description_en: description,
    })
  );
  assert.equal(countOccurrences(html, headline), 1);
  assert.equal(countOccurrences(html, description), 0);
  assert.equal(countOccurrences(html, condition), 1);
});

test('summary whitespace normalization: blank fields and padded matches do not duplicate text', () => {
  const condition = 'Only for verified accounts.';
  const blank = renderCard(
    'en',
    withKnownCardRequirement({
      key_condition: `  ${condition}  `,
      headline_value: '   ',
      description_en: '\t\n',
    })
  );
  assert.equal(countOccurrences(blank, condition), 1);
  assert.equal(countOccurrences(blank, '  Only for verified accounts.  '), 0);
  assert.equal(countOccurrences(blank, 'Unknown'), 0);

  const paddedMatch = renderCard(
    'en',
    withKnownCardRequirement({
      key_condition: `  ${condition}  `,
      headline_value: `\t${condition}\n`,
      description_en: ` ${condition} `,
    })
  );
  assert.equal(countOccurrences(paddedMatch, condition), 1);
  assert.equal(countOccurrences(paddedMatch, `\t${condition}\n`), 0);
  assert.equal(countOccurrences(paddedMatch, 'Unknown'), 0);

  const headline = 'Student offer.';
  const description = 'Includes access to the developer dashboard.';
  const paddedDistinct = renderCard(
    'en',
    makeDeal({
      key_condition: `  ${condition}  `,
      headline_value: `  ${headline}  `,
      description_en: `  ${description}  `,
    })
  );
  assert.equal(countOccurrences(paddedDistinct, condition), 1);
  assert.equal(countOccurrences(paddedDistinct, headline), 1);
  assert.equal(countOccurrences(paddedDistinct, description), 0);
});

test('editorial headline and description remain visible without a key condition', () => {
  const headline = renderCard('en', makeDeal({ headline_value: 'Recorded headline' }));
  assert.ok(headline.includes('Recorded headline'));
  const description = renderCard('en', makeDeal());
  assert.ok(description.includes('Recorded English description'));
  const arabic = renderCard('ar', makeDeal());
  assert.ok(arabic.includes('وصف عربي مسجل'));
});

test('card regression: primary benefit, category badge, and additional benefits count are unchanged', () => {
  const deal = makeDeal({
    benefits: [
      {
        type: 'usage_credits',
        amount: { value: 200, unit: 'credits', currency: 'USD' },
        description: { ar: 'رصيد', en: 'Usage credits' },
      },
      { type: 'feature', description: { ar: 'ميزة', en: 'Extra feature' } },
    ],
  });
  const html = renderCard('en', deal);
  assert.ok(html.includes(primaryBenefit(deal, 'en')));
  assert.ok(html.includes(categoryLabel('Cloud', 'en')));
  assert.ok(html.includes('+1 additional benefit'));
  assert.ok(renderCard('ar', deal).includes(categoryLabel('Cloud', 'ar')));
});

test('card regression: favorite, official source, comparison, expiry, and search reason stay intact', () => {
  const deal = makeDeal({
    status: 'expired',
    use_cases: ['coding'],
    ends_at: null,
  });
  const html = renderCard('en', deal, {
    searchQuery: 'coding',
    isComparisonSelected: true,
    comparisonDisabled: false,
    onToggleComparison: () => {},
  });
  assert.match(html, /aria-label="Add to favorites: Test offer"/);
  assert.match(html, /aria-pressed="false"/);
  assert.match(html, /href="https:\/\/github\.com\/example\/terms"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /aria-pressed="true"/);
  assert.ok(html.includes('Remove from comparison'));
  assert.ok(html.includes('Ended as reviewed'));
  const reason = searchMatchReason(deal, 'coding', 'en');
  assert.ok(reason);
  assert.ok(html.includes(reason));

  const disabled = renderCard('en', deal, {
    comparisonDisabled: true,
    onToggleComparison: () => {},
  });
  assert.match(disabled, /disabled=""/);
});

test('card regression: unsafe official source URLs are not rendered as source links', () => {
  const deal = makeDeal({
    official_sources: [{ url: 'http://github.com/example/terms', title: 'Unsafe', claims: [] }],
    get_offer: {
      url: 'https://untrusted.example/offer',
      type: 'direct_link',
      label: { ar: '', en: '' },
    },
  });
  const html = renderCard('en', deal);
  assert.equal(html.includes('http://github.com/example/terms'), false);
  assert.equal(html.includes('untrusted.example'), false);
  assert.equal(html.includes('>Source<'), false);
});
