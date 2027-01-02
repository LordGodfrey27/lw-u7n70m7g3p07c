import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepTv, parseTrends, toneDays } from '../scripts/signals.js';
import { build, extras, tvRows } from '../scripts/narratives.js';

const now = Date.parse('2027-01-02T06:00:00Z'), video = (id, title, o = {}) => ({ id, title, channel_id: 'c1', published_at: '2027-01-02T05:00:00Z', views: 10, ...o });
const has = (t) => /delimitation/i.test(t);

test('only news channels count as TV, and all-day live streams are left out', () => {
  const yt = { channels: { 'Zee News': { id: 'c1' }, BJP: { id: 'c2' }, News24: { id: 'c3' } }, videos: Object.fromEntries([video('a', 'Delimitation row'), video('b', 'LIVE | A | B | C'), video('c', 'Party video', { channel_id: 'c2' }), video('d', 'Wrong channel', { channel_id: 'c3' }), video('e', 'x', { published_at: '2026-11-01T00:00:00Z' })].map((v) => [v.id, v])) };
  assert.deepEqual(Object.keys(keepTv({}, yt, [{ name: 'Zee News', group: 'news' }, { name: 'BJP', group: 'parties' }, { name: 'News24', group: 'news', tv: false }], now)), ['a']);
});
test('one channel counts once in three hours, and TV stays apart from reports', () => {
  const tv = { a: { t: 'Delimitation 1', c: 'Zee News', d: '2027-01-02T05:00:00Z', v: 5 }, b: { t: 'Delimitation 2', c: 'Zee News', d: '2027-01-02T05:10:00Z', v: 9 }, c: { t: 'Delimitation 3', c: 'OTV', d: '2027-01-02T05:10:00Z', v: 1 } };
  const r = tvRows(tv, has, now); assert.equal(r.length, 2); assert.equal(r.find((x) => x.o === 'Zee News').v, 9);
  const d = build([], { narratives: [{ k: 'D', n: 'D', match: 'delimitation', gq: 'secret' }] }, now, [], { tv, tv_from: '2027-01-01T06:00:00Z' });
  assert.equal(d.st.D[0][6], 2); assert.equal(d.hours.all.length, 0); assert.equal(d.tv, 1440); assert.equal(d.list[0].gq, undefined);
});
test('Google trending searches are read, and matched by the search or its news', () => {
  const xml = `<?xml version="1.0"?><rss version="2.0" xmlns:ht="x"><channel><title>t</title><item><title>gyanesh kumar</title><ht:approx_traffic>20,000+</ht:approx_traffic><link>https://x.test</link><pubDate>Sat, 2 Jan 2027 04:00:00 +0000</pubDate><ht:news_item><ht:news_item_title>Delimitation panel &amp; CEC</ht:news_item_title></ht:news_item></item></channel></rss>`;
  const t = parseTrends(xml, {}, now); assert.equal(t['gyanesh kumar'].n, 20000);
  assert.deepEqual(extras({ trends: t }, { k: 'D' }, has, [], new Set()).find, [['gyanesh kumar', 20000, '2027-01-02']]);
  assert.throws(() => parseTrends('<html>busy</html>', {}, now));
});
test('tone is averaged by day, and outlets in our feeds are not called wider coverage', () => {
  assert.deepEqual(toneDays({ timeline: [{ data: [{ date: '20270101T000000Z', value: -2 }, { date: '20270101T060000Z', value: -4 }, { date: '20270102T000000Z', value: 0 }] }] }), [['2027-01-01', -3]]);
  const x = extras({ gdelt: { D: { at: now, tone: [['a', -1], ['b', -3], ['c', -3]], sites: ['ndtv.com', 'hindi.ndtv.com', 'moneycontrol.com'] } } }, { k: 'D' }, has, [], new Set(['ndtv.com']));
  assert.deepEqual(x.tone, [-3, -1]); assert.deepEqual(x.wide, [3, 1, ['moneycontrol.com']]);
});
