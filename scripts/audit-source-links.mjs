// Standalone external source-link audit CLI.
// Never imported by the Vite app or build-time SEO generator, so external
// provider outages or rate limits cannot break builds or client renders.
import { Resolver } from 'node:dns/promises';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { pinnedHttpsRequest } from './lib/pinned-https-client.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function loadRedirectPolicy() {
  const out = mkdtempSync(join(tmpdir(), 'amnabd-link-audit-'));
  for (const rel of [
    'src/lib/trustedDomains.ts',
    'src/lib/safeUrl.ts',
    'src/lib/redirectPolicy.ts',
  ]) {
    const { outputText } = ts.transpileModule(readFileSync(join(ROOT, rel), 'utf8'), {
      fileName: rel,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    const dest = join(out, rel.replace(/\.ts$/, '.js'));
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, outputText, 'utf8');
  }
  writeFileSync(join(out, 'package.json'), '{"type":"module"}', 'utf8');
  const mod = await import(pathToFileURL(join(out, 'src/lib/redirectPolicy.js')).href);
  return { mod, cleanup: () => rmSync(out, { recursive: true, force: true }) };
}

// Resolve A + AAAA with a cancellable resolver bounded by the hop
// deadline (SEC-08). dns.lookup/getaddrinfo offers no cancellation, so
// this uses dns.Resolver: on expiry the outstanding queries are
// cancelled via resolver.cancel(). Deliberate side effect: /etc/hosts
// and search domains are bypassed, which is correct for auditing
// public provider domains and removes a local hosts-file influence.
async function resolveDnsAll(hostname, timeoutMs = 8000) {
  const budgetMs = Math.max(1, Math.floor(timeoutMs));
  const resolver = new Resolver({ timeout: budgetMs, tries: 1 });
  const cancelTimer = setTimeout(() => resolver.cancel(), budgetMs);
  try {
    const [a, aaaa] = await Promise.allSettled([
      resolver.resolve4(hostname),
      resolver.resolve6(hostname),
    ]);
    const records = [
      ...(a.status === 'fulfilled' ? a.value.map((address) => ({ address, family: 4 })) : []),
      ...(aaaa.status === 'fulfilled' ? aaaa.value.map((address) => ({ address, family: 6 })) : []),
    ];
    if (records.length === 0) {
      const failure = a.status === 'rejected' ? a.reason : aaaa.status === 'rejected' ? aaaa.reason : null;
      throw failure ?? new Error(`No DNS records for ${hostname}`);
    }
    return records;
  } finally {
    clearTimeout(cancelTimer);
  }
}

export async function auditUrls(urls, { concurrency = 8, minHostIntervalMs = 250 } = {}) {
  const { mod, cleanup } = await loadRedirectPolicy();
  const cache = new Map();
  const hostNextAllowed = new Map();
  const results = new Map();
  const uniqueUrls = [...new Set(urls)];
  let index = 0;

  async function waitHostSlot(url) {
    let host = '';
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      return;
    }
    const now = Date.now();
    const allowedAt = hostNextAllowed.get(host) ?? 0;
    const waitMs = Math.max(0, allowedAt - now);
    hostNextAllowed.set(host, Math.max(now, allowedAt) + minHostIntervalMs);
    if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
  }

  async function worker() {
    while (index < uniqueUrls.length) {
      const u = uniqueUrls[index++];
      if (cache.has(u)) {
        results.set(u, cache.get(u));
        continue;
      }
      await waitHostSlot(u);
      const res = await mod.validateExternalRedirectChain(u, {
        resolveDns: resolveDnsAll,
        pinnedTransport: pinnedHttpsRequest,
        requireDnsPinning: true,
      });
      cache.set(u, res);
      results.set(u, res);
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, uniqueUrls.length)) }, worker));
    return results;
  } finally {
    cleanup();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error('Usage: node scripts/audit-source-links.mjs <deals-json-path>');
    process.exit(1);
  }
  const deals = JSON.parse(readFileSync(resolve(inputPath), 'utf8'));
  const urls = [];
  for (const deal of deals) {
    for (const src of deal.official_sources ?? []) {
      if (src?.url) urls.push(src.url);
    }
    if (deal.get_offer?.url) urls.push(deal.get_offer.url);
  }
  const results = await auditUrls(urls);
  const summary = {};
  for (const res of results.values()) {
    summary[res.classification] = (summary[res.classification] ?? 0) + 1;
  }
  console.log(JSON.stringify({ totalUniqueUrls: results.size, summary }, null, 2));
}
