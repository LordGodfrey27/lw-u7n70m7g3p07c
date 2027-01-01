// Narratives page data: reads the day archive already written to <site>, groups stories into the narratives listed in
// config/narratives.json, spots fast-rising phrases that no listed narrative covers, and writes <site>/narratives.json.
// Usage: node scripts/narratives.js site
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DAY = 1440, KEEP = 30 * DAY;
const STOP = new Set(('the a an of to in on for and with is are by from as at over after says say said his her has have be will not it that amid against new its who was were their this he she they into up out more before during party minister chief india indian state government govt year years day days top know news live updates update tells calls call seeks union pm cm mla mp mps mlas his how why what when your you all no two three four five one first last high court supreme lok rajya sabha video watch full list check details today tomorrow ahead amp crore lakh rs per cent month months week evening morning brief bjp congress january december happy extends greetings death dead killed dies').split(' '));
const rx = (n, key) => n[key] ? new RegExp(n[key], n.case && key === 'match' ? '' : 'i') : null;

/** Headline test for one narrative: `match` (English, Hindi), `also` (other Indian languages), minus `not`. */
export function matcher(n) {
  const yes = rx(n, 'match'), also = rx(n, 'also'), no = rx(n, 'not');
  return (text) => (yes.test(text) || !!also?.test(text)) && !(no && no.test(text));
}

/** Every story once (newest version wins), newest first: { m: minutes before `now`, h, o, u, x: text used for matching }. */
export function loadStories(siteDir, now) {
  const dir = path.join(siteDir, 'archive'), seen = new Map();
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(-32);
  for (const f of files) {
    let list; try { list = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).flashes || []; } catch { continue; }
    for (const s of list) if (s.published_at && s.headline_en && (s.status || 'published') === 'published') seen.set(s.event_key, s);
  }
  const out = [];
  for (const s of seen.values()) {
    const m = Math.max(0, Math.floor((now - Date.parse(s.published_at)) / 60000));
    if (m >= KEEP) continue;
    out.push({ m, h: s.headline_en, o: String(s.source?.name || '').split(' — ')[0], u: /^https?:/.test(s.source?.url || '') ? s.source.url : '', x: `${s.headline_en} ${s.original_headline || ''}`, w: s.entities?.people || [] });
  }
  return out.sort((a, b) => a.m - b.m);
}

/** Two-word phrases that jumped in the last 24 hours and are not already covered by a listed narrative. */
export function spot(stories, covered, max = 4) {
  // A person's name on its own is not a narrative.
  const names = new Set(stories.flatMap((s) => s.w || []).map((n) => n.toLowerCase()));
  const isName = (p) => [...names].some((n) => n.includes(p)) || /^(president|minister|governor|justice|secretary|singh|gandhi) | (singh|gandhi|modi|shah|murmu)$/.test(p);
  const phrases = (h) => {
    const w = h.replace(/[’‘]/g, "'").split(/[^A-Za-z']+/).filter(Boolean), s = new Set();
    for (let i = 1; i < w.length; i++) { const a = w[i - 1].replace(/'s$/, ''), b = w[i].replace(/'s$/, '');
      if (a.length > 2 && b.length > 2 && !STOP.has(a.toLowerCase()) && !STOP.has(b.toLowerCase()) && /^[A-Z]/.test(a) && /^[A-Z]/.test(b)) s.add(`${a} ${b}`.toLowerCase()); }
    return s;
  };
  const cur = new Map(), old = new Map(); let nc = 0, no = 0;
  for (const s of stories) { const t = s.m < DAY ? cur : s.m < 8 * DAY ? old : null; if (!t) continue; t === cur ? nc++ : no++; for (const p of phrases(s.h)) { if (!t.has(p)) t.set(p, []); t.get(p).push(s); } }
  const cand = [...cur].map(([p, l]) => ({ p, l, outlets: new Set(l.map((s) => s.o)).size, r: (l.length / (nc || 1)) / (((old.get(p)?.length || 0) + .5) / (no || 1)) }))
    .filter((c) => c.l.length >= 4 && c.outlets >= 4 && c.r >= 3 && !isName(c.p) && c.l.filter((s) => covered.has(s.u)).length < c.l.length * .4)
    .sort((a, b) => b.l.length * Math.log2(Math.min(b.r, 16)) - a.l.length * Math.log2(Math.min(a.r, 16)));
  const pick = [], used = new Set();
  for (const c of cand) { if (pick.length >= max) break; if (c.l.filter((s) => used.has(s.u)).length >= c.l.length * .3) continue; c.l.forEach((s) => used.add(s.u)); pick.push(c); }
  return pick.map((c) => ({ p: c.p, n: c.p.replace(/\b\w/g, (x) => x.toUpperCase()), re: new RegExp(c.p.replace(' ', "(?:'s)?\\s+"), 'i') }));
}

export function build(stories, config, now) {
  const row = (s) => [s.m, s.h, s.o, s.u], st = {}, covered = new Set();
  const list = config.narratives.map((n) => {
    const test = matcher(n), hit = stories.filter((s) => test(s.x));
    hit.forEach((s) => covered.add(s.u)); st[n.k] = hit.map(row);
    const { match, also, not, case: c, ...show } = n; return show;
  });
  for (const a of spot(stories, covered)) { const k = 'auto-' + a.p.replace(/[^a-z]+/g, '-'); list.push({ k, n: a.n, auto: true }); st[k] = stories.filter((s) => a.re.test(s.x)).map(row); }
  return { generated_at: new Date(now).toISOString(), summaries_as_of: config.summaries_as_of, list, tot: stories.map((s) => s.m), st };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = process.argv[2] || 'site', root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const now = Date.parse(JSON.parse(fs.readFileSync(path.join(site, 'version.json'), 'utf8')).generated_at);
  const out = build(loadStories(site, now), JSON.parse(fs.readFileSync(path.join(root, 'config', 'narratives.json'), 'utf8')), now);
  fs.writeFileSync(path.join(site, 'narratives.json'), JSON.stringify(out));
  fs.copyFileSync(path.join(root, 'src', 'web', 'narratives.html'), path.join(site, 'narratives.html'));
  console.log(`Narratives: ${out.list.length} (${out.list.filter((n) => n.auto).map((n) => n.n).join(', ') || 'none spotted'}) from ${out.tot.length} stories`);
}
