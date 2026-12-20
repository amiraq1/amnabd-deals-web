import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
