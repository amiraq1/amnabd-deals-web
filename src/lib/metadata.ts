// One formatter for the document metadata of every route (A12).
//
// Before this, only the deal page wrote canonical/OG/JSON-LD, and nothing put
// them back when the visitor left. The canonical and `og:url` of a deal stayed
// on the home page, so a crawler or a share card saw the wrong address.
//
// Every route now resolves through `routeMetadata`, which always returns a
// complete set: title, description, canonical, image and JSON-LD. A deal page
// overrides the defaults with its own metadata; every other route gets its own
// instead of inheriting the previous page's.
import type { Lang } from '@/types';
import { SMS_SUPPLIERS } from '../content/smsSuppliersDirectory.js';
import { getAggregationConfig } from './aggregations.js';
import { routePath, type Route } from './routes.js';
import { DEFAULT_SITE_URL, type DealSeoMetadata } from './seoFacts.js';
import { buildSmsDirectorySummary } from './smsSuppliers.js';

const smsSummary = buildSmsDirectorySummary(SMS_SUPPLIERS);

export interface RouteMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  ogImageUrl: string;
  jsonLd: Record<string, unknown>;
}

// One platform, two official names: «نبض» in Arabic surfaces and "AMNABD Deals"
// in English ones. Titles carry the name of the language the page is rendered
// in, so an Arabic page never ends with an English suffix.
const BRAND: Record<Lang, string> = { ar: 'نبض', en: 'AMNABD Deals' };
const brandFor = (lang: Lang): string => BRAND[lang] ?? BRAND.ar;

