import type { Deal } from '@/types';
import { getTimingState } from './dealTiming.js';

export interface AggregationConfig {
  slug: string;
  path: string;
  titleAr: string;
  titleEn: string;
  headingAr: string;
  headingEn: string;
  descriptionAr: string;
  descriptionEn: string;
  metaDescriptionAr: string;
  metaDescriptionEn: string;
  badgeLabelAr: string;
  badgeLabelEn: string;
  filter: (deal: Deal, referenceNow?: Date) => boolean;
}

// Catalog classification is based on explicit category/use-case keys, not prose.
const normalizeCollectionKey = (value: unknown): string => typeof value === 'string'
  ? value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
  : '';
const CODING_CATEGORY_KEYS = new Set(['coding', 'code', 'developer', 'development', 'coding & dev', 'برمجة', 'تطوير', 'برمجة وتطوير']);
const CODING_USE_KEYS = new Set(['برمجة', 'تطوير', 'برمجة وتطوير', 'coding', 'code', 'developer', 'development', 'وكلاء ذكاء اصطناعي', 'agents', 'استضافة', 'deployment']);

export const AGGREGATIONS: Record<string, AggregationConfig> = {
  'no-credit-card': {
    slug: 'no-credit-card',
    path: '/no-credit-card',
    titleAr: 'عروض ذكاء اصطناعي بدون بطاقة بنكية (No Credit Card)',
    titleEn: 'Free AI Deals Without Credit Card (No Card Required)',
    headingAr: 'أدوات وأرصدة ذكاء اصطناعي بدون بطاقة بنكية',
    headingEn: 'Free AI Tools & Credits Without Credit Card',
    descriptionAr:
      'عروض تسجّل بياناتها أن البطاقة غير مطلوبة. قد تنطبق شروط أهلية أو متطلبات أخرى؛ راجع شروط كل عرض.',
    descriptionEn:
      'Offers recorded as not requiring a card. Other eligibility or activation requirements may apply; check each offer’s terms.',
    metaDescriptionAr:
      'تصفح عروض أدوات الذكاء الاصطناعي التي تسجّل بياناتها عدم اشتراط بطاقة، وراجع بقية شروط كل عرض.',
    metaDescriptionEn:
      'Explore AI offers recorded as not requiring a card, and review their other terms.',
    badgeLabelAr: 'بدون بطاقة بنكية',
    badgeLabelEn: 'No Card Required',
    filter: (deal: Deal) => deal.eligibility?.card_required === 'not_required',
  },
  coding: {
    slug: 'coding',
    path: '/coding',
    titleAr: 'أفضل أدوات ووكلاء الذكاء الاصطناعي للبرمجة والتطوير',
    titleEn: 'Best AI Coding Tools, IDEs & Developer Agents',
    headingAr: 'أدوات ومحررات ووكلاء البرمجة بالذكاء الاصطناعي',
    headingEn: 'AI Coding Tools, IDEs & Developer Agents',
    descriptionAr:
      'أرصدة سحابية، محررات كود ذكية، ومساعدات تطوير مدعومة بنماذج الذكاء الاصطناعي المتقدمة للمبرمجين والمطورين.',
    descriptionEn:
      'Cloud compute, agentic code editors, and AI coding assistants for developers, engineers, and builders.',
    metaDescriptionAr:
      'دليل عروض وأرصدة أدوات البرمجة بالذكاء الاصطناعي ووكلاء الكود مع روابط التفعيل المباشرة.',
    metaDescriptionEn:
      'Directory of AI coding tools, developer credits, and agentic IDE offers with source links.',
    badgeLabelAr: 'برمجة وتطوير',
    badgeLabelEn: 'Coding & Dev',
    filter: (deal: Deal) => {
      // Exact normalized keys avoid false positives from substring matching.
      // Keep legacy aliases explicit; never infer a category from description text.
      return CODING_CATEGORY_KEYS.has(normalizeCollectionKey(deal.category?.value)) ||
        (deal.use_cases || []).some((value) => CODING_USE_KEYS.has(normalizeCollectionKey(value)));
    },
  },
  'ending-soon': {
    slug: 'ending-soon',
    path: '/ending-soon',
    titleAr: 'عروض ذكاء اصطناعي تنتهي قريباً — سارع بالتفعيل قبل الإغلاق',
    titleEn: 'AI Deals Ending Soon — Claim Before They Expire',
    headingAr: 'عروض تنتهي قريباً — سارع بالتفعيل قبل الإغلاق',
    headingEn: 'AI Deals Ending Soon — Claim Before Expiry',
    descriptionAr:
      'فرص وأرصدة محدودة الوقت في أيامها الأخيرة وفق ما تسجّله البيانات. سارع بالتسجيل والتفعيل قبل انقضاء الموعد النهائي.',
    descriptionEn:
      'Time-limited AI perks and promotional credits in their final days. Claim now before deadline closes.',
    metaDescriptionAr:
      'تنبيهات فورية بالعروض والأرصدة للذكاء الاصطناعي التي تقترب من موعد انتهائها المسجّل.',
    metaDescriptionEn:
      'Immediate alerts on AI perks and cloud compute credits nearing their recorded expiration date.',
    badgeLabelAr: '⏳ ينتهي قريباً',
    badgeLabelEn: '⏳ Ending Soon',
    // Same model as the card and the sort: an explicit flag or an ends_at inside
    // the window. A registration deadline never qualifies an offer here.
    filter: (deal: Deal, referenceNow = new Date()) => getTimingState(deal, referenceNow).offer.state === 'ending_soon',
  },
};

export const AGGREGATION_KEYS = Object.keys(AGGREGATIONS) as (keyof typeof AGGREGATIONS)[];

export function getAggregationConfig(key: string): AggregationConfig | null {
  return AGGREGATIONS[key] ?? null;
}
