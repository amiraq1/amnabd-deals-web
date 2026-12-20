import { memo } from 'react';
import IsolatedText from '@/components/IsolatedText';
import type { MouseEvent } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Search } from 'lucide-react';
import type { Deal } from '@/types';
import { useLanguage } from '@/context/language';
import { resolveDealOfficialUrl } from '@/lib/safeUrl';
import { getDealDisplayName } from '@/lib/dealMetadata';
import { primaryBenefit, searchMatchReason } from '@/lib/offerPresentation';
import { extraBenefitsLabel } from '@/lib/cardFacts';
import { requirementState } from '@/lib/eligibility';
import { countryAvailability } from '@/lib/countryAvailability';
import { routeUrl } from '@/lib/routes';
import { languageSearchForLocation } from '@/lib/languageStorage';
import DealIcon from '@/components/DealIcon';
import FavoriteButton from '@/components/FavoriteButton';
import CategoryBadge from '@/components/CategoryBadge';
import { getTimingState } from '@/lib/dealTiming';
import { offerTimingLabel } from '@/lib/evidence';

export interface DealCardProps {
  deal: Deal;
  referenceNow: Date;
  // Kept for caller compatibility. Card facts always use the fixed Iraq check,
  // never this free-text filter value.
  country?: string;
  onOpen?: (slug: string) => void;
  searchQuery?: string;
  // الخصائص التالية أبقيتها للتوافق مع الاستدعاءات الحالية، وهي غير مستخدمة داخل البطاقة.
  index?: number;
  isSaved?: boolean;
  onToggleSave?: (slug: string) => void;
  isFavorited?: boolean;
  onToggleFavorite?: (slug: string) => void;
  isComparisonSelected?: boolean;
  comparisonDisabled?: boolean;
  onToggleComparison?: (slug: string) => void;
}

function trimmedText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

const RTL_STRONG = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u;

// Resolve the base direction from the first strong letter so line clamping
// puts the ellipsis at the visual end of the text, not at the card's edge.
function textDirection(value: string): 'ltr' | 'rtl' {
  const strong = value.match(/\p{L}/u)?.[0];
  return strong && RTL_STRONG.test(strong) ? 'rtl' : 'ltr';
}

