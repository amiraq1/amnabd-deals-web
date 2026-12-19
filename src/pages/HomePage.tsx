import DealCardSkeleton from '@/components/DealCardSkeleton';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  SlidersHorizontal,
  Inbox,
  Share2,
  Check,
  Bookmark,
  Clock,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { Deal, FilterState, SiteConfig, SortOption } from '@/types';
import { useLanguage } from '@/context/language';
import {
  buildDealCorpus,
  categoryOptions,
  matchesCategory,
  matchesCorpus,
} from '@/lib/discovery';
import { matchesEligibility } from '@/lib/eligibility';
import { compileQuery } from '@/lib/normalize';
import { parseCalendarDate } from '@/lib/instants';
import { reviewDateLabel } from '@/lib/format';
import { tristateLabel } from '@/lib/tristate';
import { classifyDeadline, deadlineTierLabel, sortDeals } from '@/lib/dealSort';
import { getTimingState } from '@/lib/dealTiming';
import { countryAvailability } from '@/lib/countryAvailability';
import { copyLink } from '@/lib/share';
import { DEFAULT_FILTER_STATE, cleanQuery } from '@/lib/filterState';
import DealCard from '@/components/DealCard';
import InfoBanner from '@/components/InfoBanner';
import ScrollToTop from '@/components/ScrollToTop';
import { useSavedDeals } from '@/hooks/useSavedDeals';
import { countValidSavedDeals, saveDealDetailed } from '@/lib/savedDeals';
import { parseSharedListParam } from '@/lib/shareFavorites';

interface HomePageProps {
  deals: Deal[];
  config: SiteConfig | null;
  loading: boolean;
  error: string | null;
  onOpenDeal: (slug: string) => void;
  filterState?: FilterState;
  getSearchLink?: () => string;
  onFilterChange?: (
    update: Partial<FilterState>,
    method?: 'push' | 'replace',
  ) => void;
  onResetFilters?: () => void;
  comparisonSelection: string[];
  onToggleComparison: (slug: string) => void;
  onClearComparison: () => void;
  onOpenComparison: () => void;
}

const USE_CASE_LABELS: Record<string, { ar: string; en: string }> = {
  برمجة: { ar: 'برمجة وتطوير', en: 'Coding & Dev' },
  بحث: { ar: 'محادثة وبحث', en: 'Search & Chat' },
  'وكلاء ذكاء اصطناعي': { ar: 'وكلاء ذكاء اصطناعي', en: 'AI Agents' },
  استضافة: { ar: 'استضافة ونشر سحابي', en: 'Cloud & Hosting' },
  صوت: { ar: 'صوتيات', en: 'Audio' },
  'فيديو وصور': { ar: 'تصميم وفيديو', en: 'Design & Video' },
  coding: { ar: 'برمجة وتطوير', en: 'Coding & Dev' },
  chat: { ar: 'محادثة وبحث', en: 'Search & Chat' },
  agents: { ar: 'وكلاء ذكاء اصطناعي', en: 'AI Agents' },
  deployment: { ar: 'استضافة ونشر سحابي', en: 'Cloud & Hosting' },
  design: { ar: 'تصميم وتوليد صور', en: 'Design & Images' },
  audio_video: { ar: 'صوتيات وفيديو', en: 'Audio & Video' },
  writing: { ar: 'كتابة وصياغة محتوى', en: 'Writing & Content' },
  learning: { ar: 'تعلّم وتدريب', en: 'Learning & Ed' },
  data: { ar: 'تحليل بيانات', en: 'Data Analytics' },
};

const DEADLINE_GROUP_HEADINGS = {
  ar: [
    'مواعيد قادمة بتوقيت صريح',
    'تواريخ تقويمية دون ساعة',
    'مواعيد أو تواريخ سابقة',
    'مواعيد غير معلومة',
  ],
  en: [
    'Upcoming exact times',
    'Calendar dates without hours',
    'Past recorded dates or times',
    'Unknown deadlines',
  ],
} as const;


