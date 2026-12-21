// Regression: the mobile nav drawer must not live inside <header>.
// The header carries backdrop-blur-md; backdrop-filter makes it the
// containing block for fixed descendants, so a drawer rendered inside it
// is confined to the header's height and its links are clipped away
// (observed live 2026-12-20: only the drawer title showed, hero painted
// over the links, saved-offers lines overflowed onto the hero).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const navbar = readFileSync(
  new URL('../src/components/Navbar.tsx', import.meta.url),
  'utf8',
);

function zIndexOf(classAttr) {
  const arbitrary = classAttr.match(/\bz-\[(\d+)\]/);
  if (arbitrary) return Number(arbitrary[1]);
  const scale = classAttr.match(/\bz-(\d+)\b/);
  return scale ? Number(scale[1]) : null;
}

function classAttrBefore(marker) {
  const at = navbar.indexOf(marker);
  assert.notEqual(at, -1, `marker not found: ${marker}`);
  const start = navbar.lastIndexOf('className="', at);
  assert.notEqual(start, -1, `className not found before: ${marker}`);
  const valueStart = start + 'className="'.length;
  const valueEnd = navbar.indexOf('"', valueStart);
  return navbar.slice(valueStart, valueEnd);
}

test('nav drawer and scrim render outside the backdrop-blurred header', () => {
  const headerOpen = navbar.indexOf('<header');
  const headerClose = navbar.indexOf('</header>');
  const drawer = navbar.indexOf('id="mobile-menu"');
  const scrim = navbar.indexOf('fixed inset-0');
  assert.ok(headerOpen !== -1 && headerClose > headerOpen);
  assert.ok(drawer > headerClose, 'drawer must be a sibling after </header>');
  assert.ok(scrim > headerClose, 'scrim must be a sibling after </header>');
  // The trap itself: if the header ever loses backdrop-blur this test still
  // holds, but while it has it, nesting fixed UI inside it breaks layout.
  assert.match(navbar.slice(headerOpen, headerClose), /backdrop-blur/);
});

test('scrim and drawer stack above the sticky header', () => {
  const headerZ = zIndexOf(classAttrBefore('sticky top-0'));
  const scrimZ = zIndexOf(classAttrBefore('bg-black/60'));
  const drawerZ = zIndexOf(classAttrBefore('shadow-card-hover'));
  assert.equal(headerZ, 40);
  assert.ok(scrimZ > headerZ, `scrim z ${scrimZ} must exceed header z ${headerZ}`);
  assert.ok(drawerZ > scrimZ, `drawer z ${drawerZ} must exceed scrim z ${scrimZ}`);
});
