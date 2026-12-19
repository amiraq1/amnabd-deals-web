import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sample = JSON.parse(read('sample-deal.json'));
const buildDir = process.env.AMN_TEST_BUILD_DIR;
const load = (name) =>
  import(pathToFileURL(join(buildDir, `src/lib/${name}.js`))).then((m) => m);

const discovery = await load('discovery');
const filterStateLib = await load('filterState');
const savedDeals = await load('savedDeals');

const {
  buildDealCorpus,
  buildQuickPathDefinitions,
  categoryLabel,
  categoryKey,
  categoryOptions,
  categorySearchTerms,
  matchesCategory,
  matchesCorpus,
  matchesDiscoveryCriteria,
  resolveQuickPathCategory,
  visibleCategoryOptions,
} = discovery;
const { compileQuery } = await load('normalize');
const { DEFAULT_FILTER_STATE, parseFilterState, serializeFilterState } = filterStateLib;
const { SAVED_DEALS_STORAGE_KEY, countValidSavedDeals } = savedDeals;

function makeDeal({
  slug,
  category,
  card = 'required',
  useCases = [],
  status = 'active',
  nameEn,
  descriptionEn = 'Synthetic offer description',
}) {
  const base = JSON.parse(JSON.stringify(sample));
  return {
    ...base,
    id: slug,
    slug,
    name_ar: `عرض ${slug}`,
    name_en: nameEn ?? `Offer ${slug}`,
    description_ar: 'وصف تجريبي للاختبار',
    description_en: descriptionEn,
    status,
    ends_at: null,
    use_cases: useCases,
    category: { value: category, review_status: 'verified' },
    benefits: [],
    pricing: { currency: 'USD', offer_price: 0, original_price: null, billing_cycle: 'free' },
    eligibility: {
      ...base.eligibility,
      card_required: card,
      countries: { status: 'worldwide', values: [] },
      open_to_all: 'no',
      applicant_type: 'any',
      new_account: 'not_required',
      phone_required: 'not_required',
    },
    registration: {
      ...base.registration,
      deadline: { date: null, status: 'unknown' },
      credit_validity: { duration: null, unit: null, status: 'unknown' },
    },
    review: {
      ...base.review,
      reviewed_on: '2026-12-01',
      verified_on: '2026-12-01',
      offer_status: status === 'expired' ? 'expired' : 'active',
      verification_status: 'supported',
      verdict: 'verified',
      unknown_fields: [],
    },
    get_offer: {
      url: 'https://example.org/offer',
      type: 'official',
      label: { ar: 'صفحة العرض الرسمية', en: 'Official offer page' },
    },
    official_sources: [
      { url: 'https://example.org/source', title: 'Synthetic source', claims: [] },
    ],
    created_at: '2026-12-01T00:00:00Z',
  };
}

const deals = [
  makeDeal({
    slug: 'ai-1',
    category: 'ai-tools',
    card: 'not_required',
    useCases: ['coding'],
    nameEn: 'Alpha AI Studio',
    descriptionEn: 'Alpha coding workspace',
  }),
  makeDeal({
    slug: 'ai-2',
    category: 'AI-Tools',
    card: 'required',
    useCases: ['chat'],
    nameEn: 'Beta AI Suite',
  }),
  makeDeal({
    slug: 'ai-expired',
    category: 'ai-tools',
    card: 'not_required',
    useCases: ['coding'],
    status: 'expired',
    nameEn: 'Expired AI Offer',
  }),
  makeDeal({
    slug: 'cloud-1',
    category: 'cloud',
    card: 'not_required',
    useCases: ['deployment', 'coding'],
    nameEn: 'Alpha Cloud One',
    descriptionEn: 'Alpha Cloud hosting',
  }),
  makeDeal({
    slug: 'cloud-2',
    category: 'Cloud',
    card: 'required',
    useCases: ['coding'],
    nameEn: 'Beta Cloud Two',
  }),
  makeDeal({
    slug: 'api-1',
    category: 'api',
    card: 'not_required',
    useCases: ['agents'],
    nameEn: 'Alpha API One',
  }),
  makeDeal({
    slug: 'api-2',
    category: 'api',
    card: 'required',
    useCases: ['coding'],
    nameEn: 'Beta API Two',
  }),
  makeDeal({
    slug: 'coding-1',
    category: 'coding',
    card: 'not_required',
    useCases: ['coding'],
    nameEn: 'Alpha Code One',
  }),
  makeDeal({ slug: 'other-1', category: 'other', card: 'required', useCases: ['writing'] }),
  makeDeal({ slug: 'ai-model-1', category: 'ai-model', card: 'not_required', useCases: ['coding'] }),
  makeDeal({
    slug: 'cloud-hosting-1',
    category: 'cloud-hosting',
    card: 'not_required',
    useCases: ['deployment'],
  }),
  makeDeal({ slug: 'uncat-1', category: 'unknown', card: 'not_required', useCases: ['coding'] }),
];

