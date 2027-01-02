// Extra free signals for Narratives, kept in <state.json> between runs and read by scripts/narratives.js:
//   tv      news channels' YouTube videos already collected by youtube-update.js (no extra calls), kept for 33 days
//   trends  Google's public "Trending now" RSS for India, kept for 7 days
//   gdelt   GDELT (free, no key): average tone of Indian coverage, and outlets outside our own feeds. GDELT limits requests and
//           GitHub's addresses are shared, so this asks once or twice a run, for the narrative that has waited longest
//   facts   Google Fact Check search, only when a key is allowed to use it (FACTCHECK_API_KEY, or the YouTube key)
// Every source may fail without harm: the last good answer stays. Usage: node scripts/signals.js data/signals.json data/youtube-state.json
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseFeed } from '../src/lib/feed-parser.js';

const HOUR = 36e5, DAY = 864e5, run = promisify(execFile), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = process.env.FEED_USER_AGENT || 'IndiaPoliticsFlashBot/1.0';
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

/** News channels' videos, without all-day live streams whose titles list many unrelated subjects. */
export function keepTv(old, yt, channels, now) {
  const news = new Map(channels.filter((c) => c.group === 'news' && c.enabled !== false && c.tv !== false).map((c) => [yt.channels?.[c.name]?.id, c.name.trim()]).filter(([id]) => id)), out = { ...old };
  for (const v of Object.values(yt.videos || {})) {
    if (!news.has(v.channel_id) || !v.title || !v.published_at) continue;
    if (v.live || (/\blive\b|लाइव/i.test(v.title) && v.title.split('|').length > 3)) continue;
    out[v.id] = { t: v.title.slice(0, 220), c: news.get(v.channel_id), d: v.published_at, v: v.views || 0 };
  }
  for (const [id, v] of Object.entries(out)) if (now - Date.parse(v.d) > 33 * DAY) delete out[id];
  return out;
}

const tag = (x, n) => [...x.matchAll(new RegExp(`<ht:${n}>([\\s\\S]*?)</ht:${n}>`, 'g'))].map((m) => m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim());
export function parseTrends(xml, old, now) {
  parseFeed(xml); // throws when this is not a feed
  const out = { ...old };
  for (const [, x] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const q = (/<title>([\s\S]*?)<\/title>/.exec(x) || [])[1]?.trim(), at = Date.parse((/<pubDate>(.*?)<\/pubDate>/.exec(x) || [])[1]); if (!q || !at) continue;
    const n = Number((tag(x, 'approx_traffic')[0] || '').replace(/\D/g, '')) || 0;
    out[q] = { n: Math.max(n, out[q]?.n || 0), d: new Date(at).toISOString(), h: [...new Set([...(out[q]?.h || []), ...tag(x, 'news_item_title')])].slice(-8) };
  }
  for (const [q, v] of Object.entries(out)) if (now - Date.parse(v.d) > 7 * DAY) delete out[q];
  return out;
}

/** GDELT's tone timeline to one number per day. Scores run from about -10 to +10; news is usually a little below 0. */
export function toneDays(json) {
  const by = {};
  for (const p of json?.timeline?.[0]?.data || []) { const d = `${p.date.slice(0, 4)}-${p.date.slice(4, 6)}-${p.date.slice(6, 8)}`; if (p.value) (by[d] ||= []).push(p.value); }
  return Object.entries(by).map(([d, v]) => [d, Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10]);
}

