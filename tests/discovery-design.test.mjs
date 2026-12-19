import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const home = read('src/pages/HomePage.tsx');
const css = read('src/index.css');
const card = read('src/components/DealCard.tsx');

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

function renderHome(lang) {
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
          deals: [],
          config: null,
          loading: false,
          error: null,
          onOpenDeal: () => {},
          comparisonSelection: [],
          onToggleComparison: () => {},
          onClearComparison: () => {},
          onOpenComparison: () => {},
        })
      )
    );
  } finally {
    delete globalThis.window;
  }
}

test('discovery paths reuse the existing filters exactly once, with accessible toggle states', () => {
  assert.equal((home.match(/quickFilterOptions\.map/g) ?? []).length, 1);
  assert.match(home, /aria-label=\{lang === 'ar' \? 'فلاتر سريعة' : 'Quick filters'\}/);
  assert.match(home, /aria-pressed=\{qf\.isActive\}/);
  assert.match(home, /disabled=\{qf\.count === 0 && !qf\.isActive\}/);
  assert.match(home, /onClick=\{qf\.onToggle\}/);
  assert.match(home, /ابدأ بما يناسبك/);
  assert.match(home, /Find your starting point/);
  assert.match(home, /mt-2 grid grid-cols-2 gap-x-4 min-\[390px\]:flex min-\[390px\]:flex-wrap/);
  assert.match(home, /أدوات AI/);
  assert.match(home, /سحابيات/);
  assert.match(home, /'APIs'/);
  assert.match(home, /visibleCategories\.map/);
  assert.match(home, /showAllCategories/);
});

test('masthead keeps search as the primary action and places quick paths after it', () => {
  assert.match(home, /aria-labelledby="home-masthead-title"/);
  assert.equal((home.match(/id="deal-search"/g) ?? []).length, 1);
  assert.match(home, /maxLength=\{120\}/);
  assert.match(home, /onFilterChange\(\{ q: value \}, 'replace'\)/);
  assert.match(home, /flex flex-col gap-2\.5 sm:flex-row sm:items-center/);
  assert.ok(home.indexOf('id="deal-search"') < home.indexOf('quickFilterOptions.map'));
  assert.doesNotMatch(home, /discovery-hero/);
});

for (const { lang, placeholder, hint, quickLabel } of [
  {
    lang: 'ar',
    placeholder: 'ابحث في العروض...',
    hint: 'يمكنك البحث بالاسم أو الوصف أو المنفعة أو الفئة.',
    quickLabel: 'فلاتر سريعة',
  },
  {
    lang: 'en',
    placeholder: 'Search deals...',
    hint: 'Search by name, description, benefit or category.',
    quickLabel: 'Quick filters',
  },
]) {
  test(`rendered search input has short placeholder and linked hint (${lang})`, () => {
    const html = renderHome(lang);
    assert.equal((html.match(/id="deal-search"/g) ?? []).length, 1);
    const inputTag = /<input\b[^>]*\bid="deal-search"[^>]*>/.exec(html)?.[0];
    assert.ok(inputTag, 'search input is rendered');
    assert.ok(inputTag.includes('type="search"'));
    assert.ok(inputTag.includes(`placeholder="${placeholder}"`));
    assert.ok(inputTag.includes('aria-describedby="deal-search-hint"'));

    const describedBy = /\baria-describedby="([^"]+)"/.exec(inputTag)?.[1];
    assert.equal(describedBy, 'deal-search-hint');
    const hintTag = new RegExp(
      `<p\\b[^>]*\\bid="${describedBy}"[^>]*>([^<]*)</p>`
    ).exec(html);
    assert.ok(hintTag, `element referenced by ${describedBy} exists in the DOM`);
    assert.equal(hintTag[1], hint);
    assert.ok(
      html.indexOf('id="deal-search"') < html.indexOf('id="deal-search-hint"'),
      'hint follows the search input'
    );
    assert.ok(
      html.indexOf('id="deal-search"') < html.indexOf(`aria-label="${quickLabel}"`),
      'search appears before quick paths'
    );
    assert.doesNotMatch(html, /discovery-hero/);
  });
}

test('spotlight is CSS-only, non-intercepting and keyboard/touch aware', () => {
  assert.match(card, /className=\{`deal-spotlight group/);
  assert.match(css, /\.deal-spotlight::before\s*\{[^}]*pointer-events: none/s);
  assert.match(css, /\.deal-spotlight:focus-within::before/);
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(card, /onPointerMove|onMouseMove|requestAnimationFrame/);
  assert.match(card, /after:absolute after:inset-0/);
  assert.match(card, /relative z-10/);
});

test('reduced motion disables infinite animation instead of accelerating it', () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation: none !important/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.skeleton\s*\{\s*background-image: none;/);
});

test('visual enhancement preserves chronological spotlight and root deployment base', () => {
  assert.match(home, /hasAnyActiveFilter \? \[\] : sorted\.slice\(0, 3\)/);
  assert.match(home, /sorted\.filter\(\(d\) => !newSlugs\.has\(d\.slug\)\)/);
  assert.match(read('vite.config.ts'), /base: '\/'/);
  const deps = Object.keys(JSON.parse(read('package.json')).dependencies).sort();
  assert.deepEqual(deps, ['@supabase/postgrest-js', 'lucide-react', 'react', 'react-dom']);
});
