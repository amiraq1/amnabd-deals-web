import IsolatedText from '@/components/IsolatedText';
import { useEffect, useRef, useState } from 'react';
import CopyDealLink from '@/components/CopyDealLink';
import EvidenceBadge from '@/components/EvidenceBadge';
import { offerTimingLabel } from '@/lib/evidence';
import { getTimingState } from '@/lib/dealTiming';
import {
  BookOpen,
  ExternalLink,
  FileText,
  ShieldCheck,
  CircleAlert,
} from 'lucide-react';
import type { Deal, UsageGuide } from '@/types';
import { useLanguage } from '@/context/language';
import {
  benefitAmount,
  durationLabel,
  frequencyLabel,
  benefitTypeLabel,
  reviewDateLabel,
} from '@/lib/format';
import { requirementLabel } from '@/lib/tristate';
import {
  classifyUrlSafety,
  getDealSourceState,
  getDealSourceStatusLabel,
  resolveDealOfficialUrl,
  safeDealUrl,
  safeUrl,
} from '@/lib/safeUrl';
import InfoBanner from '@/components/InfoBanner';
import { getDealDisplayName } from '@/lib/dealMetadata';
import { primaryBenefit } from '@/lib/offerPresentation';
import { recordedPrice, registrationDeadline } from '@/lib/cardFacts';
import { eligibilitySummary } from '@/lib/offerPresentation';
import CategoryBadge from '@/components/CategoryBadge';
import DealIcon from '@/components/DealIcon';
import ScrollToTop from '@/components/ScrollToTop';
import FavoriteButton from '@/components/FavoriteButton';
import ReportDealBox from '@/components/ReportDealBox';
import { filterActivationGuide } from '@/lib/activationGuideSafety';
import { unknownFieldLabel } from '@/lib/unknownFieldLabels';
import { ActivationGuide } from '@/components/ActivationGuide';

interface DealDetailPageProps {
  deal: Deal;
  guide: UsageGuide | null;
  sectionLabels: Record<string, string>;
  onBack: () => void;
  onToggleComparison: (slug: string) => void;
  comparisonSelected: boolean;
  comparisonDisabled: boolean;
}

