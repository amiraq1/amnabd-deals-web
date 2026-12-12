// scripts/verify-dist.mjs
//
// Post-build gate: fails when `dist/` publishes a claim the source data does not
// prove. Runs after `npm run build` and before the artifact is uploaded, so a
// regression cannot ship silently (audit C-01 / H-03).
//
// Scope: every *text* artifact a crawler or a share preview can read —
//   dist/deal/<slug>/index.html, dist/og/<slug>.svg,
//   dist/<collection>/index.html, dist/index.html, dist/404.html,
//   dist/feed.xml, dist/sitemap.xml, dist/llms.txt
//
// Deliberately out of scope: dist/assets/*.js and *.css. Those are the running
// app, where "متاح للجميع" is the label of a filter option ("open to all —
// verified"), not a claim about any specific deal. The filter itself fails
// closed (isOpenToAll), so the string there is UI copy, not an assertion.
//
//   node scripts/verify-dist.mjs [--dist <dir>]
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isAuditFixtureEnv,
  isStaticDealSlug,
  loadDealsCatalog,
  loadPublicDealRecords,
  OG_TITLE_TEXT_FILL,
  OG_TITLE_TEXT_WEIGHT,
  STATIC_AGGREGATIONS,
  sharedSeo,
} from './generate-static-seo.mjs';
import { inspectDealDeadlineCoverage } from './deal-deadline-guard.mjs';


const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { dealFacts } = sharedSeo;

// Per-deal claims: each phrase is allowed only when its own explicit field holds.
export const DEAL_CLAIMS = [
  {
    phrases: ['متاح للجميع', 'available to all', 'open to all'],
    allowed: (facts) => facts.openToAll,
    needs: 'open_to_all=yes + applicant_type=any + worldwide + بلا قائمة دول',
  },
  {
    phrases: ['مخصص للطلاب', 'for students', 'students only'],
    allowed: (facts) => facts.applicantType === 'student',
    needs: 'applicant_type=student',
  },
  {
    phrases: ['بدون بطاقة', 'no credit card', 'no card required'],
    allowed: (facts) => facts.noCard,
    needs: 'card_required=not_required',
  },
  {
    phrases: ['موثّق', 'موثق', 'verified', 'تمت مراجعة السجل', 'record reviewed'],
    allowed: (facts) => facts.verified,
    needs: 'review state verified under the documented compatibility rule',
  },
  {
    phrases: ['free for everyone', 'مجان للجميع', 'مجاني للجميع'],
    allowed: () => false,
    needs: 'لا يوجد حقل في المصدر يثبت مجانية العرض للجميع',
  },
  {
    phrases: ['guaranteed discount', 'خصم مضمون'],
    allowed: () => false,
    needs: 'لا يوجد حقل في المصدر يثبت الخصم المضمون',
  },
  {
    phrases: ['unlimited usage', 'استخدام غير محدود'],
    allowed: () => false,
    needs: 'لا يوجد حقل في المصدر يثبت الاستخدام غير المحدود',
  },
];

// Site-wide claims (homepage, 404, feed, llms.txt) speak about the whole
// directory, so they are allowed only when *every* published deal holds the fact.
export const SITE_CLAIMS = [
  {
    phrases: ['موثّق', 'موثق', 'verified'],
    every: (facts) => facts.verified,
    needs: 'كل عرض منشور موثّق',
  },
  {
    phrases: ['متاح للجميع', 'available to all', 'open to all'],
    every: (facts) => facts.openToAll,
    needs: 'كل عرض منشور متاح للجميع',
  },
  {
    phrases: ['مخصص للطلاب', 'for students', 'students only'],
    every: (facts) => facts.applicantType === 'student',
    needs: 'كل عرض منشور مخصص للطلاب',
  },
  {
    phrases: ['بدون بطاقة', 'no credit card', 'no card required'],
    every: (facts) => facts.noCard,
    needs: 'كل عرض منشور بلا بطاقة',
  },
  // No field proves "free": a zero offer price is a recorded price, not a
  // promise that the whole offer costs nothing (Docker needs a card).
  {
    phrases: ['مجان', 'free', 'Free', 'free for everyone'],
    every: () => false,
    needs: 'لا يوجد حقل في المصدر يثبت المجانية',
  },
  {
    phrases: ['خصم مضمون', 'guaranteed discount'],
    every: () => false,
    needs: 'لا يوجد حقل في المصدر يثبت الخصم المضمون',
  },
  {
    phrases: ['استخدام غير محدود', 'unlimited usage'],
    every: () => false,
    needs: 'لا يوجد حقل في المصدر يثبت الاستخدام غير المحدود',
  },
];

