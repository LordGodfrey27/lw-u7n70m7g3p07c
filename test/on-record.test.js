import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from '../scripts/on-record.js';

const s = (k, h, o = ['toi-india'], l = 'en') => ({ k, h, o, l, d: '2027-01-02T06:00:00.000Z', u: `https://x.test/${k}` });
const run = (list, config = {}) => build([{ stories: list }], config, Date.parse('2027-01-02T07:00:00Z'));

test('a statement is credited to the person who made it', () => {
  const r = run([s('a', 'Rahul Gandhi accuses Centre of ignoring rail safety'), s('b', 'मायावती ने कहा, बसपा अकेले चुनाव लड़ेगी', ['aajtak'], 'hi')]).rows;
  assert.deepEqual(r.map((x) => x.l).sort(), ['my', 'rg']); assert.equal(r[0].tm, '11:30');
});
test('something said to or about a leader is not credited to that leader', () => {
  assert.equal(run([s('a', "'Only Calendar Has Changed': Amit Thackeray's New Year Letter To Modi Flags Maharashtra's Problems"), s('b', 'Crowd gathers for Modi rally'), s('c', 'Udhayanidhi Stalin denies insulting Congress MLA'), s('d', 'Sanjay Nishad Dismisses Speculation Over Meeting Akhilesh Yadav, Rules Out Alliance With SP')]).rows.length, 0);
});
test('the same statement from two outlets is one row, and a dropped key stays out', () => {
  const two = [s('a', 'Amit Shah slams Congress over delimitation remarks'), s('b', 'Amit Shah slams Congress over remarks on delimitation', ['hindu-national'])];
  const r = run(two).rows; assert.equal(r.length, 1); assert.deepEqual(r[0].o.sort(), ['The Hindu', 'Times of India']);
  assert.equal(run([two[0]], { drop: ['a'] }).rows.length, 0);
});
test('the page reads the file this script writes, and is not indexed', () => {
  const html = fs.readFileSync('src/web/on-record.html', 'utf8'); assert.match(html, /on-record\.json/); assert.match(html, /noindex/);
});
