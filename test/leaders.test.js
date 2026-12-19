import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpDb, testConfig, insertFeed, mockLlm } from './helpers.js';
import { processArticle } from '../src/pipeline/process.js';
import { leadersIn, portfoliosIn, isLeaderStory } from '../src/lib/leaders.js';
import { sha256, normalizeText } from '../src/lib/text.js';

test('leaders are matched by name in English and Indian languages, not by people who share a surname', () => {
  assert.deepEqual(leadersIn('PM Modi inaugurates new terminal at Noida airport'), ['modi']);
  assert.deepEqual(leadersIn('Lalit Modi posts photo from London'), []);
  assert.deepEqual(leadersIn('Lalit Modi slams PM Modi'), ['modi']);
  assert.deepEqual(leadersIn('अमित शाह ने कहा'), ['shah']);
  assert.deepEqual(leadersIn('Nirmala Sitharaman and Piyush Goyal at Davos'), ['sitharaman', 'goyal']);
  assert.deepEqual(leadersIn('நிர்மலா சீதாராமன் பேச்சு'), ['sitharaman']);
  assert.deepEqual(leadersIn('Ashwini Vaishnaw reviews Kavach'), ['vaishnaw']);
  assert.deepEqual(leadersIn('Modified rules for drivers'), []);
  assert.deepEqual(leadersIn('Shah Rukh Khan film'), []);
});

test("Vaishnaw's portfolios are matched by subject, and only Indian outlets' railway stories count", () => {
  assert.deepEqual(portfoliosIn('Vande Bharat sleeper trial run'), ['railways']);
  assert.deepEqual(portfoliosIn('Training camp for coaches'), []);
  assert.deepEqual(portfoliosIn('Semiconductor plant in Assam'), ['it']);
  assert.deepEqual(portfoliosIn('Prasar Bharati OTT launch'), ['ib']);
  assert.deepEqual(portfoliosIn('Cabinet note', ['Railways']), ['railways']);
  assert.equal(isLeaderStory('Train strike in Germany', { international: true }), false);
  assert.equal(isLeaderStory('Train strike in Germany'), true);
});

const cfg = testConfig();
let k = 0;
function add(db, feed, title) {
  k++;
  const url = `https://${feed.host}/l/${k}`;
  const now = new Date().toISOString();
  return Number(db.run(`INSERT INTO raw_article(feed_id, publisher, guid, url, url_canonical, title, description, language, author, published_at, fetched_at, title_hash)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, feed.id, feed.publisher, url, url, url, title, '', feed.language, null, now, now, sha256(normalizeText(title))).lastInsertRowid);
}

test('a non-political story naming a leader is kept as leader-only, without spending the AI', async () => {
  const db = tmpDb();
  const a = insertFeed(db, { beat: 'national_politics' });
  const llm = mockLlm(db, cfg, {});
  const r = await processArticle(db, add(db, a, 'PM Modi watches India beat Australia in cricket final'), { llm, cfg });
  assert.equal(r.outcome, 'leader_only');
  assert.equal(llm.callCount(), 0);
  const f = JSON.parse(db.get('SELECT payload_json FROM flash').payload_json);
  assert.equal(f.leader_only, true);
  const r2 = await processArticle(db, add(db, a, 'India beat Australia in cricket final as fans celebrate'), { llm, cfg });
  assert.equal(r2.outcome, 'irrelevant');
});

test('a railway service story is kept for the Vaishnaw tab', async () => {
  const db = tmpDb();
  const a = insertFeed(db, { beat: 'national_politics' });
  const llm = mockLlm(db, cfg, {});
  const r = await processArticle(db, add(db, a, 'Fog delays 40 trains in north India'), { llm, cfg });
  assert.equal(r.outcome, 'leader_only');
});

test('Indian-script terms must start a word', () => {
  assert.deepEqual(portfoliosIn('চিনা কনসুলার জেনারেল'), []);
  assert.deepEqual(portfoliosIn('রেল পরিষেবা বন্ধ'), ['railways']);
  assert.deepEqual(portfoliosIn('ரயிலில் பயணம்'), ['railways']);
  assert.deepEqual(portfoliosIn('according to All India Radio'), []);
});

test('business and tech feeds keep only stories about the leaders or Vaishnaw’s ministries', async () => {
  const db = tmpDb();
  const biz = insertFeed(db, { beat: 'business' });
  const llm = mockLlm(db, cfg, {});
  assert.equal((await processArticle(db, add(db, biz, 'Sensex rises 400 points on banking stocks'), { llm, cfg })).outcome, 'irrelevant');
  assert.equal((await processArticle(db, add(db, biz, 'Congress attacks govt over GST collections'), { llm, cfg })).outcome, 'irrelevant');
  assert.equal((await processArticle(db, add(db, biz, 'Sitharaman says GST collections hit record'), { llm, cfg })).outcome, 'leader_only');
  assert.equal(llm.callCount(), 0);
});