const SITE_FILES = ['index.html', '404.html', 'feed.xml', 'sitemap.xml', 'llms.txt'];

// Source text that sounds like a claim; reported as a warning, never a failure,
// because it is editorial content and a human has to decide.
const SUMMARY_HINTS = [
  'موثّق',
  'موثق',
  'verified',
  'متاح للجميع',
  'مجان',
  'بدون بطاقة',
  'no credit card',
  'free',
];

function readIfExists(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

function metaContent(html, attr, key) {
  const re = new RegExp(`<meta\\s+${attr}=["']${key}["'][^>]*content=["']([^"']*)["']`, 'i');
  return re.exec(html)?.[1] ?? '';
}

function jsonLdOf(html) {
  const match =
    /<script\s+type=["']application\/ld\+json["'][^>]*data-deal-jsonld=["']true["'][^>]*>([\s\S]*?)<\/script>/i.exec(
      html
    );
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return 'invalid';
  }
}

export function decodeHtmlEntities(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function extractVisibleBodyText(html) {
  if (typeof html !== 'string') return '';
  let bodyContent = html;
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);
  if (bodyMatch) {
    bodyContent = bodyMatch[1];
  } else {
    bodyContent = html.replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, ' ');
  }
  bodyContent = bodyContent.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ');
  bodyContent = bodyContent.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  bodyContent = bodyContent.replace(/<!--[\s\S]*?-->/g, ' ');
  bodyContent = bodyContent.replace(/<[^>]+>/g, ' ');
  bodyContent = decodeHtmlEntities(bodyContent);
  return bodyContent.replace(/\s+/g, ' ').trim();
}

function isNegatedBefore(preceding) {
  // Curated adverb gap (not a generic \w+ gap): "not only available to all"
  // asserts the claim, so "only" must never count as a negating gap.
  if (
    /(?:\b(?:not|never|no longer|neither|without|no)\s+(?:(?:currently|actually|really|necessarily|strictly|exclusively|entirely)\s+)?|n['’]t\s+(?:\w+\s+)?|non-?\s*)$/i.test(
      preceding
    )
  ) {
    return true;
  }
  if (/(?:^|\s)(?:غير|ليس|ليست|لا)\s+$/.test(preceding)) {
    return true;
  }
  return false;
}

export function findClaimMatch(text, phrase) {
  if (typeof text !== 'string' || typeof phrase !== 'string') return null;

  if (/[a-z]/i.test(phrase)) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    let match;
    while ((match = regex.exec(text)) !== null) {
      const preceding = text.slice(Math.max(0, match.index - 25), match.index);
      if (!isNegatedBefore(preceding)) {
        return match[0];
      }
    }
    return null;
  }

  let idx = 0;
  while ((idx = text.indexOf(phrase, idx)) !== -1) {
    const preceding = text.slice(Math.max(0, idx - 25), idx);
    if (!isNegatedBefore(preceding)) {
      return phrase;
    }
    idx += phrase.length;
  }
  return null;
}

