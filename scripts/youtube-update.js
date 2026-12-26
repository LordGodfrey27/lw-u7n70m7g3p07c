// YouTube update, run on every site update (about every 5 minutes); does real work only when something is due.
//   - the leaders' own channels: new uploads every 30 minutes (1 unit per channel)
//   - news, party and government channels: new uploads every 20 minutes (1 unit each); their videos that name a
//     leader go to "About the leaders" — the fast path for news coverage
//   - combined searches (English, Hindi, regional — all five leaders): each asks only for videos since it last ran,
//     newest first, up to 3 pages; paced to spend the rest of the free daily quota evenly (100 units a page)
//   - view counts: videos under a day old every hour, older ones every 6 hours (1 unit per 50 videos)
// Free quota: 10,000 units a day, reset at midnight Pacific (13:30 IST). We plan for 8,400 and stop on "quota exceeded".
// Usage: node scripts/youtube-update.js <state.json> <site/youtube.json>
import fs from 'node:fs';
import path from 'node:path';
import { youtubeClient, resolveChannel, latestUploads, searchVideos, videoDetails, channelStats, videoLeaders, siteYoutube } from '../src/pipeline/youtube.js';

const [statePath = 'data/youtube-state.json', outPath = 'site/youtube.json'] = process.argv.slice(2);
const key = process.env.YOUTUBE_API_KEY;
const DAILY = 8_400; // 26 Dec: 9,200 left too little room (the day ended at about 10,600 by our count, past the 10,000 limit)
const write = (p, o) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); };
const cfg = JSON.parse(fs.readFileSync('config/youtube.json', 'utf8'));
let S = {};
try { S = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch { /* first run */ }
S.channels ||= {}; S.videos ||= {}; S.searches ||= {};
const now = Date.now();
const iso = (t = now) => new Date(t).toISOString();
const pacificDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(now));
if (S.quota?.day !== pacificDay) S.quota = { day: pacificDay, units: 0 };
// The demo fetches on 20 Dec (Pacific) used about 4,100 units outside this counter; count them once so today stays under the limit.
if (pacificDay === '2026-12-20' && !S.quota.demo_counted) { S.quota.units += 4_100; S.quota.demo_counted = true; }
const due = (at, min) => !at || now - Date.parse(at) >= min * 60_000;
const log = (...a) => console.log('[youtube]', ...a);

if (!key) { log('YOUTUBE_API_KEY not set; skipped'); process.exit(0); }
const yt = youtubeClient(key);
const spent = () => S.quota.units + yt.units();
const over = (e) => { if (e?.reason === 'quotaExceeded' || e?.reason === 'dailyLimitExceeded') { S.quota.exhausted = true; return true; } return false; };

// Minutes left until the quota resets (midnight Pacific).
function minutesToReset() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(new Date(now)).map((p) => [p.type, p.value]));
  return 24 * 60 - (Number(parts.hour) * 60 + Number(parts.minute));
}

