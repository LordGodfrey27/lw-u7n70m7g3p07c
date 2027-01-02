// Narratives page data: reads the day files in <site>/media (main feeds, and the district and State feeds in local-*.json),
// groups stories into the narratives listed in config/narratives.json, gathers every big story that no narrative covers
// (so that nothing carried by several outlets goes missing), and writes <site>/narratives.json.
// Row: [minutes before generated_at, headline, outlet, link, [State numbers], [outlet numbers], 1 if from a district or State feed, 2 if a TV
// channel's video (then also: views)]. Extra signals come from data/signals.json, written by scripts/signals.js.
// Usage: node scripts/narratives.js site
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registrableDomain } from '../src/pipeline/catalog.js';
import { outletName } from '../src/pipeline/statements.js';

const DAY = 1440, KEEP = 33 * DAY;
const STOP = new Set(('the a an of to in on for and with is are by from as at over after says say said his her has have be will not it that amid against new its who was were their this he she they into up out more before during party minister chief india indian state government govt year years day days top know news live updates update tells calls call seeks union pm cm mla mp mps mlas his how why what when your you all no two three four five one first last high court supreme lok rajya sabha video watch full list check details today tomorrow ahead amp crore lakh rs per cent month months week evening morning brief bjp congress january december happy extends greetings death dead killed dies').split(' '));
const rx = (n, key) => n[key] ? new RegExp(n[key], n.case && key === 'match' ? '' : 'i') : null;

/** Headline test for one narrative: `match` (English, Hindi), `also` (other Indian languages), minus `not`. */
export function matcher(n) {
  const yes = rx(n, 'match'), also = rx(n, 'also'), no = rx(n, 'not');
  return (text) => (yes.test(text) || !!also?.test(text)) && !(no && no.test(text));
}

export const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
const stateNo = new Map(STATES.map((s, i) => [s, i]));
/** Subjects the district and State feeds are sorted into, with the name shown on the page. */
const LOCAL = { 'Farmers and Land': 'Farmers and land', 'Government Employees': 'Government employees', 'Students and Jobs': 'Students and jobs', 'Homes and Demolition': 'Homes and demolition', 'Health, Water and Power': 'Health, water and power', 'Caste and Community': 'Caste and community', 'Safety and Justice': 'Safety and justice', 'Welfare and Prices': 'Welfare and prices', 'Tribal and Forest': 'Tribal and forest', Workers: 'Workers', Railways: 'Railways', 'Political Call': 'Party protests' };

/** Every story once, newest first. `local` reads the district and State feeds instead of the main ones. */
export function loadStories(siteDir, now, local = false) {
  const dir = path.join(siteDir, 'media'), seen = new Map(), name = local ? /^local-\d{4}-\d{2}-\d{2}\.json$/ : /^\d{4}-\d{2}-\d{2}\.json$/;
  for (const f of fs.readdirSync(dir).filter((x) => name.test(x)).sort().slice(-35)) {
    let list; try { list = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).stories || []; } catch { continue; }
    for (const s of list) if (s.h && s.d) seen.set(local ? s.u : s.k || s.u, s);
  }
  const out = [];
  for (const s of seen.values()) {
    const m = Math.max(0, Math.floor((now - Date.parse(s.d)) / 60000)); if (!(m < KEEP)) continue;
    const os = local ? [s.o] : [...new Set((s.o || []).map(outletName))]; if (!os[0]) continue;
    out.push({ m, h: s.h, os, u: /^https?:/.test(s.u || '') ? s.u : '', st: (s.st || []).map((x) => stateNo.get(x === 'New Delhi' ? 'Delhi' : x)).filter((x) => x !== undefined), l: s.l, ...(local ? { g: s.g || [] } : {}) });
  }
  return out.sort((a, b) => a.m - b.m);
}