export function checkText(report, file, text, claims, allow) {
  for (const claim of claims) {
    let hit = null;
    for (const phrase of claim.phrases) {
      hit = findClaimMatch(text, phrase);
      if (hit) break;
    }
    if (!hit) continue;
    if (!allow(claim)) {
      report(`${file}: ادعاء «${hit}» غير مثبت (يتطلب ${claim.needs})`);
    }
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function stripProductTitleFromSvg(svg) {
  if (typeof svg !== 'string') return '';
  // Strip titleSvg elements specifically. The title-text attributes are shared
  // with buildDealOgSvg in generate-static-seo.mjs, so the generator and this
  // verifier cannot drift apart; headlineSvg (fill="#34d399" and
  // font-weight="800") stays intact.
  const fill = escapeRegExp(OG_TITLE_TEXT_FILL);
  const weight = escapeRegExp(OG_TITLE_TEXT_WEIGHT);
  let stripped = svg.replace(
    new RegExp(
      `<text\\b[^>]*font-weight=["']${weight}["'][^>]*fill=["']${fill}["'][^>]*>[\\s\\S]*?</text>`,
      'gi'
    ),
    ''
  );
  stripped = stripped.replace(
    new RegExp(
      `<text\\b[^>]*fill=["']${fill}["'][^>]*font-weight=["']${weight}["'][^>]*>[\\s\\S]*?</text>`,
      'gi'
    ),
    ''
  );

  return stripped;
}

function checkDealPage(report, distDir, slug, facts, deal) {
  const rel = `deal/${slug}/index.html`;
  const html = readIfExists(join(distDir, rel));
  if (html === null) return;

  // E3: the flat file must exist alongside the directory index and have matching content.
  const flatPath = join(distDir, 'deal', `${slug}.html`);
  if (!existsSync(flatPath)) {
    report(`deal/${slug}: flat file deal/${slug}.html missing (E3 dual-write incomplete)`);
  } else if (readFileSync(flatPath, 'utf8') !== html) {
    report(`deal/${slug}: flat file deal/${slug}.html diverges from deal/${slug}/index.html`);
  }

  const allow = (claim) => claim.allowed(facts);

  const summary = typeof deal?.summary === 'string' ? deal.summary : '';
  const desc = decodeHtmlEntities(metaContent(html, 'name', 'description'));
  const ogDesc = decodeHtmlEntities(metaContent(html, 'property', 'og:description'));

  const metaClaimsText = summary ? desc.replace(summary, '') : desc;
  const ogClaimsText = summary ? ogDesc.replace(summary, '') : ogDesc;

  checkText(report, rel, metaClaimsText, DEAL_CLAIMS, allow);
  checkText(report, rel, ogClaimsText, DEAL_CLAIMS, allow);

  // Check headline_value if present on the deal record (rendered by React DealDetailPage and OG card)
  if (deal?.headline_value && typeof deal.headline_value === 'string') {
    checkText(report, `${rel} (headline_value)`, deal.headline_value, DEAL_CLAIMS, allow);
  }

  const bodyText = extractVisibleBodyText(html);
  if (bodyText) {
    checkText(report, rel, bodyText, DEAL_CLAIMS, allow);
  }

  const jsonLd = jsonLdOf(html);
  if (jsonLd === 'invalid') {
    report(`${rel}: JSON-LD غير قابل للتحليل`);
    return;
  }
  if (!jsonLd) return;

  if ('price' in jsonLd && !facts.price) report(`${rel}: حقل price بلا سعر صريح في المصدر`);
  if ('priceCurrency' in jsonLd && !facts.price)
    report(`${rel}: حقل priceCurrency بلا سعر صريح في المصدر`);
  if ('availability' in jsonLd && !facts.availability)
    report(`${rel}: حقل availability بلا حالة صريحة (status=${facts.status ?? 'غير معلوم'})`);
  if ('dateModified' in jsonLd && !facts.reviewedOn)
    report(`${rel}: حقل dateModified بلا تاريخ مراجعة صالح`);
}

function checkSiteFiles(report, distDir, deals) {
  const facts = deals.map((deal) => dealFacts(deal));
  for (const rel of SITE_FILES) {
    const raw = readIfExists(join(distDir, rel));
    if (raw === null) continue;
    const allow = (claim) => facts.length > 0 && facts.every(claim.every);
    checkText(report, rel, siteTextOf(rel, raw), SITE_CLAIMS, allow);
  }
}

function checkLlmsDealRoutes(report, distDir, deals) {
  const raw = readIfExists(join(distDir, 'llms.txt'));
  if (raw === null) return;

  const canonicalOrigin = new URL(sharedSeo.DEFAULT_SITE_URL).origin;
  const expected = new Set(deals.filter((deal) => isStaticDealSlug(deal?.slug)).map((deal) => deal.slug));
  const found = [];
  for (const match of raw.matchAll(/\]\(([^)\s]+)\)/g)) {
    const link = match[1];
    let parsed;
    try {
      parsed = new URL(link);
    } catch {
      report(`llms.txt: رابط عرض غير صالح (${link})`);
      continue;
    }
    const route = parsed.pathname.match(/^\/deal\/([^/]+)$/);
    if (parsed.origin !== canonicalOrigin || parsed.search || parsed.hash || !route) {
      report(`llms.txt: يجب أن يكون رابط العرض مسارًا canonical بلا query أو hash (${link})`);
      continue;
    }
    let slug;
    try {
      slug = decodeURIComponent(route[1]);
    } catch {
      report(`llms.txt: slug غير صالح (${link})`);
      continue;
    }
    if (!expected.has(slug)) report(`llms.txt: رابط لعرض غير موجود في كتالوج SEO (${slug})`);
    found.push(slug);
  }

  const seen = new Set();
  for (const slug of found) {
    if (seen.has(slug)) report(`llms.txt: رابط مكرر للعرض ${slug}`);
    seen.add(slug);
  }
  for (const slug of expected) {
    if (!seen.has(slug)) report(`llms.txt: رابط SEO مفقود للعرض ${slug}`);
  }
}

