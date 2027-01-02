import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyEdits } from '../scripts/claude-desk.js';
import { matcher } from '../scripts/narratives.js';
import { applyNarratives, applyRecord, dueNarratives, V } from '../scripts/desk-ai.js';
import { build } from '../scripts/on-record.js';

const st = (k, h, o) => ({ k, h, o: [o], d: '2027-01-02T06:00:00.000Z', u: `https://x.test/${k}`, l: 'en' });
const stories = [...Array.from({ length: 6 }, (_, i) => st(`20270102-dam-${i}`, `Tunnel collapse probe ordered ${i}`, `o${i}`)), ...Array.from({ length: 94 }, (_, i) => st(`20270102-other-${i}`, `Other headline ${i}`, 'z'))];
const base = () => ({ narratives: { narratives: [{ k: 'D', n: 'Delimitation', a: 'n', p: ['A', 'b'], q: ['C', 'd'], f: ['1', '2', '3'], match: 'delimitation' }] }, record: { drop: [], x: [], pm: [] }, state: {}, data: { at: '2027-01-02T07:00:00.000Z', shown: [], rows: [], stories }, now: new Date('2027-01-02T07:05:00Z') });
const fresh = { k: 'tunnel', n: 'Tunnel collapse', a: 't', p: ['Opposition', 'Safety was ignored.'], q: ['State', 'A probe is on.'], f: ['It began today.', 'Who approved it.', 'The report.'], match: 'tunnel collapse', gq: 'tunnel collapse probe', w: ['एक', 'दो', 'तीन', 'चार', 'पांच'] };