async function gdelt(q, mode, extra) {
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(`${q} sourcecountry:IN`)}&mode=${mode}&format=json${extra}`;
  const { stdout } = await run('curl', ['-sS', '-4', '-m', '35', '-A', UA, url], { maxBuffer: 8e6 });
  if (/^Please limit/.test(stdout)) throw new Error('busy'); if (!stdout.trim()) return {};
  try { return JSON.parse(stdout); } catch { throw new Error(stdout.slice(0, 90)); }
}

export async function main([stateFile, ytFile]) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), cfg = (f) => read(path.join(root, 'config', f), {}), now = Date.now(), S = read(stateFile, {}), notes = [];
  S.tv ||= {}; S.trends ||= {}; S.gdelt ||= {}; S.facts ||= {}; S.seen ||= {};
  const save = () => fs.writeFileSync(stateFile, JSON.stringify(S)), list = cfg('narratives.json').narratives.filter((n) => n.gq);
  S.tv = keepTv(S.tv, read(ytFile, {}), cfg('youtube.json').channels || [], now); S.tv_from ||= new Date(Math.max(now - 3 * DAY, Math.min(now, ...Object.values(S.tv).map((v) => Date.parse(v.d))))).toISOString();
  notes.push(`TV videos ${Object.keys(S.tv).length}`); save();
  try { const r = await fetch('https://trends.google.com/trending/rss?geo=IN', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(12_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); S.trends = parseTrends(await r.text(), S.trends, now); notes.push(`trends ${Object.keys(S.trends).length}`); } catch (e) { notes.push(`trends failed: ${e.message}`); }
  save();
  // Fact checks: three narratives an hour; asks again only every six hours while the key is refused.
  const key = process.env.FACTCHECK_API_KEY || process.env.YOUTUBE_API_KEY;
  if (key && now - (S.seen.facts || 0) > (S.factsOff ? 6 : 1) * HOUR && list.length) {
    S.seen.facts = now;
    for (const n of [...list].sort((a, b) => (S.facts[a.k]?.at || 0) - (S.facts[b.k]?.at || 0)).slice(0, S.factsOff ? 1 : 3)) {
      try {
        const r = await fetch(`https://factchecktools.googleapis.com/v1alpha1/claims:search?query=${encodeURIComponent(n.gq.replace(/[()"]|\bOR\b.*/g, ' ').replace(/\s+/g, ' ').trim())}&maxAgeDays=45&pageSize=10`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(12_000) });
        if (!r.ok) { S.factsOff = `HTTP ${r.status}`; notes.push(`fact check: ${S.factsOff} ${((await r.json().catch(() => ({}))).error?.message || '').replace(/project \S+|key \S+/g, '').slice(0, 90)}`); break; }
        delete S.factsOff; S.facts[n.k] = { at: now, r: ((await r.json()).claims || []).flatMap((c) => (c.claimReview || []).slice(0, 1).map((v) => ({ t: (c.text || v.title || '').slice(0, 200), by: v.publisher?.name || v.publisher?.site || '', v: (v.textualRating || '').slice(0, 60), u: v.url, d: v.reviewDate || c.claimDate || '' }))) };
      } catch (e) { notes.push(`fact check: ${e.message}`); break; }
    }
    if (!S.factsOff) notes.push('fact check ok'); save();
  }
  // GDELT: the narrative that has waited longest. One question for tone, then one for outlets.
  const n = [...list].sort((a, b) => (S.gdelt[a.k]?.at || 0) - (S.gdelt[b.k]?.at || 0))[0];
  if (n && now - (S.gdelt[n.k]?.at || 0) > 4 * HOUR) {
    const g = { ...(S.gdelt[n.k] || {}) };
    try {
      if (!g.half) { g.tone = toneDays(await gdelt(n.gq, 'timelinetone', '&timespan=7d')); g.half = 1; S.gdelt[n.k] = g; save(); await wait(7000); }
      const a = (await gdelt(n.gq, 'artlist', '&timespan=3d&maxrecords=150&sort=datedesc')).articles || [];
      g.sites = [...new Set(a.map((x) => String(x.domain || '').replace(/^www\./, '')).filter(Boolean))]; g.count = a.length; g.at = now; delete g.half; notes.push(`GDELT ${n.k} ok`);
    } catch (e) { notes.push(`GDELT ${n.k}: ${String(e.stderr || e.message).trim().slice(0, 80)}`); }
    if (g.tone) S.gdelt[n.k] = g;
  }
  for (const o of [S.gdelt, S.facts]) for (const k of Object.keys(o)) if (!list.some((x) => x.k === k)) delete o[k];
  save(); const m = `Signals: ${notes.join('; ')}; GDELT answers for ${Object.values(S.gdelt).filter((g) => g.at).length}/${list.length}`; console.log(process.env.GITHUB_ACTIONS ? `::notice title=Signals::${m}` : m);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
