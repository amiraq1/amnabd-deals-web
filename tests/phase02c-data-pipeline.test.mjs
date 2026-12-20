// Phase 02C post-QA remediation: the loader projection must deliver the
// editorial fields the card and search consume, validation placeholders must
// not duplicate in the card, and long Latin text must clamp in its own direction.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const { validateDeals } = await import(
  pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, 'src/lib/validate.js'))
);
const { searchMatchReason } = await import(
  pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, 'src/lib/offerPresentation.js'))
);

let vite;
let loadDeals;
let DealCard;
let LanguageProvider;

before(async () => {
  vite = await createServer({
    configFile: resolve(process.cwd(), 'vite.config.ts'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  ({ loadDeals } = await vite.ssrLoadModule('/src/lib/loadResources.ts'));
  ({ default: DealCard } = await vite.ssrLoadModule('/src/components/DealCard.tsx'));
  ({ LanguageProvider } = await vite.ssrLoadModule('/src/context/LanguageContext.tsx'));
});

after(async () => {
  await vite?.close();
});

const REFERENCE_NOW = new Date('2026-12-20T00:00:00Z');

function rawDealRow(overrides = {}) {
  return {
    id: 'pipeline-deal',
    slug: 'pipeline-deal',
    name_ar: 'عرض اختبار',
    name_en: 'Test offer',
    description_ar: 'وصف عربي مسجل',
    description_en: 'Recorded English description',
    category: { value: 'Cloud' },
    benefits: [
      {
        type: 'usage_credits',
        amount: { value: 100, unit: 'credits', currency: 'USD' },
        description: { ar: 'رصيد استخدام', en: 'Usage credits' },
      },
    ],
    eligibility: {
      countries: { status: 'worldwide', values: [] },
      conditions: { ar: '', en: '' },
      card_required: 'required',
      applicant_type: 'any',
      new_account: 'unknown',
      phone_required: 'unknown',
    },
    pricing: { currency: 'USD', offer_price: null, billing_cycle: 'unknown', original_price: null },
    registration: {
      deadline: { status: 'unknown', date: null },
      credit_validity: { duration: null, unit: null, status: 'unknown' },
    },
    official_sources: [],
    get_offer: { url: 'https://example.com/offer', type: 'direct_link', label: { ar: '', en: '' } },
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

// Mimics PostgREST: only columns named in select() are returned.
function makeProjectingClient(rows) {
  const queries = [];
  return {
    queries,
    from(table) {
      let selected = null;
      let rangeStart = 0;
      let rangeEnd = 999;
      const builder = {
        select(columns) {
          selected = columns;
          return builder;
        },
        order() {
          return builder;
        },
        range(from, to) {
          rangeStart = from;
          rangeEnd = to;
          return builder;
        },
        abortSignal() {
          return builder;
        },
        then(onFulfilled, onRejected) {
          queries.push({ table, selected });
          const columns =
            selected === null || selected.trim() === '*'
              ? null
              : selected.split(',').map((column) => column.trim());
          const data = rows.slice(rangeStart, rangeEnd + 1).map((row) =>
            columns
              ? Object.fromEntries(
                  columns.filter((column) => column in row).map((column) => [column, row[column]]),
                )
              : row,
          );
          return Promise.resolve({ data, error: null }).then(onFulfilled, onRejected);
        },
      };
      return builder;
    },
  };
}

function renderCard(lang, deal) {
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
        React.createElement(DealCard, { deal, referenceNow: REFERENCE_NOW }),
      ),
    );
  } finally {
    delete globalThis.window;
  }
}

function countOccurrences(html, text) {
  return html.split(text).length - 1;
}

function pipelineCard(lang, overrides) {
  const result = validateDeals([rawDealRow(overrides)]);
  assert.equal(result.values.length, 1);
  return { deal: result.values[0], html: renderCard(lang, result.values[0]) };
}

test('loadDeals requests the editorial columns and preserves them after validation', async () => {
  const row = rawDealRow({
    headline_value: '  $250 in recorded credits  ',
    key_condition: '  Only for verified accounts.  ',
    use_cases: ['coding', 'research'],
  });
  const client = makeProjectingClient([row]);
  const result = await loadDeals(new AbortController().signal, { client, pageSize: 500 });

  assert.equal(client.queries.length, 1);
  const requested = client.queries[0].selected;
  assert.deepEqual(requested.split(','), [
    'id',
    'slug',
    'name_ar',
    'name_en',
    'description_ar',
    'description_en',
    'headline_value',
    'key_condition',
    'use_cases',
    'category',
    'benefits',
    'eligibility',
    'pricing',
    'registration',
    'official_sources',
    'get_offer',
    'review',
    'created_at',
    'icon_url',
    'status',
    'ends_at',
  ]);
  assert.notEqual(requested.trim(), '*');

  assert.equal(result.value.length, 1);
  assert.equal(result.omitted, 0);
  const deal = result.value[0];
  assert.equal(deal.headline_value, '$250 in recorded credits');
  assert.equal(deal.key_condition, 'Only for verified accounts.');
  assert.deepEqual(deal.use_cases, ['coding', 'research']);
  // Search presentation consumes use_cases from the same loaded record.
  assert.equal(searchMatchReason(deal, 'coding', 'en'), 'Matched in use case: coding');
});

for (const lang of ['en', 'ar']) {
  const placeholder = lang === 'ar' ? 'غير معلوم' : 'Unknown';

  test(`validation to card (${lang}): missing editorial fields show one placeholder`, () => {
    const { deal, html } = pipelineCard(lang, {
      description_ar: undefined,
      description_en: undefined,
      headline_value: undefined,
      key_condition: undefined,
      use_cases: undefined,
    });
    assert.equal(deal[`description_${lang}`], placeholder);
    assert.equal(countOccurrences(html, placeholder), 1);
  });

  test(`validation to card (${lang}): null and whitespace descriptions normalize to one placeholder`, () => {
    for (const description of [null, '', '   ', '\t\n']) {
      const { deal, html } = pipelineCard(lang, {
        description_ar: description,
        description_en: description,
        headline_value: null,
        key_condition: '  ',
      });
      assert.equal(deal[`description_${lang}`], placeholder);
      assert.equal(countOccurrences(html, placeholder), 1, JSON.stringify(description));
    }
  });

  test(`validation to card (${lang}): recorded description with missing condition shows one placeholder`, () => {
    const description = lang === 'ar' ? 'وصف عربي مسجل' : 'Recorded English description';
    const { html } = pipelineCard(lang, {
      description_ar: 'وصف عربي مسجل',
      description_en: 'Recorded English description',
      headline_value: undefined,
      key_condition: undefined,
    });
    assert.equal(countOccurrences(html, description), 1);
    assert.equal(countOccurrences(html, placeholder), 1);
  });

  test(`validation to card (${lang}): missing description with recorded condition shows no placeholder`, () => {
    const condition = 'Only for verified accounts.';
    const { html } = pipelineCard(lang, {
      description_ar: '',
      description_en: null,
      headline_value: '',
      key_condition: condition,
    });
    assert.equal(countOccurrences(html, condition), 1);
    assert.equal(countOccurrences(html, placeholder), 0);
  });

  test(`validation to card (${lang}): recorded description and condition show independently`, () => {
    const description = lang === 'ar' ? 'وصف عربي مسجل' : 'Recorded English description';
    const condition = 'Only for verified accounts.';
    const { html } = pipelineCard(lang, {
      headline_value: undefined,
      key_condition: condition,
    });
    assert.equal(countOccurrences(html, description), 1);
    assert.equal(countOccurrences(html, condition), 1);
    assert.equal(countOccurrences(html, placeholder), 0);
  });

  test(`validation to card (${lang}): headline equal to condition falls back to the distinct description`, () => {
    const condition = 'Only for verified accounts.';
    const description = lang === 'ar' ? 'وصف عربي مسجل' : 'Recorded English description';
    const { html } = pipelineCard(lang, {
      headline_value: `  ${condition}  `,
      key_condition: condition,
      description_ar: 'وصف عربي مسجل',
      description_en: 'Recorded English description',
    });
    assert.equal(countOccurrences(html, description), 1);
    assert.equal(countOccurrences(html, condition), 1);
    assert.equal(countOccurrences(html, placeholder), 0);
  });

  test(`validation to card (${lang}): identical trimmed headline, description and condition render once`, () => {
    const condition = lang === 'ar' ? 'للمستخدمين الموثقين فقط.' : 'Only for verified accounts.';
    const { html } = pipelineCard(lang, {
      headline_value: `  ${condition}  `,
      key_condition: `\t${condition}\n`,
      description_ar: ` ${condition} `,
      description_en: ` ${condition} `,
    });
    assert.equal(countOccurrences(html, condition), 1);
    assert.equal(countOccurrences(html, placeholder), 0);
  });
}

test('RTL clamp direction: long Latin heading and summary resolve LTR in an Arabic card', () => {
  const englishTitle =
    'Global Cloud Platform for Distributed Engineering Teams and Automated Deployments';
  const englishSummary =
    'Deploy containerized applications, manage production databases, and review request logs from a single dashboard with recorded usage credits for new accounts.';
  const { html } = pipelineCard('ar', {
    name_ar: englishTitle,
    name_en: englishTitle,
    headline_value: undefined,
    key_condition: 'بدون بطاقة ائتمان',
    description_ar: englishSummary,
    description_en: englishSummary,
  });
  assert.match(html, /<h3[^>]*dir="ltr"[^>]*class="line-clamp-2/);
  assert.match(html, /<p[^>]*dir="ltr"[^>]*class="mt-1\.5 line-clamp-2/);
});

test('RTL clamp direction: Arabic heading and summary keep RTL in an Arabic card', () => {
  const arabicTitle = 'منصة سحابية متكاملة للفرق الهندسية الموزعة والنشر الآلي للتطبيقات';
  const arabicSummary =
    'انشر التطبيقات داخل حاويات وأدر قواعد البيانات الإنتاجية وراجع سجلات الطلبات من لوحة واحدة مع رصيد استخدام مسجل للحسابات الجديدة.';
  const { html } = pipelineCard('ar', {
    name_ar: arabicTitle,
    name_en: arabicTitle,
    headline_value: undefined,
    key_condition: 'بدون بطاقة ائتمان',
    description_ar: arabicSummary,
    description_en: arabicSummary,
  });
  assert.match(html, /<h3[^>]*dir="rtl"[^>]*class="line-clamp-2/);
  assert.match(html, /<p[^>]*dir="rtl"[^>]*class="mt-1\.5 line-clamp-2/);
});