test('a good answer updates text, stamps the time and adds a new narrative', () => {
  const r = applyEdits({ narratives: [{ k: 'D', f: ['a', 'b', 'c'] }], new: [fresh] }, base());
  assert.deepEqual(r.errors, []); assert.equal(r.narratives.narratives.length, 2); assert.match(r.narratives.narratives[0].as_of, /^2 Jan, 12:35/);
});
test('too broad, too thin, broken or private answers are refused', () => {
  const e = (x) => applyEdits(x, base()).errors.join(' ');
  assert.match(e({ new: [{ ...fresh, match: 'headline' }] }), /too broad/); assert.match(e({ new: [{ ...fresh, match: 'zebra' }] }), /only 0 stories/); assert.match(e({ new: [{ ...fresh, match: '(' }] }), /not valid/);
  assert.match(e({ narratives: [{ k: 'D', f: ['Note for Sir', 'b', 'c'] }] }), /office names/); assert.equal(e({ narratives: [{ k: 'D', f: ['The SIR of voter rolls', 'b', 'c'] }] }), '');
  assert.match(e({ retire: ['D'] }), /chosen by the owner/); assert.match(e({ record: { drop: ['made-up'] } }), /unknown key/);
  assert.match(e({ record: { add: [{ k: 'made-up', l: 'rg', ty: 'Stand', tp: 'x', s: 'y' }] } }), /unknown story/);
});
test('an added statement takes its link, outlet and time from the story', () => {
  const r = applyEdits({ record: { add: [{ k: '20270102-dam-1', l: 'rg', ty: 'Demand', tp: 'Safety', s: 'Tunnel की जांच हो' }] } }, base());
  const row = build([{ stories }], r.record, Date.parse('2027-01-02T07:00:00Z')).rows.find((x) => x.l === 'rg');
  assert.equal(row.u, 'https://x.test/20270102-dam-1'); assert.equal(row.tm, '11:30'); assert.equal(row.h, 'Tunnel की जांच हो'); assert.equal(row.s, 'Tunnel collapse probe ordered 1'); assert.equal(row.cd, 1);
});
test('regional-language words count towards a narrative', () => {
  const t = matcher({ match: 'delimitation', also: 'മണ്ഡലപുനർനിർണയ', not: 'ward' });
  assert.ok(t('മണ്ഡലപുനർനിർണയ കമ്മിഷനായി')); assert.ok(!t('ward delimitation notice'));
});
test('a figure that is not in the headline is refused in an added statement', () => {
  assert.match(applyEdits({ record: { add: [{ k: '20270102-dam-1', l: 'rg', ty: 'Demand', tp: 'Safety', s: '900 करोड़ दें' }] } }, base()).errors.join(' '), /figure/);
});
test('the newer summary is shown, and the backup AI waits after a Claude run', () => {
  const now = Date.parse('2027-01-02T08:00:00Z'), ai = { p: ['x', 'backup'], q: ['y', 'z'], f: ['1', '2', '3'], sa: 'x' };
  const data = { generated_at: new Date(now).toISOString(), st: { D: [[5, 'a', 'o', 'u1'], [6, 'b', 'o', 'u2'], [7, 'c', 'o', 'u3']] }, list: [{ k: 'D', n: 'Delimitation', p: ['x', 'claude'], q: ['y', 'z'], f: ['1', '2', '3'], as_of_utc: '2027-01-02T07:00:00Z' }] };
  const shown = (at) => applyNarratives(data, { rows: {}, nar: { D: { ...ai, v: V, at: Date.parse(at) } } }).list[0].p[1];
  assert.equal(shown('2027-01-02T06:00:00Z'), 'claude'); assert.equal(shown('2027-01-02T07:30:00Z'), 'backup');
  assert.equal(dueNarratives(data, { nar: {}, tried: {} }, now).length, 0); assert.equal(dueNarratives(data, { nar: {}, tried: {} }, now + 4 * 36e5).length, 1);
  assert.equal(applyRecord({ rows: [{ k: 'a', cd: 1, h: 'mine' }] }, { rows: { a: { ok: false } } }).rows[0].h, 'mine');
});
test('every big story must be decided, a narrative can be widened, and notes need five lines', () => {
  const b = base(); b.data.must = ['big-1']; b.data.big = { 'big-1': ['Tunnel collapse probe ordered 1'] };
  assert.match(applyEdits({}, b).errors.join(' '), /undecided big stories.*big-1/);
  assert.deepEqual(applyEdits({ skip: ['big-1'] }, b).state.skipped, ['big-1']);
  const w = applyEdits({ widen: [{ k: 'D', add: 'tunnel collapse' }] }, b); assert.deepEqual(w.errors, []); assert.equal(w.narratives.narratives[0].match, 'delimitation|tunnel collapse');
  assert.match(applyEdits({ skip: ['big-1'], narratives: [{ k: 'D', w: ['x'] }] }, b).errors.join(' '), /5 lines/);
});

test('headlines are sorted by side, and a critical one needs a line that matches its headline', () => {
  const b = () => ({ ...base(), data: { ...base().data, sort: { D: { aa: 'Party slams delimitation panel', bb: 'Panel meets' } } } });
  const good = { sort: { D: { who: ['Government', 'Critics'], t: ['The panel'], s: { aa: ['B0', 'A party criticised the panel.'], bb: 'A0' } } } }, r = applyEdits(good, b());
  assert.deepEqual(r.errors, []); assert.equal(r.sides.D.s.aa, 'B0:A party criticised the panel.'); assert.equal(r.sides.D.s.bb, 'A0');
  const e = (s, x = {}) => applyEdits({ sort: { D: { ...good.sort.D, s, ...x } } }, b()).errors.join(' ');
  assert.match(e({ aa: 'B0' }), /needs one line/); assert.match(e({ aa: 'A4' }), /subject number/); assert.match(e({ zz: 'A0' }), /unknown story/); assert.match(e({ aa: ['B0', '45 leaders criticised it.'] }), /figure/);
  assert.match(applyEdits({ sort: { D: { t: ['Renamed'], s: {} } } }, { ...b(), sides: r.sides }).errors.join(' '), /keep the old subjects/);
  const later = applyEdits({}, { ...b(), sides: r.sides, now: new Date('2027-01-20T07:05:00Z') }); assert.deepEqual(later.sides.D.s, {});
});
