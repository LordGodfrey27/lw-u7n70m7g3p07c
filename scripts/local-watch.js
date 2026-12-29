// Reads the local-watch feeds and writes media/local-YYYY-MM-DD.json (UTC days, like the other media files) + media/local-status.json.
// Usage: node scripts/local-watch.js <state file> <site dir>            normal pass (polls only feeds that are due)
//        node scripts/local-watch.js --probe <candidate list>           test every feed once and print the result
import fs from 'node:fs';
import path from 'node:path';
import { fetchFeed } from '../src/lib/http-fetch.js';
import { parseFeed } from '../src/lib/feed-parser.js';
import { checkRobots } from '../src/lib/robots.js';
import { parseFeedDate } from '../src/lib/time.js';
import { canonicalUrl } from '../src/lib/text.js';
import { config } from '../src/lib/env.js';
import { extractStates } from '../src/pipeline/classify.js';
import { grievance, statesFor, storyKey } from '../src/pipeline/local-watch.js';

const DAY = 86400_000, KEEP_DAYS = 14, EVERY_MIN = 30, BUDGET_MS = 75_000;

export async function readFeed(f, { hosts, prev = {}, fetchImpl, lookup, robots = true } = {}) {
  const opts = { timeoutMs: 10_000, maxAttempts: 1, userAgent: config.feedUserAgent, allowedHosts: hosts, maxBytes: 5 * 1024 * 1024, fetchImpl, lookup };
  if (robots) {
    const rob = await checkRobots(f.url, { userAgent: config.feedUserAgent, fetchText: (u) => fetchFeed(u, { ...opts, maxBytes: 512 * 1024 }) });
    if (!rob.allowed) throw new Error(`robots: ${rob.reason}`);
  }
  const res = await fetchFeed(f.url, { ...opts, etag: prev.etag, lastModified: prev.lastModified });
  if (res.notModified) return { http: 304, items: [], unchanged: true };
  return { http: res.status, etag: res.etag, lastModified: res.lastModified, items: parseFeed(res.body).items };
}

/** Turn feed items into kept stories. Undated items get the reading time. */
export function pickStories(f, items, now = Date.now()) {
  const out = [];
  for (const it of items) {
    let at = parseFeedDate(it.rawDate)?.getTime() ?? now;
    if (at - now > 3600_000 && at - now < 5.75 * 3600_000) at -= 5.5 * 3600_000; // Indian time labelled as GMT
    if (now - at > 3 * DAY || at - now > 3600_000) continue;
    const g = grievance({ title: it.title, description: it.description, language: f.language });
    if (!g) continue;
    out.push({ d: new Date(Math.min(at, now)).toISOString(), h: it.title.slice(0, 260), u: canonicalUrl(it.link) || it.link, o: f.name, l: f.language,
      st: statesFor(it.title, f.state, extractStates), g: g.groups, k: g.kind, p: g.points });
  }
  return out;
}

async function pool(list, n, fn) {
  const q = [...list];
  await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); }));
}

async function probe(file) {
  const feeds = JSON.parse(fs.readFileSync(file, 'utf8')), hosts = new Set(feeds.map((f) => new URL(f.url).hostname.toLowerCase()));
  const rows = [];
  await pool(feeds, 12, async (f) => {
    try {
      const r = await readFeed(f, { hosts }), dates = r.items.map((i) => parseFeedDate(i.rawDate)?.getTime()).filter(Boolean), day = Date.now() - DAY;
      const got = pickStories(f, r.items);
      rows.push({ id: f.id, http: r.http, n: r.items.length, newest_h: dates.length ? Math.round((Date.now() - Math.max(...dates)) / 360_000) / 10 : null, day: dates.filter((d) => d > day).length, kept: got.length,
        first: r.items[0]?.title.slice(0, 70), dom: r.items[0] ? new URL(r.items[0].link).hostname : '', ex: got.slice(0, 2).map((x) => x.h.slice(0, 80)) });
    } catch (e) { rows.push({ id: f.id, http: e.status, err: String(e.message).slice(0, 90) }); }
  });
  for (const r of rows.sort((a, b) => a.id.localeCompare(b.id))) console.log(`PROBE ${JSON.stringify(r)}`);
}

