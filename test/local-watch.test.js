import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { grievance, statesFor } from '../src/pipeline/local-watch.js';
import { extractStates, STATES } from '../src/pipeline/classify.js';
import { pass, write } from '../scripts/local-watch.js';

const hit = (title, language = 'hi') => grievance({ title, language });

test('keeps protests and disputes in several languages', () => {
  for (const [t, l] of [['नोएडा: प्राधिकरण कार्यालय के बाहर दूसरे दिन भी किसानों का विरोध प्रदर्शन जारी', 'hi'], ['Noida News: प्राधिकरण दफ्तर पर तालाबंदी करने पहुंचे 200 पुलिस हिरासत में', 'hi'],
    ['उत्तराखंड: परिवहन निगम कर्मचारियों का कार्यबहिष्कार', 'hi'], ['8,200 bighas cleared, 1,145 families evicted at Dokania Grazing Reserve', 'en'], ['Fisherfolk protest against tender, Malpe port observes bandh', 'en'],
    ['রুবেল শেখের এনকাউন্টারের প্রতিবাদে ধর্মঘট', 'bn'], ['Medak | మెదక్ ఏరియా దవఖాన ఎదుట జర్నలిస్టుల ధర్నా', 'te']]) assert.ok(hit(t, l), t);
  assert.equal(hit('नोएडा: किसानों का विरोध प्रदर्शन जारी').kind, 'protest');
  assert.ok(hit('नोएडा: किसानों का विरोध प्रदर्शन जारी').groups.includes('Farmers and Land'));
});

test('leaves out exhibitions, jobs news, sport, foreign events and political jibes', () => {
  for (const [t, l] of [['31 तक चलेगी चित्रकला प्रदर्शनी', 'hi'], ['झारखंड में पुलिस की बंपर भर्ती: 5,975 पदों पर होगी बहाली', 'hi'], ['सपा टिकट की दावेदार 3 जनवरी को करेंगी शक्ति प्रदर्शन', 'hi'],
    ['क्यूबा के समर्थन में प्रदर्शन', 'hi'], ['बदमाशों की घेराबंदी, दो गिरफ्तार', 'hi'], ['India strike early in Test match', 'en'], ['Police arrest thief', 'en'], ['लालू के ‘हाउस अरेस्ट’ पर तेज प्रताप ने कांग्रेस को घेरा', 'hi']]) assert.equal(hit(t, l), null, t);
});

test('State comes from the headline, else from the feed; small UTs are recognised', () => {
  assert.deepEqual(statesFor('Bandh in Chandigarh', 'Punjab', extractStates), ['Chandigarh']);
  assert.deepEqual(statesFor('किसानों का धरना', 'Uttar Pradesh', extractStates), ['Uttar Pradesh']);
});

test('one pass: failures are isolated and backed off, duplicates dropped, output written', async () => {
  const now = Date.now(), at = new Date(now - 3600_000).toUTCString();
  const feeds = [{ id: 'a', name: 'A', url: 'https://a.example/x', language: 'hi', state: 'Bihar' }, { id: 'b', name: 'B', url: 'https://b.example/x', language: 'en', state: '' }];
  const read = async (f) => { if (f.id === 'b') throw new Error('HTTP 500'); return { items: [1, 2].map(() => ({ title: 'पटना में शिक्षकों का धरना', link: 'https://a.example/1', rawDate: at })) }; };
  const state = {};
  assert.deepEqual(await pass({ feeds, state, now, read }), { due: 2, read: 2, added: 1 });
  assert.equal(state.feeds.b.fails, 1);
  assert.equal((await pass({ feeds, state, now: now + 60_000, read })).due, 0);
  assert.equal((await pass({ feeds, state, now: now + 31 * 60_000, read })).added, 0);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
  write({ feeds, state, siteDir: dir, now });
  const day = state.stories[0].d.slice(0, 10);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'media', `local-${day}.json`), 'utf8')).stories.length, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'media', 'local-status.json'), 'utf8')).feeds[1].health, 'failing');
});

test('feed list is valid', () => {
  const { feeds } = JSON.parse(fs.readFileSync(new URL('../config/local-watch-feeds.json', import.meta.url), 'utf8'));
  const known = new Set([...STATES.map(([n]) => n), 'Chandigarh', 'Lakshadweep', 'Andaman and Nicobar Islands', 'Dadra and Nagar Haveli and Daman and Diu', '']);
  assert.equal(new Set(feeds.map((f) => f.id)).size, feeds.length);
  assert.equal(new Set(feeds.map((f) => f.url)).size, feeds.length);
  for (const f of feeds) { assert.ok(f.url.startsWith('https://'), f.id); assert.ok(known.has(f.state), f.state); }
});
