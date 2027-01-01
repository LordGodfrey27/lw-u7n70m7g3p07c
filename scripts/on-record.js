// On Record page data: reads the last 10 days of <site>/media, picks what politicians said, and writes <site>/on-record.json.
// Usage: node scripts/on-record.js site
// Corrections: put a wrong story's key in "drop" in config/on-record.json; it disappears on the next run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AFTER, collect } from '../src/pipeline/statements.js';

export function build(days, config, now) {
  const from = new Date(now - 10 * 864e5).toISOString();
  const stories = days.flatMap((d) => d.stories || []).filter((s) => s.h && s.d && s.k && Array.isArray(s.o) && s.o.length && /^https?:/.test(s.u || ''));
  const rows = collect(stories, [], config.drop || [], from > AFTER ? from : AFTER);
  return { at: new Date(now).toISOString(), last: stories.reduce((m, s) => (s.d > m ? s.d : m), ''), rows, drop: config.drop || [], x: config.x || [], pm: config.pm || [] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), site = path.resolve(process.argv[2] || 'site'), dir = path.join(site, 'media');
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(-12);
  const days = files.flatMap((f) => { try { return [JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))]; } catch { return []; } });
  const out = build(days, JSON.parse(fs.readFileSync(path.join(root, 'config', 'on-record.json'), 'utf8')), Date.now());
  fs.writeFileSync(path.join(site, 'on-record.json'), JSON.stringify(out));
  fs.copyFileSync(path.join(root, 'src', 'web', 'on-record.html'), path.join(site, 'on-record.html'));
  console.log(`On Record: ${out.rows.length} statements since the page was built, newest story ${out.last}`);
}
