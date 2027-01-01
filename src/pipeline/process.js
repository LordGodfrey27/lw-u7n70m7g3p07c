// Article processing: relevance prefilter -> enrichment (LLM or fallback) -> clustering -> flash build.
import { heuristicRelevance, fallbackEnrichment, detectWireAgency, isIndiaRelated } from './classify.js';
import { ENRICH_SCHEMA } from '../lib/schema.js';
import { ENRICH_SYSTEM, LlmUnavailable } from './llm.js';
import { assignEvent, headlineMatch, matchLateReport } from './cluster.js';
import { buildFlash } from './flash.js';
import { logger } from '../lib/logger.js';
import { languageName, isForeignRegional, isIntlPolitical } from './classify.js';
import { readArticle } from './article.js';
import { isLeaderStory, LEADER_FEED_BEATS } from '../lib/leaders.js';

/** Bump when the summary style changes, so recent stories are re-summarised by the backfill. */
export const KP_VERSION = 3;

export const LLM_RELEVANCE_THRESHOLD = 0.7;
export const FALLBACK_RELEVANCE_THRESHOLD = 0.3;
/** Languages with keyword relevance/India-scope signals; others need the model. */
export const KEYWORD_LANGS = ['en', 'hi', 'ta', 'bn'];

/** AI story summaries switched off by the owner (AI_SUMMARIES=off, 1 Jan 2027): the AI is then asked only about stories
 * that keyword checks cannot judge (regional languages without keyword lists, foreign-media reports about India). */
export const aiSummariesOff = (cfg = {}) => cfg.aiSummaries === false;

/** Story card text without an AI summary: the publisher's own English teaser when there is one. */
export function teaserSummary(article, feedName) {
  const t = String(article.description || '').replace(/\s+/g, ' ').trim();
  if (article.language === 'en' && t.length >= 20 && t.toLowerCase() !== String(article.title || '').trim().toLowerCase()) return t.length > 420 ? `${t.slice(0, 417).replace(/\s+\S*$/, '')}…` : t;
  return article.language === 'en'
    ? `${feedName} reports this development. An AI summary is unavailable; see the publisher link for details.`
    : `${languageName(article.language)}-language report from ${feedName}. An AI summary is unavailable; see the publisher link for details.`;
}

export async function enrichArticle(article, feed, llm, { cfg = {}, db = null, needsModel = false } = {}) {
  const off = aiSummariesOff(cfg);
  if (off && !(llm?.available && needsModel)) {
    const enr = fallbackEnrichment(article, feed.name);
    if (article.language === 'en') enr.summary_en = teaserSummary(article, feed.name);
    return { enr, mode: 'fallback' };
  }
  if (llm?.available) {
    // With summaries off the AI only judges the story, so the publisher's page is not read (fewer tokens).
    const art = off ? null : await readArticle(article, feed, cfg);
    if (art?.author && db && !article.author) { db.run('UPDATE raw_article SET author=? WHERE id=?', art.author, article.id); article.author = art.author; }
    const user = [
      `Publisher: ${feed.name}`, `Language: ${languageName(article.language)} (${article.language})`,
      `Published: ${article.published_at || 'unknown'}`, `Headline: ${article.title}`,
      article.description ? `Teaser: ${article.description.slice(0, 600)}` : 'Teaser: (none)',
      article.author ? `Byline: ${article.author}` : '',
      art?.text ? `Article text (from the publisher's page; use for analysis, do not quote at length):\n${art.text}` : 'Article text: (not available — work from the headline and teaser only)',
    ].filter(Boolean).join('\n');
    try {
      const { value } = await llm.structured({ purpose: 'enrich_article', system: ENRICH_SYSTEM, user, schema: ENRICH_SCHEMA, maxTokens: 1300, ref: `article:${article.id}` });
      // Deterministic wire detection backs up the model.
      value.wire_agency = value.wire_agency || detectWireAgency(article);
      value.kp_v = KP_VERSION;
      value.from_article_text = !!art?.text;
      if (off) {
        // Keep the AI's judgement (relevance, topics, tone) and its English headline; drop its summary text.
        value.summary_en = teaserSummary(article, feed.name);
        value.key_points = [];
        value.why_it_matters = 'Unknown — AI summaries are switched off.';
        value.ai_summary_off = true;
      }
      return { enr: value, mode: 'done' };
    } catch (e) {
      logger.warn('LLM enrichment failed; using fallback', { article: article.id, error: e.message, kind: e.name });
      if (!(e instanceof LlmUnavailable) && e.name !== 'LlmInvalidOutput') throw e;
    }
  }
  return { enr: fallbackEnrichment(article, feed.name), mode: 'fallback' };
}

