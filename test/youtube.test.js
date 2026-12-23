import { test } from 'node:test';
import assert from 'node:assert/strict';
import { youtubeClient, resolveChannel, siteYoutube, videoLeaders, videoRecord } from '../src/pipeline/youtube.js';

const now = Date.parse('2026-12-20T12:00:00Z');
const vid = (id, ch, title, hoursAgo, views, extra = {}) => ({ ...videoRecord({ id, snippet: { title, channelId: ch, channelTitle: ch, publishedAt: new Date(now - hoursAgo * 3600_000).toISOString() }, statistics: { viewCount: String(views) }, contentDetails: { duration: 'PT5M' } }), ...extra });

test('leaders are matched on the title, not on cricket at the Modi Stadium', () => {
  assert.deepEqual(videoLeaders(vid('a', 'x', 'PM Modi addresses rally', 1, 10)), ['modi']);
  assert.deepEqual(videoLeaders(vid('b', 'x', 'IND vs SL live from Narendra Modi Stadium', 1, 10)), []);
  assert.deepEqual(videoLeaders(vid('c', 'x', 'पीयूष गोयल ने कहा', 1, 10)), ['goyal']);
});

test('site lists: own channels, videos about the leaders from others, and other channels', () => {
  const channels = [{ id: 'modi', title: 'Narendra Modi', group: 'leaders', leader: 'modi', subs: 3e7 }, { id: 'aaj', title: 'Aaj Tak', group: 'news', subs: 7e7 }];
  const official = [vid('1', 'modi', 'PM speech in Bengaluru', 2, 5000), vid('2', 'aaj', 'Amit Shah on SIR', 3, 9000), vid('3', 'aaj', 'Weather update', 1, 100), vid('old', 'modi', 'Old', 100, 1)]
    .map((v) => ({ ...v, leaders: videoLeaders(v) }));
  const about = [vid('4', 'small', 'Modi ji shorts', 1, 900000, { channel_subs: 500 }), vid('5', 'big', 'Sitharaman on GST', 4, 20000, { channel_subs: 2e6 })]
    .map((v) => ({ ...v, leaders: videoLeaders(v) }));
  const s = siteYoutube({ channels, official, about, now });
  assert.deepEqual(s.from.map((v) => v.id), ['1']);
  assert.deepEqual(s.about.map((v) => v.id).sort(), ['2', '5']); // tiny channel (under 15,000 subscribers) dropped
  assert.deepEqual(s.channels.map((v) => v.id).sort(), ['2', '3']);
  assert.equal(s.from[0].by, 'modi');
});

test('a squatted or tiny handle is not accepted as the official channel', async () => {
  const calls = [];
  const fetchImpl = async (u) => {
    calls.push(u.pathname + u.search);
    const q = u.searchParams;
    const body = u.pathname.endsWith('/channels') && q.get('forHandle') ? { items: [{ id: 'fan', snippet: { title: 'NS Fan page' }, statistics: { subscriberCount: '529' } }] }
      : u.pathname.endsWith('/search') ? { items: [{ snippet: { channelId: 'real' } }] }
        : { items: [{ id: 'real', snippet: { title: 'Nirmala Sitharaman' }, statistics: { subscriberCount: '250000' }, contentDetails: { relatedPlaylists: { uploads: 'UUreal' } } }] };
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  };
  const yt = youtubeClient('k', { fetchImpl });
  const c = await resolveChannel(yt, { name: 'Nirmala Sitharaman', handles: ['nsitharaman'] });
  assert.equal(c.id, 'real');
  assert.equal(yt.units(), 102);
});
