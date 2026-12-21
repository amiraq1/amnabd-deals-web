import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = read('src/index.css');
const home = read('src/pages/HomePage.tsx');
const card = read('src/components/DealCard.tsx');
const animated = read('src/components/AnimatedDiscovery.tsx');
const tailwind = read('tailwind.config.js');
const indexHtml = read('index.html');

test('animated redesign uses Cairo Black headings and numbers with readable body text', () => {
  assert.match(tailwind, /heading: \[\s*'Cairo',\s*'IBM Plex Sans Arabic'/);
  assert.match(css, /h1,\s*h2,\s*h3,\s*\.font-heading \{[\s\S]*?'Cairo'[\s\S]*?font-weight: 900;/);
  assert.match(css, /\.tabular-nums \{[\s\S]*?'Cairo'/);
  assert.match(css, /body \{[\s\S]*?'IBM Plex Sans Arabic'[\s\S]*?font-weight: 500;[\s\S]*?line-height: 1\.8;/);
  assert.match(card, /font-heading text-lg font-black/);
  assert.match(card, /font-heading text-2xl font-black[\s\S]*?tabular-nums/);
  assert.match(card, /text-base font-semibold leading-8 text-ink-secondary sm:text-\[1\.05rem\]/);
});

test('animated masthead keeps search primary and exposes final counter values', () => {
  assert.match(home, /<HeroParticles \/>/);
  assert.match(home, /<AnimatedWords text=\{mastheadTitle\} \/>/);
  assert.match(home, /<RotatingWord words=\{rotatingWords\} \/>/);
  assert.match(home, /<AnimatedCounter value=\{stat\.value\} lang=\{lang\} label=\{stat\.label\} \/>/);
  assert.match(home, /<CategoryMarquee items=\{categories\} lang=\{lang\} \/>/);
  assert.ok(home.indexOf('id="deal-search"') < home.indexOf('quickFilterOptions.map'));
  assert.match(animated, /aria-label=\{`\$\{finalFormatted\} \$\{label\}`\}/);
  assert.match(animated, /className="category-marquee" aria-hidden="true"/);
});

test('motion is decorative, reduced-motion aware, and does not load remote fonts', () => {
  assert.match(animated, /prefers-reduced-motion: reduce/);
  assert.match(animated, /pointer-events-none absolute inset-0/);
  assert.match(css, /@keyframes category-marquee-rtl/);
  assert.match(css, /@supports \(animation-timeline: view\(\)\)/);
  assert.match(css, /\.deal-spotlight:hover \{[\s\S]*?perspective\(900px\) rotateX\(2\.2deg\) rotateY\(-2\.2deg\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.deal-spotlight:hover,[\s\S]*?transform: none;/);
  assert.doesNotMatch(card, /onPointerMove|onMouseMove|requestAnimationFrame/);
  assert.doesNotMatch(indexHtml, /<link\b[^>]*(?:fonts\.google|fonts\.gstatic)/i);
  assert.doesNotMatch(css, /fonts\.google|fonts\.gstatic/i);
});

test('Cairo and IBM Plex Sans Arabic are self-hosted subset woff2 with OFL licenses', () => {
  const fontFiles = [
    'cairo-arabic.woff2',
    'cairo-latin.woff2',
    'ibm-plex-sans-arabic-500-arabic.woff2',
    'ibm-plex-sans-arabic-500-latin.woff2',
    'ibm-plex-sans-arabic-600-arabic.woff2',
    'ibm-plex-sans-arabic-600-latin.woff2',
  ];
  for (const file of fontFiles) {
    const url = new URL(`../public/fonts/${file}`, import.meta.url);
    assert.ok(existsSync(url), `missing self-hosted font ${file}`);
    assert.ok(statSync(url).size > 10_000, `suspiciously small font ${file}`);
    assert.match(css, new RegExp(`url\\('/fonts/${file.replaceAll('.', '\\.')}'\\) format\\('woff2'\\)`));
  }
  for (const license of ['Cairo-OFL.txt', 'IBM-Plex-Sans-Arabic-OFL.txt']) {
    const text = read(`public/fonts/${license}`);
    assert.match(text, /SIL Open Font License, Version 1\.1/);
  }
  // Every @font-face is local, subset-scoped, and swaps instead of blocking.
  const faces = css.match(/@font-face \{[^}]+\}/g) ?? [];
  assert.equal(faces.length, fontFiles.length);
  for (const face of faces) {
    assert.match(face, /src: url\('\/fonts\/[^']+\.woff2'\)/);
    assert.match(face, /font-display: swap;/);
    assert.match(face, /unicode-range: U\+/);
    assert.doesNotMatch(face, /https?:\/\//);
  }
  assert.match(css, /font-family: 'Cairo';[\s\S]*?font-weight: 200 1000;/);
  assert.match(indexHtml, /<link rel="preload" href="\/fonts\/cairo-arabic\.woff2" as="font" type="font\/woff2" crossorigin \/>/);
});