export async function pass({ feeds, state, now = Date.now(), read = readFeed, budgetMs = BUDGET_MS }) {
  state.feeds ||= {}; state.stories ||= [];
  const hosts = new Set(feeds.map((f) => new URL(f.url).hostname.toLowerCase()));
  const due = feeds.filter((f) => f.enabled !== false && !(state.feeds[f.id]?.next > now)).sort((a, b) => (state.feeds[a.id]?.at || 0) - (state.feeds[b.id]?.at || 0));
  const seen = new Set(state.stories.flatMap((s) => [s.u, `${s.o}|${storyKey(s.h)}`]));
  const started = Date.now(); let read_ = 0, added = 0;
  await pool(due, 10, async (f) => {
    if (Date.now() - started > budgetMs) return; // the rest stay due for the next pass
    const p = state.feeds[f.id] || {}; read_++;
    try {
      const r = await read(f, { hosts, prev: p });
      const dates = r.items.map((i) => parseFeedDate(i.rawDate)?.getTime()).filter((d) => d && d <= now + 3600_000);
      for (const s of pickStories(f, r.items, now)) {
        const k = `${s.o}|${storyKey(s.h)}`;
        if (seen.has(s.u) || seen.has(k)) continue;
        seen.add(s.u); seen.add(k); state.stories.push(s); added++;
      }
      state.feeds[f.id] = { at: now, ok: now, fails: 0, next: now + EVERY_MIN * 60_000, etag: r.etag ?? p.etag, lastModified: r.lastModified ?? p.lastModified, newest: dates.length ? Math.max(...dates) : p.newest, n: r.unchanged ? p.n : r.items.length };
    } catch (e) {
      const fails = (p.fails || 0) + 1;
      state.feeds[f.id] = { ...p, at: now, fails, err: String(e.message).replace(/https?:\/\/\S+/g, '').slice(0, 120), next: now + Math.min(12 * 60, EVERY_MIN * 2 ** Math.min(fails, 5)) * 60_000 };
    }
  });
  state.stories = state.stories.filter((s) => now - Date.parse(s.d) < KEEP_DAYS * DAY).sort((a, b) => b.d.localeCompare(a.d));
  return { due: due.length, read: read_, added };
}

export function write({ feeds, state, siteDir, now = Date.now() }) {
  const dir = path.join(siteDir, 'media'); fs.mkdirSync(dir, { recursive: true });
  const days = {};
  for (const s of state.stories) (days[s.d.slice(0, 10)] ||= []).push(s);
  for (const [d, stories] of Object.entries(days)) fs.writeFileSync(path.join(dir, `local-${d}.json`), JSON.stringify({ date: d, stories }));
  const fs_ = feeds.map((f) => { const p = state.feeds[f.id] || {}; return { id: f.id, name: f.name, state: f.state, language: f.language, health: !p.at ? 'pending' : p.fails ? 'failing' : now - (p.newest || 0) > 2 * DAY ? 'quiet' : 'ok',
    last_ok: p.ok ? new Date(p.ok).toISOString() : null, newest: p.newest ? new Date(p.newest).toISOString() : null, ...(p.fails ? { err: p.err } : {}) }; });
  fs.writeFileSync(path.join(dir, 'local-status.json'), JSON.stringify({ generated_at: new Date(now).toISOString(), days: Object.keys(days).sort().reverse(), feeds: fs_ }));
}

if (process.argv[1] && import.meta.url === `file://${path.resolve(process.argv[1])}`) {
  if (process.argv[2] === '--probe') await probe(process.argv[3]);
  else {
    const [stateFile, siteDir] = process.argv.slice(2);
    const { feeds } = JSON.parse(fs.readFileSync(path.join(config.root, 'config/local-watch-feeds.json'), 'utf8'));
    let state = {}; try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* first pass */ }
    const r = await pass({ feeds, state });
    const tmp = `${stateFile}.tmp`; fs.writeFileSync(tmp, JSON.stringify(state)); fs.renameSync(tmp, stateFile);
    write({ feeds, state, siteDir });
    console.log(`::notice title=Local watch::${r.read}/${r.due} due feeds read, ${r.added} new, ${state.stories.length} kept`);
  }
  process.exit(0); // do not wait for sockets left open by slow sites
}
