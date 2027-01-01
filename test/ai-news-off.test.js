import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpDb, testConfig, insertFeed, mockLlm } from './helpers.js';
import { processArticle } from '../src/pipeline/process.js';
import { sweepOutOfScope } from '../src/pipeline/flash.js';
import { runBriefing } from '../src/worker/briefing.js';
import { createWorker } from '../src/worker/index.js';
import { sha256, normalizeText } from '../src/lib/text.js';

// AI_NEWS=off (owner's choice, 1 Jan 2027): headlines only, no AI calls, and no political story lost for want of AI.
const cfg = testConfig({ aiSummaries: false, aiNews: false });
const off = { available: false, paused: false, model: 'off', status: () => ({ configured: false }), structured() { throw new Error('AI was called'); } };
let k = 0;
function add(db, feed, title, language) {
  const url = `https://${feed.host}/noai/${++k}`, now = new Date().toISOString();
  return Number(db.run(`INSERT INTO raw_article(feed_id, publisher, guid, url, url_canonical, title, description, language, author, published_at, fetched_at, title_hash)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, feed.id, feed.publisher, url, url, url, title, '', language, null, now, now, sha256(normalizeText(title))).lastInsertRowid);
}

test('regional political headlines are published from keywords, without AI', async () => {
  const db = tmpDb();
  for (const [lang, title] of [['mr', 'विधानसभेत पाणी विधेयक मंजूर, मुख्यमंत्री फडणवीस यांची माहिती'], ['te', 'అసెంబ్లీలో బిల్లుకు ఆమోదం'], ['kn', 'ವಿಧಾನಸಭೆ ಅಧಿವೇಶನ ಆರಂಭ'],
    ['ml', 'നിയമസഭയിൽ പ്രതിപക്ഷ പ്രതിഷേധം'], ['gu', 'વિધાનસભામાં ભાજપ અને કોંગ્રેસ સામસામે'], ['pa', 'ਪੰਜਾਬ ਵਿਧਾਨ ਸਭਾ ਚੋਣਾਂ ਦੀ ਤਿਆਰੀ'], ['or', 'ବିଧାନସଭାରେ ବିଜେଡିର ବିକ୍ଷୋଭ'], ['as', 'বিধানসভাত কংগ্ৰেছৰ প্ৰতিবাদ']]) {
    const feed = insertFeed(db, { id: `f-${lang}`, language: lang });
    const out = await processArticle(db, add(db, feed, title, lang), { llm: off, cfg });
    assert.equal(out.outcome, 'fallback', `${lang}: ${out.outcome}`);
  }
  sweepOutOfScope(db);
  assert.equal(db.get("SELECT COUNT(*) n FROM flash WHERE status = 'published'").n, 8, 'the India-scope sweep keeps them');
});

test('regional entertainment and foreign politics are left out, and nothing waits for the AI', async () => {
  const db = tmpDb();
  const feed = insertFeed(db, { language: 'mr' });
  assert.equal((await processArticle(db, add(db, feed, 'नव्या चित्रपटाचा ट्रेलर प्रदर्शित', 'mr'), { llm: off, cfg })).outcome, 'irrelevant');
  assert.equal((await processArticle(db, add(db, feed, 'ट्रम्प सरकार नवे निर्णय घेणार', 'mr'), { llm: off, cfg })).outcome, 'not_india');
  assert.equal(db.get("SELECT COUNT(*) n FROM raw_article WHERE enrich_status = 'deferred'").n, 0);
});

test('stories left waiting for the AI are judged by keywords instead', async () => {
  const db = tmpDb();
  const feed = insertFeed(db, { language: 'te' });
  const id = add(db, feed, 'అసెంబ్లీలో బిల్లుకు ఆమోదం', 'te');
  db.run("UPDATE raw_article SET enrich_status = 'deferred' WHERE id = ?", id);
  const w = createWorker({ db, cfg, catalog: { feeds: [] }, llm: off, workerId: 't' });
  assert.equal(w.maintenance().reenrichQueued, 1);
  assert.equal((await processArticle(db, id, { llm: off, cfg, reenrich: true })).outcome, 'fallback');
});

test('the daily brief drops the earlier AI analysis when briefs are switched off', async () => {
  const db = tmpDb();
  const feed = insertFeed(db);
  const now = new Date();
  await processArticle(db, add(db, feed, 'BJP names candidate for Rajasthan bypoll', 'en'), { llm: off, cfg });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
  const old = { day, generated_at: now.toISOString(), mode: 'analysis', partial: true, stats: { stories: 1 }, analysis: { executive_summary: ['x'] } };
  db.run('INSERT INTO daily_briefing(day, created_at, mode, json) VALUES (?,?,?,?)', day, now.toISOString(), 'analysis', JSON.stringify(old));
  await runBriefing(db, null, null, { now, headlinesOnly: true });
  const b = JSON.parse(db.get('SELECT json FROM daily_briefing WHERE day = ?', day).json);
  assert.equal(b.analysis, null); assert.equal(b.mode, 'basic');
});
