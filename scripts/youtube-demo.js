// One-off YouTube fetch for the demo: confirm the official channels, take their latest uploads, and run every
// leader search variant once. Writes youtube-demo.json. Uses about 2,000 of the 10,000 daily quota units.
import fs from 'node:fs';
import { youtubeClient, resolveChannel, latestUploads, searchVideos, videoDetails, channelStats, videoLeaders, velocity } from '../src/pipeline/youtube.js';

const key = process.env.YOUTUBE_API_KEY;
if (!key) { console.error('YOUTUBE_API_KEY not set'); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync('config/youtube.json', 'utf8'));
const yt = youtubeClient(key);
const out = { fetched_at: new Date().toISOString(), channels: [], official: [], about: [], searches: [], errors: [] };

for (const c of cfg.channels) {
  try {
    const ch = await resolveChannel(yt, c);
    out.channels.push({ ...c, found: ch });
    console.log(`${c.name}: ${ch ? `${ch.title} (${ch.handle}, ${ch.subs} subs, ${ch.found_by})` : 'NOT FOUND'}`);
  } catch (e) { out.errors.push(`${c.name}: ${e.message}`); console.log(`${c.name}: ERROR ${e.message}`); if (e.status === 403) break; }
}
const official = out.channels.filter((c) => c.found);
const ids = [];
for (const c of official) { try { ids.push(...await latestUploads(yt, c.found.uploads, 12)); } catch (e) { out.errors.push(`${c.name} uploads: ${e.message}`); } }
const offIds = new Set(official.map((c) => c.found.id));
const groupOf = new Map(official.map((c) => [c.found.id, c.group]));
out.official = (await videoDetails(yt, ids)).map((v) => ({ ...v, group: groupOf.get(v.channel_id), leaders: videoLeaders(v) }));

const after = new Date(Date.now() - 24 * 3600_000).toISOString(); // demo: last 24 hours
const found = new Map();
for (const [leader, variants] of Object.entries(cfg.searches)) {
  for (const [i, q] of variants.entries()) {
    try {
      const r = await searchVideos(yt, q, { after });
      out.searches.push({ leader, variant: i, results: r.length });
      for (const id of r) { if (!found.has(id)) found.set(id, new Set()); found.get(id).add(leader); }
      console.log(`search ${leader} #${i}: ${r.length}`);
    } catch (e) { out.errors.push(`search ${leader} #${i}: ${e.message}`); console.log(`search ${leader} #${i}: ERROR ${e.message}`); }
  }
}
const about = (await videoDetails(yt, [...found.keys()])).filter((v) => !offIds.has(v.channel_id));
const subs = await channelStats(yt, [...new Set(about.map((v) => v.channel_id))]);
out.about = about.map((v) => ({ ...v, searched_for: [...found.get(v.id)], leaders: videoLeaders(v), channel_subs: subs.get(v.channel_id)?.subs ?? null, vph: Math.round(velocity(v)) }));
out.units = yt.units();
for (const v of [...out.official, ...out.about]) delete v.text;
fs.writeFileSync('youtube-demo.json', JSON.stringify(out));
console.log(`official videos ${out.official.length}, about ${out.about.length}, units ${out.units}, errors ${out.errors.length}`);
