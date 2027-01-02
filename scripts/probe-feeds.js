// Probe candidate feeds (run on a host with internet, e.g. GitHub Actions) before adding them to the catalog.
// For each: robots.txt allowed?, HTTP status, parses as RSS/Atom?, item count, newest item age, share of political headlines.
// Prints one compact GitHub annotation with all results (no article text).
import fs from 'node:fs';
import { fetchFeed } from '../src/lib/http-fetch.js';
import { parseFeed } from '../src/lib/feed-parser.js';
import { checkRobots } from '../src/lib/robots.js';
import { parseFeedDate } from '../src/lib/time.js';
import { heuristicRelevance } from '../src/pipeline/classify.js';
import { config } from '../src/lib/env.js';
import { newsflashSources, newsflashUrl, parseNewsflash } from '../src/pipeline/newsflash.js';

const list = JSON.parse(fs.readFileSync(process.argv[2] || 'config/candidate-feeds.json', 'utf8'));
const allowedHosts = new Set(list.map((c) => new URL(c.url).hostname.toLowerCase()));
const opts = { timeoutMs: 15000, maxAttempts: 2, userAgent: config.feedUserAgent, allowedHosts, maxBytes: 5 * 1024 * 1024 };
const out = [];
for (const c of list) {
  const r = { id: c.id, ok: false };
  try {
    const rob = await checkRobots(c.url, { userAgent: config.feedUserAgent, fetchText: (u) => fetchFeed(u, { ...opts, maxAttempts: 1, maxBytes: 512 * 1024 }) });
    r.robots = rob.allowed ? 'allow' : rob.transient ? 'unreachable' : 'DISALLOW';
    if (!rob.allowed) throw new Error(rob.reason);
    const nf = c.source_type === 'newsflash_api';
    const res = await fetchFeed(nf ? newsflashUrl(c.url) : c.url, nf ? { ...opts, accept: 'application/json', ...(process.env.NEWSFLASH_API_KEY ? { headers: { authorization: `Bearer ${process.env.NEWSFLASH_API_KEY}` } } : {}) } : opts);
    r.http = res.status;
    const p = nf ? parseNewsflash(res.body, { sources: await newsflashSources(opts), countryRule: c.expect_domain }) : parseFeed(res.body);
    const items = c.source_type === 'google_news'
      ? p.items.filter((i) => i.sourceUrl && (!c.expect_domain || new URL(i.sourceUrl).hostname.replace(/^www\./, '').endsWith(c.expect_domain)))
      : p.items;
    p.items = items;
    r.items = p.items.length;
    const dates = p.items.map((i) => parseFeedDate(i.rawDate)).filter(Boolean).map((d) => d.getTime());
    r.newest_h = dates.length ? Math.round((Date.now() - Math.max(...dates)) / 360000) / 10 : null;
    r.political_pct = p.items.length ? Math.round(100 * p.items.filter((i) => heuristicRelevance({ title: i.title, description: i.description, language: c.language, beat: c.beat }).score >= 0.3).length / p.items.length) : 0;
    r.ok = r.items > 0 && (r.newest_h === null || r.newest_h < 72);
  } catch (e) { r.error = String(e.message).slice(0, 80); if (e.status) r.http = e.status; }
  out.push(r);
  console.log(JSON.stringify(r));
}
const line = out.map((r) => `${r.id}:${r.ok ? 'OK' : 'FAIL'}:${r.http ?? '-'}:${r.robots ?? '-'}:${r.items ?? 0}:${r.newest_h ?? '-'}h:${r.political_pct ?? 0}%${r.error ? `:${r.error.replace(/[:\r\n%]/g, ' ')}` : ''}`).join(' ; ');
if (process.env.GITHUB_ACTIONS) console.log(`::notice title=Feed probe results::${line}`);

// one-off: can the free signal sources be reached from here?
const UA = { 'user-agent': config.feedUserAgent };
for (const u of ['https://api.gdeltproject.org/robots.txt', 'https://api.gdeltproject.org/api/v2/doc/doc?query=' + encodeURIComponent('delimitation sourcecountry:IN') + '&mode=timelinetone&timespan=7d&format=json', 'https://api.gdeltproject.org/api/v2/doc/doc?query=' + encodeURIComponent('delimitation sourcecountry:IN') + '&mode=timelinevolraw&timespan=7d&format=json', 'https://api.gdeltproject.org/api/v2/doc/doc?query=' + encodeURIComponent('delimitation sourcecountry:IN') + '&mode=artlist&maxrecords=5&timespan=1d&format=json', 'https://trends.google.com/robots.txt', 'https://trends.google.com/trending/rss?geo=IN', 'https://factchecktools.googleapis.com/v1alpha1/claims:search?query=delimitation']) {
  try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) }); const t = await r.text(); console.log('SIGNAL', r.status, u.slice(0, 120), t.length, JSON.stringify(t.slice(0, 1500))); } catch (e) { console.log('SIGNAL ERR', u.slice(0, 120), e.message, e.cause?.code); }
  await new Promise((r) => setTimeout(r, 7000));
}