/**
 * Idempotent: safe to run more than once for the same article.
 * @returns {Promise<{outcome:string, eventId?:number, flash?:any}>}
 */
export async function processArticle(db, articleId, { llm, cfg = {}, reenrich = false } = {}) {
  const a = db.get('SELECT * FROM raw_article WHERE id = ?', articleId);
  if (!a) return { outcome: 'missing' };
  const feed = db.get('SELECT * FROM feed_source WHERE id = ?', a.feed_id);
  if (['irrelevant', 'too_old'].includes(a.enrich_status) && !reenrich) return { outcome: a.enrich_status };
  // A re-read for the AI summary waits while the AI is paused for this pass (it is queued again on the next one).
  if (reenrich && llm?.paused) return { outcome: 'waiting_for_ai' };

  if (a.event_id && !reenrich) {
    const flash = await buildFlash(db, a.event_id, { llm, cfg, reason: 'reprocess' });
    return { outcome: 'already_processed', eventId: a.event_id, flash };
  }

  // Cheap prefilter before spending model tokens.
  // AI switched off for news (AI_NEWS=off): nothing waits for the AI, keywords decide every story.
  const noAi = cfg.aiNews === false;
  a.regionalKeywords = noAi;
  const h = heuristicRelevance({ ...a, beat: feed.beat });
  // Stories naming one of the five leaders, or about Ashwini Vaishnaw's ministries, are kept even when they are not
  // political (Leaders tabs). Ones the keyword check would drop skip the model, to save its daily allowance.
  const leaderHit = isLeaderStory(`${a.title} ${a.description || ''}`, { international: feed?.scope === 'international' });
  // Business, tech and railway feeds were added for the Leaders tabs only: their other stories are not kept,
  // so they neither crowd India News nor spend the AI's allowance.
  if (!reenrich && LEADER_FEED_BEATS.includes(feed?.beat) && !leaderHit) {
    db.run("UPDATE raw_article SET enrich_status='irrelevant', relevance=0 WHERE id=?", a.id);
    return { outcome: 'irrelevant' };
  }
  // Languages without keyword signals (mr, te, kn, ml, gu, or, pa, ur, as) can only be judged by the model:
  // while it is unavailable they wait as 'deferred' and are re-checked once it is back, instead of being dropped.
  const modelOnlyLang = !KEYWORD_LANGS.includes(a.language);
  // Foreign outlets often write about India without the Indian political vocabulary the keyword check looks for
  // ("India's top court", "New Delhi warns"): an India-related report from an international feed is judged by the
  // model rather than dropped on keywords, and waits as 'deferred' while the model is unavailable.
  const intlIndia = feed?.scope === 'international' && !h.nonPolitical.length && isIndiaRelated(`${a.title} ${a.description || ''}`);
  const intlKeep = noAi && intlIndia && h.score === 0 && isIntlPolitical(a.title);
  const needsModel = !noAi && (modelOnlyLang || (intlIndia && h.score === 0));
  if (noAi && modelOnlyLang && !leaderHit && isForeignRegional(a.title)) {
    db.run("UPDATE raw_article SET enrich_status='irrelevant', relevance=0 WHERE id=?", a.id);
    return { outcome: 'not_india' };
  }
  if (!noAi && !reenrich && h.score === 0 && !h.nonPolitical.length && !llm?.available && (modelOnlyLang || intlIndia)) {
    db.run("UPDATE raw_article SET enrich_status='deferred' WHERE id=?", a.id);
    return { outcome: 'deferred' };
  }
  // AI paused for this pass: a story only the AI could judge waits as 'deferred' rather than being dropped (nothing is missed).
  if (!reenrich && llm?.paused && h.score === 0 && !h.nonPolitical.length && !(a.language === 'en' && !intlIndia)) {
    db.run("UPDATE raw_article SET enrich_status='deferred' WHERE id=?", a.id);
    return { outcome: 'deferred' };
  }
  if (!reenrich && !intlKeep && h.score === 0 && (h.nonPolitical.length || !llm?.available || (a.language === 'en' && !intlIndia))) {
    if (leaderHit) return keepLeaderStory(db, a, feed, { mode: 'fallback', enr: fallbackEnrichment(a, feed.name), cfg, llm, reenrich });
    db.run("UPDATE raw_article SET enrich_status='irrelevant', relevance=0 WHERE id=?", a.id);
    return { outcome: 'irrelevant' };
  }

  // India scope (cheap, before spending model tokens): headline + teaser must show an Indian political signal.
  // (Keyword signals exist for en/hi/ta/bn; other Indian languages are judged by the model, which scores non-Indian politics < 0.1.)
  if (!reenrich && !leaderHit && KEYWORD_LANGS.includes(a.language) && !isIndiaRelated(`${a.title} ${a.description || ''}`)) {
    db.run("UPDATE raw_article SET enrich_status='irrelevant', relevance=0 WHERE id=?", a.id);
    return { outcome: 'not_india' };
  }
  const { enr, mode } = await enrichArticle(a, feed, llm, { cfg, db, needsModel });
  if (intlKeep) enr.politics_relevance = Math.max(enr.politics_relevance, FALLBACK_RELEVANCE_THRESHOLD);
  const threshold = mode === 'done' ? LLM_RELEVANCE_THRESHOLD : FALLBACK_RELEVANCE_THRESHOLD;
  if (mode !== 'done' && needsModel && enr.politics_relevance < threshold) {
    db.run("UPDATE raw_article SET enrich_status='deferred' WHERE id=?", a.id);
    return { outcome: 'deferred' };
  }
  if (enr.politics_relevance < threshold && leaderHit && !(mode !== 'done' && needsModel)) {
    return keepLeaderStory(db, a, feed, { mode, enr, cfg, llm, reenrich });
  }
  if (enr.politics_relevance < threshold && mode !== 'done' && llm?.paused && !reenrich) {
    db.run("UPDATE raw_article SET enrich_status='deferred' WHERE id=?", a.id);
    return { outcome: 'deferred' };
  }
  if (enr.politics_relevance < threshold) {
    db.run("UPDATE raw_article SET enrich_status='irrelevant', relevance=?, enrichment_json=? WHERE id=?", enr.politics_relevance, JSON.stringify(enr), a.id);
    return { outcome: 'irrelevant' };
  }
  return storeAndBuild(db, a, { mode, enr, cfg, llm, reenrich });
}

