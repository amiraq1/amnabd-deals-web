import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const load = (name) =>
  import(pathToFileURL(join(process.env.AMN_TEST_BUILD_DIR, `src/lib/${name}.js`)).href);
const { parseComparisonSlugs } = await load('comparison');
const { resolveLocationChange } = await load('routes');

// FIND-05: `comparisonSlugs` in src/App.tsx was memoized on `[route.name]`
// only, so it never re-derived when `?offer=` changed while the visitor
// stayed on `/compare` (in-app pushState/replaceState, or back/forward
// popstate). `route` itself comes from the pathname only
// (`parseHash(window.location.pathname)`), so `route.name` stays `'compare'`
// across all of those changes and the memo kept returning the first slugs.
//
// Coverage note: this harness runs node:test over pure library functions —
// there is no DOM, no jsdom, no React renderer — so the React memo cannot be
// executed here. The defect is therefore guarded at the two seams that exist
// in this harness:
//   (1) the pure functions the memo depends on (parser + popstate funnel),
//       exercised directly below; and
//   (2) the memo's own dependency array in src/App.tsx, guarded by a source
//       assertion (the test that fails before the fix).
// What this file does NOT cover: a live browser re-render proving React
// actually recomputes the memo after the fix. That needs the browser QA
// harness (tests/*.cjs, Playwright) or a manual check on /compare.

test('FIND-05: parseComparisonSlugs follows the query on every derivation', () => {
  // Initial entry to /compare?offer=a,b.
  assert.deepEqual(parseComparisonSlugs('?offer=a&offer=b'), ['a', 'b']);
  // The query changes while staying on /compare.
  assert.deepEqual(parseComparisonSlugs('?offer=c&offer=d'), ['c', 'd']);
  // Removing ?offer=, or an empty/invalid value, yields no slugs — the page
  // must not invent offers that do not exist.
  assert.deepEqual(parseComparisonSlugs(''), []);
  assert.deepEqual(parseComparisonSlugs('?offer='), []);
  assert.deepEqual(parseComparisonSlugs('?offer=a'), []);
  assert.deepEqual(parseComparisonSlugs('?offer=a&offer=a'), []);
  assert.deepEqual(parseComparisonSlugs('?offer=a&offer=b&offer=c'), []);
  assert.deepEqual(parseComparisonSlugs('?offer=a&offer=bad%2Fslug'), []);
});

test('FIND-05: a search-only change on /compare is an applied location change', () => {
  const at = (overrides) => ({
    pathname: '/compare',
    search: '',
    lastAppliedPath: '/compare',
    lastAppliedSearch: '',
    hadPending: false,
    ...overrides,
  });

  // In-app navigation: pushState to /compare?offer=c,d while on
  // /compare?offer=a,b. The popstate funnel must deliver it to the app.
  const pushed = resolveLocationChange(
    at({ search: '?offer=c&offer=d', lastAppliedSearch: 'offer=a&offer=b' })
  );
  assert.equal(pushed.apply, true);
  assert.equal(pushed.route.name, 'compare');

  // Back/forward between two different ?offer= states on /compare.
  const back = resolveLocationChange(
    at({ search: '?offer=a&offer=b', lastAppliedSearch: 'offer=c&offer=d' })
  );
  assert.equal(back.apply, true);
  assert.equal(back.route.name, 'compare');
  const forward = resolveLocationChange(
    at({ search: '?offer=c&offer=d', lastAppliedSearch: 'offer=a&offer=b' })
  );
  assert.equal(forward.apply, true);
  assert.equal(forward.route.name, 'compare');

  // Removing ?offer= entirely is also a real location change.
  const removed = resolveLocationChange(
    at({ search: '', lastAppliedSearch: 'offer=a&offer=b' })
  );
  assert.equal(removed.apply, true);
  assert.equal(removed.route.name, 'compare');

  // A popstate that changes nothing stays inert.
  const idle = resolveLocationChange(at({ lastAppliedSearch: '' }));
  assert.equal(idle.apply, false);
});

test('FIND-05: comparisonSlugs memo re-derives when ?offer= changes', () => {
  const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const marker = 'const comparisonSlugs = useMemo(';
  const start = appSource.indexOf(marker);
  assert.notEqual(start, -1, 'comparisonSlugs memo not found in src/App.tsx');
  const snippet = appSource.slice(start, start + 400);

  // The memo must still gate on the compare route only, so other routes keep
  // their behaviour (empty slugs).
  assert.match(
    snippet,
    /route\.name === 'compare'/,
    'comparisonSlugs must still be gated on route.name === \'compare\''
  );
  // ...and must still derive from the live query string.
  assert.ok(
    snippet.includes('parseComparisonSlugs(window.location.search)') ||
      snippet.includes('parseComparisonSlugs(locationSearch)'),
    'comparisonSlugs must still parse the live query string'
  );

  // The defect: the dependency array was `[route.name]` only. `route` comes
  // from the pathname, so `route.name` never changes when only `?offer=`
  // changes and the memo returns stale slugs. The array must include a value
  // that changes with the query string.
  const depMatch = snippet.match(/\[([^\]]*)\]\s*\);/);
  assert.ok(depMatch, 'comparisonSlugs dependency array not found in src/App.tsx');
  const deps = depMatch[1].split(',').map((dep) => dep.trim()).filter(Boolean);
  assert.ok(deps.includes('route.name'), `comparisonSlugs deps [${deps.join(', ')}] lost route.name`);
  assert.ok(
    deps.includes('window.location.search') || deps.includes('locationSearch'),
    `FIND-05: comparisonSlugs memo deps [${deps.join(', ')}] do not include the query string, ` +
      'so the slugs stay stale when ?offer= changes on /compare'
  );
});
