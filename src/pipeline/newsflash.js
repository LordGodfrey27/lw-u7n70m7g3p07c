// Newsflash (newsflash.sh) as a source: its REST API returns articles from 275 outlets as JSON.
// Each catalog feed of source_type 'newsflash_api' is one saved query (e.g. q=India, or source=indianexpress).
// Every article is attributed to its real publisher (like Google News items); Live Wire does its own clustering.
// expect_domain on the feed picks outlets by country: 'country:in' (Indian outlets) or 'country:!in' (all others).
import { fetchFeed } from '../lib/http-fetch.js';

const API = 'https://newsflash.sh';
let SOURCES = null; // slug -> { name, country, lang, homepage }, fetched once per run (/api/sources costs no budget)

export async function newsflashSources(opts) {
  if (SOURCES) return SOURCES;
  const res = await fetchFeed(`${API}/api/sources`, { ...opts, accept: 'application/json', maxAttempts: 2 });
  const list = JSON.parse(res.body);
  SOURCES = new Map((Array.isArray(list) ? list : list.sources || []).map((s) => [s.slug, s]));
  return SOURCES;
}
export const _resetNewsflashSources = (m = null) => { SOURCES = m; };

/** The request URL for a poll: the feed's saved query, limited to the last few hours. */
export function newsflashUrl(feedUrl, now = new Date(), lookbackHours = 3) {
  const u = new URL(feedUrl);
  u.hash = '';
  if (!u.searchParams.has('from')) u.searchParams.set('from', new Date(now.getTime() - lookbackHours * 3600_000).toISOString());
  if (!u.searchParams.has('limit')) u.searchParams.set('limit', '100');
  return u.toString();
}

/** Parse /api/articles JSON into feed items. Keeps English items from outlets matching the feed's country rule. */
export function parseNewsflash(body, { sources, countryRule = null, skipHosts = new Set() } = {}) {
  let json;
  try { json = JSON.parse(body); } catch { throw new Error('Newsflash returned invalid JSON'); }
  if (!Array.isArray(json.articles)) throw new Error(json.error ? `Newsflash: ${json.error}` : 'Newsflash: no articles field');
  const items = [];
  let skipped = 0;
  for (const a of json.articles) {
    const src = sources?.get(a.source) || {};
    let host;
    try { host = new URL(a.url).hostname.replace(/^www\./, ''); } catch { skipped++; continue; }
    if (!a.title || !/^https?:/.test(a.url)) { skipped++; continue; }
    if (src.lang && src.lang !== 'en') { skipped++; continue; }
    const country = src.country || (/\.in$/.test(host) ? 'in' : '');
    if (countryRule === 'country:in' && country !== 'in') { skipped++; continue; }
    if (countryRule === 'country:!in' && country === 'in') { skipped++; continue; }
    if ([...skipHosts].some((h) => host === h || host.endsWith(`.${h}`))) { skipped++; continue; } // already read directly
    items.push({ title: String(a.title).trim(), link: a.url, guid: `newsflash:${a.id}`, description: a.summary || '', author: a.author || null,
      rawDate: a.published_at, sourceUrl: a.url, sourceName: src.name || a.source || host });
  }
  return { items, skipped, droppedNoLink: 0 };
}
