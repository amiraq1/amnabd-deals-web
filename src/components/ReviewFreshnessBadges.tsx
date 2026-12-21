import { BadgeCheck, ClockAlert, CircleHelp, Info } from 'lucide-react';
import type { Lang, Review } from '@/types';
import { getReviewFreshness, type ReviewFreshnessState } from '@/lib/reviewFreshness';

const STATE_LABELS: Record<ReviewFreshnessState, Record<Lang, string>> = {
  recently_verified: { ar: 'تم التحقق مؤخرًا', en: 'Recently verified' },
  verification_overdue: { ar: 'التحقق متأخر', en: 'Verification overdue' },
  under_review: { ar: 'المعلومات قيد المراجعة', en: 'Information under review' },
};

const STATE_STYLES: Record<ReviewFreshnessState, string> = {
  recently_verified: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
  verification_overdue: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  under_review: 'border-line bg-surface-overlay text-stone-300',
};

const STATE_ICONS = {
  recently_verified: BadgeCheck,
  verification_overdue: ClockAlert,
  under_review: Info,
} as const;

export default function ReviewFreshnessBadges({
  review,
  unknownFields,
  referenceNow,
  lang,
}: {
  review: Review;
  unknownFields: readonly string[];
  referenceNow: Date;
  lang: Lang;
}) {
  const freshness = getReviewFreshness(review, {
    now: referenceNow,
    unknownFields,
  });
  const StateIcon = STATE_ICONS[freshness.state];

  return (
    <ul
      className="mt-4 flex flex-wrap gap-2 text-xs font-medium"
      aria-label={lang === 'ar' ? 'إشارات حالة المراجعة' : 'Review status signals'}
    >
      <li
        className={`inline-flex items-center gap-1.5 rounded-control border px-2.5 py-1 ${STATE_STYLES[freshness.state]}`}
      >
        <StateIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{STATE_LABELS[freshness.state][lang]}</span>
      </li>
      {freshness.unknownConditions && (
        <li className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface-overlay px-2.5 py-1 text-stone-300">
          <CircleHelp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {lang === 'ar' ? 'بعض الشروط غير معلومة' : 'Some conditions unknown'}
          </span>
        </li>
      )}
    </ul>
  );
}