export default function DealDetailPage({
  deal,
  guide,
  sectionLabels,
  onBack,
  onToggleComparison,
  comparisonSelected,
  comparisonDisabled,
}: DealDetailPageProps) {
  const { lang, dir } = useLanguage();

  // Same clock as HomePage: refresh every minute and when the page becomes visible.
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

  const displayName = getDealDisplayName(deal);
  const description = lang === 'ar' ? deal.description_ar : deal.description_en;
  const offerUrl = resolveDealOfficialUrl(deal);
  const sourceState = getDealSourceState(deal);
  const firstBenefit = deal.benefits[0];

  // Keep the safe-area clearance responsive without writing an inline style.
  const mobileBar = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = mobileBar.current;
    if (!bar) return;
    const root = document.documentElement;
    const attribute = 'data-amnabd-mobile-actions-height';
    const previous = root.getAttribute(attribute);
    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(root).fontSize) || 16;
      const heightInRem = Math.ceil(bar.getBoundingClientRect().height / rem);
      const clearance = [7, 9, 12, 16, 20].find((step) => step >= heightInRem) ?? 20;
      root.setAttribute(attribute, String(clearance));
    };
    measure();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);
    observer?.observe(bar, { box: 'border-box' });
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      if (previous !== null) root.setAttribute(attribute, previous);
      else root.removeAttribute(attribute);
    };
  }, []);

  // The document metadata for this route is applied once in App.tsx (A12), so
  // leaving the page restores the destination's canonical and JSON-LD.

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.location.hash === '#how-to-activate'
    ) {
      const timer = setTimeout(() => {
        const el = document.getElementById('how-to-activate');
        if (el) {
          const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [deal.slug]);

  const e = deal.eligibility;
  const unknownCount = deal.review.unknown_fields.length;
  const unknownFieldNames = deal.review.unknown_fields.map((field) =>
    unknownFieldLabel(field, lang),
  );
  const activationGuide = filterActivationGuide(
    guide?.activation,
    deal.review.unknown_fields,
  );

  return (
    <>
      <main className="deal-detail-content mx-auto max-w-4xl px-4 pb-8 pt-8 sm:px-6 [overflow-wrap:anywhere]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink active:scale-[0.98]"
        >
          {dir === 'rtl' ? <ArrowRTL /> : <ArrowLTR />}
          {lang === 'ar' ? 'كل العروض' : 'All deals'}
        </button>

        <header className="animate-fade-up mt-6 rounded-card border border-line bg-surface-raised shadow-card p-5 sm:p-7">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row">
            <div className="flex w-full min-w-0 flex-1 items-start gap-3.5">
              <DealIcon deal={deal} size="lg" className="shrink-0" />
              <div className="min-w-0 flex-1">
                <h1 className="font-heading text-2xl font-bold leading-relaxed text-ink [overflow-wrap:anywhere]">
                  <bdi>{displayName}</bdi>
                </h1>
                {lang === 'ar' &&
                  deal.name_ar &&
                  deal.name_ar !== displayName && (
                    <p className="mt-0.5 text-sm font-medium text-ink-muted [overflow-wrap:anywhere]">
                      {deal.name_ar}
                    </p>
                  )}
                <div className="mt-2">
                  <CategoryBadge value={deal.category.value} lang={lang} />
                </div>
              </div>
            </div>
            <EvidenceBadge
              status={deal.review.verification_status}
              review={deal.review}
              reviewedOn={deal.review.reviewed_on}
              lang={lang}
            />
          </div>

          <p className="mt-4 text-base leading-relaxed text-stone-300">
            {description}
          </p>

          {(() => {
            const offerTiming = getTimingState(deal, referenceNow).offer;
            return offerTiming.state === 'expired' ? (
              <p role="status" className="mt-4 rounded-card border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-200 tabular-nums">
                {offerTimingLabel(offerTiming, deal.review.offer_status, lang)}
              </p>
            ) : null;
          })()}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {offerUrl && (
              <a
                href={offerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-control bg-brand px-4 py-2.5 text-sm font-semibold text-stone-950 transition hover:bg-emerald-400 active:scale-[0.98]"
              >
                <bdi>
                  {getDealSourceStatusLabel('trusted', lang)}
                </bdi>
                <ExternalLink className="h-4 w-4 shrink-0 rtl:-scale-x-100" aria-hidden="true" />
              </a>
            )}
            {!offerUrl && (
              <span
                role="status"
                aria-disabled="true"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-line px-4 py-2 text-sm text-ink-muted"
              >
                <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
                {getDealSourceStatusLabel(sourceState, lang)}
              </span>
            )}

            <FavoriteButton
              slug={deal.slug}
              dealName={displayName}
              showText={true}
            />

            <button
              type="button"
              aria-pressed={comparisonSelected}
              disabled={comparisonDisabled}
              onClick={() => onToggleComparison(deal.slug)}
              className="inline-flex min-h-11 items-center gap-2 rounded-control border border-line bg-surface-overlay px-4 py-2 text-sm font-medium text-ink-muted transition hover:border-line-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]"
            >
              {comparisonSelected
                ? lang === 'ar'
                  ? 'إزالة من المقارنة'
                  : 'Remove from comparison'
                : lang === 'ar'
                  ? 'أضف للمقارنة'
                  : 'Add to comparison'}
            </button>

            <CopyDealLink key={deal.slug} slug={deal.slug} />

            {activationGuide && (
              <a
                href="#how-to-activate"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-line bg-surface-overlay px-4 py-2 text-sm font-medium text-ink-muted transition hover:border-line-subtle hover:text-ink active:scale-[0.98]"
              >
                <BookOpen className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
                <bdi>
                  {lang === 'ar' ? 'طريقة التفعيل' : 'Activation guide'}
                </bdi>
              </a>
            )}
          </div>
          <p className="mt-3 text-xs text-ink-muted">
            {lang === 'ar'
              ? 'الحفظ محلي في هذا المتصفح فقط.'
              : 'Saves stay in this browser only.'}
          </p>

          {/* أهم ثلاث حقول مسجّلة، بنفس المصادر المعروضة أدناه. */}
          <dl className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
            <div className="min-w-0 rounded-control border border-line bg-surface-overlay p-3">
              <dt className="text-xs uppercase tracking-wider text-ink-muted">
                {lang === 'ar' ? 'المنفعة' : 'Benefit'}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink [overflow-wrap:anywhere]">
                <bdi>{primaryBenefit(deal, lang)}</bdi>
              </dd>
            </div>
            <div className="min-w-0 rounded-control border border-line bg-surface-overlay p-3">
              <dt className="text-xs uppercase tracking-wider text-ink-muted">
                {lang === 'ar' ? 'لمن' : 'Who'}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink [overflow-wrap:anywhere]">
                <bdi>{eligibilitySummary(deal, lang)}</bdi>
              </dd>
            </div>
            <div className="min-w-0 rounded-control border border-line bg-surface-overlay p-3">
              <dt className="text-xs uppercase tracking-wider text-ink-muted">
                {lang === 'ar' ? 'الموعد المسجّل' : 'Recorded deadline'}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink [overflow-wrap:anywhere] tabular-nums">
                <bdi>
                  <IsolatedText
                    text={registrationDeadline(deal.registration.deadline, lang)}
                  />
                </bdi>
              </dd>
            </div>
          </dl>
        </header>

        {/* تنقّل داخلي سريع داخل الصفحة، يبقى ظاهرًا أثناء التمرير. */}
        <nav
          aria-label={lang === 'ar' ? 'أقسام العرض' : 'Deal sections'}
          className="sticky top-16 z-30 mt-4 -mx-4 border-y border-line bg-surface/90 px-2 backdrop-blur-md sm:mx-0 sm:rounded-control sm:border"
        >
          <ul className="flex gap-1 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              { href: '#at-a-glance', label: lang === 'ar' ? 'ملخص سريع' : 'At a glance' },
              { href: '#deal-truth', label: lang === 'ar' ? 'الأهلية والأدلة' : 'Eligibility & evidence' },
              ...(activationGuide
                ? [{ href: '#how-to-activate', label: lang === 'ar' ? 'طريقة التفعيل' : 'Activation' }]
                : []),
            ].map((item) => (
              <li key={item.href} className="shrink-0">
                <a
                  href={item.href}
                  className="inline-flex min-h-11 items-center whitespace-nowrap rounded-control px-3 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <section
          id="at-a-glance"
          aria-labelledby="quick-summary-heading"
          className="mt-section scroll-mt-32 rounded-card border border-line bg-surface-raised shadow-card p-5 sm:p-7"
        >
          <h2
            id="quick-summary-heading"
            className="text-xl font-bold text-ink"
          >
            {lang === 'ar' ? 'ملخص سريع' : 'At a glance'}
          </h2>
          <div className="mt-5 grid min-w-0 gap-5 sm:grid-cols-2">
            <dl>
              <FactRow
                label={lang === 'ar' ? 'المنفعة الأولى' : 'First benefit'}
                value={primaryBenefit(deal, lang)}
              />
            </dl>
            <div className="min-w-0 border-b border-line-subtle pb-3">
              <p className="font-medium text-ink [overflow-wrap:anywhere] tabular-nums">
                <bdi>
                  <IsolatedText text={recordedPrice(deal.pricing, lang)} />
                </bdi>
              </p>
            </div>
            <dl>
              <FactRow
                label={lang === 'ar' ? 'لمن' : 'Who'}
                value={eligibilitySummary(deal, lang)}
              />
            </dl>
            <dl>
              <FactRow
                label={lang === 'ar' ? 'بطاقة ائتمان' : 'Credit card'}
                value={requirementLabel(e.card_required, lang)}
              />
            </dl>
            <div className="min-w-0 border-b border-line-subtle pb-3">
              <p className="font-medium text-ink [overflow-wrap:anywhere] tabular-nums">
                <bdi>
                  <IsolatedText
                    text={registrationDeadline(deal.registration.deadline, lang)}
                  />
                </bdi>
              </p>
            </div>
            <dl>
              <FactRow
                label={lang === 'ar' ? 'آخر مراجعة' : 'Last reviewed'}
                value={reviewDateLabel(deal.review.reviewed_on, lang)}
              />
            </dl>
          </div>
          {deal.headline_value && (
            <p className="mt-4 text-sm text-stone-300">
              <IsolatedText text={deal.headline_value} />
            </p>
          )}
          {deal.key_condition && (
            <p className="mt-3 text-sm text-stone-300">
              {lang === 'ar' ? 'الشرط المسجّل: ' : 'Recorded condition: '}
              <IsolatedText text={deal.key_condition} />
            </p>
          )}
        </section>

        <section
          id="deal-truth"
          aria-labelledby="deal-truth-heading"
          className="mt-8 scroll-mt-32 rounded-card border border-line bg-surface-raised shadow-card p-5 sm:p-7"
        >
          <div className="mb-5">
            <h2
              id="deal-truth-heading"
              className="font-heading text-xl font-bold text-ink sm:text-2xl"
            >
              {lang === 'ar'
                ? 'ماذا نعرف وماذا لا نعرف؟'
                : 'What We Know and What Remains Unknown'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-stone-300">
              {lang === 'ar'
                ? 'ملخص شروط الأهلية وسجل المراجعة كما تثبتها الأدلة. راجع هذه المعلومات قبل اتباع أي دليل.'
                : 'A summary of eligibility and review facts supported by evidence. Check it before following any guide.'}
            </p>
          </div>
          <section className="mt-5 grid min-w-0 gap-4 sm:grid-cols-2">
            <div className="min-w-0 rounded-card border border-line bg-surface-overlay p-5">
              <h3 className="font-heading text-sm font-semibold text-ink-muted">
                {lang === 'ar' ? 'شروط الأهلية' : 'Eligibility facts'}
              </h3>
              <dl className="mt-4 space-y-2.5 text-sm">
                <FactRow
                  label={lang === 'ar' ? 'حساب جديد' : 'New account'}
                  value={requirementLabel(e.new_account, lang)}
                />
                <FactRow
                  label={lang === 'ar' ? 'بطاقة ائتمان' : 'Credit card'}
                  value={requirementLabel(e.card_required, lang)}
                />
                <FactRow
                  label={lang === 'ar' ? 'هاتف' : 'Phone'}
                  value={requirementLabel(e.phone_required, lang)}
                />
              </dl>
              <p className="mt-4 text-sm leading-relaxed text-ink-muted">
                {e.conditions[lang]}
              </p>
            </div>

            <div className="min-w-0 rounded-card border border-line bg-surface-overlay p-5">
              <h3 className="font-heading text-sm font-semibold text-ink-muted">
                {lang === 'ar' ? 'المنافع' : 'Benefits'}
              </h3>
              <ul className="mt-4 space-y-4">
                {deal.benefits.map((b, i) => (
                  <li key={i} className="text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-control bg-brand/15 px-2 py-0.5 text-xs font-medium text-brand">
                        <bdi>{benefitTypeLabel(b.type, lang)}</bdi>
                      </span>
                      <span className="font-semibold text-ink tabular-nums">
                        <bdi>
                          <IsolatedText text={benefitAmount(b.amount, lang)} />
                        </bdi>
                      </span>
                      <span className="text-sm text-ink-muted tabular-nums">
                        <bdi>{durationLabel(b.duration, lang)}</bdi>
                      </span>
                      {frequencyLabel(b.frequency, lang) && (
                        <span className="rounded-control bg-gold/10 px-2 py-0.5 text-xs text-gold">
                          <bdi>{frequencyLabel(b.frequency, lang)}</bdi>
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 leading-relaxed text-stone-300">
                      {b.description[lang]}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {unknownCount > 0 && (
            <section className="mt-8">
              <InfoBanner
                kind="info"
                textClassName="min-w-0 [overflow-wrap:anywhere]"
                text={
                  lang === 'ar'
                    ? `حقول غير مثبتة بالأدلة (${unknownCount.toLocaleString('ar-EG')}): ${unknownFieldNames.join('، ')}. تعني «غير معلوم» أن المصادر المتاحة لا تؤكد القيمة أو القاعدة.`
                    : `Fields not established by evidence (${unknownCount}): ${unknownFieldNames.join(', ')}. “Unknown” means the available sources do not confirm the value or rule.`
                }
              />
            </section>
          )}

          <p className="mt-6 text-xs text-ink-muted tabular-nums">
            {lang === 'ar'
              ? `حقول مسجلة غير مثبتة: ${unknownCount.toLocaleString('ar-EG')}. عددها لا يثبت اكتمال المعلومات، ودعم المصدر لا يضمن استمرار العرض أو الأهلية.`
              : `Recorded unestablished fields: ${unknownCount}. This count does not prove completeness; source support does not guarantee availability or eligibility.`}
          </p>

          <section className="mt-8 rounded-card border border-line bg-surface-overlay p-5">
            <h3 className="font-heading flex items-center gap-2 text-sm font-semibold text-ink-muted">
              <ShieldCheck className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
              {lang === 'ar' ? 'المصادر والأدلة' : 'Sources and evidence'}
            </h3>
            <div className="mt-4 space-y-5">
              {deal.official_sources.map((src, i) => {
                const safeSourceHref = safeDealUrl(src.url);
                return (
                <div key={i} className="min-w-0">
                  {safeSourceHref ? (
                    <a href={safeSourceHref} target="_blank" rel="noopener noreferrer"
                      className="inline-flex min-h-11 max-w-full items-center gap-1.5 text-sm font-medium text-emerald-400 hover:text-emerald-300">
                      <bdi className="min-w-0 [overflow-wrap:anywhere]">{src.title}</bdi>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 rtl:-scale-x-100" aria-hidden="true" />
                    </a>
                  ) : (
                    <p className="text-sm text-ink-muted">
                      <bdi>{src.title}</bdi> —{' '}
                      {classifyUrlSafety(src.url) === 'valid_but_untrusted'
                        ? lang === 'ar'
                          ? 'تم حجب الرابط لأن النطاق غير مدرج ضمن النطاقات الموثوقة.'
                          : 'Link blocked because the domain is not in the trusted allowlist.'
                        : lang === 'ar'
                          ? 'تم حجب الرابط لأنه غير صالح أو غير آمن.'
                          : 'Link blocked because it is invalid or unsafe.'}
                    </p>
                  )}
                  {src.context && (
                    <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                      {src.context}
                    </p>
                  )}
                  <ul className="mt-2 space-y-1.5">
                    {src.claims.map((claim, j) => (
                      <li
                        key={j}
                        className="flex items-start gap-2 text-sm leading-relaxed text-stone-400"
                      >
                        <FileText className="mt-0.5 h-3 w-3 shrink-0 text-stone-500" />
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {claim.evidence}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                );
              })}
            </div>
            <p className="mt-5 border-t border-line-subtle pt-4 text-xs text-ink-muted">
              {lang === 'ar' ? 'تاريخ المراجعة' : 'Reviewed on'}:{' '}
              <bdi className="tabular-nums">{reviewDateLabel(deal.review.reviewed_on, lang)}</bdi>
              {' · '}
              {lang === 'ar' ? 'حالة العرض' : 'Offer status'}:{' '}
              <span className="text-stone-300">
                {offerTimingLabel(
                  getTimingState(deal, referenceNow).offer,
                  deal.review.offer_status,
                  lang
                )}
              </span>
            </p>
          </section>

          <section className="mt-8 min-w-0 rounded-card border border-line bg-surface-overlay p-5">
            <h3 className="font-heading text-sm font-semibold text-ink-muted">
              {lang === 'ar' ? 'ملاحظات المراجعة' : 'Review notes'}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-stone-300">
              {deal.review.notes[lang]}
            </p>
          </section>
        </section>

        {guide && (
          <section className="mt-10">
            <h2 className="font-heading text-xl font-bold text-ink">
              {sectionLabels.eligibility ??
                (lang === 'ar' ? 'الأهلية' : 'Eligibility')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-stone-300">
              {guide.sections.eligibility[lang]}
            </p>

            <h2 className="font-heading mt-8 text-xl font-bold text-ink">
              {sectionLabels.registration ??
                (lang === 'ar'
                  ? 'التسجيل والموعد النهائي'
                  : 'Registration and deadline')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-stone-300">
              {guide.sections.registration[lang]}
            </p>

            <h2 className="font-heading mt-8 text-xl font-bold text-ink">
              {sectionLabels.limitations ??
                (lang === 'ar' ? 'القيود والرسوم' : 'Limits and fees')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-stone-300">
              {guide.sections.limitations[lang]}
            </p>

            <h2 className="font-heading mt-8 text-xl font-bold text-ink">
              {sectionLabels.after_expiry ??
                (lang === 'ar'
                  ? 'بعد انتهاء المنفعة'
                  : 'After the benefit ends')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-stone-300">
              {guide.sections.after_expiry[lang]}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {Array.from(
                new Set(
                  Object.values(guide.sections).flatMap((s) =>
                    s.sources
                      .map((u) => safeUrl(u))
                      .filter((u): u is string => !!u),
                  ),
                ),
              ).map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-control border border-line bg-surface-overlay px-3 py-1.5 text-xs text-ink-muted transition hover:border-line-subtle hover:text-ink"
                >
                  <bdi className="truncate">{url}</bdi>
                  <ExternalLink className="h-3 w-3 shrink-0 rtl:-scale-x-100" aria-hidden="true" />
                </a>
              ))}
            </div>
          </section>
        )}

        {activationGuide && (
          <ActivationGuide guide={activationGuide} officialUrl={offerUrl} />
        )}

        <ReportDealBox key={deal.slug} dealSlug={deal.slug} />
      </main>

      {/* Sticky Mobile Action Bar */}
      <aside
        ref={mobileBar}
        aria-label={
          lang === 'ar' ? 'إجراءات العرض السريعة' : 'Quick deal actions'
        }
        className="sm:hidden fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 basis-28 flex-1">
            <h2 className="truncate text-sm font-bold text-ink">
              {displayName}
            </h2>
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              {firstBenefit ? (
                <span className="truncate text-stone-300 font-medium tabular-nums">
                  <bdi>
                    <IsolatedText text={primaryBenefit(deal, lang)} />
                  </bdi>
                </span>
              ) : (
                <span className="truncate text-ink-muted">
                  {lang === 'ar' ? 'البطاقة: ' : 'Card: '}
                  {requirementLabel(e.card_required, lang)}
                </span>
              )}
            </div>
          </div>

          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <FavoriteButton
              slug={deal.slug}
              dealName={displayName}
              className="rounded-control border border-line bg-surface-overlay"
            />

            {offerUrl ? (
              <a
                href={offerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-control bg-brand px-3.5 py-2.5 text-xs font-semibold text-stone-950 transition hover:bg-emerald-400 active:scale-[0.98]"
              >
                <bdi>
                  {getDealSourceStatusLabel('trusted', lang)}
                </bdi>
                <ExternalLink
                  className="h-3.5 w-3.5 shrink-0 rtl:-scale-x-100"
                  aria-hidden="true"
                />
              </a>
            ) : (
              <span
                role="status"
                aria-disabled="true"
                className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-1 rounded-control border border-line bg-surface-overlay px-3 py-2 text-xs text-ink-muted"
              >
                <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
                {getDealSourceStatusLabel(sourceState, lang)}
              </span>
            )}
          </div>
        </div>
      </aside>

      <ScrollToTop hasBottomBar />
    </>
  );
}

function FactRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 border-b border-line-subtle pb-3">
      <dt className="text-xs text-ink-muted uppercase tracking-wider">{label}</dt>
      <dd
        className={`mt-1 font-medium [overflow-wrap:anywhere] ${
          value === 'Unknown' || value === 'غير معلوم'
            ? 'text-ink-faint'
            : 'text-ink'
        }`}
      >
        <bdi>
          <IsolatedText text={value} />
        </bdi>
      </dd>
    </div>
  );
}

function ArrowRTL() {
  return (
    <svg
      className="h-4 w-4"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path
        d="M5 12h14M12 5l7 7-7 7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArrowLTR() {
  return (
    <svg
      className="h-4 w-4"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path
        d="M19 12H5M12 19l-7-7 7-7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
