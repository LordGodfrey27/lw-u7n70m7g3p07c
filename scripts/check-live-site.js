// After a GitHub Pages deploy, confirm the public site is actually serving the copy just built.
// On 17 Dec 2026 Pages reported every deploy as successful while serving an hour-old copy, so a
// "success" alone is not proof. This only reports (a GitHub annotation); it never fails the run.
// Usage: node scripts/check-live-site.js <page_url> [site_dir]
import fs from 'node:fs';
import path from 'node:path';

const base = (process.argv[2] || '').replace(/\/?$/, '/');
const siteDir = process.argv[3] || 'site';
const LAG_LIMIT_MIN = 15;     // live copy older than this = frozen site
const TRIES = 6, WAIT_MS = 15_000;

const built = JSON.parse(fs.readFileSync(path.join(siteDir, 'version.json'), 'utf8')).generated_at;
const minutes = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 60000);
const istTime = (iso) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) + ' IST';

let live = null, lastErr = '';
for (let i = 1; i <= TRIES; i++) {
  try {
    const r = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    live = (await r.json()).generated_at || null;
    if (live && Date.parse(live) >= Date.parse(built)) {
      console.log(`::notice title=Live site::serving the new copy (${istTime(live)})`);
      process.exit(0);
    }
  } catch (e) { lastErr = e.message; }
  if (i < TRIES) await new Promise((res) => setTimeout(res, WAIT_MS));
}

if (!live) {
  console.log(`::warning title=Live site::could not read the live site to confirm the update (${lastErr || 'no timestamp'})`);
} else {
  const lag = minutes(built, live);
  const level = lag > LAG_LIMIT_MIN ? 'error' : 'warning';
  console.log(`::${level} title=Live site::${lag > LAG_LIMIT_MIN ? 'FROZEN — ' : ''}public site still shows the ${istTime(live)} copy, ${lag} min behind the one just deployed (${istTime(built)}). If this repeats, a small commit to main usually unsticks it (see RUNBOOK section 9).`);
}
