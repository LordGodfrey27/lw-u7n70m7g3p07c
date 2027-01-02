// On Record page data: reads the last 10 days of <site>/media, picks what politicians said, and writes <site>/on-record.json.
// Usage: node scripts/on-record.js site
// Corrections: put a wrong story's key in "drop" in config/on-record.json; it disappears on the next run.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AFTER, collect, ist, outletName } from '../src/pipeline/statements.js';

export function build(days, config, now) {
  const from = new Date(now - 10 * 864e5).toISOString();
  const stories = days.flatMap((d) => d.stories || []).filter((s) => s.h && s.d && s.k && Array.isArray(s.o) && s.o.length && /^https?:/.test(s.u || ''));
  const rows = collect(stories, [], config.drop || [], from > AFTER ? from : AFTER);
  // The AI desk's work (scripts/claude-desk.js): statements the rules missed, and corrected topics or types. Links always come from the story.
  const byKey = new Map(stories.map((s) => [s.k, s])), gone = new Set(config.drop || []);
  for (const a of config.add || []) {
    const s = byKey.get(a.k); if (!s || gone.has(a.k) || rows.some((r) => r.ks.includes(a.k))) continue;
    const t = ist(s.d); rows.push({ k: s.k, at: s.d, l: a.l, d: t.slice(0, 10), tm: t.slice(11, 16), ty: a.ty, tp: a.tp, s: s.h, h: a.s, ai: 1, cd: 1, o: [...new Set(s.o.map(outletName))], u: s.u.split('?utm')[0], ks: [s.k], ...(a.p ? { p: a.p } : {}) });
  }
  for (const r of rows) Object.assign(r, (config.fix || {})[r.k] || {});
  return { at: new Date(now).toISOString(), last: stories.reduce((m, s) => (s.d > m ? s.d : m), ''), rows, drop: config.drop || [], x: config.x || [], pm: config.pm || [] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), site = path.resolve(process.argv[2] || 'site'), dir = path.join(site, 'media');
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(-12);
  const days = files.flatMap((f) => { try { return [JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))]; } catch { return []; } });
  const out = build(days, JSON.parse(fs.readFileSync(path.join(root, 'config', 'on-record.json'), 'utf8')), Date.now());
  // pv: a fingerprint of the page. An open page that sees a different one in the data reloads itself, so nobody keeps an old copy.
  const html = fs.readFileSync(path.join(root, 'src', 'web', 'on-record.html'), 'utf8');
  out.pv = crypto.createHash('sha1').update(html).digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(site, 'on-record.json'), JSON.stringify(out));
  fs.writeFileSync(path.join(site, 'on-record.html'), html.replace('__PV__', out.pv));
  console.log(`On Record: ${out.rows.length} statements since the page was built, newest story ${out.last}`);
}
