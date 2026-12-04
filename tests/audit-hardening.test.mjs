import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { createServer } from 'vite';

const load = (rel) =>
  import(pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, `src/lib/${rel}.js`)));

const { getDealNumericValue, sortDeals } = await load('dealSort');
const { routeMetadata } = await load('metadata');
const {
  FAVORITES_STORAGE_KEY,
  getFavorites,
  saveFavorites,
  _resetFavoritesMemoryFallback,
} = await load('favorites');
const {
  SAVED_DEALS_STORAGE_KEY,
  MAX_SAVED_DEALS,
  getSavedDeals,
  replaceSavedDeals,
  _resetMemoryFallback,
} = await load('savedDeals');
const { submitDealReport, hasRecentlyReported } = await load('dealReports');

function createMockStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, String(v));
    },
    removeItem: (k) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    get length() {
      return store.size;
    },
    key: (i) => Array.from(store.keys())[i] ?? null,
  };
}

function makeFakeSupabaseClient({
  tables,
  errorOnPage = null,
  errorOnOffset = null,
  invalidData = false,
  onRange = null,
}) {
  const rangesRequested = [];
  const queries = [];
  return {
    rangesRequested,
    queries,
    from(table) {
      let rangeStart = 0;
      let rangeEnd = 999;
      let selected = null;
      const orders = [];
      let signal = null;
      const builder = {
        select(cols) {
          selected = cols;
          return builder;
        },
        order(col, opts) {
          orders.push({ col, opts });
          return builder;
        },
        range(from, to) {
          rangeStart = from;
          rangeEnd = to;
          rangesRequested.push({ table, from, to });
          return builder;
        },
        abortSignal(abortSig) {
          signal = abortSig;
          return builder;
        },
        maybeSingle() {
          return Promise.resolve({ data: tables[table] ?? null, error: null });
        },
        then(onFulfilled, onRejected) {
          queries.push({ table, selected, orders: [...orders], from: rangeStart, to: rangeEnd, signal });
          if (onRange) {
            onRange({ table, from: rangeStart, to: rangeEnd, signal });
          }
          if (signal?.aborted) {
            return Promise.resolve({ data: null, error: { message: 'AbortError: aborted' } }).then(
              onFulfilled,
              onRejected
            );
          }
          const pageIndex = Math.floor(rangeStart / (rangeEnd - rangeStart + 1));
          if (errorOnOffset === rangeStart || errorOnPage === pageIndex) {
            return Promise.resolve({ data: null, error: { message: 'boom' } }).then(
              onFulfilled,
              onRejected
            );
          }
          if (invalidData) {
            return Promise.resolve({ data: { notAnArray: true }, error: null }).then(
              onFulfilled,
              onRejected
            );
          }
          const rows = tables[table] ?? [];
          return Promise.resolve({
            data: rows.slice(rangeStart, rangeEnd + 1),
            error: null,
          }).then(onFulfilled, onRejected);
        },
      };
      return builder;
    },
  };
}

