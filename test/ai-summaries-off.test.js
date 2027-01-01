import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpDb, testConfig, insertFeed, mockLlm } from './helpers.js';
import { processArticle, teaserSummary } from '../src/pipeline/process.js';
import { backfillSummaries } from '../src/worker/run-once.js';
import { createWorker } from '../src/worker/index.js';
import { sha256, normalizeText } from '../src/lib/text.js';

// AI_SUMMARIES=off (owner's choice, 1 Jan 2027): no AI summaries; the AI only judges stories keywords cannot.
const cfg = testConfig({ aiSummaries: false });

let k = 0;
function addArticle(db, feed, { title, description = '', language }) {
  k++;
  const url = `https://${feed.host}/off/${k}`;
  const now = new Date().toISOString();
  return Number(db.run(`INSERT INTO raw_article(feed_id, publisher, guid, url, url_canonical, title, description, language, author, published_at, fetched_at, title_hash)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, feed.id, feed.publisher, url, url, url, title, description, language || feed.language, null, now, now,
  sha256(normalizeText(title))).lastInsertRowid);
}
const flashOf = (db, id) => {
  const a = db.get('SELECT event_id FROM raw_article WHERE id = ?', id);
  const f = a?.event_id && db.get('SELECT * FROM flash WHERE event_id = ?', a.event_id);
  return f ? JSON.parse(f.payload_json) : null;
};

test('summaries off: an English story makes no AI call and shows the publisher teaser', async () => {
  const db = tmpDb();
  const feed = insertFeed(db);
  const llm = mockLlm(db, cfg, { 'Kerala': { headline_en: 'AI headline' } });
  const teaser = 'The Election Commission on Thursday announced the schedule for bypolls to two Assembly seats in Kerala.';
  const id = addArticle(db, feed, { title: 'EC announces bypoll schedule in Kerala', description: teaser });
  const out = await processArticle(db, id, { llm, cfg });
  assert.equal(out.outcome, 'fallback');
  assert.equal(llm.callCount(), 0);
  const p = flashOf(db, id);
  assert.equal(p.summary_en, teaser);
  assert.equal(p.headline_en, 'EC announces bypoll schedule in Kerala');
  assert.deepEqual(p.key_points, []);
});

test('summaries off: a Marathi story is still judged by the AI, but its summary is not used', async () => {
  const db = tmpDb();
  const feed = insertFeed(db, { language: 'mr' });
  const llm = mockLlm(db, cfg, { 'विधानसभा': { headline_en: 'Maharashtra Assembly passes water bill', key_points: ['Point one from the AI summary.'] } });
  const id = addArticle(db, feed, { title: 'विधानसभेत पाणी विधेयक मंजूर', description: 'महाराष्ट्र विधानसभा ...' });
  const out = await processArticle(db, id, { llm, cfg });
  assert.equal(out.outcome, 'done');
  assert.equal(llm.callCount(), 1);
  const p = flashOf(db, id);
  assert.equal(p.headline_en, 'Maharashtra Assembly passes water bill');
  assert.doesNotMatch(p.summary_en, /short attributed summary/);
  assert.match(p.summary_en, /AI summary is unavailable/);
  assert.deepEqual(p.key_points, []);
  const call = db.get("SELECT purpose FROM model_call");
  assert.equal(call.purpose, 'enrich_article');
});

test('summaries off: no summary backfill and no re-send of headline-first stories to the AI', async () => {
  const db = tmpDb();
  const feed = insertFeed(db);
  const llm = mockLlm(db, cfg, {});
  const id = addArticle(db, feed, { title: 'BJP names candidate for Rajasthan bypoll', description: 'The BJP on Friday named its candidate for the bypoll.' });
  await processArticle(db, id, { llm, cfg });
  assert.equal(await backfillSummaries(db, llm, cfg, 5), 0);
  const worker = createWorker({ db, cfg, catalog: { feeds: [] }, llm, workerId: 't' });
  const m = worker.maintenance();
  assert.equal(m.reenrichQueued, 0);
  assert.equal(llm.callCount(), 0);
});

test('summaries on (default): behaviour unchanged, the AI writes the summary', async () => {
  const db = tmpDb();
  const on = testConfig();
  const feed = insertFeed(db);
  const llm = mockLlm(db, on, { 'Kerala': { headline_en: 'EC sets Kerala bypoll dates' } });
  const id = addArticle(db, feed, { title: 'EC announces bypoll schedule in Kerala', description: 'Bypolls in Kerala.' });
  await processArticle(db, id, { llm, cfg: on });
  assert.equal(llm.callCount(), 1);
  assert.equal(flashOf(db, id).summary_en, 'A short attributed summary of the report.');
});

test('teaser summary falls back to the notice when the teaser is missing or repeats the headline', () => {
  assert.match(teaserSummary({ language: 'en', title: 'Same', description: 'Same' }, 'Outlet'), /AI summary is unavailable/);
  assert.match(teaserSummary({ language: 'hi', title: 'x', description: 'कुछ लंबा हिंदी विवरण यहाँ लिखा है' }, 'Outlet'), /Hindi-language report from Outlet/);
  const long = 'word '.repeat(200);
  assert.ok(teaserSummary({ language: 'en', title: 't', description: long }, 'O').length <= 420);
});