function DealCard({
  deal,
  referenceNow,
  onOpen,
  searchQuery,
  isComparisonSelected = false,
  comparisonDisabled = false,
  onToggleComparison,
}: DealCardProps) {
  const { lang, dir } = useLanguage();
  const isAr = lang === 'ar';
  const displayName = getDealDisplayName(deal);
  const matchReason = searchQuery
    ? searchMatchReason(deal, searchQuery, lang)
    : null;
  const value = primaryBenefit(deal, lang);
  const unknown = isAr ? 'غير معلوم' : 'Unknown';

  const keyword = trimmedText(deal.key_condition);
  // Pick the first recorded editorial text that is not blank and not the same
  // as the key condition. Unknown is shown only in the key condition box.
  const editorialSummary = [
    trimmedText(deal.headline_value),
    trimmedText(isAr ? deal.description_ar : deal.description_en),
  ].find(
    (candidate) =>
      candidate !== '' && candidate !== unknown && candidate !== keyword,
  );
  const summaryText = editorialSummary ?? '';

  const cardRequirement = requirementState(deal.eligibility?.card_required);
  const cardRequirementLabel =
    cardRequirement === 'not_required'
      ? isAr
        ? 'لا تتطلب بطاقة ائتمان'
        : 'No credit card required'
      : cardRequirement === 'required'
        ? isAr
          ? 'تتطلب بطاقة ائتمان'
          : 'Credit card required'
        : isAr
          ? 'اشتراط البطاقة غير معلوم'
          : 'Card requirement unknown';
  const cardRequirementTone =
    cardRequirement === 'not_required'
      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
      : cardRequirement === 'required'
        ? 'border-amber-300 bg-amber-50 text-amber-700'
        : 'border-line-subtle bg-surface-card-inner text-ink-secondary';
  const cardRequirementDot =
    cardRequirement === 'not_required'
      ? 'bg-emerald-500'
      : cardRequirement === 'required'
        ? 'bg-amber-500'
        : 'bg-line-control';

  const iraqAvailability = countryAvailability(deal, 'Iraq');
  const iraqAvailabilityLabel =
    iraqAvailability === 'supported'
      ? isAr
        ? 'التوفر في العراق مثبت بالمصدر'
        : 'Iraq availability confirmed'
      : iraqAvailability === 'excluded'
        ? isAr
          ? 'العراق مستثنى حسب المصدر'
          : 'Iraq excluded by source'
        : isAr
          ? 'التوفر في العراق غير مؤكد'
          : 'Iraq availability unconfirmed';
  const iraqAvailabilityTone =
    iraqAvailability === 'supported'
      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
      : iraqAvailability === 'excluded'
        ? 'border-rose-300 bg-rose-50 text-rose-700'
        : 'border-line-subtle bg-surface-card-inner text-ink-secondary';
  const iraqAvailabilityDot =
    iraqAvailability === 'supported'
      ? 'bg-emerald-500'
      : iraqAvailability === 'excluded'
        ? 'bg-rose-500'
        : 'bg-line-control';

  const additional = extraBenefitsLabel(deal.benefits.length, lang);
  const officialUrl = resolveDealOfficialUrl(deal);
  const href = routeUrl(
    { name: 'deal', slug: deal.slug },
    languageSearchForLocation('', lang, typeof window !== 'undefined' ? window.location.search : ''),
  );
  const offerTiming = getTimingState(deal, referenceNow).offer;
  const handleOpen = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      !onOpen ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    onOpen(deal.slug);
  };
  const Arrow = dir === 'rtl' ? ArrowLeft : ArrowRight;

  return (
    <article
      className={`deal-spotlight group relative flex h-full min-w-0 flex-col rounded-card border border-line-card bg-surface-card p-5 shadow-card transition-[border-color,box-shadow,transform] duration-200 hover:border-line-card-hover hover:shadow-card-hover motion-safe:hover:-translate-y-0.5 focus-within:border-brand [overflow-wrap:anywhere]`}
    >
      {/* 1. Header: Monogram, Title, Category Badge, and Quick Favorite */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <DealIcon deal={deal} size="sm" />
          <div className="min-w-0 flex-1">
            <h3
              dir={textDirection(displayName)}
              className="line-clamp-2 text-base font-bold leading-snug text-ink"
            >
              <bdi>{displayName}</bdi>
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <CategoryBadge value={deal.category.value} lang={lang} />
              {matchReason && (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-xs font-medium text-emerald-300">
                  <Search className="h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
                  <bdi className="truncate">{matchReason}</bdi>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="relative z-10 shrink-0">
          <FavoriteButton
            slug={deal.slug}
            dealName={displayName}
            className="border border-line-card bg-surface-card-inner hover:border-line-card-hover"
          />
        </div>
      </div>

      {offerTiming.state === 'expired' && (
        <p className="mt-3 rounded border border-amber-500/30 border-s-2 border-s-amber-400 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium tabular-nums text-amber-200">
          {offerTimingLabel(offerTiming, deal.review.offer_status, lang)}
        </p>
      )}

      {/* 2. Core Benefit, Decision Facts & Key Condition */}
      <div className="mb-4 mt-4 flex-1">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
          {isAr ? 'القيمة الأساسية' : 'Core Benefit'}
        </p>
        <p
          className={`mt-1 line-clamp-2 text-lg sm:text-xl font-bold leading-snug tabular-nums ${
            value === unknown ? 'text-ink-secondary' : 'text-ink'
          }`}
        >
          <bdi>
            <IsolatedText text={value} />
          </bdi>
        </p>
        {summaryText && (
          <p
            dir={textDirection(summaryText)}
            className="mt-1.5 line-clamp-2 text-xs sm:text-sm leading-relaxed text-ink-secondary"
          >
            <bdi>
              <IsolatedText text={summaryText} />
            </bdi>
          </p>
        )}
        {additional && (
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            <bdi>{additional}</bdi>
          </p>
        )}

        <dl className="mt-3 grid grid-cols-1 gap-1.5 text-xs">
          <div
            className={`flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-lg border px-2.5 py-1.5 ${cardRequirementTone}`}
          >
            <dt className="inline-flex items-center gap-1.5 font-semibold">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${cardRequirementDot}`}
              />
              {isAr ? 'البطاقة' : 'Card'}
            </dt>
            <dd className="min-w-0 leading-relaxed">{cardRequirementLabel}</dd>
          </div>
          <div
            className={`flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-lg border px-2.5 py-1.5 ${iraqAvailabilityTone}`}
          >
            <dt className="inline-flex items-center gap-1.5 font-semibold">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${iraqAvailabilityDot}`}
              />
              {isAr ? 'التوفر في العراق' : 'Iraq availability'}
            </dt>
            <dd className="min-w-0 leading-relaxed">{iraqAvailabilityLabel}</dd>
          </div>
        </dl>

        <div className="mt-2 min-w-0 rounded-lg border border-line-subtle bg-surface-card-inner px-2.5 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
            {isAr ? 'أهم قيد أو شرط' : 'Key condition'}
          </p>
          <p
            className={`mt-0.5 text-xs leading-relaxed ${
              keyword ? 'text-ink-secondary' : 'text-ink-muted'
            }`}
          >
            <bdi>
              <IsolatedText text={keyword || unknown} />
            </bdi>
          </p>
        </div>
      </div>

      {/* 3. Actions */}
      <div className="mt-auto border-t border-line-subtle pt-3">
        <div className="flex items-center gap-2">
          <a
            href={href}
            onClick={handleOpen}
            className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-control border border-line-card bg-surface-card-inner px-3 py-2 text-sm font-semibold text-stone-100 transition-[colors,transform] duration-150 active:scale-[0.98] after:absolute after:inset-0 after:rounded-card hover:border-emerald-500/50 hover:bg-surface-overlay hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <span>{isAr ? 'تفاصيل العرض' : 'View details'}</span>
            <span className="sr-only">: {displayName}</span>
            <Arrow aria-hidden="true" className="h-4 w-4 shrink-0 text-stone-400 group-hover:text-stone-200" />
          </a>

          {officialUrl && (
            <a
              href={officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="relative z-10 inline-flex min-h-11 items-center gap-1.5 rounded-control border border-line-card bg-surface-card-inner px-3 text-xs font-medium text-stone-300 transition-colors hover:border-line-card-hover hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <span>{isAr ? 'المصدر' : 'Source'}</span>
              <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 text-stone-400" />
              <span className="sr-only">
                {isAr
                  ? ` لعرض ${displayName} (يفتح في نافذة جديدة)`
                  : ` for ${displayName} (opens in a new tab)`}
              </span>
            </a>
          )}
        </div>

        {onToggleComparison && (
          <div className="mt-2 flex items-center justify-end">
            <button
              type="button"
              aria-pressed={isComparisonSelected}
              disabled={comparisonDisabled}
              aria-label={`${isComparisonSelected ? (isAr ? 'إزالة من المقارنة' : 'Remove from comparison') : isAr ? 'أضف للمقارنة' : 'Add to comparison'}: ${displayName}`}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onToggleComparison(deal.slug);
              }}
              className="relative z-10 min-h-11 rounded-control px-2 text-xs text-stone-400 hover:text-stone-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isComparisonSelected
                ? isAr
                  ? 'إزالة من المقارنة'
                  : 'Remove from comparison'
                : isAr
                  ? 'أضف للمقارنة'
                  : 'Add to comparison'}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export default memo(DealCard);