/** Keep a non-political story about a leader or Vaishnaw's ministries: marked leader_only so India News leaves it out. */
function keepLeaderStory(db, a, feed, { mode, enr, cfg, llm, reenrich }) {
  enr.leader_only = true;
  return storeAndBuild(db, a, { mode, enr, cfg, llm, reenrich });
}

async function storeAndBuild(db, a, { mode, enr, cfg, llm, reenrich }) {
  db.run('UPDATE raw_article SET enrich_status=?, relevance=?, enrichment_json=? WHERE id=?', mode, enr.politics_relevance, JSON.stringify(enr), a.id);

  let eventId = a.event_id;
  if (!eventId) {
    const fresh = db.get('SELECT * FROM raw_article WHERE id = ?', a.id);
    const late = headlineMatch(db, fresh, enr) ? null : await matchLateReport(db, fresh, enr, mode === 'done' ? llm : null);
    ({ eventId } = assignEvent(db, fresh, enr, { forceEventId: late }));
    // Checked for an earlier story now (model available) -> the catch-up sweep can skip it.
    if (mode === 'done' && late !== undefined) db.run("INSERT OR REPLACE INTO meta(k, v) VALUES ('late_checked:' || ?, ?)", eventId, new Date().toISOString());
  }
  const flash = await buildFlash(db, eventId, { llm, cfg, reason: reenrich ? 're_enriched' : 'new_source' });
  return { outcome: enr.leader_only ? 'leader_only' : mode, eventId, flash };
}
