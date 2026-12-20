// YouTube for Live Wire, via the official YouTube Data API v3 (key: YOUTUBE_API_KEY).
// Two parts: (1) the official channels' own uploads; (2) videos about the five leaders from any other channel, found
// with search. Search costs 100 quota units a call, everything else 1, against a free 10,000 a day (reset midnight Pacific).
import { leadersIn } from '../lib/leaders.js';

const BASE = 'https://www.googleapis.com/youtube/v3/';
export const COST = { search: 100, channels: 1, playlistItems: 1, videos: 1 };

export function youtubeClient(key, { fetchImpl = fetch, timeoutMs = 20_000 } = {}) {
  let units = 0;
  async function call(path, params) {
    const u = new URL(path, BASE);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
    u.searchParams.set('key', key);
    units += COST[path] || 1;
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(u, { signal: ctl.signal, headers: { accept: 'application/json' } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const reason = body?.error?.errors?.[0]?.reason || body?.error?.status || res.status;
        const err = new Error(`YouTube ${path}: ${res.status} ${reason}`); err.status = res.status; err.reason = reason; throw err;
      }
      return body;
    } finally { clearTimeout(t); }
  }
  return { call, units: () => units };
}

/** Find a channel: by @handle first (1 unit), else by name (search, 100 units). A handle that turns out to be a tiny
 *  or unrelated channel (fan pages, squatted names) is not accepted. */
const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['official', 'india', 'the', 'party'].includes(w));
const nameFits = (title, name) => { const t = new Set(words(title)); return words(name).some((w) => t.has(w)); };
export async function resolveChannel(yt, { name, handles = [], search, min_subs: minSubs = 10_000 }, { allowSearch = true } = {}) {
  for (const h of handles) {
    const r = await yt.call('channels', { part: 'snippet,statistics,contentDetails', forHandle: `@${h}` });
    const c = r.items?.[0];
    if (c && Number(c.statistics?.subscriberCount || 0) >= minSubs && (nameFits(c.snippet?.title, name) || minSubs < 10_000)) return channelInfo(c, `handle @${h}`);
  }
  if (!allowSearch) return undefined; // not found by handle; look up by name on a later run
  const s = await yt.call('search', { part: 'snippet', type: 'channel', q: search || name, regionCode: 'IN', maxResults: 5 });
  const ids = (s.items || []).map((i) => i.snippet?.channelId || i.id?.channelId).filter(Boolean);
  if (!ids.length) return null;
  const r = await yt.call('channels', { part: 'snippet,statistics,contentDetails', id: ids.join(',') });
  const best = (r.items || []).filter((c) => nameFits(c.snippet?.title, name) && Number(c.statistics?.subscriberCount || 0) >= 1_000 && !/\bfan\b/i.test(c.snippet?.title))
    .sort((a, b) => Number(b.statistics.subscriberCount) - Number(a.statistics.subscriberCount))[0];
  return best ? channelInfo(best, `search "${search || name}"`) : null;
}
const channelInfo = (c, how) => ({ id: c.id, title: c.snippet?.title, handle: c.snippet?.customUrl || null, subs: Number(c.statistics?.subscriberCount || 0),
  hidden_subs: !!c.statistics?.hiddenSubscriberCount, uploads: c.contentDetails?.relatedPlaylists?.uploads, found_by: how });

/** Latest uploads of a channel (1 unit). */
export async function latestUploads(yt, uploadsPlaylist, max = 15) {
  const r = await yt.call('playlistItems', { part: 'contentDetails', playlistId: uploadsPlaylist, maxResults: max });
  return (r.items || []).map((i) => i.contentDetails?.videoId).filter(Boolean);
}

/** Videos about a leader from the last few hours (100 units). */
export async function searchVideos(yt, q, { after, order = 'viewCount', max = 50, pages = 1 } = {}) {
  const ids = [];
  let pageToken;
  for (let p = 0; p < pages; p++) {
    const r = await yt.call('search', { part: 'snippet', type: 'video', q, regionCode: 'IN', order, publishedAfter: after, maxResults: max, safeSearch: 'none', pageToken });
    ids.push(...(r.items || []).map((i) => i.id?.videoId).filter(Boolean));
    pageToken = r.nextPageToken;
    if (!pageToken || (r.items || []).length < max) break;
  }
  return ids;
}