export default function HomePage({
  deals,
  config,
  loading,
  error,
  onOpenDeal,
  filterState = DEFAULT_FILTER_STATE,
  getSearchLink = () => window.location.href,
  onFilterChange = () => undefined,
  onResetFilters = () => undefined,
  comparisonSelection,
  onToggleComparison,
  onClearComparison,
  onOpenComparison,
}: HomePageProps) {
  const { lang, dir, pick } = useLanguage();
  const { savedList, savedSet, toggle, degraded, atLimit } = useSavedDeals();
  const { savedOnly, endingSoon, useCases: selectedUseCases } = filterState;
  const [showFilters, setShowFilters] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [copyStatus, setCopyStatus] = useState<
    'idle' | 'copying' | 'success' | 'manual'
  >('idle');
  const [manualLink, setManualLink] = useState('');
  const [sharedListDismissed, setSharedListDismissed] = useState(false);
  const [sharedSaveFeedback, setSharedSaveFeedback] = useState<{
    added: number;
    alreadySaved: number;
    limitReached: number;
    notFound: number;
    memoryOnly: boolean;
  } | null>(null);
  const sharedListSlugs = useMemo(() => {
    if (typeof window === 'undefined') return [];
    return parseSharedListParam(window.location.search || window.location.hash);
  }, []);
  const generation = useRef(0);
  const busy = useRef(false);

  // نص البحث يُكتب في حالة محلية ويُدفع إلى الرابط بعد توقف الكتابة،
  // حتى لا يتغير الرابط ولا تُعاد الصفحة إلى أعلاها مع كل حرف.
  const [qDraft, setQDraft] = useState(filterState.q);
  // آخر قيمة (بعد التنظيف) أرسلناها إلى الرابط. cleanQuery يحذف المسافات الطرفية،
  // وبدون المقارنة بعد التنظيف تُحذف المسافة التي يكتبها المستخدم بين الكلمات.
  const lastSentQ = useRef(filterState.q);

  useEffect(() => {
    // تغيّر الرابط من الخارج (زر الرجوع، إعادة الضبط): نزامن الحقل معه.
    if (cleanQuery(filterState.q) !== lastSentQ.current) {
      lastSentQ.current = cleanQuery(filterState.q);
      setQDraft(filterState.q);
    }
  }, [filterState.q]);

  useEffect(() => {
    generation.current += 1;
    busy.current = false;
    setCopyStatus('idle');
    setManualLink('');
    return () => {
      generation.current += 1;
    };
  }, [
    filterState.q,
    filterState.category,
    filterState.uncategorized,
    filterState.applicant,
    filterState.card,
    filterState.country,
    filterState.countryStatus,
    filterState.sort,
    filterState.savedOnly,
    filterState.endingSoon,
    filterState.useCases,
  ]);

  useEffect(() => {
    if (copyStatus !== 'success') return;
    const timeout = window.setTimeout(() => setCopyStatus('idle'), 4000);
    return () => window.clearTimeout(timeout);
  }, [copyStatus]);

  const [referenceNow, setReferenceNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'hidden') setReferenceNow(new Date());
    };
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  // Results update immediately for responsive feedback; only URL writes are
  // debounced. Search text is pre-indexed, but large catalogs need profiling.
  const queryGroups = useMemo(
    () => compileQuery(filterState.q),
    [filterState.q],
  );
  const categories = useMemo(() => categoryOptions(deals, lang), [deals, lang]);
  // Compact category bar: top 8 by count, selected always visible, rest behind More.
  const visibleCategories = useMemo(() => {
    if (showAllCategories || categories.length <= 8) return categories;
    const top = [...categories]
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    const selected = categories.find(
      (opt) =>
        (opt.key === '' && filterState.uncategorized) ||
        (opt.key !== '' && filterState.category === opt.key),
    );
    const visible =
      selected && !top.includes(selected) ? [...top, selected] : top;
    return categories.filter((opt) => visible.includes(opt));
  }, [categories, showAllCategories, filterState.category, filterState.uncategorized]);
  const countryOptions = useMemo(
    () =>
      Array.from(
        new Set(
          deals.flatMap((deal) =>
            (deal.eligibility?.countries?.values ?? []).filter(
              (value): value is string =>
                typeof value === 'string' && value.trim() !== '',
            ),
          ),
        ),
      ).sort((a, b) => a.localeCompare(b, 'en')),
    [deals],
  );

  const availableSlugs = useMemo(
    () => deals.map((deal) => deal.slug),
    [deals],
  );
  const validSavedCount = useMemo(
    () => countValidSavedDeals(savedList, availableSlugs),
    [savedList, availableSlugs],
  );

  // Precompute searchable corpora once per deals load
  const corpora = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of deals) {
      map.set(d.id, buildDealCorpus(d));
    }
    return map;
  }, [deals]);

  const overview = config?.overview?.[lang] ?? {};

  // Active deals (excluding expired) for counters and hero stats
  const activeDeals = useMemo(
    // Expiry comes from the shared timing model, not from the status alone.
    () =>
      deals.filter(
        (d) => getTimingState(d, referenceNow).offer.state !== 'expired',
      ),
    [deals, referenceNow],
  );

  const activeCountLabel =
    lang === 'ar'
      ? `${deals.length.toLocaleString('ar-EG')} عرضًا في الدليل`
      : `${deals.length.toLocaleString('en-US')} offers in the directory`;

  const ctaButtonLabel = useMemo(() => {
    const count = deals.length;
    if (count === 0) {
      return lang === 'ar' ? 'تصفّح العروض' : 'Browse deals';
    }
    if (lang === 'ar') {
      const noun = count >= 3 && count <= 10 ? 'عروض' : 'عرضًا';
      return `تصفّح ${count.toLocaleString('ar-EG')} ${noun}`;
    }
    return `Browse ${count.toLocaleString('en-US')} ${count === 1 ? 'deal' : 'deals'}`;
  }, [deals.length, lang]);

  // Safe calculation of days since last review
  const daysSinceLastReview = useMemo(() => {
    const now = referenceNow.getTime();
    let minDays: number | null = null;
    for (const d of deals) {
      const t = parseCalendarDate(d.review?.reviewed_on);
      if (t === null) continue;
      const days = Math.max(0, Math.floor((now - t) / (1000 * 60 * 60 * 24)));
      if (minDays === null || days < minDays) minDays = days;
    }
    return minDays;
  }, [deals, referenceNow]);

  // Available use-cases extracted from active deals
  const useCaseOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const deal of activeDeals) {
      for (const uc of deal.use_cases ?? []) {
        counts.set(uc, (counts.get(uc) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([value, count]) => {
        const localized = USE_CASE_LABELS[value];
        const label = localized
          ? lang === 'ar'
            ? localized.ar
            : localized.en
          : value;
        return { value, label, count };
      });
  }, [activeDeals, lang]);

  const toggleUseCase = (uc: string) => {
    onFilterChange({ useCases: selectedUseCases.includes(uc)
      ? selectedUseCases.filter((item) => item !== uc)
      : [...selectedUseCases, uc] }, 'push');
  };

  // Unified matcher for filtering & smart empty state calculation
  const matchesAllCriteria = useCallback(
    (
      deal: Deal,
      overrides?: {
        q?: string;
        category?: string | null;
        uncategorized?: boolean;
        useCases?: string[];
        applicant?: 'all' | 'any';
        card?: 'all' | 'not_required';
        country?: string;
        countryStatus?: FilterState['countryStatus'];
        endingSoon?: boolean;
        saved?: boolean;
      },
    ) => {
      const q = overrides?.q !== undefined ? overrides.q : filterState.q;
      const category =
        overrides?.category !== undefined
          ? overrides.category
          : filterState.category;
      const uncategorized =
        overrides?.uncategorized !== undefined
          ? overrides.uncategorized
          : filterState.uncategorized;
      const useCases =
        overrides?.useCases !== undefined
          ? overrides.useCases
          : selectedUseCases;
      const applicant =
        overrides?.applicant !== undefined
          ? overrides.applicant
          : filterState.applicant;
      const card =
        overrides?.card !== undefined ? overrides.card : filterState.card;
      const country =
        overrides?.country !== undefined
          ? overrides.country
          : filterState.country;
      const countryStatus =
        overrides?.countryStatus !== undefined
          ? overrides.countryStatus
          : filterState.countryStatus;
      const isEndingSoon =
        overrides?.endingSoon !== undefined ? overrides.endingSoon : endingSoon;
      const saved =
        overrides?.saved !== undefined ? overrides.saved : savedOnly;

      if (saved && !savedSet.has(deal.slug)) return false;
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
        getTimingState(deal, referenceNow).offer.state !== 'ending_soon'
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
          overrides?.q !== undefined ? compileQuery(q) : queryGroups;
        const corpus = corpora.get(deal.id) ?? buildDealCorpus(deal);
        if (!matchesCorpus(corpus, groups)) return false;
      }

      return true;
    },
    [
      filterState.q,
      filterState.category,
      filterState.uncategorized,
      filterState.applicant,
      filterState.card,
      filterState.country,
      filterState.countryStatus,
      selectedUseCases,
      endingSoon,
      savedOnly,
      savedSet,
      queryGroups,
      corpora,
      referenceNow,
    ],
  );

  const filtered = useMemo(() => {
    if (filterState.categoryValidation === 'pending') return [];
    return deals.filter((deal) => matchesAllCriteria(deal));
  }, [deals, matchesAllCriteria, filterState.categoryValidation]);

  const sorted = useMemo(() => {
    return sortDeals(filtered, filterState.sort, referenceNow);
  }, [filtered, filterState.sort, referenceNow]);

  const hasAnyActiveFilter = Boolean(
    savedOnly ||
    filterState.applicant !== 'all' ||
    filterState.card !== 'all' ||
    Boolean(filterState.country.trim()) ||
    filterState.countryStatus !== 'all' ||
    filterState.category !== null ||
    filterState.uncategorized ||
    Boolean(filterState.filterError) ||
    filterState.sort !== 'default' ||
    filterState.q.trim() !== '' ||
    endingSoon ||
    selectedUseCases.length > 0,
  );

  const handleResetAll = () => {
    onResetFilters();
  };

  // Quick filter options with accurate non-expired counts
  const quickFilterOptions = useMemo(
    () => [
      {
        key: 'noCard' as const,
        label: lang === 'ar' ? 'بدون بطاقة' : 'No card required',
        count: activeDeals.filter(
          (d) => d.eligibility?.card_required === 'not_required',
        ).length,
        isActive: filterState.card === 'not_required',
        onToggle: () =>
          onFilterChange(
            {
              card:
                filterState.card === 'not_required' ? 'all' : 'not_required',
            },
            'push',
          ),
      },
      ...(
        [
          {
            key: 'aiTools' as const,
            label: lang === 'ar' ? 'أدوات AI' : 'AI tools',
            candidates: [
              'ai models',
              'نماذج ذكاء اصطناعي',
              'ai_tool',
              'ai',
              'أدوات ذكاء اصطناعي',
              'صوت وذكاء اصطناعي',
            ],
          },
          {
            key: 'cloud' as const,
            label: lang === 'ar' ? 'سحابيات' : 'Cloud',
            candidates: ['cloud', 'سحابيات', 'استضافة وسحابيات'],
          },
          {
            key: 'apis' as const,
            label: 'APIs',
            candidates: [
              'api',
              'apis',
              'استضافة وبوابات ai',
              'بوابات api',
            ],
          },
        ] as const
      ).map((shortcut) => {
        // Resolve against live category values only; never invent a category.
        const option = categories.find((opt) =>
          (shortcut.candidates as readonly string[]).includes(opt.key),
        );
        const isActive =
          option !== undefined && filterState.category === option.key;
        return {
          key: shortcut.key,
          label: shortcut.label,
          count: option?.count ?? 0,
          isActive,
          onToggle: () =>
            option &&
            onFilterChange(
              {
                category: isActive ? null : option.key,
                uncategorized: false,
              },
              'push',
            ),
        };
      }),
      {
        key: 'endingSoon' as const,
        label: lang === 'ar' ? 'ينتهي قريبًا' : 'Ending soon',
        count: activeDeals.filter(
          (d) => getTimingState(d, referenceNow).offer.state === 'ending_soon',
        ).length,
        isActive: endingSoon,
        onToggle: () => onFilterChange({ endingSoon: !endingSoon }, 'push'),
      },
    ],
    [
      activeDeals,
      categories,
      filterState.card,
      filterState.category,
      endingSoon,
      lang,
      onFilterChange,
      referenceNow,
    ],
  );

  // The spotlight is a prefix of the same list, never a separate review-date sort.
  const newestDeals = useMemo(
    () => (hasAnyActiveFilter ? [] : sorted.slice(0, 3)),
    [sorted, hasAnyActiveFilter],
  );

  // أحدث العروض تظهر في قسمها فقط وتستكمل القائمة الترتيب نفسه دون تكرار.
  const newSlugs = useMemo(
    () => new Set(newestDeals.map((d) => d.slug)),
    [newestDeals],
  );

  // شريط Featured قابل للتمرير: أسهم تتحرك بحسب اتجاه القراءة، وتُعطَّل عند الطرف.
  const featuredRef = useRef<HTMLDivElement>(null);
  const [featuredAtStart, setFeaturedAtStart] = useState(true);
  const [featuredAtEnd, setFeaturedAtEnd] = useState(true);
  const updateFeaturedEdges = useCallback(() => {
    const el = featuredRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const position = Math.abs(el.scrollLeft);
    setFeaturedAtStart(position <= 4);
    setFeaturedAtEnd(position >= max - 4);
  }, []);
  useEffect(() => {
    updateFeaturedEdges();
    const el = featuredRef.current;
    if (!el) return;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(updateFeaturedEdges);
    observer?.observe(el, { box: 'border-box' });
    window.addEventListener('resize', updateFeaturedEdges);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateFeaturedEdges);
    };
  }, [updateFeaturedEdges, newestDeals.length]);
  const scrollFeatured = (direction: -1 | 1) => {
    const el = featuredRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    const readingOrder = dir === 'rtl' ? -1 : 1;
    el.scrollBy({
      left: direction * readingOrder * el.clientWidth * 0.9,
      behavior: reduced ? 'auto' : 'smooth',
    });
  };
  const listed = useMemo(
    () =>
      newSlugs.size === 0
        ? sorted
        : sorted.filter((d) => !newSlugs.has(d.slug)),
    [sorted, newSlugs],
  );

  // Smart suggestion for empty states: calculates which active filter frees the most deals
  const mostRestrictiveFilter = useMemo(() => {
    if (sorted.length > 0) return null;

    const candidates: { label: string; count: number; clear: () => void }[] =
      [];

    if (endingSoon) {
      const count = deals.filter((d) =>
        matchesAllCriteria(d, { endingSoon: false }),
      ).length;
      if (count > 0) {
        candidates.push({
          label: lang === 'ar' ? 'ينتهي قريبًا' : 'Ending soon',
          count,
          clear: () => onFilterChange({ endingSoon: false }, 'push'),
        });
      }
    }

    if (filterState.card === 'not_required') {
      const count = deals.filter((d) =>
        matchesAllCriteria(d, { card: 'all' }),
      ).length;
      if (count > 0) {
        candidates.push({
          label: lang === 'ar' ? 'بدون بطاقة' : 'No credit card',
          count,
          clear: () => onFilterChange({ card: 'all' }, 'push'),
        });
      }
    }

    if (filterState.country && filterState.countryStatus !== 'all') {
      const count = deals.filter((d) =>
        matchesAllCriteria(d, { countryStatus: 'all' }),
      ).length;
      if (count > 0) {
        candidates.push({
          label:
            lang === 'ar' ? 'حالة البلد المحدد' : 'Selected country status',
          count,
          clear: () => onFilterChange({ countryStatus: 'all' }, 'push'),
        });
      }
    }

    if (selectedUseCases.length > 0) {
      const count = deals.filter((d) =>
        matchesAllCriteria(d, { useCases: [] }),
      ).length;
      if (count > 0) {
        candidates.push({
          label: lang === 'ar' ? 'حالات الاستخدام' : 'Use cases',
          count,
          clear: () => onFilterChange({ useCases: [] }, 'push'),
        });
      }
    }

    if (filterState.category !== null) {
      const count = deals.filter((d) =>
        matchesAllCriteria(d, { category: null }),
      ).length;
      if (count > 0) {
        candidates.push({
          label: lang === 'ar' ? 'الفئة المحددة' : 'Selected category',
          count,
          clear: () => onFilterChange({ category: null }, 'push'),
        });
      }
    }

    if (savedOnly) {
      const count = deals.filter((d) =>
        matchesAllCriteria(d, { saved: false }),
      ).length;
      if (count > 0) {
        candidates.push({
          label: lang === 'ar' ? 'المحفوظة فقط' : 'Saved deals only',
          count,
          clear: () => onFilterChange({ savedOnly: false }, 'push'),
        });
      }
    }

    if (filterState.q.trim()) {
      const count = deals.filter((d) =>
        matchesAllCriteria(d, { q: '' }),
      ).length;
      if (count > 0) {
        candidates.push({
          label: lang === 'ar' ? 'نص البحث' : 'Search query',
          count,
          clear: () => {
            lastSentQ.current = '';
            setQDraft('');
            onFilterChange({ q: '' }, 'replace');
          },
        });
      }
    }

    if (candidates.length === 0) return null;
    return candidates.sort((a, b) => b.count - a.count)[0];
  }, [
    sorted.length,
    deals,
    endingSoon,
    filterState.card,
    filterState.country,
    filterState.countryStatus,
    filterState.category,
    filterState.q,
    selectedUseCases,
    savedOnly,
    lang,
    matchesAllCriteria,
    onFilterChange,
  ]);

  const SORT_OPTIONS: { value: SortOption; label: string }[] = [
    {
      value: 'default',
      label: lang === 'ar' ? 'الأحدث إضافةً' : 'Newest added',
    },
    {
      value: 'reviewed',
      label: lang === 'ar' ? 'الأحدث مراجعة' : 'Recently reviewed',
    },
    {
      value: 'ending_soon',
      label: lang === 'ar' ? 'تاريخ الانتهاء المسجّل' : 'Recorded end date',
    },
    {
      value: 'highest_value',
      label: lang === 'ar' ? 'الأعلى قيمة' : 'Highest value',
    },
    {
      value: 'deadline',
      label: lang === 'ar' ? 'موعد التسجيل' : 'Registration deadline',
    },
  ];

  async function handleCopySearchLink() {
    if (busy.current) return;
    // Flush text still inside the input debounce before creating the link.
    if (cleanQuery(qDraft) !== lastSentQ.current) {
      lastSentQ.current = cleanQuery(qDraft);
      onFilterChange({ q: qDraft }, 'replace');
    }
    const url = getSearchLink();
    const version = generation.current;
    busy.current = true;
    setManualLink(url);
    setCopyStatus('copying');
    let ok = false;
    try {
      const clipboard = navigator.clipboard;
      ok = await copyLink(url, clipboard?.writeText?.bind(clipboard));
    } catch {
      /* Clipboard getter may be denied. */
    }
    if (generation.current === version) {
      busy.current = false;
      setCopyStatus(ok ? 'success' : 'manual');
    }
  }

  if (loading) {
    return (
      <main
        className="mx-auto max-w-6xl px-4 py-10 sm:px-6"
        aria-busy="true"
        aria-label={lang === 'ar' ? 'جارٍ تحميل العروض' : 'Loading deals'}
      >
        <div aria-hidden="true" className="max-w-3xl">
          <div className="skeleton h-3 w-28 rounded" />
          <div className="skeleton mt-4 h-10 w-4/5 rounded-lg sm:h-12" />
          <div className="skeleton mt-4 h-4 w-full max-w-xl rounded" />
          <div className="skeleton mt-2 h-4 w-2/3 rounded" />
          <div className="skeleton mt-5 h-4 w-48 rounded" />
        </div>
        <div aria-hidden="true" className="mt-7">
          <div className="skeleton h-14 w-full rounded-control" />
          <div className="mt-2.5 flex gap-2 sm:hidden">
            <div className="skeleton h-12 flex-1 rounded-control" />
            <div className="skeleton h-12 flex-1 rounded-control" />
          </div>
        </div>
        <div aria-hidden="true" className="mt-7 border-t border-line-subtle pt-5">
          <div className="skeleton h-4 w-44 rounded" />
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            <div className="skeleton h-11 w-24" />
            <div className="skeleton h-11 w-20" />
            <div className="skeleton h-11 w-24" />
            <div className="skeleton h-11 w-16" />
          </div>
        </div>
        <div aria-hidden="true" className="mt-7 flex gap-2 overflow-hidden">
          <div className="skeleton h-11 w-28 shrink-0 rounded-full" />
          <div className="skeleton h-11 w-28 shrink-0 rounded-full" />
          <div className="skeleton h-11 w-28 shrink-0 rounded-full" />
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <DealCardSkeleton key={i} />
          ))}
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <InfoBanner kind="warning" text={error} />
      </main>
    );
  }

  const categoryButtonBase =
    'inline-flex items-center gap-1.5 min-h-11 shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors tabular-nums';
  const categoryIdle =
    'border border-line bg-surface-raised text-stone-300 hover:border-line-hover hover:text-ink';
  const categoryActive =
    'border border-line bg-surface-overlay text-stone-100 font-semibold';

  return (
    <main className="mx-auto max-w-6xl px-4 pb-8 pt-6 sm:px-6">
      {/* Shared List Banner */}
      {!sharedListDismissed && sharedListSlugs.length > 0 && (
        <section
          role="region"
          aria-label={lang === 'ar' ? 'قائمة عروض مشاركة' : 'Shared deals list'}
          className="mb-6 rounded-2xl border border-emerald-500/30 bg-surface-raised p-4  sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
                <Share2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-ink sm:text-base">
                  {lang === 'ar'
                    ? `قائمة عروض مختارة تم مشاركتها معك (${sharedListSlugs.length} ${
                        sharedListSlugs.length === 1
                          ? 'عرض'
                          : sharedListSlugs.length === 2
                            ? 'عرضان'
                            : 'عروض'
                      })`
                    : `Shared Deals Collection (${sharedListSlugs.length} ${
                        sharedListSlugs.length === 1 ? 'deal' : 'deals'
                      })`}
                </h2>
                <p className="mt-0.5 text-sm text-stone-300">
                  {lang === 'ar'
                    ? 'يمكنك حفظ هذه العروض مباشرة في مفضلتك المحلية للرجوع إليها لاحقاً.'
                    : 'You can save these deals directly to your local favorites for future reference.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {sharedSaveFeedback ? (
                <span
                  role="status"
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold sm:px-4 sm:py-2 sm:text-sm ${
                    sharedSaveFeedback.added > 0 || sharedSaveFeedback.alreadySaved > 0
                      ? 'border-emerald-500/30 bg-emerald-500/20 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/20 text-amber-200'
                  }`}
                >
                  {sharedSaveFeedback.added > 0 ? (
                    <Check className="h-4 w-4 shrink-0" />
                  ) : (
                    <Bookmark className="h-4 w-4 shrink-0" />
                  )}
                  <span>
                    {sharedSaveFeedback.added > 0
                      ? lang === 'ar'
                        ? `تمت إضافة ${sharedSaveFeedback.added.toLocaleString('ar-EG')} ${
                            sharedSaveFeedback.added === 1
                              ? 'عرض'
                              : sharedSaveFeedback.added === 2
                                ? 'عرضين'
                                : 'عروض'
                          }${
                            sharedSaveFeedback.alreadySaved > 0
                              ? ` (${sharedSaveFeedback.alreadySaved.toLocaleString('ar-EG')} محفوظة مسبقًا)`
                              : ''
                          }${sharedSaveFeedback.memoryOnly ? ' (حفظ مؤقت)' : ''}`
                        : `Added ${sharedSaveFeedback.added} offer${
                            sharedSaveFeedback.added > 1 ? 's' : ''
                          }${
                            sharedSaveFeedback.alreadySaved > 0
                              ? ` (${sharedSaveFeedback.alreadySaved} already saved)`
                              : ''
                          }${sharedSaveFeedback.memoryOnly ? ' (session only)' : ''}`
                      : sharedSaveFeedback.alreadySaved > 0
                        ? lang === 'ar'
                          ? sharedSaveFeedback.alreadySaved === 1
                            ? 'العرض محفوظ مسبقًا في مفضلتك'
                            : `جميع العروض (${sharedSaveFeedback.alreadySaved.toLocaleString('ar-EG')}) محفوظة مسبقًا`
                          : sharedSaveFeedback.alreadySaved === 1
                            ? 'Offer already in your favorites'
                            : `All ${sharedSaveFeedback.alreadySaved} offers already saved`
                        : sharedSaveFeedback.limitReached > 0
                          ? lang === 'ar'
                            ? 'تعذر الحفظ: بلغت الحد الأقصى للمفضلة (500 عرض)'
                            : 'Could not save: reached favorites limit (500 offers)'
                          : lang === 'ar'
                            ? 'لم يتم العثور على أي من العروض في الدليل الحالي'
                            : 'None of the shared offers exist in the current catalog'}
                  </span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const knownSlugs = new Set(deals.map((d) => d.slug));
                    const feedback = {
                      added: 0,
                      alreadySaved: 0,
                      limitReached: 0,
                      notFound: 0,
                      memoryOnly: false,
                    };
                    for (const s of sharedListSlugs) {
                      if (!knownSlugs.has(s)) {
                        feedback.notFound += 1;
                        continue;
                      }
                      const status = saveDealDetailed(s);
                      if (status === 'added') {
                        feedback.added += 1;
                      } else if (status === 'added_memory_only') {
                        feedback.added += 1;
                        feedback.memoryOnly = true;
                      } else if (status === 'already_saved') {
                        feedback.alreadySaved += 1;
                      } else if (status === 'limit_reached') {
                        feedback.limitReached += 1;
                      }
                    }
                    setSharedSaveFeedback(feedback);
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-600/20 px-4 py-2 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-600/30 active:scale-[0.98]"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  <span>
                    {lang === 'ar'
                      ? 'حفظ الكل في مفضلتي'
                      : 'Save all to favorites'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setSharedListDismissed(true)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-raised text-stone-400 transition hover:border-line-hover hover:bg-surface-overlay hover:text-stone-200 focus-visible:outline-brand"
                aria-label={lang === 'ar' ? 'إغلاق التنبيه' : 'Dismiss notice'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 1. Editorial masthead and primary search */}
      <section
        aria-labelledby="home-masthead-title"
        className="animate-fade-up"
      >
        <div className="max-w-3xl">
          <p className="flex items-center gap-2.5 text-xs font-semibold tracking-[0.14em] text-brand">
            <span className="h-px w-6 shrink-0 bg-brand" aria-hidden="true" />
            {lang === 'ar' ? 'فهرس العروض' : 'The offers index'}
          </p>
          <h1
            id="home-masthead-title"
            className="mt-3 font-heading text-[2.125rem] font-bold leading-[1.25] tracking-tight text-ink sm:text-[2.75rem] sm:leading-[1.2] lg:text-[3.25rem]"
          >
            {pick({
              ar:
                overview.title ??
                'أرصدة وأدوات ذكاء اصطناعي مع روابط مصادرها',
              en:
                config?.overview?.en?.title ??
                'AI Tool Deals, Credits & Benefits with Source Links',
            })}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-ink-secondary sm:mt-4 sm:text-base">
            {pick({
              ar:
                overview.subtitle ??
                'دليل يربطك بروابط المصادر لمنافع وحزم أدوات الذكاء الاصطناعي مع عرض شروط الأهلية والأدلة.',
              en:
                config?.overview?.en?.subtitle ??
                'A documented directory linking you to source pages for AI benefits, with eligibility terms and evidence.',
            })}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-muted sm:mt-5 sm:text-sm">
            <span className="inline-flex items-center gap-2 font-medium tabular-nums text-ink">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand"
                aria-hidden="true"
              />
              {activeCountLabel}
            </span>
            {daysSinceLastReview !== null && (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span
                  className="h-1 w-1 rounded-full bg-stone-600"
                  aria-hidden="true"
                />
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {lang === 'ar'
                  ? daysSinceLastReview === 0
                    ? 'آخر تدقيق وتحديث اليوم'
                    : `آخر تدقيق قبل ${daysSinceLastReview} يومًا`
                  : daysSinceLastReview === 0
                    ? 'Last reviewed today'
                    : `Last reviewed ${daysSinceLastReview}d ago`}
              </span>
            )}
          </div>
        </div>

        <div className="mt-6 sm:mt-8">
          <label htmlFor="deal-search" className="sr-only">
            {lang === 'ar' ? 'بحث في العروض' : 'Search deals'}
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted start-4"
                aria-hidden="true"
              />
              <input
                id="deal-search"
                type="search"
                value={qDraft}
                onChange={(e) => {
                  const value = e.target.value;
                  setQDraft(value);
                  lastSentQ.current = cleanQuery(value);
                  onFilterChange({ q: value }, 'replace');
                }}
                maxLength={120}
                aria-describedby="deal-search-hint"
                placeholder={
                  lang === 'ar' ? 'ابحث في العروض...' : 'Search deals...'
                }
                className="min-h-14 w-full rounded-control border border-line-control bg-surface-raised py-3 pe-12 ps-12 text-base text-ink placeholder:text-ink-muted transition-colors focus:border-brand"
              />
              {qDraft && (
                <button
                  type="button"
                  onClick={() => {
                    lastSentQ.current = '';
                    setQDraft('');
                    onFilterChange({ q: '' }, 'replace');
                  }}
                  className="absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink end-1.5"
                  aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 sm:shrink-0">
              <button
                type="button"
                onClick={handleCopySearchLink}
                disabled={copyStatus === 'copying'}
                className="inline-flex min-h-12 flex-1 shrink-0 items-center justify-center gap-2 rounded-control px-3 text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none sm:px-4"
                title={
                  lang === 'ar'
                    ? 'نسخ رابط البحث المفلتر'
                    : 'Copy filtered search link'
                }
                aria-label={lang === 'ar' ? 'مشاركة البحث' : 'Share search'}
              >
                {copyStatus === 'success' ? (
                  <Check
                    className="h-4 w-4 text-brand transition-opacity duration-150"
                    aria-hidden="true"
                  />
                ) : (
                  <Share2
                    className="h-4 w-4 text-ink-muted transition-opacity duration-150"
                    aria-hidden="true"
                  />
                )}
                <span className="whitespace-nowrap">
                  {copyStatus === 'success'
                    ? lang === 'ar'
                      ? 'تم النسخ!'
                      : 'Copied!'
                    : lang === 'ar'
                      ? 'مشاركة البحث'
                      : 'Share search'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowFilters((s) => !s)}
                aria-expanded={showFilters}
                aria-controls="home-filter-panel"
                aria-label={lang === 'ar' ? 'تصفية وترتيب' : 'Filter & sort'}
                className={`inline-flex min-h-12 flex-1 shrink-0 items-center justify-center gap-2 rounded-control border px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:flex-none sm:px-4 ${
                  hasAnyActiveFilter
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                    : 'border-line bg-surface-raised text-ink-secondary hover:border-line-hover hover:text-ink'
                }`}
              >
                <SlidersHorizontal
                  className="h-4 w-4 shrink-0 text-ink-muted"
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">
                  {lang === 'ar' ? 'تصفية وترتيب' : 'Filter & sort'}
                </span>
              </button>
            </div>
          </div>
          <p
            id="deal-search-hint"
            className="mt-2.5 text-xs leading-5 text-ink-muted sm:mt-3 sm:text-sm sm:leading-6"
          >
            {lang === 'ar'
              ? 'يمكنك البحث بالاسم أو الوصف أو المنفعة أو الفئة.'
              : 'Search by name, description, benefit or category.'}
          </p>
        </div>
      </section>

      {filterState.categoryValidation === 'invalid' && (
        <section
          role="alert"
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200"
        >
          <p>
            {filterState.filterError !== 'category'
              ? lang === 'ar'
                ? 'معاملات الفئة غير صالحة أو متعارضة ولم تُطبّق.'
                : 'Category parameters are invalid or conflicting and were not applied.'
              : lang === 'ar'
                ? `الفئة «${filterState.invalidCategory}» غير معتمدة ولم يتم تطبيقها.`
                : `Category "${filterState.invalidCategory}" is unrecognized and was not applied.`}
          </p>
          <button
            type="button"
            onClick={handleResetAll}
            className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 py-1 text-sm font-semibold text-amber-100 hover:bg-amber-500/30"
          >
            {lang === 'ar' ? 'مسح الفئة' : 'Clear category'}
          </button>
        </section>
      )}

      {/* 2. Collapsible filter controls, directly below the masthead search */}
      {showFilters && (
        <section
          aria-label={
            lang === 'ar'
              ? 'فلاتر البحث والترتيب'
              : 'Search filters and sorting'
          }
          className="mt-3"
        >
          <div
            id="home-filter-panel"
            className="animate-fade-up flex flex-wrap items-center gap-5 rounded-2xl border border-line bg-surface-raised p-4 sm:p-5"
          >
            <div className="flex items-center gap-2">
              <label
                htmlFor="applicant-select"
                className="text-xs font-medium uppercase tracking-wider text-stone-400"
              >
                {lang === 'ar' ? 'فئة المتقدم:' : 'Applicant:'}
              </label>
              <select
                id="applicant-select"
                value={filterState.applicant}
                onChange={(e) =>
                  onFilterChange(
                    {
                      applicant: e.target.value as 'all' | 'any',
                    },
                    'push',
                  )
                }
                className="rounded-lg border border-line bg-surface-overlay px-3 py-1.5 text-sm font-medium text-stone-200 outline-none transition-colors focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30"
              >
                <option value="all">{lang === 'ar' ? 'الكل' : 'All'}</option>
                <option value="any">
                  {lang === 'ar'
                    ? 'متاح للجميع (مثبت)'
                    : 'Open to all (verified)'}
                </option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="card-select" className="text-xs font-medium uppercase tracking-wider text-stone-400">
                {lang === 'ar' ? 'البطاقة:' : 'Card:'}
              </label>
              <select
                id="card-select"
                value={filterState.card}
                onChange={(e) =>
                  onFilterChange(
                    {
                      card: e.target.value as 'all' | 'not_required',
                    },
                    'push',
                  )
                }
                className="rounded-lg border border-line bg-surface-overlay px-3 py-1.5 text-sm font-medium text-stone-200 outline-none transition-colors focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30"
              >
                <option value="all">{lang === 'ar' ? 'الكل' : 'All'}</option>
                <option value="not_required">
                  {lang === 'ar' ? 'بدون بطاقة ائتمان' : 'No credit card'}
                </option>
              </select>
            </div>

            <div className="flex min-w-[13rem] flex-1 flex-wrap items-center gap-2">
              <label htmlFor="country-input" className="text-xs font-medium uppercase tracking-wider text-stone-400">
                {lang === 'ar'
                  ? 'البلد (اختيار يدوي):'
                  : 'Country (choose manually):'}
              </label>
              <input
                id="country-input"
                type="text"
                list="recorded-country-options"
                value={filterState.country}
                maxLength={80}
                autoComplete="off"
                dir="auto"
                onChange={(event) =>
                  onFilterChange({ country: event.target.value }, 'replace')
                }
                placeholder={lang === 'ar' ? 'مثال: العراق' : 'Example: Iraq'}
                aria-describedby="country-evidence-note"
                className="min-w-36 flex-1 rounded-lg border border-line bg-surface-overlay px-3 py-1.5 text-sm text-stone-200 outline-none transition-colors placeholder:text-stone-500 focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30"
              />
              <datalist id="recorded-country-options">
                {countryOptions.map((country) => (
                  <option key={country} value={country} />
                ))}
              </datalist>
              <select
                id="country-status-select"
                value={filterState.countryStatus}
                disabled={!filterState.country.trim()}
                onChange={(event) =>
                  onFilterChange(
                    {
                      countryStatus: event.target
                        .value as FilterState['countryStatus'],
                    },
                    'push',
                  )
                }
                aria-label={
                  lang === 'ar' ? 'حالة توفر البلد' : 'Country evidence status'
                }
                className="rounded-lg border border-line bg-surface-overlay px-3 py-1.5 text-sm font-medium text-stone-200 outline-none transition-colors focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="all">
                  {lang === 'ar' ? 'كل الحالات' : 'All states'}
                </option>
                <option value="supported">
                  {lang === 'ar'
                    ? 'مثبت لهذا البلد'
                    : 'Confirmed for this country'}
                </option>
                <option value="unknown">
                  {lang === 'ar' ? 'غير مثبت' : 'Not verified'}
                </option>
                <option value="excluded">
                  {lang === 'ar' ? 'مستثنى صراحةً' : 'Explicitly excluded'}
                </option>
              </select>
              <p
                id="country-evidence-note"
                className="basis-full text-xs leading-relaxed text-stone-400"
              >
                {lang === 'ar'
                  ? 'يعتمد التصنيف على حقل بلد ومصدر رسمي مُراجع فقط. غياب قيود البلدان لا يعني أن العرض متاح عالميًا؛ وما لا يثبته المصدر يبقى غير معلوم.'
                  : 'Classification requires a reviewed country field and an official source. Missing country restrictions do not mean worldwide availability; unsupported cases remain unknown.'}
              </p>
            </div>

            {hasAnyActiveFilter && (
              <button
                type="button"
                onClick={handleResetAll}
                className="ms-auto text-xs font-semibold text-stone-400 underline-offset-4 transition-colors hover:text-ink hover:underline"
              >
                {lang === 'ar' ? 'مسح كل الفلاتر' : 'Clear all filters'}
              </button>
            )}
          </div>
        </section>
      )}

      {/* 3. Quick discovery paths reuse the existing filters with a lighter visual weight */}
      <section
        aria-labelledby="home-quick-paths-title"
        className="mt-6 border-t border-line-subtle pt-5 sm:mt-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2
            id="home-quick-paths-title"
            className="text-sm font-semibold text-ink"
          >
            {lang === 'ar' ? 'ابدأ بما يناسبك' : 'Find your starting point'}
          </h2>
          <a
            href="#deals-list"
            onClick={(e) => {
              e.preventDefault();
              const target = document.getElementById('deals-list');
              if (target) {
                const reduced = window.matchMedia?.(
                  '(prefers-reduced-motion: reduce)',
                ).matches;
                target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
              }
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-xs font-semibold text-brand transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:text-sm"
          >
            <span className="tabular-nums">{ctaButtonLabel}</span>
            <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted sm:text-sm">
          {lang === 'ar'
            ? 'اختصارات لتصفية العروض حسب احتياجك'
            : 'Quick paths to offers that fit your needs'}
        </p>
        <div
          className="mt-2 grid grid-cols-2 gap-x-4 min-[390px]:flex min-[390px]:flex-wrap min-[390px]:items-center min-[390px]:gap-x-5 sm:gap-x-6"
          role="group"
          aria-label={lang === 'ar' ? 'فلاتر سريعة' : 'Quick filters'}
        >
          {quickFilterOptions.map((qf) => {
            // Hide the urgency shortcut; retain the existing filter/state implementation untouched.
            if (qf.key === 'endingSoon') return null;
            return (
              <button
                key={qf.key}
                type="button"
                aria-pressed={qf.isActive}
                disabled={qf.count === 0 && !qf.isActive}
                onClick={qf.onToggle}
                className={`discovery-path relative inline-flex min-h-11 items-center gap-1.5 border-b px-0.5 py-2 text-start text-sm font-medium transition-[colors,transform] duration-150 active:scale-[0.98] ${
                  qf.isActive
                    ? 'border-brand text-brand'
                    : 'border-line-subtle text-ink-secondary hover:border-line-hover hover:text-ink'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <span className="min-w-0 whitespace-nowrap">{qf.label}</span>
                <span
                  className={`shrink-0 text-xs font-normal tabular-nums ${
                    qf.isActive ? 'text-brand' : 'text-ink-muted'
                  }`}
                >
                  {qf.count}
                </span>
              </button>
            );
          })}
        </div>

        {useCaseOptions.length > 0 && (
          <div className="mt-3 flex items-center gap-3 sm:mt-4 sm:flex-wrap">
            <p
              id="home-use-case-label"
              className="shrink-0 text-xs font-semibold text-ink-muted"
            >
              {lang === 'ar' ? 'ماذا تريد أن تبني؟' : 'What are you building?'}
            </p>
            <div
              role="group"
              aria-labelledby="home-use-case-label"
              className="-mx-1 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
            >
              {useCaseOptions.map((uc) => {
                const isSelected = selectedUseCases.includes(uc.value);
                return (
                  <button
                    key={uc.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleUseCase(uc.value)}
                    className={`min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs sm:text-sm font-medium transition-[colors,transform] duration-150 active:scale-[0.95] tabular-nums ${
                      isSelected
                        ? 'border-brand/50 bg-emerald-500/10 text-brand font-semibold'
                        : 'border-line bg-transparent text-ink-secondary hover:border-line-hover hover:text-ink'
                    }`}
                  >
                    <span>{uc.label}</span>
                    <span className="ms-1.5 text-ink-muted">({uc.count})</span>
                  </button>
                );
              })}
              {selectedUseCases.length > 0 && (
                <button
                  type="button"
                  onClick={() => onFilterChange({ useCases: [] }, 'push')}
                  className="min-h-11 shrink-0 whitespace-nowrap px-1 text-xs text-ink-muted transition-colors hover:text-ink"
                >
                  {lang === 'ar'
                    ? `مسح الاختيار (${selectedUseCases.length})`
                    : `Clear (${selectedUseCases.length})`}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* الفئات والشرائح والترتيب: خارج الشريط اللاصق حتى لا تغطي النتائج على الجوال */}
      <div className="mt-4">
        <p
          role="status"
          aria-live="polite"
          className="mb-3 text-sm text-emerald-300 empty:mb-0"
        >
          {copyStatus === 'success'
            ? lang === 'ar'
              ? 'تم نسخ رابط البحث.'
              : 'Search link copied.'
            : copyStatus === 'manual'
              ? lang === 'ar'
                ? 'تعذر النسخ التلقائي؛ استخدم الحقل التالي.'
                : 'Automatic copying unavailable; use the field below.'
              : ''}
        </p>
        {copyStatus === 'manual' && (
          <div className="mb-3 rounded-xl border border-line bg-surface-raised p-3">
            <label className="block text-sm font-medium text-stone-300">
              {lang === 'ar'
                ? 'انسخ رابط البحث المفلتر من الحقل أدناه:'
                : 'Copy the filtered search link from the field below:'}
              <input
                type="text"
                readOnly
                value={manualLink}
                dir="ltr"
                onFocus={(e) => e.currentTarget.select()}
                className="mt-1.5 w-full rounded-lg border border-line bg-surface p-2 text-sm text-stone-200 focus-visible:outline-brand"
              />
            </label>
          </div>
        )}

        {/* Categories Bar: صف أفقي قابل للتمرير على الجوال، ويلتف على الشاشات الأكبر */}
        <div
          role="group"
          aria-label={lang === 'ar' ? 'فئات العروض' : 'Deal categories'}
          className="-mx-4 flex gap-2 overflow-x-auto px-4 py-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
        >
          <button
            type="button"
            onClick={() =>
              onFilterChange({ category: null, uncategorized: false }, 'push')
            }
            aria-pressed={
              filterState.category === null && !filterState.uncategorized
            }
            className={`${categoryButtonBase} ${
              filterState.category === null && !filterState.uncategorized
                ? categoryActive
                : categoryIdle
            }`}
          >
            {filterState.category === null && !filterState.uncategorized && (
              <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
            )}
            {lang === 'ar' ? 'كل الفئات' : 'All categories'}{' '}
            <span className="text-sm font-normal">
              ({deals.length.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')})
            </span>
          </button>

          <button
            type="button"
            onClick={() => onFilterChange({ savedOnly: !savedOnly }, 'push')}
            aria-describedby="saved-deals-scope"
            aria-pressed={savedOnly}
            className={`${categoryButtonBase} inline-flex items-center gap-1.5 ${
              savedOnly ? `${categoryActive}  ` : categoryIdle
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${
                savedOnly ? 'fill-stone-100 text-stone-100' : 'text-stone-400'
              }`}
            />
            <span>{lang === 'ar' ? 'المحفوظة' : 'Saved'}</span>
            <span className="text-sm font-normal">
              (
              {validSavedCount.toLocaleString(
                lang === 'ar' ? 'ar-EG' : 'en-US',
              )}
              )
            </span>
          </button>

          {visibleCategories.map((opt) => (
            <button
              key={`category:${opt.key}`}
              type="button"
              onClick={() =>
                onFilterChange(
                  { category: opt.key || null, uncategorized: opt.key === '' },
                  'push',
                )
              }
              aria-pressed={
                opt.key === ''
                  ? filterState.uncategorized
                  : filterState.category === opt.key
              }
              className={`${categoryButtonBase} ${
                (
                  opt.key === ''
                    ? filterState.uncategorized
                    : filterState.category === opt.key
                )
                  ? categoryActive
                  : categoryIdle
              }`}
            >
              {(opt.key === ''
                ? filterState.uncategorized
                : filterState.category === opt.key) && (
                <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
              )}
              <bdi>{opt.label}</bdi>{' '}
              <span className="text-sm font-normal">
                ({opt.count.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')})
              </span>
            </button>
          ))}

          {categories.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllCategories((v) => !v)}
              aria-expanded={showAllCategories}
              className={`${categoryButtonBase} ${categoryIdle}`}
            >
              {showAllCategories
                ? lang === 'ar'
                  ? 'عرض أقل'
                  : 'Show less'
                : lang === 'ar'
                  ? `المزيد (${(categories.length - visibleCategories.length).toLocaleString('ar-EG')})`
                  : `More (${categories.length - visibleCategories.length})`}
            </button>
          )}
        </div>

        {/* Sort controls; quick paths live in the discovery hero above. */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-3">
          <div className="flex items-center gap-2 ms-auto">
            <label htmlFor="deal-sort" className="text-sm text-stone-400">
              {lang === 'ar' ? 'الترتيب:' : 'Sort:'}
            </label>
            <select
              id="deal-sort"
              value={filterState.sort}
              onChange={(e) =>
                onFilterChange({ sort: e.target.value as SortOption }, 'push')
              }
              className="rounded-lg border border-line bg-surface-raised min-h-11 px-2.5 py-1.5 text-sm font-medium text-stone-200 outline-none transition focus-visible:outline-brand"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="mt-2.5 text-sm text-stone-400" id="saved-deals-scope">
          {lang === 'ar'
            ? 'المحفوظات تخص هذا المتصفح. يشارك الرابط تفعيل الفلتر فقط، لا قائمة المحفوظات؛ قد تختلف النتائج على جهاز آخر.'
            : 'Saved deals belong to this browser. The link shares the filter, not the saved list; results may differ on another device.'}
        </p>

        {atLimit && (
          <p role="status" className="mt-2 text-sm text-amber-200">
            {lang === 'ar'
              ? 'بلغت حد 500 عرض محفوظ؛ أزل عرضاً لحفظ آخر.'
              : '500-save limit reached. Remove a saved deal before adding another.'}
          </p>
        )}
        {degraded && (
          <p role="status" className="mt-2 text-sm text-amber-200">
            {lang === 'ar'
              ? 'التخزين المحلي غير متاح؛ الحفظ مؤقت في هذا التبويب ما لم تنجح محاولة كتابة لاحقة؛ قد يُفقد عند إعادة التحميل أو الإغلاق.'
              : 'Local storage is unavailable. Saves are temporary in this tab until a later write succeeds.'}
          </p>
        )}
      </div>

      {/* 3. Newest additions (hidden when any filter or explicit sort is active) */}
      {newestDeals.length > 0 && (
        <section className="mt-section">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
              <h2 className="text-sm font-bold text-stone-100">
                {lang === 'ar' ? 'أحدث العروض المضافة' : 'Newest additions'}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden text-sm text-stone-400 sm:inline">
                {lang === 'ar'
                  ? 'الأحدث أولًا حسب تاريخ الإضافة'
                  : 'Newest first by date added'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => scrollFeatured(-1)}
                  disabled={featuredAtStart}
                  aria-label={
                    lang === 'ar' ? 'العروض الأحدث السابقة' : 'Previous newest deals'
                  }
                  className="flex h-11 w-11 items-center justify-center rounded-control border border-line bg-surface-raised text-stone-300 transition-colors hover:border-line-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  {dir === 'rtl' ? (
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => scrollFeatured(1)}
                  disabled={featuredAtEnd}
                  aria-label={
                    lang === 'ar' ? 'العروض الأحدث التالية' : 'Next newest deals'
                  }
                  className="flex h-11 w-11 items-center justify-center rounded-control border border-line bg-surface-raised text-stone-300 transition-colors hover:border-line-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  {dir === 'rtl' ? (
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>
          <div
            ref={featuredRef}
            onScroll={updateFeaturedEdges}
            tabIndex={0}
            role="region"
            aria-label={lang === 'ar' ? 'شريط أحدث العروض' : 'Newest deals carousel'}
            className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {newestDeals.map((deal) => (
              <div
                key={`new-${deal.slug}`}
                className="shrink-0 basis-[85%] snap-start sm:basis-[calc(50%-0.625rem)] lg:basis-[calc((100%-2.5rem)/3)]"
              >
                <DealCard
                  deal={deal}
                  referenceNow={referenceNow}
                  country={filterState.country}
                  onOpen={onOpenDeal}
                  searchQuery={filterState.q}
                  isComparisonSelected={comparisonSelection.includes(deal.slug)}
                  comparisonDisabled={
                    comparisonSelection.length >= 2 &&
                    !comparisonSelection.includes(deal.slug)
                  }
                  onToggleComparison={onToggleComparison}
                  isSaved={savedSet.has(deal.slug)}
                  onToggleSave={toggle}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {comparisonSelection.length > 0 && (
        <section
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-raised shadow-card p-4"
          role="status"
        >
          <p className="text-sm text-stone-200">
            {lang === 'ar'
              ? `تم اختيار ${comparisonSelection.length.toLocaleString('ar-EG')} من عرضين للمقارنة.`
              : `${comparisonSelection.length} of 2 offers selected for comparison.`}
          </p>
          <div className="flex flex-wrap gap-2">
            {comparisonSelection.length === 2 && (
              <button
                type="button"
                onClick={onOpenComparison}
                className="min-h-11 rounded-lg border border-line bg-surface-card-inner px-3 py-2 text-sm font-semibold text-stone-100 transition-colors hover:border-line-hover hover:bg-surface-overlay focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
              >
                {lang === 'ar' ? 'عرض المقارنة' : 'View comparison'}
              </button>
            )}
            <button
              type="button"
              onClick={onClearComparison}
              className="min-h-11 rounded-lg border border-line bg-surface-card-inner px-3 py-2 text-sm text-stone-300 transition-colors hover:border-line-hover hover:text-stone-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
            >
              {lang === 'ar' ? 'مسح الاختيار' : 'Clear selection'}
            </button>
          </div>
        </section>
      )}

      {/* 4. Main Results Section */}
      <section id="deals-list" className="mt-6 scroll-mt-20">
        {filterState.sort === 'deadline' && (
          <p className="mb-3 text-sm text-stone-300">
            {lang === 'ar'
              ? 'مرجع المقارنة UTC. المواعيد الدقيقة القادمة أولاً، ثم الأيام التقويمية، ثم المواعيد السابقة، ثم المجهول.'
              : 'UTC reference. Upcoming exact times first, then calendar dates, past records, and unknowns.'}
          </p>
        )}
        <div className="flex items-center justify-between">
          <p
            className="text-sm text-stone-400"
            role="status"
            aria-live="polite"
          >
            {lang === 'ar'
              ? `${sorted.length.toLocaleString('ar-EG')} عرض من أصل ${deals.length.toLocaleString('ar-EG')}`
              : `${sorted.length} of ${deals.length} offers`}
          </p>
          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={handleResetAll}
              className="min-h-11 text-sm text-stone-400 transition-colors hover:text-stone-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
            >
              {lang === 'ar' ? 'إعادة ضبط الكل' : 'Reset all'}
            </button>
          )}
        </div>

        {sorted.length === 0 ? (
          <div className="mt-8 flex flex-col items-center gap-3 rounded-xl border border-line bg-surface-raised shadow-card py-14 px-4 text-center">
            <Inbox className="h-10 w-10 text-stone-600" />
            {savedOnly && validSavedCount === 0 ? (
              <>
                <p className="max-w-md text-sm text-stone-300">
                  {lang === 'ar'
                    ? 'لم تقم بحفظ أي عروض بعد. اضغط على أيقونة الإشارة المرجعية في بطاقة أي عرض لحفظه هنا والرجوع إليه بسرعة.'
                    : 'No saved deals yet. Click the bookmark icon on any deal card to save it here for quick access.'}
                </p>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="mt-3 rounded-control border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"
                >
                  {lang === 'ar' ? 'استكشاف كل العروض' : 'Explore all deals'}
                </button>
              </>
            ) : (
              <>
                <p className="text-base font-medium text-stone-200">
                  {deals.length === 0
                    ? lang === 'ar'
                      ? 'لا توجد عروض لعرضها حالياً'
                      : 'No offers to display yet.'
                    : lang === 'ar'
                      ? 'لا توجد عروض تطابق الفلاتر المحددة حالياً'
                      : 'No deals match your current filters.'}
                </p>
                <p className="mt-1 text-sm text-stone-400">
                  {deals.length === 0
                    ? lang === 'ar'
                      ? 'سيظهر هنا ما يُضاف إلى الدليل من عروض ومصادر.'
                      : 'Offers and their sources will appear here when added to the directory.'
                    : lang === 'ar'
                      ? 'جرّب تخفيف أحد الشروط التالية لإظهار العروض المتاحة.'
                      : 'Try removing or adjusting filters to see available deals.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  {mostRestrictiveFilter && (
                    <button
                      type="button"
                      onClick={mostRestrictiveFilter.clear}
                      className="rounded-control border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs sm:text-sm font-semibold tabular-nums text-emerald-300 transition-colors hover:bg-emerald-500/25"
                    >
                      {lang === 'ar'
                        ? `إزالة فلتر «${mostRestrictiveFilter.label}» (سيُظهر ${mostRestrictiveFilter.count} عروض)`
                        : `Remove "${mostRestrictiveFilter.label}" (shows ${mostRestrictiveFilter.count} deals)`}
                    </button>
                  )}
                  {hasAnyActiveFilter && (
                    <button
                      type="button"
                      onClick={handleResetAll}
                      className="rounded-control border border-line bg-surface-overlay px-4 py-2 text-xs sm:text-sm font-medium text-stone-300 transition-colors hover:border-line-hover hover:text-ink"
                    >
                      {lang === 'ar'
                        ? 'إزالة جميع الفلاتر'
                        : 'Clear all filters'}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ) : listed.length > 0 ? (
          <>
            {newSlugs.size > 0 && (
              <h2 className="mt-8 text-sm font-bold text-stone-200">
                {lang === 'ar' ? 'كل العروض' : 'All deals'}
              </h2>
            )}
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {listed.map((deal, i) => {
                const isDeadlineSort = filterState.sort === 'deadline';
                const tier = isDeadlineSort
                  ? classifyDeadline(deal.registration.deadline, referenceNow).tier
                  : 4;
                const previous = isDeadlineSort && i > 0 ? listed[i - 1] : undefined;
                const firstInGroup =
                  isDeadlineSort &&
                  (!previous ||
                    classifyDeadline(previous.registration.deadline, referenceNow)
                      .tier !== tier);
                return (
                  <div key={deal.id} className="contents">
                    {firstInGroup && (
                      <h2 className="col-span-full mt-4 text-base font-semibold text-stone-200">
                        {DEADLINE_GROUP_HEADINGS[lang][tier - 1]}
                      </h2>
                    )}
                    {isDeadlineSort ? (
                      <div className="flex min-w-0 flex-col gap-2">
                        <p className="text-sm text-stone-300">
                          {deadlineTierLabel(
                            deal.registration.deadline,
                            lang,
                            referenceNow,
                          )}
                        </p>
                        <DealCard
                          deal={deal}
                          referenceNow={referenceNow}
                          country={filterState.country}
                          onOpen={onOpenDeal}
                          searchQuery={filterState.q}
                          isComparisonSelected={comparisonSelection.includes(
                            deal.slug,
                          )}
                          comparisonDisabled={
                            comparisonSelection.length >= 2 &&
                            !comparisonSelection.includes(deal.slug)
                          }
                          onToggleComparison={onToggleComparison}
                          index={i}
                          isSaved={savedSet.has(deal.slug)}
                          onToggleSave={toggle}
                        />
                      </div>
                    ) : (
                      <DealCard
                        deal={deal}
                        referenceNow={referenceNow}
                        country={filterState.country}
                        onOpen={onOpenDeal}
                        searchQuery={filterState.q}
                        isComparisonSelected={comparisonSelection.includes(
                          deal.slug,
                        )}
                        comparisonDisabled={
                          comparisonSelection.length >= 2 &&
                          !comparisonSelection.includes(deal.slug)
                        }
                        onToggleComparison={onToggleComparison}
                        index={i}
                        isSaved={savedSet.has(deal.slug)}
                        onToggleSave={toggle}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
      </section>

      {/* 5. Distinction & Methodology Section */}
      {config && overview.distinction_title && (
        <section className="mt-14 rounded-2xl border border-line bg-surface-raised shadow-card p-6 sm:p-8">
          <h2 className="font-heading text-xl font-bold text-ink">
            {pick({
              ar: overview.distinction_title ?? '',
              en: config.overview.en.distinction_title ?? '',
            })}
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-stone-300">
            {overview.distinction ?? ''}
          </p>
          <div className="mt-4 grid gap-3 text-sm text-stone-400 sm:grid-cols-2">
            <p>
              {lang === 'ar' ? 'آخر مراجعة للمصادر' : 'Last reviewed'}:{' '}
              <bdi>{reviewDateLabel(config.last_reviewed, lang)}</bdi>
            </p>
            <p>
              {lang === 'ar' ? 'التصنيفات' : 'Labels'}:{' '}
              <span className="text-stone-300">
                {tristateLabel('unknown', lang)} ={' '}
                {lang === 'ar'
                  ? 'غير مثبت بالأدلة'
                  : 'not established by evidence'}
              </span>
            </p>
          </div>
        </section>
      )}

      <ScrollToTop />
    </main>
  );
}