// Only the parts of a site file that speak about the directory as a whole.
// Per-deal text (feed items, llms.txt deal lines, JSON-LD ItemList entries) is
// source content and must not be judged by a site-wide rule.
function siteTextOf(rel, raw) {
  if (rel === 'feed.xml') return raw.split('<item>')[0];
  if (rel === 'llms.txt') return raw.split(/^- \[/m)[0];
  // A sitemap is identifiers only: "/deal/deepseek-flash-1017-free" is a slug,
  // not a claim that the offer is free.
  if (rel === 'sitemap.xml') return raw.replace(/<loc>[^<]*<\/loc>/g, '');

  const withoutJsonLd = raw.replace(
    /<script[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi,
    ''
  );
  const siteNodes = [...raw.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)]
    .flatMap((match) => {
      try {
        const doc = JSON.parse(match[1]);
        return doc['@graph'] ?? [doc];
      } catch {
        return [];
      }
    })
    .filter((node) => node && (node['@type'] === 'WebSite' || node['@type'] === 'Organization'))
    .map((node) => `${node.name ?? ''} ${node.description ?? ''}`)
    .join(' ');

  return `${withoutJsonLd} ${siteNodes}`;
}

function listSlugs(distDir, sub) {
  const dir = join(distDir, sub);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/** Every HTML document under dist/deal, flat and directory form alike. */
function listDealHtmlFiles(distDir) {
  const root = join(distDir, 'deal');
  if (!existsSync(root)) return [];
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) files.push(full);
    }
  };
  walk(root);
  return files;
}

