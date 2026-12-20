// YouTube update, run on every site update (about every 5 minutes); does real work only when something is due.
//   - official channels: latest uploads every 30 minutes (1 unit per channel)
//   - leader searches: one name variant every 30 minutes, in rotation (100 units each); each variant comes round every
//     ~7.5 hours and looks back 9 hours, so nothing is missed
//   - view counts of tracked videos refreshed every 30 minutes (1 unit per 50 videos)
// Stays under YouTube's free 10,000 units a day (reset at midnight Pacific): searches stop at 8,500 for the day.
// Usage: node scripts/youtube-update.js <state.json> <site/youtube.json>
import fs from 'node:fs';
import path from 'node:path';
import { youtubeClient, resolveChannel, latestUploads, searchVideos, videoDetails, channelStats, videoLeaders, siteYoutube } from '../src/pipeline/youtube.js';

const [statePath = 'data/youtube-state.json', outPath = 'site/youtube.json'] = process.argv.slice(2);
const key = process.env.YOUTUBE_API_KEY;
const write = (p, o) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); };
const cfg = JSON.parse(fs.readFileSync('config/youtube.json', 'utf8'));
let S = {};
try { S = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch { /* first run */ }
S.channels ||= {}; S.videos ||= {}; S.cursor ||= 0;
const now = Date.now();
const pacificDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(now));
if (S.quota?.day !== pacificDay) S.quota = { day: pacificDay, units: 0 };
const due = (at, min) => !at || now - Date.parse(at) >= min * 60_000;
const log = (...a) => console.log('[youtube]', ...a);

if (!key) { log('YOUTUBE_API_KEY not set; skipped'); process.exit(0); }
const yt = youtubeClient(key);
const spent = () => S.quota.units + yt.units();

try {
  // 1. Channels: look up once a week (or when the list changes); unconfirmed ones are off in the config.
  const wanted = cfg.channels.filter((c) => c.enabled !== false);
  for (const c of wanted) {
    const have = S.channels[c.name];
    if (have && !due(have.checked_at, 7 * 24 * 60)) continue;
    const found = await resolveChannel(yt, c).catch((e) => { log(c.name, e.message); return null; });
    S.channels[c.name] = { ...(found || {}), found: !!found, checked_at: new Date(now).toISOString() };
  }
  for (const name of Object.keys(S.channels)) if (!wanted.some((c) => c.name === name)) delete S.channels[name];
  const meta = new Map(wanted.map((c) => [c.name, c]));
  const channels = Object.entries(S.channels).filter(([, c]) => c.found).map(([name, c]) => ({ ...c, name, group: meta.get(name).group, leader: meta.get(name).leader }));
  const official = new Set(channels.map((c) => c.id));

  // 2. Official uploads + refresh view counts, every 30 minutes.
  let newIds = [];
  if (due(S.channels_at, 30)) {
    for (const c of channels) {
      try { newIds.push(...(await latestUploads(yt, c.uploads, 8)).filter((id) => !S.videos[id])); } catch (e) { log(c.name, e.message); }
    }
    const refresh = Object.keys(S.videos);
    const fresh = await videoDetails(yt, [...new Set([...newIds, ...refresh])]);
    for (const v of fresh) S.videos[v.id] = { ...S.videos[v.id], ...v, official: official.has(v.channel_id) || S.videos[v.id]?.official };
    S.channels_at = new Date(now).toISOString();
    log(`channels: ${newIds.length} new, ${refresh.length} refreshed`);
  }

  // 3. One leader search, every 30 minutes, while the day's budget allows.
  const variants = Object.entries(cfg.searches).flatMap(([leader, qs]) => qs.map((q, i) => ({ leader, q, i })));
  if (due(S.search_at, 30) && spent() < 8_500 && variants.length) {
    const v = variants[S.cursor % variants.length];
    try {
      const ids = (await searchVideos(yt, v.q, { after: new Date(now - 9 * 3600_000).toISOString() })).filter((id) => !S.videos[id]);
      const det = await videoDetails(yt, ids);
      const need = [...new Set(det.map((d) => d.channel_id))];
      const subs = await channelStats(yt, need);
      for (const d of det) S.videos[d.id] = { ...d, official: official.has(d.channel_id), searched: true, channel_subs: subs.get(d.channel_id)?.subs ?? null };
      log(`search ${v.leader} #${v.i}: ${ids.length} new`);
    } catch (e) { log(`search ${v.leader} #${v.i}: ${e.message}`); }
    S.cursor = (S.cursor + 1) % variants.length;
    S.search_at = new Date(now).toISOString();
  }
} catch (e) {
  log('error', e.message);
} finally {
  S.quota.units = spent();
  // Keep three days of videos.
  for (const [id, v] of Object.entries(S.videos)) if (now - Date.parse(v.published_at) > 72 * 3600_000) delete S.videos[id];
  write(statePath, S);
}

const channels = Object.entries(S.channels).filter(([, c]) => c.found)
  .map(([name, c]) => { const m = cfg.channels.find((x) => x.name === name) || {}; return { ...c, name, group: m.group, leader: m.leader }; });
const vids = Object.values(S.videos).map((v) => ({ ...v, leaders: videoLeaders(v) }));
const site = siteYoutube({ channels, official: vids.filter((v) => v.official), about: vids.filter((v) => !v.official), now });
for (const k of ['from', 'about', 'channels']) site[k] = site[k].slice(0, 300);
write(outPath, site);
log(`site: ${site.from.length} from, ${site.about.length} about, ${site.channels.length} channels; units today ${S.quota.units}`);