describe('loadResources pagination', () => {
  let vite;
  let loadDeals;
  let loadGuides;

  before(async () => {
    vite = await createServer({
      configFile: resolve(process.cwd(), 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'error',
    });
    ({ loadDeals, loadGuides } = await vite.ssrLoadModule('/src/lib/loadResources.ts'));
  });

  after(async () => {
    await vite?.close();
  });

  test('loadDeals paginates across >1000 rows without silent truncation', async () => {
    const dealRows = Array.from({ length: 1050 }, (_, index) => ({
      id: `id-${index}`,
      slug: `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const client = makeFakeSupabaseClient({ tables: { deals: dealRows } });
    const result = await loadDeals(new AbortController().signal, { client, pageSize: 500 });
    assert.equal(result.value.length, 1050);
    assert.equal(result.omitted, 0);
    assert.deepEqual(client.rangesRequested, [
      { table: 'deals', from: 0, to: 499 },
      { table: 'deals', from: 500, to: 999 },
      { table: 'deals', from: 1000, to: 1499 },
    ]);
  });

  test('loadDeals quarantines duplicate slugs across page boundaries', async () => {
    const dealRows = Array.from({ length: 505 }, (_, index) => ({
      id: `id-${index}`,
      slug: index === 502 ? 'deal-10' : `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const client = makeFakeSupabaseClient({ tables: { deals: dealRows } });
    const result = await loadDeals(new AbortController().signal, { client, pageSize: 500 });
    assert.equal(result.value.length, 504);
    assert.equal(result.omitted, 1);
  });

  test('loadGuides paginates across multiple pages', async () => {
    const guideRows = Array.from({ length: 620 }, (_, index) => ({
      slug: `deal-${index}`,
      sections: {},
    }));
    const client = makeFakeSupabaseClient({ tables: { usage_guides: guideRows } });
    const result = await loadGuides(new AbortController().signal, { client, pageSize: 500 });
    assert.equal(result.value.length, 620);
    assert.deepEqual(client.rangesRequested, [
      { table: 'usage_guides', from: 0, to: 499 },
      { table: 'usage_guides', from: 500, to: 999 },
    ]);
  });

  test('loadDeals throws ResourceError network on mid-pagination failure', async () => {
    const dealRows = Array.from({ length: 600 }, (_, index) => ({
      id: `id-${index}`,
      slug: `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const client = makeFakeSupabaseClient({ tables: { deals: dealRows }, errorOnPage: 1 });
    await assert.rejects(
      () => loadDeals(new AbortController().signal, { client, pageSize: 500 }),
      (err) => err?.kind === 'network'
    );
  });

  test('loadDeals throws ResourceError invalid on non-array page payload', async () => {
    const client = makeFakeSupabaseClient({ tables: { deals: [] }, invalidData: true });
    await assert.rejects(
      () => loadDeals(new AbortController().signal, { client, pageSize: 500 }),
      (err) => err?.kind === 'invalid'
    );
  });

  test('loadDeals succeeds below MAX_PAGES * pageSize without firing a boundary probe', async () => {
    const dealRows = Array.from({ length: 199 }, (_, index) => ({
      id: `id-${index}`,
      slug: `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const client = makeFakeSupabaseClient({ tables: { deals: dealRows } });
    const result = await loadDeals(new AbortController().signal, { client, pageSize: 2 });
    assert.equal(result.value.length, 199);
    assert.equal(client.rangesRequested.length, 100);
    assert.deepEqual(client.rangesRequested.at(-1), { table: 'deals', from: 198, to: 199 });
  });

  test('loadDeals succeeds for exactly MAX_PAGES * pageSize records after one-row boundary probe', async () => {
    const dealRows = Array.from({ length: 200 }, (_, index) => ({
      id: `id-${index}`,
      slug: `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const controller = new AbortController();
    const client = makeFakeSupabaseClient({ tables: { deals: dealRows } });
    const result = await loadDeals(controller.signal, { client, pageSize: 2 });
    assert.equal(result.value.length, 200);
    assert.equal(result.omitted, 0);
    assert.equal(client.rangesRequested.length, 101);
    assert.deepEqual(client.rangesRequested.at(-1), { table: 'deals', from: 200, to: 200 });
    const firstQuery = client.queries[0];
    const probeQuery = client.queries.at(-1);
    assert.equal(probeQuery.selected, firstQuery.selected);
    assert.deepEqual(probeQuery.orders, firstQuery.orders);
    assert.equal(probeQuery.signal, controller.signal);
  });

  test('loadDeals and loadGuides reject when catalog exceeds MAX_PAGES * pageSize', async () => {
    const dealRows = Array.from({ length: 250 }, (_, index) => ({
      id: `id-${index}`,
      slug: `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const dealsClient = makeFakeSupabaseClient({ tables: { deals: dealRows } });
    await assert.rejects(
      () => loadDeals(new AbortController().signal, { client: dealsClient, pageSize: 2 }),
      (err) => err?.kind === 'invalid'
    );
    assert.deepEqual(dealsClient.rangesRequested.at(-1), { table: 'deals', from: 200, to: 200 });

    const guideRows = Array.from({ length: 201 }, (_, index) => ({
      slug: `deal-${index}`,
      sections: {},
    }));
    const guidesClient = makeFakeSupabaseClient({ tables: { usage_guides: guideRows } });
    await assert.rejects(
      () => loadGuides(new AbortController().signal, { client: guidesClient, pageSize: 2 }),
      (err) => err?.kind === 'invalid'
    );
    assert.deepEqual(guidesClient.rangesRequested.at(-1), {
      table: 'usage_guides',
      from: 200,
      to: 200,
    });
  });

  test('loadDeals fails explicitly when boundary probe returns one additional record', async () => {
    const dealRows = Array.from({ length: 201 }, (_, index) => ({
      id: `id-${index}`,
      slug: `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const client = makeFakeSupabaseClient({ tables: { deals: dealRows } });
    await assert.rejects(
      () => loadDeals(new AbortController().signal, { client, pageSize: 2 }),
      (err) => err?.kind === 'invalid'
    );
    assert.equal(client.rangesRequested.length, 101);
    assert.deepEqual(client.rangesRequested.at(-1), { table: 'deals', from: 200, to: 200 });
  });

  test('loadDeals propagates ResourceError network when boundary probe fails', async () => {
    const dealRows = Array.from({ length: 200 }, (_, index) => ({
      id: `id-${index}`,
      slug: `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const client = makeFakeSupabaseClient({ tables: { deals: dealRows }, errorOnOffset: 200 });
    await assert.rejects(
      () => loadDeals(new AbortController().signal, { client, pageSize: 2 }),
      (err) => err?.kind === 'network'
    );
    assert.deepEqual(client.rangesRequested.at(-1), { table: 'deals', from: 200, to: 200 });
  });

  test('loadDeals propagates ResourceError cancelled when aborted during boundary probe', async () => {
    const dealRows = Array.from({ length: 200 }, (_, index) => ({
      id: `id-${index}`,
      slug: `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const controller = new AbortController();
    const client = makeFakeSupabaseClient({
      tables: { deals: dealRows },
      onRange: ({ from, to }) => {
        if (from === 200 && to === 200) controller.abort();
      },
    });
    await assert.rejects(
      () => loadDeals(controller.signal, { client, pageSize: 2 }),
      (err) => err?.kind === 'cancelled'
    );
    assert.deepEqual(client.rangesRequested.at(-1), { table: 'deals', from: 200, to: 200 });
  });

  test('loadDeals quarantines duplicate slugs at exact MAX_PAGES boundary without truncation', async () => {
    const dealRows = Array.from({ length: 200 }, (_, index) => ({
      id: `id-${index}`,
      slug: index === 199 ? 'deal-0' : `deal-${index}`,
      name_ar: `عرض ${index}`,
      name_en: `Deal ${index}`,
    }));
    const client = makeFakeSupabaseClient({ tables: { deals: dealRows } });
    const result = await loadDeals(new AbortController().signal, { client, pageSize: 2 });
    assert.equal(result.value.length, 199);
    assert.equal(result.omitted, 1);
    assert.deepEqual(client.rangesRequested.at(-1), { table: 'deals', from: 200, to: 200 });
  });
});

describe('getDealNumericValue and highest_value sort', () => {
  const ref = new Date('2026-11-01T00:00:00Z');

  test('rejects non-USD quantity units such as tokens, videos, requests, and percent', () => {
    assert.equal(
      getDealNumericValue({
        benefits: [{ amount: { value: 30_000_000, unit: 'tokens', currency: null } }],
      }),
      null
    );
    assert.equal(
      getDealNumericValue({
        benefits: [{ amount: { value: 5, unit: 'videos', currency: null } }],
      }),
      null
    );
    assert.equal(
      getDealNumericValue({
        benefits: [{ amount: { value: 1000, unit: 'requests', currency: null } }],
      }),
      null
    );
    assert.equal(
      getDealNumericValue({
        benefits: [{ amount: { value: 50, unit: 'percent', currency: null } }],
      }),
      null
    );
    assert.equal(
      getDealNumericValue({
        benefits: [{ amount: { value: 100, unit: null, currency: null } }],
      }),
      null
    );
    assert.equal(
      getDealNumericValue({
        benefits: [{ amount: { value: 250, unit: 'eur', currency: 'USD' } }],
      }),
      null
    );
  });

  test('accepts explicit USD currency or USD unit and ranks USD above token quotas', () => {
    assert.equal(
      getDealNumericValue({
        benefits: [{ amount: { value: 100, unit: 'usd', currency: null } }],
      }),
      100
    );
    assert.equal(
      getDealNumericValue({
        benefits: [{ amount: { value: 50, unit: '$', currency: null } }],
      }),
      50
    );
    const deals = [
      {
        id: 'tokens',
        slug: 'tokens',
        status: 'active',
        benefits: [{ amount: { value: 30_000_000, unit: 'tokens', currency: null } }],
      },
      {
        id: 'usd',
        slug: 'usd',
        status: 'active',
        benefits: [{ amount: { value: 200, unit: 'credits', currency: 'USD' } }],
      },
    ];
    assert.deepEqual(
      sortDeals(deals, 'highest_value', ref).map((d) => d.id),
      ['usd', 'tokens']
    );
  });
});

describe('favorites, savedDeals, and dealReports hardening', () => {
  test('saveFavorites emits unified event once and clears stale memory on corrupt JSON', () => {
    _resetFavoritesMemoryFallback();
    const prevWindow = globalThis.window;
    const win = new EventTarget();
    win.localStorage = createMockStorage();
    globalThis.window = win;
    let unifiedCount = 0;
    win.addEventListener('amnabd:saved-deals-changed', () => {
      unifiedCount += 1;
    });
    try {
      saveFavorites(['alpha']);
      assert.equal(unifiedCount, 1);
      win.localStorage.setItem(FAVORITES_STORAGE_KEY, '{corrupt');
      assert.deepEqual(getFavorites(), []);
      // Calling with an unavailable storage afterwards must not resurrect 'alpha'.
      assert.deepEqual(getFavorites(null), []);
    } finally {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
    }
  });

  test('replaceSavedDeals enforces MAX_SAVED_DEALS and syncs storage', () => {
    _resetMemoryFallback();
    const storage = createMockStorage();
    const oversized = Array.from({ length: MAX_SAVED_DEALS + 10 }, (_, i) => `deal-${i}`);
    assert.equal(replaceSavedDeals(oversized, storage), true);
    assert.equal(getSavedDeals(storage).length, MAX_SAVED_DEALS);
    assert.equal(JSON.parse(storage.getItem(SAVED_DEALS_STORAGE_KEY)).length, MAX_SAVED_DEALS);
  });

  test('useFavorites delegates to useSavedDeals and FavoritesPage guards clipboard access', () => {
    const useFavoritesSrc = readFileSync(join(process.cwd(), 'src/hooks/useFavorites.ts'), 'utf8');
    const favoritesPageSrc = readFileSync(
      join(process.cwd(), 'src/pages/FavoritesPage.tsx'),
      'utf8'
    );
    assert.match(useFavoritesSrc, /useSavedDeals/);
    assert.doesNotMatch(favoritesPageSrc, /^\s*const writeText = navigator\.clipboard/m);
  });

  test('dealReports validates reason and does not overwrite existing canonical map on migration', async () => {
    await assert.rejects(
      () =>
        submitDealReport({
          dealSlug: 'valid-slug',
          reason: 'invalid_reason',
        }),
      /سبب البلاغ غير صالح/
    );
    const now = Date.now();
    const storage = createMockStorage({
      amnabd_reported_slugs_v1: JSON.stringify({ 'canonical-deal': now - 1000 }),
      ai_deals_reported_slugs_v1: JSON.stringify({ 'legacy-deal': now - 1000 }),
    });
    assert.equal(hasRecentlyReported('canonical-deal', now, storage), true);
    assert.equal(hasRecentlyReported('legacy-deal', now, storage), false);
    assert.equal(storage.getItem('ai_deals_reported_slugs_v1'), null);
  });
});

describe('compare metadata and CSP-safe offline page', () => {
  test('routeMetadata provides compare-specific bilingual title and description', () => {
    const ar = routeMetadata({ name: 'compare' }, 'ar');
    const en = routeMetadata({ name: 'compare' }, 'en');
    assert.match(ar.title, /مقارنة عرضين/);
    assert.match(en.title, /Compare two offers/);
    assert.equal(ar.canonicalUrl, 'https://amnabd.com/compare');
  });

  test('offline.html avoids inline event handlers and init-language.js binds reload buttons', () => {
    const html = readFileSync(join(process.cwd(), 'public/offline.html'), 'utf8');
    const script = readFileSync(join(process.cwd(), 'public/init-language.js'), 'utf8');
    assert.doesNotMatch(html, /\bonclick\s*=/i);
    assert.match(html, /data-reload/);

    let reloaded = 0;
    const listeners = [];
    const fakeDoc = {
      documentElement: { lang: '', dir: '' },
      title: '',
      getElementById: (id) => (id === 'arabic' || id === 'english' ? { hidden: false } : null),
      querySelectorAll: (selector) =>
        selector === '[data-reload]'
          ? [{ addEventListener: (_type, fn) => listeners.push(fn) }]
          : [],
    };
    runInNewContext(script, {
      URLSearchParams,
      document: fakeDoc,
      navigator: { language: 'en-US' },
      localStorage: { getItem: () => null },
      window: { location: { search: '', reload: () => { reloaded += 1; } } },
    });
    assert.equal(listeners.length, 1);
    listeners[0]();
    assert.equal(reloaded, 1);
  });
});
