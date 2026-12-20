import type {
  ApplicantFilter,
  CardFilter,
  CountryAvailabilityFilter,
  Deal,
  FilterState,
  Lang,
} from '@/types';
import { matchesEligibility } from './eligibility.js';
import { countryAvailability } from './countryAvailability.js';
import { getTimingState } from './dealTiming.js';
import { benefitAmount, benefitTypeLabel, durationLabel, frequencyLabel } from './format.js';
import { compileQuery, expandTextWithVariants, matchesToken } from './normalize.js';

// Categories come only from category.value, never inferred from marketing text.
// Case/spacing variants share a key; unrelated categories are not merged.
export function categoryKey(value: unknown): string {
  if (typeof value !== 'string') return '';
  const key = value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return ['', 'unknown', 'غير معلوم'].includes(key) ? '' : key;
}

const CATEGORY_TRANSLATIONS: Record<string, { ar: string; en: string }> = Object.assign(
  Object.create(null),
  {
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
    'ai-tools': { ar: 'أدوات الذكاء الاصطناعي', en: 'AI Tools' },
    api: { ar: 'واجهات API', en: 'APIs' },
    coding: { ar: 'برمجة وتطوير', en: 'Coding & Development' },
    other: { ar: 'أخرى', en: 'Other' },
  },
);

// Search terms are an independent, explicitly maintained map. They are NOT
// derived from CATEGORY_TRANSLATIONS: a new display label never enters the
// search corpus unless this map is edited deliberately. This map freezes the
// category labels that were searchable before Phase 02B (base c667583),
// including their Arabic and English forms. The four display-only keys added
// in Phase 02B (ai-tools, api, coding, other) are deliberately absent.
const SEARCH_CATEGORY_TRANSLATIONS: Record<string, { ar: string; en: string }> =
  Object.assign(Object.create(null), {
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
  });