function siteBase(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

interface RouteCopy {
  title: { ar: string; en: string };
  description: { ar: string; en: string };
}

const HOME_COPY: RouteCopy = {
  title: { ar: 'نبض — دليل عروض الذكاء الاصطناعي والسحابة', en: 'AMNABD Deals — AI & Cloud Deals Directory' },
  description: {
    ar: 'دليل ثنائي اللغة يربطك مباشرة بالمصادر الرسمية لعروض أدوات الذكاء الاصطناعي والحوسبة السحابية.',
    en: 'A bilingual directory linking you to the official sources of AI-tool and cloud-computing offers.',
  },
};

const NOT_FOUND_COPY: RouteCopy = {
  title: { ar: 'الصفحة غير موجودة (404)', en: 'Page Not Found (404)' },
  description: {
    ar: 'الرابط المطلوب غير موجود في هذا الدليل.',
    en: 'The requested link does not exist in this directory.',
  },
};

const COPY: Record<string, RouteCopy> = {
  home: HOME_COPY,
  guide: {
    title: { ar: 'دليل الاستخدام والشروط', en: 'Usage Guide & Terms' },
    description: {
      ar: 'كيف تتحقق من شروط العرض قبل التفعيل، وما تعنيه حالة كل حقل في الدليل.',
      en: 'How to check an offer’s terms before activating it, and what each field in the directory means.',
    },
  },
  privacyPolicy: {
    title: { ar: 'سياسة الخصوصية', en: 'Privacy Policy' },
    description: {
      ar: 'توضح سياسة الخصوصية اتصالات الموقع الخارجية والبيانات المحفوظة محليًا في المتصفح.',
      en: 'Learn which external services the site contacts and what information it stores locally in your browser.',
    },
  },
  favorites: {
    title: { ar: 'مفضلتي', en: 'My Favorites' },
    description: {
      ar: 'العروض التي حفظتها في هذا المتصفح.',
      en: 'The deals you saved in this browser.',
    },
  },
  compare: {
    title: { ar: 'مقارنة عرضين', en: 'Compare two offers' },
    description: {
      ar: 'مقارنة مباشرة للحقول المسجلة بين عرضين دون تقييم أو ترتيب.',
      en: 'Side-by-side comparison of recorded fields for two offers without scoring or ranking.',
    },
  },
  changelog: {
    title: { ar: 'سجل مراجعات العروض', en: 'Offer Review History' },
    description: {
      ar: 'آخر مراجعة مسجّلة لكل عرض وملاحظاتها، مع أحداث الانتهاء المحسوبة من موعد مسجّل، دون ادعاء فروق تاريخية للحقول.',
      en: 'The latest recorded review and notes for each offer, plus expiry events calculated from recorded end dates, without claiming historical field changes.',
    },
  },
  apiDirectory: {
    title: { ar: 'دليل مفاتيح API المجانية', en: 'Free API Keys Directory' },
    description: {
      ar: 'دليل ثنائي اللغة لمنصات مفاتيح API المجانية، مع الحدود وشروط البطاقة وحالة العراق وروابط المصادر الرسمية.',
      en: 'A bilingual directory of free API key platforms, including limits, card terms, Iraq status, and official source links.',
    },
  },
  aiModelsDirectory: {
    title: { ar: 'دليل نماذج الذكاء الاصطناعي المجانية', en: 'Free AI Models Directory' },
    description: {
      ar: 'دليل ثنائي اللغة لنماذج الذكاء الاصطناعي الموثّقة رسميًا، مع توضيح الوصول التجريبي والحدود والسياق والحقول غير المنشورة.',
      en: 'A bilingual directory of AI models checked against official sources, including trial access, limits, context, and unpublished fields.',
    },
  },
  smsSuppliersDirectory: {
    title: smsSummary.title,
    description: smsSummary.description,
  },
  notfound: {
    title: { ar: 'الصفحة غير موجودة (404)', en: 'Page Not Found (404)' },
    description: {
      ar: 'الرابط المطلوب غير موجود في هذا الدليل.',
      en: 'The requested link does not exist in this directory.',
    },
  },
};

/**
 * Complete metadata for a route. `dealSeo` is the already-built deal metadata
 * when the deal is known. `dealMissing` separates the two ways a deal page has
 * no metadata: still loading (the page exists, keep its own canonical) and
 * confirmed missing (404 copy, canonical `/404`).
 */
export function routeMetadata(
  route: Route,
  lang: Lang,
  dealSeo: DealSeoMetadata | null = null,
  baseUrl: string = DEFAULT_SITE_URL,
  dealMissing = false
): RouteMetadata {
  const base = siteBase(baseUrl);
  const ogImageUrl = `${base}/og-image.png`;

  if (route.name === 'deal') {
    if (dealSeo) {
      return {
        title: dealSeo.title,
        description: dealSeo.description,
        canonicalUrl: dealSeo.canonicalUrl,
        ogImageUrl: dealSeo.ogImageUrl,
        jsonLd: dealSeo.jsonLd,
      };
    }
    const canonicalUrl = dealMissing ? `${base}/404` : `${base}${routePath(route)}`;
    const copy = dealMissing ? NOT_FOUND_COPY : null;
    return {
      title: copy ? `${copy.title[lang]} — ${brandFor(lang)}` : brandFor(lang),
      description: copy ? copy.description[lang] : lang === 'ar' ? 'جارٍ تحميل هذا العرض.' : 'Loading this deal.',
      canonicalUrl,
      ogImageUrl,
      jsonLd: { '@context': 'https://schema.org', '@type': 'WebSite', name: brandFor(lang), url: canonicalUrl },
    };
  }

  const isNotFound = route.name === 'notfound';
  const key = route.name === 'collection' ? 'home' : route.name;
  const copy = isNotFound ? NOT_FOUND_COPY : (COPY[key] ?? HOME_COPY);
  const path = isNotFound ? '/404' : routePath(route);
  // The home title already names the site; suffixing it again would read
  // "AMNABD Deals — … — AMNABD Deals".
  const title = copy.title[lang].includes(brandFor(lang))
    ? copy.title[lang]
    : `${copy.title[lang]} — ${brandFor(lang)}`;

  if (route.name === 'collection' && route.collectionKey) {
    const agg = getAggregationConfig(route.collectionKey);
    if (agg) {
      return {
        title: `${lang === 'ar' ? agg.titleAr : agg.titleEn} — ${brandFor(lang)}`,
        description: lang === 'ar' ? agg.metaDescriptionAr : agg.metaDescriptionEn,
        canonicalUrl: `${base}${agg.path}`,
        ogImageUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: lang === 'ar' ? agg.headingAr : agg.headingEn,
          url: `${base}${agg.path}`,
        },
      };
    }
  }

  return {
    title,
    description: copy.description[lang],
    canonicalUrl: `${base}${path}`,
    ogImageUrl,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': route.name === 'privacyPolicy' ? 'WebPage' : route.name === 'collection' || route.name === 'apiDirectory' || route.name === 'aiModelsDirectory' || route.name === 'smsSuppliersDirectory' ? 'CollectionPage' : 'WebSite',
      name: copy.title[lang],
      ...(route.name === 'smsSuppliersDirectory' ? { numberOfItems: smsSummary.totalCount } : {}),
      url: `${base}${path}`,
    },
  };
}