try {
  if (S.quota.exhausted) throw new Error('quota used up for today; waiting for the reset at 13:30 IST');
  // 1. Channels: looked up once a week. Handles cost 1 unit; a lookup by name (100) at most 3 per run.
  const wanted = cfg.channels.filter((c) => c.enabled !== false);
  let nameLookups = 0;
  for (const c of wanted) {
    const have = S.channels[c.name];
    if (have?.found && !due(have.checked_at, 7 * 24 * 60)) continue;
    if (have && !have.found && !due(have.checked_at, 24 * 60)) continue;
    const allowSearch = nameLookups < 3 && spent() < 5_000;
    const found = await resolveChannel(yt, c, { allowSearch }).catch((e) => { if (over(e)) throw e; log(c.name, e.message); return null; });
    if (found === undefined) continue; // handle missed; try by name on a later run
    if (allowSearch && !found?.found_by?.startsWith('handle')) nameLookups++;
    S.channels[c.name] = { ...(found || {}), found: !!found, checked_at: iso() };
    if (!found) log(`channel not found: ${c.name}`);
  }
  for (const name of Object.keys(S.channels)) if (!wanted.some((c) => c.name === name)) delete S.channels[name];
  const meta = new Map(wanted.map((c) => [c.name, c]));
  const chans = Object.entries(S.channels).filter(([, c]) => c.found).map(([name, c]) => ({ ...c, name, ...meta.get(name) }));
  const official = new Set(chans.map((c) => c.id));

  // 2. New uploads: leaders' channels every 30 min, the rest every 20 min.
  const newIds = [];
  for (const [label, list, every, stamp] of [['leaders', chans.filter((c) => c.leader), 30, 'lead_at'], ['others', chans.filter((c) => !c.leader), 20, 'others_at']]) {
    if (!due(S[stamp], every)) continue;
    for (const c of list) {
      try { newIds.push(...(await latestUploads(yt, c.uploads, 8)).filter((id) => !S.videos[id])); } catch (e) { if (over(e)) throw e; log(c.name, e.message); }
    }
    S[stamp] = iso();
    log(`${label}: ${list.length} channels checked`);
  }
  // 3. View counts: new videos now; under a day old every hour; older every 6 hours.
  const all = Object.values(S.videos);
  const young = due(S.views_young_at, 60) ? all.filter((v) => now - Date.parse(v.published_at) < 24 * 3600_000).map((v) => v.id) : [];
  const old = due(S.views_old_at, 360) ? all.filter((v) => now - Date.parse(v.published_at) >= 24 * 3600_000).map((v) => v.id) : [];
  if (young.length || due(S.views_young_at, 60)) S.views_young_at = iso();
  if (old.length || due(S.views_old_at, 360)) S.views_old_at = iso();
  const ids = [...new Set([...newIds, ...young, ...old])];
  if (ids.length) {
    for (const v of await videoDetails(yt, ids)) S.videos[v.id] = { ...S.videos[v.id], ...v, official: official.has(v.channel_id) };
    log(`videos: ${newIds.length} new from channels, ${young.length + old.length} counts refreshed`);
  }

  // 4. Searches: pace the rest of today's budget, keeping enough for the channel checks still to come today.
  const left = minutesToReset();
  const reserve = Math.ceil(left / 20) * chans.filter((c) => !c.leader).length + Math.ceil(left / 30) * chans.filter((c) => c.leader).length + Math.ceil(left / 60) * 30;
  const forSearch = DAILY - spent() - reserve;
  const interval = forSearch >= 100 ? Math.max(15, left / (forSearch / 130)) : Infinity; // ~1.3 pages a search on average
  const queries = cfg.combined_searches || [];
  const neverRun = queries.filter((x) => !S.searches[x.name]).length;
  if (queries.length && ((neverRun && spent() + 150 * neverRun < 9_000) || (Number.isFinite(interval) && due(S.search_at, interval)))) {
    // Searches never run yet all go at once (catch-up); otherwise the one that has waited longest.
    const fresh = queries.filter((x) => !S.searches[x.name]);
    const todo = fresh.length ? fresh : [[...queries].sort((a, b) => Date.parse(S.searches[a.name]) - Date.parse(S.searches[b.name]))[0]];
    for (const q of todo) {
    const since = S.searches[q.name] ? Date.parse(S.searches[q.name]) - 15 * 60_000 : now - 12 * 3600_000;
    try {
      const found = (await searchVideos(yt, q.q, { after: iso(since), order: 'date', pages: 3 })).filter((id) => !S.videos[id]);
      const det = await videoDetails(yt, found);
      const subs = await channelStats(yt, [...new Set(det.map((d) => d.channel_id))]);
      for (const d of det) S.videos[d.id] = { ...d, official: official.has(d.channel_id), channel_subs: subs.get(d.channel_id)?.subs ?? null };
      S.searches[q.name] = iso();
      S.stats ||= {}; S.stats[q.name] = { at: iso(), found: found.length };
      log(`search ${q.name}: ${found.length} new (since ${iso(since)}); next search in ~${Math.round(interval)} min`);
    } catch (e) { if (over(e)) throw e; log(`search ${q.name}: ${e.message}`); }
    }
    S.search_at = iso();
  } else if (queries.length) log(`search not due (every ~${Number.isFinite(interval) ? Math.round(interval) : '—'} min; ${forSearch} units free for searches today)`);
} catch (e) {
  log(over(e) ? 'YouTube quota used up for today; resumes after 13:30 IST' : `error: ${e.message}`);
} finally {
  S.quota.units = spent();
  for (const [id, v] of Object.entries(S.videos)) if (now - Date.parse(v.published_at) > 72 * 3600_000) delete S.videos[id];
  write(statePath, S);
}

const channels = Object.entries(S.channels).filter(([, c]) => c.found)
  .map(([name, c]) => { const m = cfg.channels.find((x) => x.name === name) || {}; return { ...c, name, group: m.group, leader: m.leader }; });
const subsOf = new Map(channels.map((c) => [c.id, c.subs]));
const vids = Object.values(S.videos).map((v) => ({ ...v, leaders: videoLeaders(v), channel_subs: v.channel_subs ?? subsOf.get(v.channel_id) ?? null }));
const site = siteYoutube({ channels, official: vids.filter((v) => v.official), about: vids.filter((v) => !v.official), now });
for (const k of ['from', 'channels']) site[k] = site[k].slice(0, 400);
// "About": up to 150 videos per leader, so Modi's volume never pushes the others out.
{ const keep = new Set(); for (const l of ['modi', 'shah', 'vaishnaw', 'sitharaman', 'goyal']) site.about.filter((v) => (v.ld || []).includes(l)).slice(0, 150).forEach((v) => keep.add(v.id));
  site.about = site.about.filter((v) => keep.has(v.id)); }
write(outPath, site);
const per = Object.fromEntries(['modi', 'shah', 'vaishnaw', 'sitharaman', 'goyal'].map((l) => [l, site.about.filter((v) => (v.ld || []).includes(l)).length]));
log(`about by leader: ${JSON.stringify(per)}`);
log(`site: ${site.from.length} from, ${site.about.length} about, ${site.channels.length} channels; units today ${S.quota.units}`);
