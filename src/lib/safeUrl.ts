import type { Deal, Lang } from '@/types';
import { isTrustedExternalHost } from './trustedDomains.js';

const BLOCKED_HOSTS = ['studentoffers.co', 'www.studentoffers.co'];

function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, '');
}

function isIpLiteral(hostname: string): boolean {
  // URL canonicalizes accepted IPv4 shorthand, octal, and hexadecimal forms
  // to dotted decimal; IPv6 hostnames retain their surrounding brackets.
  return (
    (hostname.startsWith('[') && hostname.endsWith(']')) ||
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname)
  );
}

function isLocalHostname(hostname: string): boolean {
  const host = normalizeHostname(hostname);
  return host === 'localhost' || host.endsWith('.localhost');
}

export type UrlSafetyClassification =
  | 'valid_trusted'
  | 'valid_but_untrusted'
  | 'malformed'
  | 'http_not_https'
  | 'credentials_in_url'
  | 'invalid_port'
  | 'blocked_host'
  | 'ip_literal'
  | 'localhost_target';

export function classifyUrlSafety(url: string): UrlSafetyClassification {
  if (typeof url !== 'string' || !url.trim()) return 'malformed';
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'malformed';
  }
  if (parsed.protocol !== 'https:') {
    return parsed.protocol === 'http:' ? 'http_not_https' : 'malformed';
  }
  if (parsed.username || parsed.password) return 'credentials_in_url';
  if (parsed.port !== '') return 'invalid_port';
  const normalizedHost = normalizeHostname(parsed.hostname);
  if (BLOCKED_HOSTS.includes(normalizedHost)) return 'blocked_host';
  if (isIpLiteral(parsed.hostname)) return 'ip_literal';
  if (isLocalHostname(parsed.hostname)) return 'localhost_target';
  return isTrustedExternalHost(normalizedHost) ? 'valid_trusted' : 'valid_but_untrusted';
}

// Only HTTPS on the default port is accepted: a plain-HTTP "official source"
// would downgrade the user's connection, credentials in the URL can be used
// for phishing, and literal IP or localhost destinations must never be
// reachable through a catalog link.
export function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port !== '') return false;
    if (BLOCKED_HOSTS.includes(normalizeHostname(parsed.hostname))) return false;
    return !isIpLiteral(parsed.hostname) && !isLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

export function safeUrl(url: string): string | null {
  return isSafeUrl(url) ? url : null;
}

/** Deal links must also belong to a reviewed provider domain. */
export function isTrustedDealUrl(url: string): boolean {
  if (!isSafeUrl(url)) return false;
  try {
    return isTrustedExternalHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function safeDealUrl(url: string): string | null {
  return isTrustedDealUrl(url) ? url : null;
}

export function resolveDealOfficialUrl(
  deal: Pick<Deal, 'official_sources' | 'get_offer'>
): string | null {
  const sources = Array.isArray(deal.official_sources) ? deal.official_sources : [];
  for (const source of sources) {
    if (source && typeof source.url === 'string') {
      const safe = safeDealUrl(source.url);
      if (safe) return safe;
    }
  }
  return deal.get_offer?.url ? safeDealUrl(deal.get_offer.url) : null;
}

export type DealSourceState =
  | 'trusted'
  | 'untrusted_domain'
  | 'blocked'
  | 'missing'
  | 'redirect_review'
  | 'unreachable';

export function hasTrustedOfficialSource(
  deal: Pick<Deal, 'official_sources' | 'get_offer'>
): boolean {
  return resolveDealOfficialUrl(deal) !== null;
}

export function getDealSourceState(
  deal: Pick<Deal, 'official_sources' | 'get_offer'>
): DealSourceState {
  if (resolveDealOfficialUrl(deal) !== null) return 'trusted';
  const urls: string[] = [];
  const sources = Array.isArray(deal.official_sources) ? deal.official_sources : [];
  for (const source of sources) {
    if (source && typeof source.url === 'string' && source.url.trim().length > 0) {
      urls.push(source.url.trim());
    }
  }
  if (typeof deal.get_offer?.url === 'string' && deal.get_offer.url.trim().length > 0) {
    urls.push(deal.get_offer.url.trim());
  }
  if (urls.length === 0) return 'missing';
  const hasUntrustedDomainOnly = urls.some(
    (u) => classifyUrlSafety(u) === 'valid_but_untrusted'
  );
  return hasUntrustedDomainOnly ? 'untrusted_domain' : 'blocked';
}

export function getDealSourceStatusLabel(state: DealSourceState, lang: Lang): string {
  switch (state) {
    case 'trusted':
      return lang === 'ar' ? 'فتح المصدر الرسمي' : 'Open official source';
    case 'untrusted_domain':
      return lang === 'ar'
        ? 'مصدر مسجل لكن نطاقه غير موثوق'
        : 'Source recorded, but its domain is not in the trusted allowlist';
    case 'blocked':
      return lang === 'ar'
        ? 'مصدر غير صالح أو غير آمن'
        : 'Source URL is invalid or unsafe';
    case 'missing':
      return lang === 'ar'
        ? 'لم يُسجّل مصدر رسمي لهذا العرض'
        : 'No official source recorded for this deal';
    case 'redirect_review':
      return lang === 'ar'
        ? 'وجهة التحويل قيد المراجعة'
        : 'Redirect destination under review';
    case 'unreachable':
      return lang === 'ar'
        ? 'المصدر تعذر التحقق من وصوله'
        : 'Source reachability could not be verified';
  }
}