const referenceNow = new Date('2026-12-19T12:00:00Z');
const corpora = new Map(deals.map((deal) => [deal.id, buildDealCorpus(deal)]));
const savedSet = new Set(['ai-1', 'cloud-1']);

function baseState(overrides = {}) {
  return {
    q: '',
    category: null,
    uncategorized: false,
    useCases: [],
    applicant: 'all',
    card: 'all',
    country: '',
    countryStatus: 'all',
    endingSoon: false,
    savedOnly: false,
    ...overrides,
  };
}

function contextFor(customSaved = savedSet) {
  return { referenceNow, corpora, savedSet: customSaved };
}

function resultsFor(state, overrides, customSaved = savedSet) {
  return deals.filter((deal) =>
    matchesDiscoveryCriteria(deal, state, contextFor(customSaved), overrides),
  );
}

function definitionsFor(state, categories = categoryOptions(deals, 'en'), customSaved = savedSet) {
  return buildQuickPathDefinitions({
    state,
    categories,
    countMatching: (overrides) =>
      deals.filter((deal) =>
        matchesDiscoveryCriteria(deal, state, contextFor(customSaved), overrides),
      ).length,
  });
}

function def(defs, key) {
  const found = defs.find((item) => item.key === key);
  assert.ok(found, `quick path ${key} exists`);
  return found;
}

let vite;
let HomePage;
let LanguageProvider;