function canonicalOf(html) {
  return /<link\s+rel=["']canonical["']\s+href=["']([^"']+)["'][^>]*>/i.exec(html)?.[1];
}

/**
 * A document under /deal/ must identify itself, never the site root. The
 * homepage canonical on a deal URL makes a share preview and a crawler treat
 * that offer as the home page — the defect this rule exists to prevent.
 */
function checkDealCanonicalIdentity(report, distDir, siteOrigin) {
  for (const file of listDealHtmlFiles(distDir)) {
    const html = readIfExists(file);
    if (html === null) continue;
    const rel = file.slice(distDir.length + 1).replace(/\\/g, '/');
    const canonical = canonicalOf(html);
    if (canonical === undefined) continue;
    let parsed;
    try {
      parsed = new URL(canonical);
    } catch {
      report(`${rel}: canonical is not an absolute URL (${canonical})`);
      continue;
    }
    const path = parsed.pathname.replace(/\/+$/, '');
    if (parsed.origin === siteOrigin && (path === '' || path === '/')) {
      report(`${rel}: canonical points at the site root instead of its own /deal/ path`);
    }
  }
}

/**
 * A public deal the reviewed catalog does not describe still gets a document.
 * It has to be neutral: noindex, its own canonical, and no inherited homepage
 * identity (title, description, OG, ItemList). Anything else is either a stale
 * homepage copy or an unreviewed SEO claim.
 */
function buildLiveOnlyShellExpectation(slug, siteOrigin) {
  return {
    canonical: `${siteOrigin}/deal/${encodeURIComponent(slug)}`,
  };
}

function checkLiveOnlyShell(report, rel, html, slug, siteOrigin, homepageHtml) {
  if (homepageHtml !== null && html === homepageHtml) {
    report(`${rel}: copies the homepage document instead of a noindex offer shell`);
    return;
  }
  const { canonical } = buildLiveOnlyShellExpectation(slug, siteOrigin);
  if (canonicalOf(html) !== canonical) {
    report(`${rel}: live-only route must declare its own canonical ${canonical}`);
  }
  if (!/<meta\s+name=["']robots["']\s+content=["']noindex,follow["']/i.test(html)) {
    report(`${rel}: live-only route must be explicitly noindex`);
  }
  if (/<script[^>]*application\/ld\+json/i.test(html)) {
    report(`${rel}: live-only route must not publish structured-data claims`);
  }
  if (/<meta\s+name=["']description["']/i.test(html)) {
    report(`${rel}: live-only route must not publish a reviewable description claim`);
  }
}

function summaryWarnings(deals) {
  const warnings = [];
  for (const deal of deals) {
    const text = [deal.name, deal.summary]
      .filter((value) => typeof value === 'string')
      .join(' ')
      .trim();
    if (!text) continue;
    const lower = text.toLowerCase();
    const hit = SUMMARY_HINTS.find((word) => lower.includes(word.toLowerCase()));
    if (!hit) continue;
    const at = lower.indexOf(hit.toLowerCase());
    const excerpt = text
      .slice(Math.max(0, at - 30), at + hit.length + 30)
      .replace(/\s+/g, ' ')
      .trim();
    warnings.push({ slug: deal.slug, word: hit, excerpt });
  }
  return warnings;
}

export function verifyDist({ rootDir = ROOT, distDir = join(ROOT, 'dist'), liveDeals } = {}) {
  if (!existsSync(distDir)) {
    return { violations: [`${distDir}: مجلد البناء غير موجود`], warnings: [] };
  }

  const violations = [];
  const report = (message) => violations.push(message);

  const deals = loadDealsCatalog(rootDir);
  const bySlug = new Map(deals.map((deal) => [deal.slug, deal]));
  const liveStateBySlug = new Map(
    (Array.isArray(liveDeals) ? liveDeals : [])
      .filter((deal) => typeof deal?.slug === 'string')
      .map((deal) => [deal.slug, { status: deal.status, ends_at: deal.ends_at }])
  );
  const genericAppShell = readIfExists(join(distDir, 'index.html'));
  let deadlineWarnings = [];
  let deadlineCoverage = [];

  if (Array.isArray(liveDeals)) {
    const recordsWithSeoText = liveDeals.map((deal) => {
      const seoDeal = bySlug.get(deal?.slug);
      return {
        ...deal,
        name: deal?.name ?? seoDeal?.name,
        summary: seoDeal?.summary,
      };
    });
    const coverage = inspectDealDeadlineCoverage(recordsWithSeoText, {
      timestampInstant: sharedSeo.timestampInstant,
    });
    deadlineWarnings = coverage.warnings;
    deadlineCoverage = coverage.covered;
    for (const issue of coverage.violations) {
      report(
        `F-04: deal/${issue.slug}: explicit closing date/time in ${issue.paths.join(', ')} requires a valid ends_at`
      );
    }
  }

  const siteOrigin = new URL(sharedSeo.DEFAULT_SITE_URL).origin;
  checkDealCanonicalIdentity(report, distDir, siteOrigin);

  for (const slug of listSlugs(distDir, 'deal')) {
    const deal = bySlug.get(slug);
    if (!deal) {
      const routeHtml = readIfExists(join(distDir, 'deal', slug, 'index.html'));
      if (routeHtml === null) {
        report(`deal/${slug}: صفحة لعرض غير موجود في المصدر`);
        continue;
      }
      checkLiveOnlyShell(report, `deal/${slug}/index.html`, routeHtml, slug, siteOrigin, genericAppShell);
      continue;
    }
    // Static SEO pages are generated from the catalog plus only the live status
    // and end date. Mirror that narrow overlay for availability checks; review,
    // eligibility, pricing and all other facts remain catalog-bound.
    const liveState = liveStateBySlug.get(slug);
    const factsSource = liveState ? { ...deal, ...liveState } : deal;
    checkDealPage(report, distDir, slug, dealFacts(factsSource), deal);
  }

  const ogDir = join(distDir, 'og');
  if (existsSync(ogDir)) {
    for (const file of readdirSync(ogDir)) {
      if (!file.endsWith('.svg')) continue;
      const slug = file.slice(0, -4);
      const deal = bySlug.get(slug);
      if (!deal) {
        report(`og/${file}: بطاقة لعرض غير موجود في المصدر`);
        continue;
      }
      const svg = readIfExists(join(ogDir, file));
      if (svg !== null) {
        const facts = dealFacts(deal);
        // Strip only the product title/name; the headline banner asserts promotional claims and must be checked.
        const svgToCheck = stripProductTitleFromSvg(svg);
        checkText(report, `og/${file}`, svgToCheck, DEAL_CLAIMS, (claim) => claim.allowed(facts));
      }
    }
  }

  checkSiteFiles(report, distDir, deals);
  checkLlmsDealRoutes(report, distDir, deals);

  const notFoundHtml = readIfExists(join(distDir, '404.html'));
  if (notFoundHtml === null) {
    report('404.html: static not-found route is missing');
  } else {
    const expectedCanonical = `${sharedSeo.DEFAULT_SITE_URL.replace(/\/+$/, '')}/404`;
    const canonicalCount = (notFoundHtml.match(/<link\s+rel=["']canonical["']/gi) ?? []).length;
    if (!/<meta\s+name=["']robots["']\s+content=["']noindex,follow["']/i.test(notFoundHtml)) {
      report('404.html: route must be explicitly noindex');
    }
    if (
      canonicalCount !== 1 ||
      !notFoundHtml.includes(`<link rel="canonical" href="${expectedCanonical}">`)
    ) {
      report('404.html: route must have only its own /404 canonical URL');
    }
    if (/ItemList|<script\s+type=["']application\/ld\+json["']/i.test(notFoundHtml)) {
      report('404.html: route must not inherit homepage JSON-LD or ItemList claims');
    }
  }

  const comparisonShell = readIfExists(join(distDir, 'compare', 'index.html'));
  if (comparisonShell === null) {
    report('compare/index.html: generic noindex route shell is missing');
  } else {
    if (!/<meta\s+name=["']robots["']\s+content=["']noindex,follow["']/i.test(comparisonShell)) {
      report('compare/index.html: route must be explicitly noindex');
    }
    if (
      /<meta\s+name=["']description["']|<link\s+rel=["']canonical["']|<meta\s+(?:property|name)=["'](?:og:|twitter:)|<script\s+type=["']application\/ld\+json["']/i.test(
        comparisonShell
      )
    ) {
      report('compare/index.html: route must not publish SEO claims or structured data');
    }
  }

  const apiDirectoryHtml = readIfExists(join(distDir, 'free-api-keys-directory', 'index.html'));
  const apiDirectoryCanonical = `${sharedSeo.DEFAULT_SITE_URL.replace(/\/+$/, '')}/free-api-keys-directory`;
  if (apiDirectoryHtml === null) {
    report('free-api-keys-directory/index.html: static directory route is missing');
  } else if (
    !apiDirectoryHtml.includes(`<link rel="canonical" href="${apiDirectoryCanonical}">`) ||
    !apiDirectoryHtml.includes('دليل مفاتيح API المجانية')
  ) {
    report('free-api-keys-directory/index.html: route must have its own canonical URL and title');
  }

  const aiModelsDirectoryHtml = readIfExists(join(distDir, 'free-ai-models-directory', 'index.html'));
  const aiModelsDirectoryCanonical = `${sharedSeo.DEFAULT_SITE_URL.replace(/\/+$/, '')}/free-ai-models-directory`;
  if (aiModelsDirectoryHtml === null) {
    report('free-ai-models-directory/index.html: static directory route is missing');
  } else if (
    !aiModelsDirectoryHtml.includes(`<link rel="canonical" href="${aiModelsDirectoryCanonical}">`) ||
    !aiModelsDirectoryHtml.includes('دليل نماذج الذكاء الاصطناعي المجانية')
  ) {
    report('free-ai-models-directory/index.html: route must have its own canonical URL and title');
  }

  const smsSuppliersDirectoryHtml = readIfExists(join(distDir, 'sms-suppliers-directory', 'index.html'));
  const smsSuppliersDirectoryCanonical = `${sharedSeo.DEFAULT_SITE_URL.replace(/\/+$/, '')}/sms-suppliers-directory`;
  if (smsSuppliersDirectoryHtml === null) {
    report('sms-suppliers-directory/index.html: static directory route is missing');
  } else if (
    !smsSuppliersDirectoryHtml.includes(`<link rel="canonical" href="${smsSuppliersDirectoryCanonical}">`) ||
    !smsSuppliersDirectoryHtml.includes('دليل خدمات وأدلة أرقام SMS')
  ) {
    report('sms-suppliers-directory/index.html: route must have its own canonical URL and title');
  }

  const privacyPolicyHtml = readIfExists(join(distDir, 'privacy-policy', 'index.html'));
  const privacyPolicyCanonical = `${sharedSeo.DEFAULT_SITE_URL.replace(/\/+$/, '')}/privacy-policy`;
  if (privacyPolicyHtml === null) {
    report('privacy-policy/index.html: static privacy route is missing');
  } else if (
    !privacyPolicyHtml.includes(`<link rel="canonical" href="${privacyPolicyCanonical}">`) ||
    !privacyPolicyHtml.includes('سياسة الخصوصية')
  ) {
    report('privacy-policy/index.html: route must have its own canonical URL and title');
  }

  // An empty collection page advertises deals that were never established.
  // Static aggregation pages mirror the live status/ends_at overlay used during generation.
  const aggregationDeals = deals.map((deal) => {
    const liveState = liveStateBySlug.get(deal.slug);
    return liveState ? { ...deal, ...liveState } : deal;
  });
  for (const agg of STATIC_AGGREGATIONS) {
    const matches = aggregationDeals.filter((deal) => agg.filter(deal));
    const rel = `${agg.slug}/index.html`;
    const html = readIfExists(join(distDir, rel));
    if (matches.length === 0) {
      if (html !== null && html !== genericAppShell)
        report(`${rel}: صفحة مجموعة بلا أي عرض يثبتها المصدر`);
      continue;
    }
    if (html === null) continue;
    const allVerified = matches.every((deal) => dealFacts(deal).verified);
    if (html.includes('موثّق') && !allVerified) {
      report(`${rel}: وصف المجموعة يدّعي التوثيق وليس كل أعضائها موثّقين`);
    }
  }

  // REC-01: the home ItemList is generated during postbuild from the same rows
  // that produce the deal pages, so it has to agree with what was written.
  // Only enforced when the shell is ours (it carries the placeholder marker) and
  // deal pages exist; unit fixtures build neither.
  const dealPagesDir = join(distDir, 'deal');
  const homeItemList = (() => {
    const blocks = [
      ...(genericAppShell ?? '').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
    ];
    for (const block of blocks) {
      try {
        const parsed = JSON.parse(block[1]);
        if (parsed['@type'] === 'ItemList') return parsed;
      } catch {
        report('index.html: كتلة JSON-LD غير قابلة للتحليل');
      }
    }
    return null;
  })();

  if (homeItemList) {
    const items = Array.isArray(homeItemList.itemListElement) ? homeItemList.itemListElement : [];
    if (homeItemList.numberOfItems !== items.length) {
      report(
        `REC-01: numberOfItems (${homeItemList.numberOfItems}) لا يطابق عدد العناصر (${items.length})`
      );
    }
    // An empty list is not a violation: unit fixtures build a dist without
    // running postbuild. That the generator fills the placeholder is covered by
    // tests/phase3-static-seo.test.mjs instead.
    for (const item of items) {
      const url = String(item?.url ?? '');
      if (url.includes('#')) {
        report(`REC-01: ItemList تحوي رابط hash: ${url}`);
        continue;
      }
      const slug = decodeURIComponent(url.split('/deal/')[1] ?? '');
      // E3: require both the flat file (canonical 200 OK path) and the directory
      // index (trailing-slash path) to exist to prevent partial dual-write regressions.
      const flatExists = slug && existsSync(join(dealPagesDir, `${slug}.html`));
      const indexExists = slug && existsSync(join(dealPagesDir, slug, 'index.html'));
      if (!slug || !flatExists || !indexExists) {
        report(`REC-01: ItemList تشير إلى صفحة غير مولّدة: ${url}`);
      }
    }
  }

  return { violations, warnings: summaryWarnings(deals), deadlineWarnings, deadlineCoverage };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMain) {
  try {
    const index = process.argv.indexOf('--dist');
    const distDir = index > -1 && process.argv[index + 1] ? resolve(process.argv[index + 1]) : undefined;
    const rootIndex = process.argv.indexOf('--root');
    const rootDir = rootIndex > -1 && process.argv[rootIndex + 1] ? resolve(process.argv[rootIndex + 1]) : undefined;
    let liveDeals;
    // Mirror generate-static-seo.mjs: in audit-fixture / snapshot mode skip the
    // live fetch so `npm run build` succeeds on PRs and local fixture builds.
    // isAuditFixtureEnv() throws if audit-fixture is used on refs/heads/main.
    if (isAuditFixtureEnv()) {
      console.warn('verify-dist: F-04 live-data guard skipped (audit-fixture / snapshot mode).');
    } else {
      const source = process.env.SEO_PARITY_SOURCE || 'live';
      if (source === 'live') {
        liveDeals = await loadPublicDealRecords({ rootDir: ROOT });
      } else if (source === 'snapshot') {
        console.warn('verify-dist: F-04 live-data guard skipped (snapshot build has no live ends_at fields).');
      } else {
        throw new Error(`SEO_PARITY_SOURCE must be "live" or "snapshot" (received "${source}").`);
      }
    }

    const { violations, warnings, deadlineWarnings, deadlineCoverage } = verifyDist({
      ...(rootDir ? { rootDir } : {}),
      ...(distDir ? { distDir } : {}),
      ...(liveDeals ? { liveDeals } : {}),
    });
    if (warnings.length > 0) {
      // Written outside the repo so the list is reviewable without being committed.
      const warningFile = join(tmpdir(), 'amnabd-verify-dist-warnings.txt');
      writeFileSync(
        warningFile,
        warnings.map((w) => `${w.slug}\t${w.word}\t${w.excerpt}`).join('\n') + '\n',
        'utf8'
      );
      console.warn(
        `verify-dist: ${warnings.length} تحذير محتوى (لا يوقف البناء) — ${warningFile}`
      );
      for (const warning of warnings) {
        console.warn(`  ! deal/${warning.slug}: نص المصدر يحوي «${warning.word}»`);
      }
    }
    if (deadlineWarnings.length > 0) {
      console.warn(
        `verify-dist: ${deadlineWarnings.length} موعدًا يوميًا بلا ends_at صالح؛ مستبعد من احتساب الانتهاء دون اختراع وقت.`
      );
      for (const warning of deadlineWarnings) {
        console.warn(
          `  ! deal/${warning.slug}: موعد إغلاق يومي في ${warning.paths.join(', ')} غير مؤهل لمعالجة الانتهاء.`
        );
      }
    }
    if (deadlineCoverage.length > 0) {
      console.log(
        `verify-dist: F-04 ends_at verified for ${deadlineCoverage.length} deadline-bearing deal(s): ${deadlineCoverage
          .map((deal) => deal.slug)
          .join(', ')}`
      );
    }
    if (violations.length > 0) {
      console.error('verify-dist: FAIL');
      for (const violation of violations) console.error(`  - ${violation}`);
      process.exit(1);
    }
    console.log('verify-dist: OK');
  } catch (error) {
    console.error('[verify-dist] error:', error instanceof Error ? error.message : 'unknown error');
    process.exit(1);
  }
}
