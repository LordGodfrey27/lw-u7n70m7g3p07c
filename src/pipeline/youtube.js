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

/** Find a channel: by @handle first (1 unit), else by name (search, 100 units). */
export async function resolveChannel(yt, { name, handles = [] }) {
  for (const h of handles) {
    const r = await yt.call('channels', { part: 'snippet,statistics,contentDetails', forHandle: `@${h}` });
    if (r.items?.length) return channelInfo(r.items[0], `handle @${h}`);
  }
  const s = await yt.call('search', { part: 'snippet', type: 'channel', q: name, regionCode: 'IN', maxResults: 3 });
  const id = s.items?.[0]?.snippet?.channelId || s.items?.[0]?.id?.channelId;
  if (!id) return null;
  const r = await yt.call('channels', { part: 'snippet,statistics,contentDetails', id });
  return r.items?.length ? channelInfo(r.items[0], `search "${name}"`) : null;
}
const channelInfo = (c, how) => ({ id: c.id, title: c.snippet?.title, handle: c.snippet?.customUrl || null, subs: Number(c.statistics?.subscriberCount || 0),
  hidden_subs: !!c.statistics?.hiddenSubscriberCount, uploads: c.contentDetails?.relatedPlaylists?.uploads, found_by: how });

/** Latest uploads of a channel (1 unit). */
export async function latestUploads(yt, uploadsPlaylist, max = 15) {
  const r = await yt.call('playlistItems', { part: 'contentDetails', playlistId: uploadsPlaylist, maxResults: max });
  return (r.items || []).map((i) => i.contentDetails?.videoId).filter(Boolean);
}

/** Videos about a leader from the last few hours (100 units). */
export async function searchVideos(yt, q, { after, order = 'viewCount', max = 50 } = {}) {
  const r = await yt.call('search', { part: 'snippet', type: 'video', q, regionCode: 'IN', order, publishedAfter: after, maxResults: max, safeSearch: 'none' });
  return (r.items || []).map((i) => i.id?.videoId).filter(Boolean);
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
    text: `${s.title || ''}\n${(s.description || '').slice(0, 600)}\n${(s.tags || []).join(' ')}`,
  };
}

/** Which of the five leaders a video is really about (by name in its title, description or tags). */
export const videoLeaders = (v) => leadersIn(v.text);

/** Views per hour since upload: the "trending" measure. */
export const velocity = (v, now = Date.now()) => v.views / Math.max(1, (now - Date.parse(v.published_at)) / 3600_000);