/** Full details for videos, 50 per call (1 unit each). */
export async function videoDetails(yt, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await yt.call('videos', { part: 'snippet,statistics,contentDetails,liveStreamingDetails', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
    out.push(...(r.items || []).map(videoRecord));
  }
  return out;
}
export async function channelStats(yt, ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const r = await yt.call('channels', { part: 'snippet,statistics', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
    for (const c of r.items || []) out.set(c.id, { title: c.snippet?.title, subs: Number(c.statistics?.subscriberCount || 0), handle: c.snippet?.customUrl || null });
  }
  return out;
}

const dur = (iso) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || ''); return m ? ((+m[1] || 0) * 86400) + ((+m[2] || 0) * 3600) + ((+m[3] || 0) * 60) + (+m[4] || 0) : null; };
export function videoRecord(v) {
  const s = v.snippet || {}, st = v.statistics || {};
  const th = s.thumbnails || {};
  return {
    id: v.id, title: s.title, channel_id: s.channelId, channel: s.channelTitle, published_at: s.publishedAt,
    thumb: (th.medium || th.high || th.default || {}).url || null, lang: s.defaultAudioLanguage || s.defaultLanguage || null,
    views: Number(st.viewCount || 0), likes: st.likeCount != null ? Number(st.likeCount) : null, comments: st.commentCount != null ? Number(st.commentCount) : null,
    seconds: dur(v.contentDetails?.duration), live: s.liveBroadcastContent && s.liveBroadcastContent !== 'none' ? s.liveBroadcastContent : null,
    text: `${s.title || ''}\n${(s.description || '').slice(0, 300)}`, // tags and long descriptions are too loose for matching
  };
}

/** Which of the five leaders a video is really about (by name in its title, description or tags). */
export const videoLeaders = (v) => leadersIn(v.text);

/** Views per hour since upload: the "trending" measure. */
export const velocity = (v, now = Date.now()) => v.views / Math.max(1, (now - Date.parse(v.published_at)) / 3600_000);

/** What the site shows: three lists, small enough to publish every few minutes. */
export function siteYoutube({ channels, official, about, now = Date.now(), maxAgeHours = 72 }) {
  const fresh = (v) => now - Date.parse(v.published_at) <= maxAgeHours * 3600_000;
  const slim = (v, extra = {}) => ({ id: v.id, t: v.title, c: v.channel, cid: v.channel_id, at: v.published_at, th: v.thumb, v: v.views, l: v.likes,
    s: v.seconds, live: v.live || undefined, vph: Math.round(velocity(v, now)), ld: v.leaders?.length ? v.leaders : undefined, ...extra });
  const byId = new Map(channels.map((c) => [c.id, c]));
  const offIds = new Set(channels.map((c) => c.id));
  const from = official.filter((v) => fresh(v) && byId.get(v.channel_id)?.leader) // the leaders' own channels and their ministries
    .map((v) => slim(v, { by: byId.get(v.channel_id)?.leader, g: byId.get(v.channel_id)?.group }));
  const seen = new Set();
  const aboutList = [...official.filter((v) => ['news', 'parties'].includes(byId.get(v.channel_id)?.group) && v.leaders?.length)
    .map((v) => ({ ...v, channel_subs: byId.get(v.channel_id)?.subs })), ...about]
    .filter((v) => fresh(v) && v.leaders?.length && (!offIds.has(v.channel_id) || ['news', 'parties'].includes(byId.get(v.channel_id)?.group)))
    .filter((v) => (v.channel_subs ?? 0) >= 25_000) // drop tiny channels: mostly clickbait and re-uploads
    .filter((v) => !seen.has(v.id) && seen.add(v.id))
    .map((v) => slim(v, { cs: v.channel_subs }));
  const chans = official.filter((v) => fresh(v) && !byId.get(v.channel_id)?.leader) // parties, news channels, Sansad TV, PIB, MyGov
    .map((v) => slim(v, { g: byId.get(v.channel_id)?.group }));
  const order = (a, b) => Date.parse(b.at) - Date.parse(a.at);
  return { updated_at: new Date(now).toISOString(), from: from.sort(order), about: aboutList.sort(order), channels: chans.sort(order),
    channel_list: channels.map((c) => ({ id: c.id, name: c.title, handle: c.handle, subs: c.subs, group: c.group, leader: c.leader })) };
}
