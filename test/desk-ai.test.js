import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyNarratives, applyRecord, dueNarratives, figuresOk, hinglishOk, runDeskAi, V } from '../scripts/desk-ai.js';

const now = Date.parse('2027-01-02T12:00:00Z'), names = { rg: ['Rahul Gandhi', 'LoP', 'Congress'], as: ['Amit Shah', 'HM', 'BJP'], ng: ['Nitin Gadkari', 'Minister', 'BJP'] };
const row = (k, l, s, h = 10) => ({ k, l, s, at: new Date(now - (20 - h) * 36e5).toISOString(), d: '2027-01-02', tm: '10:00', ty: 'Stand', tp: 'Other', o: ['X'], u: `https://x.test/${k}`, ks: [k] });
const llmOf = (answers) => ({ available: true, asked: [], async structured(q) { this.asked.push(q.purpose); const a = answers[q.purpose]; if (!a) throw new Error('down'); return { value: typeof a === 'function' ? a(JSON.parse(q.user)) : a }; } });
const empty = { generated_at: new Date(now).toISOString(), list: [], st: {} };
const go = (o) => runDeskAi({ narratives: empty, pool: [], names, now, log: () => {}, state: {}, record: { rows: [] }, ...o });

test('a figure that is not in the headline is refused', () => {
  assert.ok(figuresOk('₹2762 crore मिले', 'Centre releases ₹2,762 crore')); assert.ok(!figuresOk('₹3,000 crore मिले', 'Centre releases ₹2,762 crore'));
});
test('wrong speakers are dropped, invented figures ignored, replies need another party and a later time', async () => {
  const a = row('a', 'rg', 'Rahul Gandhi says panel is unfair', 5), b = row('b', 'as', 'Amit Shah rejects Rahul charge on panel'), c = row('c', 'ng', 'Letter to Gadkari flags road deaths'), state = {};
  await go({ state, record: { rows: [a, b, c] }, pool: [b, a], llm: llmOf({ on_record_check: (q) => ({ items: q.check.map((x) => x.headline.startsWith('Letter') ? { id: x.id, ok: false, line: '' }
    : x.speaker === 'Amit Shah' ? { id: x.id, ok: true, line: 'Panel पर लगे आरोप को reject किया।', reply_to: q.recent.find((r) => r.speaker === 'Rahul Gandhi').id, issue: 'Panel' }
      : { id: x.id, ok: true, line: '45 लाख नाम हटने का आरोप लगाया।', reply_to: q.recent.find((r) => r.speaker === 'Amit Shah').id, issue: 'Panel' }) }) }) });
  const d = applyRecord({ rows: [a, b, c], drop: [] }, state);
  assert.deepEqual(d.rows.map((r) => r.k), ['a', 'b']); assert.ok(d.drop.includes('c')); assert.equal(d.rows[0].h, undefined); assert.match(d.rows[1].h, /reject/);
  assert.deepEqual(d.x, [{ t: 'Panel', a: 'a', au: a.u, b: 'b', bu: b.u }]);
});
test('a promise needs a real future date that the headline mentions', async () => {
  const a = row('a', 'ng', 'Barrier-free tolling by March 2027: Gadkari'), b = row('b', 'ng', 'Gadkari says roads will improve'), state = {};
  await go({ state, record: { rows: [a, b] }, llm: llmOf({ on_record_check: (q) => ({ items: q.check.map((x) => ({ id: x.id, ok: true, line: 'Roads पर बात कही गई।', due: '2027-03-31', promise: 'Barrier-free tolling', verify: 'लागू हुआ या नहीं' })) }) }) });
  assert.deepEqual(applyRecord({ rows: [a, b] }, state).pm.map((p) => p.i), ['a']);
});
test('a narrative summary is refreshed, off-topic stories leave, and a failed call keeps the old text', async () => {
  const st = { D: Array.from({ length: 10 }, (_, i) => [i * 10, `Panel story ${i}`, 'X', `https://x.test/${i}`]) }, data = { ...empty, list: [{ k: 'D', n: 'Panel', p: ['A', 'old'], q: ['B', 'old'], f: ['a', 'b', 'c'] }], st };
  const good = { off: [3], p: ['Congress', 'The panel is unfair.'], q: ['Government', 'It follows past practice.'], moved: 'The panel met again.', open: 'Nothing specific in the headlines.', next: 'No date in the headlines.' };
  const state = {}; await go({ narratives: data, state, llm: llmOf({ narrative: good }) });
  const out = applyNarratives(data, state); assert.equal(out.list[0].p[1], 'The panel is unfair.'); assert.ok(out.list[0].sa); assert.equal(out.st.D.length, 9);
  assert.equal(dueNarratives(data, state, now).length, 0);
  const s2 = {}; await go({ narratives: data, state: s2, llm: llmOf({ narrative: { ...good, moved: 'The panel met 999 people.' } }) }); assert.equal(applyNarratives(data, s2).list[0].p[1], 'old');
  const s3 = {}; await go({ narratives: data, state: s3, llm: llmOf({}) }); assert.equal(applyNarratives(data, s3).list[0].p[1], 'old');
});
test('never more than five AI calls in a run', async () => {
  const list = 'ABCDEFGH'.split('').map((k) => ({ k, n: k })), st = Object.fromEntries(list.map((n) => [n.k, Array.from({ length: 5 }, (_, i) => [i, 'h', 'X', `https://x.test/${n.k}${i}`])]));
  const llm = llmOf({}); await go({ narratives: { ...empty, list, st }, llm }); assert.equal(llm.asked.length, 5);
});
test('romanised Hindi is refused, and an earlier reply is kept when new headlines do not repeat it', async () => {
  assert.ok(hinglishOk('D.K. Shivakumar ने Drought Relief को कम बताया।')); assert.ok(!hinglishOk('Shivakumar ne drought relief ko kam bataya.'));
  const st = { D: Array.from({ length: 6 }, (_, i) => [i * 10, `Panel story ${i}`, 'X', `https://x.test/${i}`]) }, none = 'No reply found in the Live Wire headlines.';
  const ans = { off: [], p: ['Critics', 'The panel is unfair.'], q: [none, none], moved: 'The panel met again.', open: 'Nothing specific in the headlines.', next: 'No date in the headlines.' };
  for (const [old, want] of [[['Government', 'It is fair.'], ['Government', 'It is fair.']], [['Critics', none], ['Other side', none]]]) {
    const data = { ...empty, list: [{ k: 'D', n: 'Panel', p: ['A', 'old'], q: old, f: ['a', 'b', 'c'] }], st }, state = {};
    await go({ narratives: data, state, llm: llmOf({ narrative: ans }) }); assert.deepEqual(applyNarratives(data, state).list[0].q, want);
  }
});
test('the stronger model answers first and the usual one steps in when it fails', async () => {
  const rec = { rows: [row('a', 'rg', 'Rahul Gandhi says panel is unfair')] }, a = { on_record_check: (q) => ({ items: [{ id: q.check[0].id, ok: true, line: 'Panel को unfair बताया गया।' }] }) };
  const best = llmOf(a), usual = llmOf(a); await go({ record: rec, llm: usual, best }); assert.deepEqual([best.asked[0], usual.asked.length], ['on_record_check', 1]);
  const down = llmOf({}), s = {}; await go({ record: rec, llm: usual, best: down, state: s }); assert.ok(usual.asked.includes('on_record_check')); assert.ok(s.rows.a.ok);
});
test('a reply must come from another party, later, and is looked for only once', async () => {
  const a = row('a', 'as', 'Amit Shah says Congress insulted tribals', 2), b = row('b', 'rg', 'Rahul Gandhi rejects Shah charge on tribals', 6), c = row('c', 'ng', 'Gadkari backs Shah on tribals', 7), state = { rows: { a: { ok: true }, b: { ok: true }, c: { ok: true } }, looked: ['a'], v: V };
  const llm = llmOf({ on_record_replies: (q) => ({ pairs: q.new.map((n) => ({ new: n.id, earlier: q.earlier.find((e) => e.speaker === 'Amit Shah').id, matter: 'Tribal charge' })) }) });
  await go({ state, record: { rows: [a, b, c] }, pool: [c, b, a], llm }); await go({ state, record: { rows: [a, b, c] }, pool: [c, b, a], llm });
  assert.deepEqual(applyRecord({ rows: [a, b, c] }, state).x.map((x) => [x.a, x.b]), [['a', 'b']]); assert.equal(llm.asked.filter((p) => p === 'on_record_replies').length, 1);
});
