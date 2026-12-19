import test from 'node:test';
import assert from 'node:assert/strict';
import { runPro, membersFromLinks, briefText } from '../src/pipeline/pro.js';
import { openDb, migrate } from '../src/db/index.js';

const DAY = 86400_000;

test('membership chains renewals from Razorpay paid links and ignores other links', () => {
  const t0 = Date.UTC(2026, 0, 1) / 1000;
  const links = [
    { status: 'paid', updated_at: t0, notes: { product: 'livewire_pro', tg_id: '7' } },
    { status: 'paid', updated_at: t0 + 300 * 86400, notes: { product: 'livewire_pro', tg_id: '7' } }, // early renewal
    { status: 'created', updated_at: t0, notes: { product: 'livewire_pro', tg_id: '8' } },
    { status: 'paid', updated_at: t0, notes: { product: 'other', tg_id: '9' } },
  ];
  const m = membersFromLinks(links, 365);
  assert.deepEqual([...m.keys()], ['7']);
  assert.equal(m.get('7').paid_until, new Date(t0 * 1000 + 730 * DAY).toISOString());
});

test('pro: /start gets a payment link; a payer gets one invite; lapsed members are removed; stories post once', async () => {
  const db = openDb(':memory:', 'test'); migrate(db);
  const now = Date.now();
  const at = new Date(now - 60_000).toISOString();
  const ev = Number(db.run("INSERT INTO news_event(event_key, first_seen_at, last_article_at, match_tokens, entities_json, created_at, updated_at) VALUES ('k',?,?,'[]','{}',?,?)", at, at, at, at).lastInsertRowid);
  db.run(`INSERT INTO flash(event_id, event_key, status, current_revision, payload_json, verification_status, urgency, sentiment, language, topics, states, parties, sources, search_text, sort_at, updated_at, seq, is_demo)
    VALUES (?, 'k', 'published', 1, ?, 'multi_source', 'breaking', 'neutral', 'en', '', '', '', '', '', ?, ?, 1, 0)`, ev,
    JSON.stringify({ event_key: 'k', urgency: 'breaking', headline_en: 'Cabinet reshuffle', key_points: ['x'], source: { name: 'PTI', url: 'https://pti.in/a' }, related_sources: [], entities: {}, states: [] }), at, at);

  const paidAt = Math.floor((now - 10 * 60_000) / 1000);
  const lapsedAt = Math.floor((now - 400 * DAY) / 1000);
  const calls = [];
  let updates = [{ update_id: 5, message: { from: { id: 11, first_name: 'Asha' }, chat: { type: 'private' }, text: '/start' } }];
  const fetchImpl = async (url, opts) => {
    const method = url.split('/').pop().split('?')[0];
    const body = opts.body && typeof opts.body === 'string' ? JSON.parse(opts.body) : {};
    calls.push({ method, body });
    if (url.includes('razorpay')) {
      if (opts.method === 'POST') return new Response(JSON.stringify({ id: 'plink_1', short_url: 'https://rzp.io/l/abc' }));
      return new Response(JSON.stringify({ payment_links: [
        { status: 'paid', updated_at: paidAt, notes: { product: 'livewire_pro', tg_id: '22', name: 'Ravi' } },
        { status: 'paid', updated_at: lapsedAt, notes: { product: 'livewire_pro', tg_id: '33' } },
      ] }));
    }
    if (method === 'getUpdates') { const u = updates; updates = []; return new Response(JSON.stringify({ ok: true, result: u })); }
    if (method === 'createChatInviteLink') return new Response(JSON.stringify({ ok: true, result: { invite_link: 'https://t.me/+one' } }));
    return new Response(JSON.stringify({ ok: true, result: {} }));
  };
  const env = { PRO_BOT_TOKEN: 'T', PRO_CHANNEL_ID: '-100', RAZORPAY_KEY_ID: 'k', RAZORPAY_KEY_SECRET: 's', PRO_PRICE_INR: '95000' };

  const r1 = await runPro(db, { env, fetchImpl, now });
  assert.equal(r1.posted, 1);
  assert.equal(r1.active, 1);
  assert.equal(r1.invited, 1);
  assert.equal(r1.removed, 1);
  const link = calls.find((c) => c.method === 'payment_links' && c.body.amount);
  assert.equal(link.body.amount, 9500000);
  assert.equal(link.body.notes.tg_id, '11');
  assert.ok(calls.some((c) => c.method === 'sendMessage' && c.body.chat_id === '11' && c.body.text.includes('rzp.io')));
  assert.ok(calls.some((c) => c.method === 'sendMessage' && c.body.chat_id === '22' && c.body.text.includes('t.me/+one')));
  assert.ok(calls.some((c) => c.method === 'banChatMember' && c.body.user_id === 33));

  calls.length = 0;
  const r2 = await runPro(db, { env, fetchImpl, now: now + 60_000 });
  assert.equal(r2.posted, 0, 'story not re-posted');
  assert.equal(r2.invited, 0, 'invite not re-sent');
  assert.equal(r2.removed, 0, 'not removed twice');
});

test('pro: does nothing until configured; briefing text is escaped and bounded', async () => {
  const db = openDb(':memory:', 'test'); migrate(db);
  assert.deepEqual(await runPro(db, { env: {} }), { status: 'not_configured' });
  const s = briefText({ day: '2026-12-18', analysis: { executive_summary: ['A <b> & B'], top_developments: Array.from({ length: 8 }, () => ({ title: 'T', what_happened: 'x'.repeat(600), why_it_matters: 'y'.repeat(500) })), what_to_watch: ['W'] } });
  assert.ok(s.includes('A &lt;b&gt; &amp; B'));
  assert.ok(s.length <= 4000);
});
