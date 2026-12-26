import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed } from '../src/lib/feed-parser.js';

const rss = (t) => `<?xml version="1.0"?><rss version="2.0"><channel><title>X</title><item><title>${t}</title><link>https://example.com/${t}</link></item></channel></rss>`;

test('a feed with a second document appended keeps the first document', () => {
  const p = parseFeed(rss('one') + rss('two'));
  assert.deepEqual(p.items.map((i) => i.title), ['one']);
});

test('junk before the XML is skipped', () => {
  const p = parseFeed('\ufeff  junk ' + rss('three'));
  assert.equal(p.items.length, 1);
});

test('genuinely broken XML still fails', () => {
  assert.throws(() => parseFeed('<rss><channel><item><title>x</title></channel>'));
});