before(async () => {
  vite = await createServer({
    configFile: resolve(process.cwd(), 'vite.config.ts'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  ({ default: HomePage } = await vite.ssrLoadModule('/src/pages/HomePage.tsx'));
  ({ LanguageProvider } = await vite.ssrLoadModule('/src/context/LanguageContext.tsx'));
});

after(async () => {
  await vite?.close();
});

function renderHome(lang, { rows = deals, filter = DEFAULT_FILTER_STATE } = {}) {
  const values = new Map();
  globalThis.window = {
    location: {
      search: `?lang=${lang}`,
      hash: '',
      href: `https://amnabd.test/?lang=${lang}`,
    },
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  try {
    return renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(HomePage, {
          deals: rows,
          config: null,
          loading: false,
          error: null,
          filterState: filter,
          onFilterChange: () => {},
          onResetFilters: () => {},
          onOpenDeal: () => {},
          comparisonSelection: [],
          onToggleComparison: () => {},
          onClearComparison: () => {},
          onOpenComparison: () => {},
        }),
      ),
    );
  } finally {
    delete globalThis.window;
  }
}

function extractDiv(html, needle) {
  const needleAt = html.indexOf(needle);
  assert.ok(needleAt >= 0, `markup exists: ${needle}`);
  const start = html.lastIndexOf('<div', needleAt);
  const re = /<\/?div\b[^>]*>/g;
  re.lastIndex = start;
  let depth = 0;
  let match;
  while ((match = re.exec(html))) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return html.slice(start, re.lastIndex);
  }
  throw new Error(`unbalanced group: ${needle}`);
}

function buttonsIn(markup) {
  const decode = (value) =>
    value
      .replace(/&amp;/g, '&')
      .replace(/&#x27;/g, "'")
      .replace(/&quot;/g, '"');
  return [...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((match) => {
    const attrs = match[1];
    const inner = match[2];
    const spans = [...inner.matchAll(/<span[^>]*>([\s\S]*?)<\/span>/g)]
      .map((s) => s[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    return {
      attrs,
      text: inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      label: decode(spans[0] ?? ''),
      spans,
      disabled: /\bdisabled(?:="")?(?:\s|$)/.test(attrs),
      pressed: /aria-pressed="(true|false)"/.exec(attrs)?.[1],
    };
  });
}

test('quick path counts equal the result set produced by activation with the same matcher', () => {
  const state = baseState();
  const defs = definitionsFor(state);
  for (const item of defs) {
    assert.equal(item.isActive, false, `${item.key} starts inactive`);
    const next = { ...state, ...item.update };
    assert.equal(
      item.count,
      resultsFor(next, {}).length,
      `${item.key} count equals results after activation`,
    );
    assert.equal(item.count, resultsFor(state, item.update).length);
    for (const field of ['q', 'category', 'uncategorized', 'useCases', 'applicant', 'card', 'country', 'countryStatus', 'endingSoon', 'savedOnly']) {
      if (field in item.update) continue;
      assert.deepEqual(next[field], state[field], `${item.key} keeps ${field}`);
    }
  }
});

test('No card, Cloud, AI tools and APIs use their exact target and match results', () => {
  const state = baseState();
  const defs = definitionsFor(state);
  assert.equal(def(defs, 'noCard').count, resultsFor(state, { card: 'not_required' }).length);
  assert.equal(def(defs, 'noCard').count, 8);
  assert.equal(def(defs, 'aiTools').count, resultsFor(state, { category: 'ai-tools', uncategorized: false }).length);
  assert.equal(def(defs, 'aiTools').count, 3, 'includes the expired ai-tools row shown in results');
  assert.equal(def(defs, 'cloud').count, resultsFor(state, { category: 'cloud', uncategorized: false }).length);
  assert.equal(def(defs, 'cloud').count, 2, 'Cloud does not include cloud-hosting');
  assert.equal(def(defs, 'apis').count, resultsFor(state, { category: 'api', uncategorized: false }).length);
  assert.equal(def(defs, 'apis').count, 2, 'API does not include ai-tools');
});

test('active shortcuts show current result counts and a second activation clears only that filter', () => {
  const state = baseState({
    card: 'not_required',
    category: 'cloud',
    useCases: ['coding'],
    q: 'Cloud',
  });
  assert.equal(resultsFor(state, {}).length, 1, 'fixture has one matching cloud deal');
  const defs = definitionsFor(state);
  for (const key of ['noCard', 'cloud']) {
    const item = def(defs, key);
    assert.equal(item.isActive, true, `${key} reports active`);
    assert.equal(item.count, resultsFor(state, {}).length, `${key} active count equals current results`);
  }

  const noCardOff = { ...state, ...def(defs, 'noCard').update };
  assert.equal(noCardOff.card, 'all');
  assert.equal(noCardOff.category, 'cloud');
  assert.deepEqual(noCardOff.useCases, ['coding']);
  assert.equal(noCardOff.q, 'Cloud');
  assert.equal(def(definitionsFor(noCardOff), 'noCard').isActive, false);

  const cloudOff = { ...state, ...def(defs, 'cloud').update };
  assert.equal(cloudOff.category, null);
  assert.equal(cloudOff.uncategorized, false);
  assert.equal(cloudOff.card, 'not_required');
  assert.deepEqual(cloudOff.useCases, ['coding']);
  assert.equal(cloudOff.q, 'Cloud');
  assert.equal(def(definitionsFor(cloudOff), 'cloud').isActive, false);
});

test('shortcut counts keep other active filters, including query, saved and use cases', () => {
  const state = baseState({
    q: 'Alpha',
    useCases: ['coding'],
    applicant: 'all',
    country: '',
    savedOnly: true,
  });
  const defs = definitionsFor(state, categoryOptions(deals, 'ar'), savedSet);
  for (const item of defs) {
    const next = { ...state, ...item.update };
    assert.equal(item.count, resultsFor(next, {}, savedSet).length);
    assert.equal(item.count, resultsFor(state, item.update, savedSet).length);
    assert.equal(next.q, 'Alpha');
    assert.deepEqual(next.useCases, ['coding']);
    assert.equal(next.savedOnly, true);
  }
  const cloud = def(defs, 'cloud');
  assert.equal(
    cloud.count,
    resultsFor(state, { category: 'cloud', uncategorized: false }, savedSet).length,
  );
  assert.equal(cloud.count, 1, 'Cloud keeps the saved + Alpha + coding filters');
});

test('rendered use-case chips count through the same matcher and keep other active filters', () => {
  const labelToValue = {
    'Coding & Dev': 'coding',
    'Cloud & Hosting': 'deployment',
    'Search & Chat': 'chat',
    'Design & Images': 'design',
    'Writing & Content': 'writing',
    'AI Agents': 'agents',
  };
  const countIn = (span) => Number(/\((\d+)\)/.exec(span)?.[1]);
  const state = baseState({ q: 'Alpha', category: 'cloud' });
  const html = renderHome('en', {
    filter: { ...DEFAULT_FILTER_STATE, q: 'Alpha', category: 'cloud' },
  });
  const group = extractDiv(html, 'role="group" aria-labelledby="home-use-case-label"');
  const buttons = buttonsIn(group);
  assert.ok(buttons.length > 0);
  for (const button of buttons) {
    const value = labelToValue[button.label];
    assert.ok(value, `known use case label: ${button.label}`);
    const expected = resultsFor(state, { useCases: [...state.useCases, value] }).length;
    assert.equal(countIn(button.spans.at(-1)), expected, `${value} count matches activation`);
    assert.equal(button.pressed, 'false');
    if (expected === 0) assert.equal(button.disabled, true, `${value} zero count is disabled`);
  }

  const selected = baseState({ q: 'Alpha', category: 'cloud', useCases: ['coding'] });
  const selectedHtml = renderHome('en', {
    filter: { ...DEFAULT_FILTER_STATE, q: 'Alpha', category: 'cloud', useCases: ['coding'] },
  });
  const selectedButtons = buttonsIn(
    extractDiv(selectedHtml, 'role="group" aria-labelledby="home-use-case-label"'),
  );
  const codingButton = selectedButtons.find((button) => button.label === 'Coding & Dev');
  assert.equal(codingButton.pressed, 'true');
  assert.equal(countIn(codingButton.spans.at(-1)), resultsFor(selected, {}).length);
  const selectedExpected = deals.filter((deal) =>
    matchesDiscoveryCriteria(deal, selected, contextFor(savedSet), { useCases: [] }),
  ).length;
  assert.equal(
    resultsFor(baseState({ q: 'Alpha', category: 'cloud', useCases: [] }), { useCases: [] }).length,
    selectedExpected,
    'clearing the selected use case uses the shared matcher',
  );
});

test('zero-count and missing-category shortcuts do not guess a nearby category', () => {
  const sparse = [
    makeDeal({ slug: 'model', category: 'ai-model', card: 'required' }),
    makeDeal({ slug: 'hosting', category: 'cloud-hosting', card: 'required' }),
    makeDeal({ slug: 'plural', category: 'apis', card: 'required' }),
    makeDeal({ slug: 'old', category: 'AI Models', card: 'required' }),
  ];
  const sparseCategories = categoryOptions(sparse, 'en');
  const state = baseState();
  const defs = buildQuickPathDefinitions({
    state,
    categories: sparseCategories,
    countMatching: (overrides) =>
      sparse.filter((deal) =>
        matchesDiscoveryCriteria(deal, state, {
          referenceNow,
          corpora: new Map(sparse.map((deal) => [deal.id, buildDealCorpus(deal)])),
          savedSet: new Set(),
        }, overrides),
      ).length,
  });
  for (const key of ['aiTools', 'cloud', 'apis']) {
    const item = def(defs, key);
    assert.equal(item.count, 0);
    assert.equal(item.available, false);
    assert.equal(item.isActive, false);
    assert.deepEqual(item.update, {});
  }
  assert.equal(resolveQuickPathCategory(sparseCategories, 'aiTools'), undefined);
  assert.equal(resolveQuickPathCategory(sparseCategories, 'cloud'), undefined);
  assert.equal(resolveQuickPathCategory(sparseCategories, 'apis'), undefined);
});

test('category identity remains exact: key normalization only, no partial matching or merging', () => {
  const options = categoryOptions(deals, 'en');
  assert.equal(resolveQuickPathCategory(options, 'aiTools').key, 'ai-tools');
  assert.equal(resolveQuickPathCategory(options, 'cloud').key, 'cloud');
  assert.equal(resolveQuickPathCategory(options, 'apis').key, 'api');
  assert.equal(categoryKey('  AI-Tools  '), 'ai-tools');
  assert.equal(categoryKey('API'), 'api');
  assert.equal(matchesCategory('AI-Tools', 'ai-tools'), true);
  assert.equal(matchesCategory('api', 'ai-tools'), false);
  assert.equal(matchesCategory('cloud-hosting', 'cloud'), false);
  assert.equal(matchesCategory('apis', 'api'), false);

  const sparseCategories = categoryOptions(deals.filter((d) => d.category.value === 'ai-model'), 'en');
  assert.equal(resolveQuickPathCategory(sparseCategories, 'aiTools'), undefined);
});

test('category labels translate the four technical keys in both languages and leave unknown values literal', () => {
  const expected = {
    'ai-tools': { ar: 'أدوات الذكاء الاصطناعي', en: 'AI Tools' },
    api: { ar: 'واجهات API', en: 'APIs' },
    coding: { ar: 'برمجة وتطوير', en: 'Coding & Development' },
    other: { ar: 'أخرى', en: 'Other' },
  };
  for (const [key, labels] of Object.entries(expected)) {
    assert.equal(categoryLabel(key, 'ar'), labels.ar);
    assert.equal(categoryLabel(key, 'en'), labels.en);
    assert.equal(categoryLabel(key.toUpperCase(), 'en'), labels.en);
  }
  assert.equal(categoryLabel('Vendor New Category', 'en'), 'Vendor New Category');
  assert.equal(categoryLabel('Vendor New Category', 'ar'), 'Vendor New Category');
  assert.equal(categoryLabel('', 'ar'), 'غير مصنّف');
  assert.equal(categoryLabel('', 'en'), 'Uncategorized');

  const options = categoryOptions(deals, 'en');
  for (const key of Object.keys(expected)) {
    const option = options.find((item) => item.key === key);
    assert.ok(option, `${key} is a raw option key`);
    assert.equal(option.label, expected[key].en);
  }
});

test('category URL parameters keep their raw keys and stay round-trippable', () => {
  for (const key of ['ai-tools', 'api', 'coding', 'other']) {
    const state = parseFilterState(`?category=${key}`);
    assert.equal(state.category, key);
    assert.equal(serializeFilterState(state), `category=${key}`);
  }
  const serialized = serializeFilterState({ ...DEFAULT_FILTER_STATE, category: 'api' });
  assert.equal(serialized, 'category=api');
  assert.equal(serialized.includes('ai-tools'), false);
});

test('category ordering is usage-first, selected remains visible outside the top 8, and More/Show less covers the rest', () => {
  const options = Array.from({ length: 10 }, (_, i) => ({
    key: `cat-${i}`,
    label: `Category ${i}`,
    count: i === 9 ? 1 : 30 - i,
  }));
  const ordered = visibleCategoryOptions(options, {
    category: null,
    uncategorized: false,
    lang: 'en',
    showAll: false,
  });
  assert.equal(ordered.length, 8);
  assert.deepEqual(ordered.map((item) => item.key), Array.from({ length: 8 }, (_, i) => `cat-${i}`));
  assert.ok(ordered.every((item, i) => i === 0 || ordered[i - 1].count >= item.count));

  const selected = visibleCategoryOptions(options, {
    category: 'cat-9',
    uncategorized: false,
    lang: 'en',
    showAll: false,
  });
  assert.equal(selected.length, 9);
  assert.equal(selected.at(-1).key, 'cat-9');
  assert.ok(selected.some((item) => item.key === 'cat-9'));

  const all = visibleCategoryOptions(options, {
    category: 'cat-9',
    uncategorized: false,
    lang: 'en',
    showAll: true,
  });
  assert.equal(all.length, 10);
  assert.equal(all.at(-1).key, 'cat-9');

  const uncategorizedLast = visibleCategoryOptions(
    [...options.slice(0, 3), { key: '', label: 'غير مصنّف', count: 99 }],
    { category: null, uncategorized: false, lang: 'ar', showAll: false },
  );
  assert.equal(uncategorizedLast.at(-1).key, '');
});

test('rendered categories use translated labels and keep Saved outside the Deal categories group', () => {
  const html = renderHome('en');
  const categoriesGroup = extractDiv(html, 'role="group" aria-label="Deal categories"');
  const savedGroup = extractDiv(html, 'role="group" aria-labelledby="home-saved-title"');

  assert.ok(savedGroup.includes('aria-pressed="false"'));
  assert.ok(savedGroup.includes('aria-describedby="saved-deals-scope"'));
  assert.ok(savedGroup.includes('Saved'));
  assert.equal(categoriesGroup.includes('saved-deals-scope'), false);
  assert.equal(categoriesGroup.includes('Bookmark'), false);
  assert.equal(buttonsIn(categoriesGroup).some((button) => /Saved|المحفوظة/.test(button.text)), false);
  assert.ok(html.indexOf('id="home-saved-title"') < html.indexOf('role="group" aria-label="Deal categories"'));

  assert.ok(categoriesGroup.includes('AI Tools'));
  assert.ok(categoriesGroup.includes('APIs'));
  assert.ok(categoriesGroup.includes('Coding &amp; Development'));
  assert.ok(!categoriesGroup.includes('>ai-tools<'));
  assert.ok(!categoriesGroup.includes('>api<'));

  const arabic = renderHome('ar');
  const arabicCategories = extractDiv(arabic, 'role="group" aria-label="فئات العروض"');
  assert.ok(arabicCategories.includes('أدوات الذكاء الاصطناعي'));
  assert.ok(arabicCategories.includes('واجهات API'));
  assert.ok(arabicCategories.includes('برمجة وتطوير'));
  assert.ok(arabicCategories.includes('أخرى'));
  const arabicSaved = extractDiv(arabic, 'role="group" aria-labelledby="home-saved-title"');
  assert.ok(arabicSaved.includes('المحفوظة'));
  assert.equal(arabicCategories.includes('saved-deals-scope'), false);
});

test('rendered quick paths expose accurate counts, active state and disabled zero counts', () => {
  const html = renderHome('en');
  const quickGroup = extractDiv(html, 'role="group" aria-label="Quick filters"');
  const buttons = buttonsIn(quickGroup);
  const byText = (prefix) => buttons.find((button) => button.label === prefix);

  const expected = definitionsFor(baseState());
  for (const key of ['noCard', 'aiTools', 'cloud', 'apis']) {
    const labels = { noCard: 'No card required', aiTools: 'AI tools', cloud: 'Cloud', apis: 'APIs' };
    const button = byText(labels[key]);
    assert.ok(button, `${labels[key]} shortcut rendered`);
    assert.equal(button.spans.at(-1), String(def(expected, key).count), `${labels[key]} count`);
    assert.equal(button.pressed, 'false');
  }

  const active = renderHome('en', {
    filter: { ...DEFAULT_FILTER_STATE, card: 'not_required', category: 'cloud' },
  });
  const activeButtons = buttonsIn(extractDiv(active, 'role="group" aria-label="Quick filters"'));
  assert.equal(activeButtons.find((button) => button.label === 'No card required').pressed, 'true');
  assert.equal(activeButtons.find((button) => button.label === 'Cloud').pressed, 'true');
  assert.equal(activeButtons.find((button) => button.label === 'APIs').pressed, 'false');

  const sparse = deals.filter((deal) => deal.category.value === 'unknown');
  const sparseHtml = renderHome('en', { rows: sparse });
  const sparseButtons = buttonsIn(extractDiv(sparseHtml, 'role="group" aria-label="Quick filters"'));
  for (const label of ['AI tools', 'Cloud', 'APIs']) {
    assert.equal(sparseButtons.find((button) => button.label === label).disabled, true);
  }
});

test('Saved count uses valid catalog slugs, keeps saved URL state, and storage contract is unchanged', () => {
  assert.equal(SAVED_DEALS_STORAGE_KEY, 'amnabd_saved_deals_v1');
  assert.equal(countValidSavedDeals(['ai-1', 'gone', 'cloud-1', 'ai-1'], deals.map((deal) => deal.slug)), 2);
  const savedState = parseFilterState('?saved=1');
  assert.equal(savedState.savedOnly, true);
  assert.equal(serializeFilterState(savedState), 'saved=1');
  assert.equal(parseFilterState('?saved=0').savedOnly, false);

  const html = renderHome('en', { filter: { ...DEFAULT_FILTER_STATE, savedOnly: true } });
  const savedGroup = extractDiv(html, 'role="group" aria-labelledby="home-saved-title"');
  const savedButton = buttonsIn(savedGroup)[0];
  assert.equal(savedButton.pressed, 'true');
  assert.match(savedButton.text, /Saved\s*\(\s*0\s*\)/);
  assert.ok(html.includes('id="saved-deals-scope"'));
});

test('existing search, filter state and category validation contracts are unchanged', () => {
  const validCategories = new Set(categoryOptions(deals, 'en').map((option) => option.key));
  const parsed = parseFilterState('?q=Alpha&category=ai-tools&card=not_required&use_case=coding', validCategories);
  assert.equal(parsed.q, 'Alpha');
  assert.equal(parsed.category, 'ai-tools');
  assert.equal(parsed.card, 'not_required');
  assert.deepEqual(parsed.useCases, ['coding']);
  assert.equal(serializeFilterState(parsed), 'q=Alpha&category=ai-tools&card=not_required&use_case=coding');

  const invalid = parseFilterState('?category=ai', validCategories);
  assert.equal(invalid.category, null);
  assert.equal(invalid.categoryValidation, 'invalid');
  assert.equal(invalid.invalidCategory, 'ai');

  const allState = parseFilterState('?category=all', new Set([...validCategories, 'all']));
  assert.equal(allState.category, 'all');
  assert.equal(serializeFilterState(allState), 'category=all');
  assert.equal(parseFilterState('?category=all', validCategories).category, null);
});

test('category display labels remain translated after search separation', () => {
  const expected = {
    'ai-tools': { ar: 'أدوات الذكاء الاصطناعي', en: 'AI Tools' },
    api: { ar: 'واجهات API', en: 'APIs' },
    coding: { ar: 'برمجة وتطوير', en: 'Coding & Development' },
    other: { ar: 'أخرى', en: 'Other' },
  };
  for (const [key, labels] of Object.entries(expected)) {
    assert.equal(categoryLabel(key, 'ar'), labels.ar);
    assert.equal(categoryLabel(key, 'en'), labels.en);
  }
});

test('category search terms expose the raw key and preserve pre-Phase-02B searchable labels', () => {
  for (const key of ['ai-tools', 'api', 'coding', 'other']) {
    const terms = categorySearchTerms(key);
    assert.ok(terms.includes(key), `${key} raw key is a search term`);
    const deal = makeDeal({
      slug: `search-${key}`,
      category: key,
      card: 'required',
      nameEn: 'Neutral Name',
      descriptionEn: 'Neutral description',
    });
    const corpus = buildDealCorpus(deal);
    assert.equal(matchesCorpus(corpus, key), true, `${key} remains searchable`);
    assert.equal(matchesCorpus(corpus, compileQuery(key)), true, `${key} compiles through normalize`);
  }

  const oldSearchable = [
    ['Cloud', ['cloud', 'سحابيات']],
    ['Design', ['design', 'تصميم']],
    ['Education', ['education', 'تعليم']],
    ['AI Models', ['ai models', 'نماذج', 'ذكاء', 'اصطناعي']],
  ];
  for (const [category, queries] of oldSearchable) {
    const deal = makeDeal({
      slug: `old-${category}`,
      category,
      card: 'required',
      nameEn: 'Neutral Name',
      descriptionEn: 'Neutral description',
    });
    const corpus = buildDealCorpus(deal);
    for (const query of queries) {
      assert.equal(matchesCorpus(corpus, query), true, `${category} keeps ${query}`);
    }
  }
});

test('display-only translations added in Phase 02B do not automatically enter search', () => {
  const cases = [
    ['ai-tools', ['الذكاء', 'أدوات']],
    ['api', ['واجهات']],
    ['coding', ['برمجة']],
    ['other', ['أخرى']],
  ];
  for (const [category, forbidden] of cases) {
    const deal = makeDeal({
      slug: `isolated-${category}`,
      category,
      card: 'required',
      nameEn: 'Neutral Name',
      descriptionEn: 'Neutral description',
    });
    const corpus = buildDealCorpus(deal);
    for (const word of forbidden) {
      assert.equal(
        matchesCorpus(corpus, word),
        false,
        `${category} does not auto-index ${word}`,
      );
    }
  }
});

test('search separation does not change filtering, URL values or corpus raw keys', () => {
  assert.equal(matchesCategory('AI-Tools', 'ai-tools'), true);
  assert.equal(matchesCategory('api', 'ai-tools'), false);
  const state = parseFilterState('?category=ai-tools');
  assert.equal(state.category, 'ai-tools');
  assert.equal(serializeFilterState(state), 'category=ai-tools');
  assert.deepEqual(categorySearchTerms(''), [categoryLabel('', 'ar'), categoryLabel('', 'en')]);
});

test('search category terms are an independent map, not derived from display labels', () => {
  for (const key of ['ai-tools', 'api', 'coding', 'other']) {
    assert.deepEqual(categorySearchTerms(key), [key], `${key} search terms stay raw-only`);
    const displayAr = categoryLabel(key, 'ar');
    const displayEn = categoryLabel(key, 'en');
    assert.ok(!categorySearchTerms(key).includes(displayAr), `${key} display AR not auto-indexed`);
    assert.ok(!categorySearchTerms(key).includes(displayEn), `${key} display EN not auto-indexed`);
  }

  const oldKeys = [
    'cloud',
    'development',
    'design',
    'education',
    'ai models',
    'سحابيات',
    'تطوير',
    'تصميم',
    'تعليم',
    'نماذج ذكاء اصطناعي',
  ];
  for (const key of oldKeys) {
    const terms = categorySearchTerms(key);
    assert.ok(terms.includes(key), `${key} raw key remains searchable`);
    assert.equal(terms.length, 3, `${key} has raw + ar + en search terms`);
  }
});

test('new display-only translations do not auto-enter search corpus (isolated fixtures)', () => {
  const cases = [
    { category: 'api', forbidden: ['apis', 'واجهات'] },
    { category: 'coding', forbidden: ['development', 'برمجة', 'تطوير'] },
    { category: 'other', forbidden: ['أخرى'] },
    { category: 'ai-tools', forbidden: ['الذكاء', 'أدوات'] },
  ];
  for (const { category, forbidden } of cases) {
    const deal = makeDeal({
      slug: `isolated-forbidden-${category}`,
      category,
      card: 'required',
      nameEn: 'Neutral Name',
      descriptionEn: 'Neutral description',
    });
    const corpus = buildDealCorpus(deal);
    for (const word of forbidden) {
      assert.equal(
        matchesCorpus(corpus, word),
        false,
        `${category} does not auto-index ${word}`,
      );
      assert.equal(
        matchesCorpus(corpus, compileQuery(word)),
        false,
        `${category} does not auto-index ${word} via compileQuery`,
      );
    }
    assert.equal(matchesCorpus(corpus, category), true, `${category} raw key stays searchable`);
  }
});

test('all pre-Phase-02B category search terms remain searchable', () => {
  const oldMap = {
    'بحث وتطوير': { ar: 'بحث وتطوير', en: 'Research & Development' },
    'صوت وذكاء اصطناعي': { ar: 'صوت وذكاء اصطناعي', en: 'Voice & AI' },
    'استضافة وبوابات ai': { ar: 'استضافة وبوابات AI', en: 'Hosting & AI Gateways' },
    'استضافة وبوابات AI': { ar: 'استضافة وبوابات AI', en: 'Hosting & AI Gateways' },
    'استضافة وسحابيات': { ar: 'استضافة وسحابيات', en: 'Hosting & Cloud' },
    'برمجة وتطوير': { ar: 'برمجة وتطوير', en: 'Coding & Development' },
    'تصميم وواجهات': { ar: 'تصميم وواجهات', en: 'Design & UI' },
    'فيديو وصور': { ar: 'فيديو وصور', en: 'Video & Images' },
    'سحابيات': { ar: 'سحابيات', en: 'Cloud' },
    'تطوير': { ar: 'تطوير', en: 'Development' },
    'تصميم': { ar: 'تصميم', en: 'Design' },
    'تعليم': { ar: 'تعليم', en: 'Education' },
    'نماذج ذكاء اصطناعي': { ar: 'نماذج ذكاء اصطناعي', en: 'AI Models' },
    cloud: { ar: 'سحابيات', en: 'Cloud' },
    development: { ar: 'تطوير', en: 'Development' },
    design: { ar: 'تصميم', en: 'Design' },
    education: { ar: 'تعليم', en: 'Education' },
    'ai models': { ar: 'نماذج ذكاء اصطناعي', en: 'AI Models' },
  };
  for (const [key, { ar, en }] of Object.entries(oldMap)) {
    const deal = makeDeal({
      slug: `old-search-${key}`,
      category: key,
      card: 'required',
      nameEn: 'Neutral Name',
      descriptionEn: 'Neutral description',
    });
    const corpus = buildDealCorpus(deal);
    for (const query of [key, ar, en]) {
      assert.equal(
        matchesCorpus(corpus, query),
        true,
        `${key} keeps search term: ${query}`,
      );
      assert.equal(
        matchesCorpus(corpus, compileQuery(query)),
        true,
        `${key} compiles search term: ${query}`,
      );
    }
  }

  const highlighted = [
    ['cloud', 'Cloud'],
    ['development', 'Development'],
    ['design', 'Design'],
    ['education', 'Education'],
    ['ai models', 'AI Models'],
  ];
  for (const [category, query] of highlighted) {
    const deal = makeDeal({
      slug: `highlight-${category}`,
      category,
      card: 'required',
      nameEn: 'Neutral Name',
      descriptionEn: 'Neutral description',
    });
    const corpus = buildDealCorpus(deal);
    assert.equal(matchesCorpus(corpus, query), true, `${category} keeps ${query}`);
  }
});

test('search corpus comparison keeps raw keys and excludes new display labels', () => {
  for (const category of ['ai-tools', 'api', 'coding', 'other']) {
    const deal = makeDeal({
      slug: `corpus-compare-${category}`,
      category,
      card: 'required',
      nameEn: 'Neutral Name',
      descriptionEn: 'Neutral description',
    });
    const corpus = buildDealCorpus(deal);
    assert.equal(matchesCorpus(corpus, category), true, `${category} raw key searchable`);
    const displayAr = categoryLabel(category, 'ar');
    const displayEn = categoryLabel(category, 'en');
    for (const word of new Set([...displayAr.split(/\s+/), ...displayEn.split(/\s+/)])) {
      if (word && word !== category && !category.includes(word.toLowerCase())) {
        assert.equal(
          corpus.includes(word),
          false,
          `${category} corpus does not embed display word ${word}`,
        );
      }
    }
  }

  const oldCategory = 'cloud';
  const oldDeal = makeDeal({
    slug: 'corpus-compare-cloud',
    category: oldCategory,
    card: 'required',
    nameEn: 'Neutral Name',
    descriptionEn: 'Neutral description',
  });
  const oldCorpus = buildDealCorpus(oldDeal);
  assert.equal(matchesCorpus(oldCorpus, 'Cloud'), true);
  assert.equal(matchesCorpus(oldCorpus, 'سحابيات'), true);
  assert.equal(matchesCorpus(oldCorpus, 'cloud'), true);
});