export function categoryLabel(value: string, lang: Lang): string {
  const key = categoryKey(value);
  if (!key) {
    return lang === 'ar' ? 'غير مصنّف' : 'Uncategorized';
  }
  const translated =
    Object.prototype.hasOwnProperty.call(CATEGORY_TRANSLATIONS, key)
      ? CATEGORY_TRANSLATIONS[key]
      : Object.prototype.hasOwnProperty.call(
            CATEGORY_TRANSLATIONS,
            value.normalize('NFC').trim(),
          )
        ? CATEGORY_TRANSLATIONS[value.normalize('NFC').trim()]
        : undefined;
  if (translated && translated[lang]) {
    return translated[lang];
  }
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

// Search terms are intentionally separate from display labels. A display
// translation is not automatically indexed; only labels that were searchable
// before Phase 02B, plus the raw category key, are returned here.
export function categorySearchTerms(value: string): string[] {
  const key = categoryKey(value);
  if (!key) {
    return [categoryLabel('', 'ar'), categoryLabel('', 'en')];
  }
  const normalizedValue = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const translated = Object.prototype.hasOwnProperty.call(
    SEARCH_CATEGORY_TRANSLATIONS,
    key,
  )
    ? SEARCH_CATEGORY_TRANSLATIONS[key]
    : Object.prototype.hasOwnProperty.call(
        SEARCH_CATEGORY_TRANSLATIONS,
        normalizedValue,
      )
      ? SEARCH_CATEGORY_TRANSLATIONS[normalizedValue]
      : undefined;
  if (translated?.ar || translated?.en) {
    const terms = [key];
    if (translated.ar) terms.push(translated.ar);
    if (translated.en) terms.push(translated.en);
    return terms;
  }
  return [key];
}

export interface CategoryOption {
  key: string;
  label: string;
  count: number;
}

export function categoryOptions(deals: Pick<Deal, 'category'>[], lang: Lang): CategoryOption[] {
  const groups = new Map<string, CategoryOption>();
  for (const deal of deals) {
    const key = categoryKey(deal.category.value);
    const existing = groups.get(key);
    if (existing) existing.count += 1;
    else groups.set(key, { key, label: categoryLabel(deal.category.value, lang), count: 1 });
  }
  return Array.from(groups.values()).sort((a, b) => {
    if (a.key === '') return 1;
    if (b.key === '') return -1;
    return a.label.localeCompare(b.label, lang);
  });
}

// Display order is deterministic: most-used categories first, alphabetical on
// ties, and uncategorized last. The selected category stays visible outside
// the top slice so URL-selected filters never disappear behind "More".
export function visibleCategoryOptions(
  options: readonly CategoryOption[],
  state: {
    category: string | null;
    uncategorized: boolean;
    lang: Lang;
    showAll: boolean;
    limit?: number;
  },
): CategoryOption[] {
  const limit = state.limit ?? 8;
  const ordered = [...options].sort((a, b) => {
    if (a.key === '') return 1;
    if (b.key === '') return -1;
    if (b.count !== a.count) return b.count - a.count;
    return a.label.localeCompare(b.label, state.lang);
  });
  if (state.showAll || ordered.length <= limit) return ordered;
  const top = ordered.slice(0, limit);
  const selectedKey = state.uncategorized ? '' : state.category;
  const selected =
    selectedKey !== null
      ? ordered.find((option) => option.key === selectedKey)
      : undefined;
  if (selected && !top.some((option) => option.key === selected.key)) {
    return [...top, selected];
  }
  return top;
}

export function matchesCategory(value: unknown, selected: string | null): boolean {
  return selected === null || categoryKey(value) === selected;
}

// Quick paths point at one exact stored category key. There is no candidate
// list, substring matching, or nearby fallback: a missing category disables the
// shortcut instead of guessing or merging another category.
export const QUICK_PATH_CATEGORY_KEYS = Object.freeze({
  aiTools: 'ai-tools',
  cloud: 'cloud',
  apis: 'api',
} as const);

export type QuickPathCategoryShortcut = keyof typeof QUICK_PATH_CATEGORY_KEYS;
export type QuickPathKey = 'noCard' | QuickPathCategoryShortcut | 'endingSoon';

export function resolveQuickPathCategory(
  categories: readonly CategoryOption[],
  shortcut: QuickPathCategoryShortcut,
): CategoryOption | undefined {
  const target = QUICK_PATH_CATEGORY_KEYS[shortcut];
  return categories.find((option) => option.key === target);
}

export interface DiscoveryFilterValues {
  q: string;
  category: string | null;
  uncategorized: boolean;
  useCases: readonly string[];
  applicant: ApplicantFilter;
  card: CardFilter;
  country: string;
  countryStatus: CountryAvailabilityFilter;
  endingSoon: boolean;
  savedOnly: boolean;
}

export interface DiscoveryFilterOverrides {
  q?: string;
  category?: string | null;
  uncategorized?: boolean;
  useCases?: readonly string[];
  applicant?: ApplicantFilter;
  card?: CardFilter;
  country?: string;
  countryStatus?: CountryAvailabilityFilter;
  endingSoon?: boolean;
  saved?: boolean;
}

export interface DiscoveryMatchContext {
  referenceNow: Date;
  corpora: ReadonlyMap<string, string>;
  savedSet: ReadonlySet<string>;
  queryGroups?: readonly (readonly string[])[];
}

// Shared matcher for the homepage list, quick-path counts, use-case counts and
// smart empty-state suggestions. Counts always come from this same rule set.
export function matchesDiscoveryCriteria(
  deal: Deal,
  state: DiscoveryFilterValues,
  context: DiscoveryMatchContext,
  overrides?: DiscoveryFilterOverrides,
): boolean {
  const q = overrides?.q !== undefined ? overrides.q : state.q;
  const category =
    overrides?.category !== undefined ? overrides.category : state.category;
  const uncategorized =
    overrides?.uncategorized !== undefined
      ? overrides.uncategorized
      : state.uncategorized;
  const useCases =
    overrides?.useCases !== undefined ? overrides.useCases : state.useCases;
  const applicant =
    overrides?.applicant !== undefined ? overrides.applicant : state.applicant;
  const card = overrides?.card !== undefined ? overrides.card : state.card;
  const country =
    overrides?.country !== undefined ? overrides.country : state.country;
  const countryStatus =
    overrides?.countryStatus !== undefined
      ? overrides.countryStatus
      : state.countryStatus;
  const isEndingSoon =
    overrides?.endingSoon !== undefined
      ? overrides.endingSoon
      : state.endingSoon;
  const saved =
    overrides?.saved !== undefined ? overrides.saved : state.savedOnly;

  if (saved && !context.savedSet.has(deal.slug)) return false;
  if (uncategorized && !matchesCategory(deal.category.value, ''))
    return false;
  if (category !== null && !matchesCategory(deal.category?.value, category))
    return false;
  if (!matchesEligibility(deal.eligibility, applicant, card)) return false;
  if (
    country.trim() &&
    countryStatus !== 'all' &&
    countryAvailability(deal, country) !== countryStatus
  )
    return false;
  if (
    isEndingSoon &&
    getTimingState(deal, context.referenceNow).offer.state !== 'ending_soon'
  )
    return false;

  // OR logic for multiple use_cases
  if (
    useCases.length > 0 &&
    !useCases.some((uc) => deal.use_cases?.includes(uc))
  ) {
    return false;
  }

  if (q.trim()) {
    const groups =
      overrides?.q !== undefined
        ? compileQuery(q)
        : (context.queryGroups ?? compileQuery(q));
    const corpus = context.corpora.get(deal.id) ?? buildDealCorpus(deal);
    if (!matchesCorpus(corpus, groups)) return false;
  }

  return true;
}

export interface QuickPathDefinition {
  key: QuickPathKey;
  count: number;
  isActive: boolean;
  available: boolean;
  update: Partial<FilterState>;
}

export function buildQuickPathDefinitions(params: {
  state: Pick<
    DiscoveryFilterValues,
    'card' | 'category' | 'uncategorized' | 'endingSoon'
  >;
  categories: readonly CategoryOption[];
  countMatching: (overrides?: DiscoveryFilterOverrides) => number;
}): QuickPathDefinition[] {
  const { state, categories, countMatching } = params;
  const definitions: QuickPathDefinition[] = [
    {
      key: 'noCard',
      count: countMatching({ card: 'not_required' }),
      isActive: state.card === 'not_required',
      available: true,
      update: {
        card: state.card === 'not_required' ? 'all' : 'not_required',
      },
    },
  ];
  for (const key of ['aiTools', 'cloud', 'apis'] as const) {
    const option = resolveQuickPathCategory(categories, key);
    const isActive =
      option !== undefined &&
      state.category === option.key &&
      !state.uncategorized;
    definitions.push({
      key,
      count: option
        ? countMatching({ category: option.key, uncategorized: false })
        : 0,
      isActive,
      available: option !== undefined,
      update: option
        ? { category: isActive ? null : option.key, uncategorized: false }
        : {},
    });
  }
  definitions.push({
    key: 'endingSoon',
    count: countMatching({ endingSoon: true }),
    isActive: state.endingSoon,
    available: true,
    update: { endingSoon: !state.endingSoon },
  });
  return definitions;
}

// Builds an expanded, normalized search corpus for a deal across both languages.
// Only explicitly present fields are collected; empty/unknown values are omitted.
export function buildDealCorpus(deal: Deal): string {
  const parts: string[] = [];
  if (deal.name_ar) parts.push(deal.name_ar);
  if (deal.name_en) parts.push(deal.name_en);
  if (deal.description_ar) parts.push(deal.description_ar);
  if (deal.description_en) parts.push(deal.description_en);

  const catVal = deal.category?.value ?? '';
  if (catVal && categoryKey(catVal)) {
    parts.push(...categorySearchTerms(catVal));
  } else {
    parts.push(...categorySearchTerms(''));
  }

  if (Array.isArray(deal.benefits)) {
    for (const b of deal.benefits) {
      if (b.description?.ar) parts.push(b.description.ar);
      if (b.description?.en) parts.push(b.description.en);
      if (b.type) {
        const arType = benefitTypeLabel(b.type, 'ar');
        const enType = benefitTypeLabel(b.type, 'en');
        if (arType && arType !== 'غير معلوم') parts.push(arType);
        if (enType && enType !== 'Unknown') parts.push(enType);
      }
      for (const lang of ['ar', 'en'] as const) {
        const amount = benefitAmount(b.amount, lang);
        const duration = durationLabel(b.duration, lang);
        if (amount !== 'Unknown' && amount !== 'غير معلوم') parts.push(amount);
        if (duration !== 'Unknown' && duration !== 'غير معلوم') parts.push(duration);
      }
      if (b.amount?.unit && b.amount.unit !== 'unknown') parts.push(b.amount.unit);
      if (b.amount?.currency) parts.push(b.amount.currency);
      if (b.duration?.unit && b.duration.unit !== 'unknown') parts.push(b.duration.unit);
      if (b.frequency) {
        const arFreq = frequencyLabel(b.frequency, 'ar');
        const enFreq = frequencyLabel(b.frequency, 'en');
        if (arFreq) parts.push(arFreq);
        if (enFreq) parts.push(enFreq);
      }
    }
  }

  return expandTextWithVariants(parts.join(' '));
}

// Matches a query against a pre-built corpus with token-level AND semantics
// and variant-level OR semantics. Token matching follows the word-start policy
// in `normalize.ts` (AMN-007), so short queries no longer match mid-word.
export function matchesCorpus(
  corpus: string,
  query: string | readonly (readonly string[])[]
): boolean {
  const groups = typeof query === 'string' ? compileQuery(query) : query;
  return groups.every((variants) => variants.some((value) => matchesToken(corpus, value)));
}