const words = (h) => new Set(h.toLowerCase().replace(/['’]s\b/g, '').match(/[\p{L}\p{M}\d]{4,}/gu)?.filter((w) => !STOP.has(w) && !/^\d+$/.test(w)) || []);
/**
 * Stories of the last 7 days that no narrative covers, joined when their headlines share several uncommon words.
 * Kept when at least `min` outlets carried them: this is the safety net under the narrative list.
 */
export function bigStories(stories, covered, min = 4) {
  const rest = stories.filter((s) => s.m < 7 * DAY && !covered.has(s)), df = new Map(), W = new Map();
  for (const s of stories) if (s.m < 7 * DAY) { const w = words(s.h); W.set(s, w); for (const x of w) df.set(x, (df.get(x) || 0) + 1); }
  const groups = [], at = new Map();
  for (const s of [...rest].sort((a, b) => b.os.length - a.os.length || a.m - b.m)) {
    const w = [...W.get(s)].filter((x) => df.get(x) <= 60), score = new Map();
    for (const x of w) for (const g of at.get(x) || []) score.set(g, (score.get(g) || 0) + (df.get(x) <= 20 ? 1 : .6));
    const best = [...score].filter(([g]) => Math.abs(g.s[0].m - s.m) < 3 * DAY).sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] >= 2) { best[0].s.push(s); continue; }
    const g = { s: [s] }; groups.push(g); for (const x of w) { if (!at.has(x)) at.set(x, []); at.get(x).push(g); }
  }
  return groups.map((g) => ({ s: g.s.sort((a, b) => a.m - b.m), lead: g.s.slice().sort((a, b) => b.os.length + (b.l === 'en' ? 1.5 : 0) - a.os.length - (a.l === 'en' ? 1.5 : 0))[0], outlets: new Set(g.s.flatMap((s) => s.os)).size }))
    .filter((g) => g.outlets >= min).sort((a, b) => b.outlets - a.outlets);
}

const TV_NAME = { OTV: 'Odisha TV' };
/** News channels' videos as rows. A channel counts once per narrative in three hours, so one busy channel cannot make a narrative rise. */
export function tvRows(tv, test, now) {
  const best = new Map();
  for (const [id, v] of Object.entries(tv || {})) {
    const at = Date.parse(v.d), m = Math.floor((now - at) / 60000); if (m < 0 || m >= KEEP || !test(v.t)) continue;
    const k = `${v.c}|${Math.floor(at / 108e5)}`, old = best.get(k); if (!old || v.v > old.v) best.set(k, { m, h: v.t, o: TV_NAME[v.c] || v.c, u: `https://www.youtube.com/watch?v=${id}`, v: v.v });
  }
  return [...best.values()];
}

/** What people search for (Google's trending list) that matches a narrative: by the search itself or the news shown with it. */
export const searches = (trends, test) => Object.entries(trends || {}).filter(([q, v]) => v.n >= 1000 && (test(q) || (v.h || []).filter(test).length >= Math.max(1, (v.h || []).length / 2))).sort((a, b) => b[1].n - a[1].n).slice(0, 3).map(([q, v]) => [q, v.n, v.d.slice(0, 10)]);

/** Tone now (last two days) against the days before, outlets beyond our own feeds, and fact checks. */
export function extras(sig, n, test, stories, ours) {
  const g = sig.gdelt?.[n.k], x = {}, avg = (a) => a.reduce((t, v) => t + v[1], 0) / a.length;
  if (g?.tone?.length >= 3) { const a = g.tone.slice(-2), b = g.tone.slice(0, -2); x.tone = [Math.round(avg(a) * 10) / 10, Math.round(avg(b) * 10) / 10]; }
  if (g?.at && g.sites?.length) { const more = g.sites.filter((s) => !ours.has(registrableDomain(s))); x.wide = [g.sites.length, more.length, more.slice(0, 6)]; x.wideAt = new Date(g.at).toISOString(); }
  const q = searches(sig.trends, test); if (q.length) x.find = q;
  const seen = new Set(), fc = [...(sig.facts?.[n.k]?.r || []).filter((c) => test(c.t)).map((c) => [c.t, c.by, c.v, c.u]), ...stories.filter((s) => s.m < 14 * DAY && s.os.some((o) => CHECKERS.has(o)) && test(s.h)).map((s) => [s.h, s.os.find((o) => CHECKERS.has(o)), '', s.u])].filter((c) => /^https?:/.test(c[3] || '') && !seen.has(c[3]) && seen.add(c[3]));
  if (fc.length) x.fc = fc.slice(0, 4);
  return Object.keys(x).length ? x : null;
}
const CHECKERS = new Set(['Alt News', 'Vishvas News', 'Factly', 'Newschecker']);

/** Reports (one per outlet) per hour, newest hour first, for all India and for each State. */
const hourly = (stories) => {
  const all = [], by = {}, add = (a, i, n) => { while (a.length <= i) a.push(0); a[i] += n; };
  for (const s of stories) { const i = Math.floor(s.m / 60); add(all, i, s.os.length); for (const x of s.st) add(by[x] ||= [], i, s.os.length); }
  return { all, by };
};

/** Short stable name of a story in config/sides.json. */
export const sideKey = (u, h) => crypto.createHash('sha1').update(u || h).digest('base64url').slice(0, 8);
/**
 * Which side each headline carries, from config/sides.json (written by the AI desk): rows of [row number, 'A' | 'B' | 'N', subject number, one line].
 * A headline the desk has not seen takes the side of one it has, when they share most of their words (the same story in another outlet).
 */
export function sideRows(rows, sd) {
  const out = [], known = [], rest = [];
  rows.forEach((x, i) => { if (x[6] === 1) return; const v = sd.s[sideKey(x[3], x[1])]; if (v) { out.push([i, v[0], +v.slice(1, 2), ...(v.length > 3 ? [v.slice(3)] : [])]); known.push([words(x[1]), v]); } else rest.push(i); });
  for (const i of rest) {
    const w = words(rows[i][1]); if (w.size < 4) continue;
    let best = .6, hit; for (const [k, v] of known) { if (k.size < 4) continue; let c = 0; for (const a of w) if (k.has(a)) c++; const j = c / (w.size + k.size - c); if (j >= best) { best = j; hit = v; } }
    if (hit) out.push([i, hit[0], +hit.slice(1, 2)]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

export function build(stories, config, now, local = [], sig = {}, ours = new Set(), sides = {}) {
  const names = [], no = new Map(), num = (o) => { if (!no.has(o)) { no.set(o, names.length); names.push(o); } return no.get(o); };
  const row = (s) => [s.m, s.h, s.os.length > 1 ? `${s.os[0]} and ${s.os.length - 1} more` : s.os[0], s.u, s.st, s.os.map(num), ...(s.g ? [1] : [])];
  const st = {}, sd = {}, covered = new Set(), both = [...stories, ...local].sort((a, b) => a.m - b.m);
  const list = config.narratives.map((n) => {
    const test = matcher(n), hit = both.filter((s) => test(s.h));
    hit.forEach((s) => covered.add(s)); st[n.k] = hit.map(row);
    const tv = tvRows(sig.tv, test, now).map((v) => [v.m, v.h, v.o, v.u, [], [num(v.o)], 2, v.v]), x = extras(sig, n, test, stories, ours);
    if (tv.length) st[n.k] = [...st[n.k], ...tv].sort((a, b) => a[0] - b[0]);
    if (sides[n.k]) sd[n.k] = { who: sides[n.k].who, t: sides[n.k].t, at: sides[n.k].at, r: sideRows(st[n.k], sides[n.k]) };
    const { match, also, not, gq, case: c, ...show } = n; return x ? { ...show, x } : show;
  });
  bigStories(stories, covered).slice(0, 150).forEach((g, i) => {
    const k = `big-${Math.round((now / 60000 - g.s.at(-1).m)).toString(36)}-${g.s.at(-1).h.length}`; if (st[k]) return;
    // The first few are also given to the backup AI for a name and a summary.
    list.push({ k, n: g.lead.h, big: 1, ...(i < 3 ? { auto: true } : {}) }); st[k] = g.s.map(row);
  });
  for (const [g, n] of Object.entries(LOCAL)) { const hit = local.filter((s) => s.g.includes(g)); if (hit.length) { const k = `loc-${g.toLowerCase().replace(/[^a-z]+/g, '-')}`; list.push({ k, n, loc: 1 }); st[k] = hit.map(row); } }
  const langs = new Map(); for (const s of both) for (const o of s.os) { const c = langs.get(o) || langs.set(o, {}).get(o); c[s.l || 'en'] = (c[s.l || 'en'] || 0) + 1; }
  const ol = names.map((o) => Object.entries(langs.get(o) || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || '');
  return { generated_at: new Date(now).toISOString(), summaries_as_of: config.summaries_as_of, list, states: STATES, outlets: names, ol, sd, n: stories.length, hours: hourly(stories), local: { ...hourly(local), from: local.at(-1)?.m || 0 }, tv: sig.tv_from ? Math.floor((now - Date.parse(sig.tv_from)) / 60000) : 0, st };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = process.argv[2] || 'site', root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const now = Date.parse(JSON.parse(fs.readFileSync(path.join(site, 'version.json'), 'utf8')).generated_at);
  const json = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const sig = json(process.argv[3] || 'data/signals.json', {}), feeds = ['india-news-rss.json', 'local-watch-feeds.json'].map((f) => json(path.join(root, 'config', f), {})).flatMap((d) => (Array.isArray(d) ? d : d.feeds || d.sources || []));
  const ours = new Set(feeds.map((f) => { try { return registrableDomain(f.publisher_domain || new URL(f.url).hostname); } catch { return ''; } }).filter(Boolean));
  const out = build(loadStories(site, now), JSON.parse(fs.readFileSync(path.join(root, 'config', 'narratives.json'), 'utf8')), now, loadStories(site, now, true), sig, ours, json(path.join(root, 'config', 'sides.json'), {}));
  fs.writeFileSync(path.join(site, 'narratives.json'), JSON.stringify(out));
  fs.copyFileSync(path.join(root, 'src', 'web', 'narratives.html'), path.join(site, 'narratives.html'));
  const named = new Set(out.list.filter((n) => !n.big && !n.loc).flatMap((n) => out.st[n.k].map((r) => r[3])));
  console.log(`Narratives: ${out.list.filter((n) => !n.big && !n.loc).length}, covering ${named.size} stories; ${out.list.filter((n) => n.big).length} other big stories; ${out.n} stories and ${out.local.all.reduce((a, b) => a + b, 0)} district reports read`);
}
