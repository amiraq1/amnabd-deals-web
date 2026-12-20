import type { PostgrestClient } from '@supabase/postgrest-js';
import { getSupabase } from './supabase';
import { ResourceError } from './resource';
import { validateConfig, validateDeals, validateGuides } from './validate';

const DEFAULT_PAGE_SIZE = 500;
const MAX_PAGES = 100;

const DEAL_COLUMNS = [
  'id',
  'slug',
  'name_ar',
  'name_en',
  'description_ar',
  'description_en',
  'headline_value',
  'key_condition',
  'use_cases',
  'category',
  'benefits',
  'eligibility',
  'pricing',
  'registration',
  'official_sources',
  'get_offer',
  'review',
  'created_at',
  'icon_url',
  'status',
  'ends_at',
].join(',');
const GUIDE_COLUMNS = ['slug', 'sections'].join(',');
const CONFIG_COLUMNS = ['id', 'overview', 'section_labels', 'last_reviewed'].join(',');

function diagnostic(rejectedRows: number, normalizedFields: number) {
  if (rejectedRows || normalizedFields)
    console.warn('[data] validation_summary', { rejectedRows, normalizedFields });
}

interface PageClient {
  from: PostgrestClient['from'];
}

export interface LoadCollectionOptions {
  client?: PageClient;
  pageSize?: number;
}

async function executePageFetch(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: unknown; error: unknown }>,
  from: number,
  to: number,
  signal?: AbortSignal
): Promise<unknown[]> {
  if (signal?.aborted) throw new ResourceError('cancelled');
  let response: { data: unknown; error: unknown };
  try {
    response = await fetchPage(from, to);
  } catch (error) {
    if (signal?.aborted || (error instanceof ResourceError && error.kind === 'cancelled')) {
      throw new ResourceError('cancelled');
    }
    if (error instanceof ResourceError) throw error;
    throw new ResourceError('network');
  }
  if (signal?.aborted) throw new ResourceError('cancelled');
  if (response.error) throw new ResourceError('network');
  if (!Array.isArray(response.data)) throw new ResourceError('invalid');
  return response.data;
}

async function fetchAllPages(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: unknown; error: unknown }>,
  pageSize: number,
  signal?: AbortSignal
): Promise<unknown[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) {
    throw new RangeError('Page size must be an integer between 1 and 1000');
  }
  const rows: unknown[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const pageRows = await executePageFetch(fetchPage, from, to, signal);
    rows.push(...pageRows);
    if (pageRows.length < pageSize) return rows;
  }

  // Probe one row past MAX_PAGES * pageSize so exact-limit catalogs succeed
  // while truncated catalogs fail explicitly rather than returning partial data.
  const limitOffset = MAX_PAGES * pageSize;
  const probeRows = await executePageFetch(fetchPage, limitOffset, limitOffset, signal);
  if (probeRows.length > 0) throw new ResourceError('invalid');
  return rows;
}

export async function loadDeals(signal: AbortSignal, options: LoadCollectionOptions = {}) {
  const client = options.client ?? getSupabase();
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  const rows = await fetchAllPages(
    (from, to) =>
      client
        .from('deals')
        .select(DEAL_COLUMNS)
        .order('created_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: true })
        .range(from, to)
        .abortSignal(signal),
    pageSize,
    signal
  );
  const result = validateDeals(rows);
  diagnostic(result.rejectedRows, result.normalizedFields);
  if (result.invalidCollection || (result.rejectedRows > 0 && result.values.length === 0))
    throw new ResourceError('invalid');
  return { value: result.values, omitted: result.rejectedRows };
}

export async function loadGuides(signal: AbortSignal, options: LoadCollectionOptions = {}) {
  const client = options.client ?? getSupabase();
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  const rows = await fetchAllPages(
    (from, to) =>
      client
        .from('usage_guides')
        .select(GUIDE_COLUMNS)
        .order('slug')
        .range(from, to)
        .abortSignal(signal),
    pageSize,
    signal
  );
  const result = validateGuides(rows);
  diagnostic(result.rejectedRows, result.normalizedFields);
  if (result.invalidCollection || (result.rejectedRows > 0 && result.values.length === 0))
    throw new ResourceError('invalid');
  return { value: result.values, omitted: result.rejectedRows };
}

export async function loadConfig(signal: AbortSignal) {
  const response = await getSupabase()
    .from('site_config')
    .select(CONFIG_COLUMNS)
    .eq('id', 'main')
    .abortSignal(signal)
    .maybeSingle();
  if (response.error) throw new ResourceError('network');
  const result = validateConfig(response.data);
  diagnostic(result.rejectedRows, result.normalizedFields);
  if (result.rejectedRows) throw new ResourceError('invalid');
  return { value: result.value, omitted: 0 };
}
