import type { Review } from '@/types';
import { isVerifiedReview } from './verification.js';
import { DAY_MS, parseCalendarDate } from './instants.js';

export const REVIEW_FRESHNESS_DAYS = 30;

export type ReviewFreshnessState =
  | 'recently_verified'
  | 'verification_overdue'
  | 'under_review';

export interface ReviewFreshness {
  readonly state: ReviewFreshnessState;
  readonly verified: boolean;
  readonly daysSinceReview: number | null;
  readonly reviewDate: string | null;
  readonly unknownConditions: boolean;
}

function validDateOnly(value: unknown): string | null {
  return typeof value === 'string' && parseCalendarDate(value) !== null ? value : null;
}

function referenceDay(now: Date): string {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new TypeError('Reference date must be valid.');
  }
  return now.toISOString().slice(0, 10);
}

/**
 * Derive a user-facing freshness signal only from recorded review evidence.
 * A missing, invalid, or future date never becomes "verified". An explicit
 * non-verified verdict/state always keeps the record under review.
 */
export function getReviewFreshness(
  review: Partial<Review> | null | undefined,
  { now = new Date(), unknownFields = [] }: { now?: Date; unknownFields?: readonly string[] } = {}
): ReviewFreshness {
  const verified = isVerifiedReview(review);
  const today = referenceDay(now);
  const todayMs = parseCalendarDate(today) as number;

  // Prefer verified_on when it is a real date; older rows record reviewed_on.
  const dateCandidate =
    validDateOnly(review?.verified_on) ?? validDateOnly(review?.reviewed_on);
  const dayMs = dateCandidate === null ? null : parseCalendarDate(dateCandidate);
  const unknownConditions = Array.isArray(unknownFields) && unknownFields.length > 0;

  if (dayMs === null || dayMs > todayMs) {
    return {
      state: 'under_review',
      verified,
      daysSinceReview: null,
      reviewDate: dateCandidate,
      unknownConditions,
    };
  }

  const daysSinceReview = Math.floor((todayMs - dayMs) / DAY_MS);
  if (!verified) {
    return {
      state: 'under_review',
      verified,
      daysSinceReview,
      reviewDate: dateCandidate,
      unknownConditions,
    };
  }

  return {
    state:
      daysSinceReview > REVIEW_FRESHNESS_DAYS ? 'verification_overdue' : 'recently_verified',
    verified,
    daysSinceReview,
    reviewDate: dateCandidate,
    unknownConditions,
  };
}
