import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpDb, testConfig, POLICY, insertFeed, publicLookup } from './helpers.js';
import { pollFeed } from '../src/pipeline/ingest.js';
import { parseNewsflash, newsflashUrl, _resetNewsflashSources } from '../src/pipeline/newsflash.js';

const SOURCES = [
  { slug: 'indianexpress', name: 'The Indian Express', country: 'in', lang: 'en' },
  { slug: 'timesofindia', name: 'The Times of India', country: 'in', lang: 'en' },
  { slug: 'gulfnews', name: 'Gulf News', country: 'ae', lang: 'en' },
  { slug: 'elcomercio-pe', name: 'El Comercio', country: 'pe', lang: 'es' },
];
const ago = (m) => new Date(Date.now() - m * 60_000).toISOString();
const ARTICLES = [
  { id: 1, source: 'indianexpress', title: 'Opposition walks out of Lok Sabha over SIR', url: 'https://indianexpress.com/article/india/a1/', summary: 'Walkout.', published_at: ago(20) },
  { id: 2, source: 'gulfnews', title: 'India and UAE sign trade pact', url: 'https://gulfnews.com/world/asia/india/b2', summary: null, published_at: ago(30) },
  { id: 3, source: 'elcomercio-pe', title: 'La India y Perú', url: 'https://elcomercio.pe/c3', summary: null, published_at: ago(40) },
  { id: 4, source: 'timesofindia', title: 'Modi addresses rally in Bihar', url: 'https://timesofindia.indiatimes.com/d4.cms', summary: null, published_at: ago(10) },
];

test('Newsflash items are attributed to their outlet and filtered by country, language and outlets already read', () => {
  const sources = new Map(SOURCES.map((s) => [s.slug, s]));
  const body = JSON.stringify({ count: 4, articles: ARTICLES });
  const india = parseNewsflash(body, { sources, countryRule: 'country:in', skipHosts: new Set(['timesofindia.indiatimes.com']) });
  assert.deepEqual(india.items.map((i) => i.sourceName), ['The Indian Express']);
  const world = parseNewsflash(body, { sources, countryRule: 'country:!in' });
  assert.deepEqual(world.items.map((i) => i.sourceName), ['Gulf News']); // Spanish item dropped
  assert.throws(() => parseNewsflash(JSON.stringify({ error: 'over budget' }), { sources }), /over budget/);
});

test('the request asks only for recent hours', () => {
  const u = new URL(newsflashUrl('https://newsflash.sh/api/articles?q=India&limit=100', new Date('2026-12-19T10:00:00Z')));
  assert.equal(u.searchParams.get('from'), '2026-12-19T07:00:00.000Z');
  assert.equal(u.searchParams.get('q'), 'India');
});

function nfFetch(seen) {
  return async (url, opts) => {
    seen.push({ url: String(url), auth: opts.headers.authorization });
    const p = new URL(url).pathname;
    if (p === '/robots.txt') return new Response('', { status: 404 });
    if (p === '/api/sources') return new Response(JSON.stringify(SOURCES), { headers: { 'content-type': 'application/json' } });
    if (p === '/api/articles') return new Response(JSON.stringify({ count: 4, articles: ARTICLES }), { headers: { 'content-type': 'application/json' } });
    return new Response('', { status: 404 });
  };
}

test('a Newsflash query is polled with the key and stores articles under their real publishers', async () => {
  _resetNewsflashSources();
  const db = tmpDb();
  const f = insertFeed(db, { id: 'nf-indianexpress', url: 'https://newsflash.sh/api/articles?source=indianexpress&limit=100', host: 'newsflash.sh', publisher: 'newsflash', source_type: 'newsflash_api' });
  db.run("UPDATE feed_source SET expect_domain='country:in' WHERE id=?", f.id);
  const seen = [];
  const r = await pollFeed(db, f.id, { cfg: { ...testConfig(), newsflashApiKey: 'nf_test' }, policy: POLICY, fetchImpl: nfFetch(seen), lookup: publicLookup });
  assert.equal(r.status, 'ok');
  assert.equal(r.itemsNew, 2); // Indian Express + Times of India (TOI is not read directly in this test)
  const rows = db.all('SELECT publisher, source_name FROM raw_article ORDER BY id');
  assert.deepEqual(rows.map((x) => x.publisher), ['indianexpress.com', 'times-group']);
  assert.ok(seen.some((s) => s.url.includes('/api/articles') && s.auth === 'Bearer nf_test'));
});

test('without the key a Newsflash query is skipped, not counted as a failure', async () => {
  const db = tmpDb();
  const f = insertFeed(db, { url: 'https://newsflash.sh/api/articles?q=India', host: 'newsflash.sh', publisher: 'newsflash', source_type: 'newsflash_api' });
  const seen = [];
  const r = await pollFeed(db, f.id, { cfg: { ...testConfig(), newsflashApiKey: '' }, policy: POLICY, fetchImpl: nfFetch(seen), lookup: publicLookup });
  assert.equal(r.status, 'skipped');
  assert.equal(seen.filter((s) => s.url.includes('/api/')).length, 0);
  assert.equal(db.get('SELECT consecutive_failures c FROM feed_source WHERE id=?', f.id).c, 0);
});
