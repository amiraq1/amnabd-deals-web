import { publicSupabaseConfig } from './environment.js';

export type ReportReason =
  | 'expired'
  | 'card_changed'
  | 'terms_changed'
  | 'broken_link';

export interface DealReportPayload {
  dealSlug: string;
  reason: ReportReason;
  note?: string | null;
  honeypot?: string; // Hidden anti-bot trap field
}

export interface SubmitReportResult {
  ok: boolean;
  alreadyReported?: boolean;
  /**
   * `unconfigured` means no backend is wired up, so the report was never
   * delivered. It is a failure, not a local success: telling the reader
   * "thank you, recorded" when nothing was stored is the bug this models.
   */
  mode: 'supabase' | 'local_fallback' | 'blocked_bot' | 'unconfigured';
}

// F-04: renamed from `ai_deals_reported_slugs_v1` to match the project-wide
// `amnabd_*` namespace. getReportedMap() migrates existing data on first read.
const REPORT_STORAGE_KEY = 'amnabd_reported_slugs_v1';
const LEGACY_REPORT_STORAGE_KEY = 'ai_deals_reported_slugs_v1';
const COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours per deal
const MAX_REPORTED_MAP_ENTRIES = 500;

export const REPORT_REASON_OPTIONS: { value: ReportReason; label: string; labelEn: string }[] = [
  { value: 'expired', label: 'انتهى العرض', labelEn: 'Offer expired' },
  { value: 'card_changed', label: 'أصبح يطلب بطاقة بنكية', labelEn: 'Credit card now required' },
  { value: 'terms_changed', label: 'تغيّرت القيمة أو الشروط', labelEn: 'Value or terms changed' },
  { value: 'broken_link', label: 'رابط المصدر لا يعمل', labelEn: 'Source link broken' },
];

export function parseReportedMap(raw: unknown, now = Date.now()): Record<string, number> {
  if (!raw || typeof raw !== 'string' || !raw.trim()) return Object.create(null) as Record<string, number>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return Object.create(null) as Record<string, number>;
    }

    const safeMap = Object.create(null) as Record<string, number>;
    let entryCount = 0;

    for (const [slug, timestamp] of Object.entries(parsed as Record<string, unknown>)) {
      if (entryCount >= MAX_REPORTED_MAP_ENTRIES) break;
      const cleanSlug = slug.trim();
      if (
        cleanSlug.length > 0 &&
        typeof timestamp === 'number' &&
        Number.isFinite(timestamp) &&
        timestamp > 0 &&
        timestamp > now - COOLDOWN_MS &&
        timestamp <= now + 60_000
      ) {
        if (!Object.prototype.hasOwnProperty.call(safeMap, cleanSlug)) entryCount += 1;
        safeMap[cleanSlug] = timestamp;
      }
    }
    return safeMap;
  } catch {
    return Object.create(null) as Record<string, number>;
  }
}

const VALID_REASONS = new Set<ReportReason>(REPORT_REASON_OPTIONS.map((opt) => opt.value));

function getReportedMap(storageOverride?: Storage | null, now = Date.now()): Record<string, number> {
  if (typeof window === 'undefined' && !storageOverride) return {};
  try {
    const storage = storageOverride !== undefined ? storageOverride : window.localStorage;
    if (!storage) return {};
    // F-04: one-time migration — move data from the old key on first read
    // so existing visitors do not lose their 24-hour cooldown state.
    const legacyRaw = storage.getItem(LEGACY_REPORT_STORAGE_KEY);
    if (legacyRaw !== null) {
      if (storage.getItem(REPORT_STORAGE_KEY) === null) storage.setItem(REPORT_STORAGE_KEY, legacyRaw);
      storage.removeItem(LEGACY_REPORT_STORAGE_KEY);
    }
    const raw = storage.getItem(REPORT_STORAGE_KEY);
    return parseReportedMap(raw, now);
  } catch {
    return {};
  }
}

export function hasRecentlyReported(dealSlug: string, now = Date.now(), storageOverride?: Storage | null): boolean {
  if (typeof dealSlug !== 'string' || !dealSlug.trim()) return false;
  const map = getReportedMap(storageOverride, now);
  const timestamp = map[dealSlug.trim()];
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return false;
  return now - timestamp < COOLDOWN_MS;
}

export function markDealAsReported(dealSlug: string, now = Date.now(), storageOverride?: Storage | null): void {
  if (typeof dealSlug !== 'string' || !dealSlug.trim()) return;
  if (typeof window === 'undefined' && !storageOverride) return;
  try {
    const storage = storageOverride !== undefined ? storageOverride : window.localStorage;
    if (!storage) return;
    const map = getReportedMap(storage, now);
    map[dealSlug.trim()] = now;
    storage.setItem(REPORT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore private browsing or storage quota errors
  }
}

export async function submitDealReport(
  payload: DealReportPayload
): Promise<SubmitReportResult> {
  // 1. Silent bot deflection via honeypot trap
  if (payload.honeypot && payload.honeypot.trim() !== '') {
    return { ok: true, mode: 'blocked_bot' };
  }

  const cleanSlug = typeof payload.dealSlug === 'string' ? payload.dealSlug.trim() : '';
  if (!cleanSlug || cleanSlug.length < 2 || cleanSlug.length > 120) {
    throw new Error('معرّف العرض غير صالح');
  }
  if (!VALID_REASONS.has(payload.reason)) {
    throw new Error('سبب البلاغ غير صالح');
  }

  // 2. Prevent spam: 24h per-deal cooldown
  if (hasRecentlyReported(cleanSlug)) {
    return { ok: true, alreadyReported: true, mode: 'local_fallback' };
  }

  const cleanNote = payload.note?.trim().slice(0, 280) || null;
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;
  const nodeEnv =
    typeof globalThis !== 'undefined' && 'process' in globalThis
      ? (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
      : undefined;
  const config = publicSupabaseConfig(
    metaEnv?.VITE_SUPABASE_URL || nodeEnv?.VITE_SUPABASE_URL,
    metaEnv?.VITE_SUPABASE_ANON_KEY || nodeEnv?.VITE_SUPABASE_ANON_KEY
  );

  if (config.ok) {
    const { url: supabaseUrl, key: supabaseKey } = config;
    const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/deal_reports`;
    try {
      // F-01: mirror supabase.ts — omit Authorization for publishable keys.
      // PostgREST validates Bearer as a JWT; a non-JWT publishable key causes
      // 401 even when the correct `apikey` header is also present.
      const authHeader: Record<string, string> = supabaseKey.startsWith('sb_publishable_')
        ? {}
        : { Authorization: `Bearer ${supabaseKey}` };

      // A stalled connection must not leave the reader on a spinner: nothing
      // else bounds this request, and PostgREST can hold the socket open.
      const timeoutSignal =
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(8000)
          : undefined;

      const response = await fetch(endpoint, {
        method: 'POST',
        signal: timeoutSignal,
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseKey,
          ...authHeader,
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          deal_slug: cleanSlug,
          reason: payload.reason,
          note: cleanNote,
        }),
      });

      // Only a 2xx means the row exists. A rejected write is a failure the
      // reader has to see, so it must not mark the deal as reported.
      if (!response.ok) {
        return { ok: false, mode: 'supabase' };
      }

      markDealAsReported(cleanSlug);
      return { ok: true, mode: 'supabase' };
    } catch {
      // Network failure, timeout or DNS: nothing was stored.
      return { ok: false, mode: 'supabase' };
    }
  }

  // No backend configured: the report has nowhere to go. Claiming success here
  // would be the same false thank-you, just without a request.
  return { ok: false, mode: 'unconfigured' };
}
