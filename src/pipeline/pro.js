// Live Wire Pro — a paid, private Telegram channel, run entirely from the 5-minute worker pass (no server needed).
//
// Subscriber flow:  site "Get Pro" button -> t.me/<ProBot>?start=pro -> bot replies with a personal Razorpay payment link
// -> on payment the bot sends a single-use channel invite -> 7 days before expiry it sends a renewal link
// -> on expiry the member is removed from the channel.
// Channel content: breaking/developing stories as they happen, and the 8 AM IST briefing (summary + Word file).
//
// Razorpay is the record of who paid (paid payment links carry notes.tg_id), so a lost worker cache loses nothing.
// Needs: PRO_BOT_TOKEN (a second bot, not the watchlist-alert bot), PRO_CHANNEL_ID (bot must be channel admin),
// RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET. Optional: PRO_PRICE_INR, PRO_DAYS, PRO_ADMIN_IDS (comma-separated, never removed).
import { formatAlert } from './alerts-telegram.js';
import { logger } from '../lib/logger.js';

const TG = 'https://api.telegram.org';
const RZP = 'https://api.razorpay.com/v1';
const DAY = 86400_000;
const PRODUCT = 'livewire_pro';
const html = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inr = (n) => new Intl.NumberFormat('en-IN').format(n);
const istDay = (iso) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

export function proConfig(env = process.env) {
  return {
    token: String(env.PRO_BOT_TOKEN || '').trim(),
    channel: String(env.PRO_CHANNEL_ID || '').trim(),
    keyId: String(env.RAZORPAY_KEY_ID || '').trim(),
    keySecret: String(env.RAZORPAY_KEY_SECRET || '').trim(),
    price: Number(env.PRO_PRICE_INR) || 95000,
    days: Number(env.PRO_DAYS) || 365,
    admins: new Set(String(env.PRO_ADMIN_IDS || '').split(',').map((s) => s.trim()).filter(Boolean)),
  };
}

function client(c, fetchImpl) {
  const tg = async (method, body, form) => {
    const r = await fetchImpl(`${TG}/bot${c.token}/${method}`, form ? { method: 'POST', body: form }
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(`Telegram ${method}: ${String(j.description || r.status).slice(0, 120)}`);
    return j.result;
  };
  const auth = 'Basic ' + Buffer.from(`${c.keyId}:${c.keySecret}`).toString('base64');
  const rzp = async (p, body) => {
    const r = await fetchImpl(`${RZP}${p}`, { method: body ? 'POST' : 'GET', headers: { authorization: auth, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Razorpay ${p.split('?')[0]}: ${String(j.error?.description || r.status).slice(0, 120)}`);
    return j;
  };
  const say = (chat, text) => tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  return { tg, rzp, say };
}

/** Membership from Razorpay: each paid link adds PRO_DAYS from the later of payment time and current expiry. */
export function membersFromLinks(links, days) {
  const byUser = new Map();
  for (const l of links) {
    if (l.status !== 'paid' || l.notes?.product !== PRODUCT || !l.notes?.tg_id) continue;
    const at = (l.updated_at || l.created_at) * 1000;
    (byUser.get(l.notes.tg_id) || byUser.set(l.notes.tg_id, []).get(l.notes.tg_id)).push({ at, name: l.notes.name });
  }
  const out = new Map();
  for (const [id, pays] of byUser) {
    let until = 0;
    for (const p of pays.sort((a, b) => a.at - b.at)) until = Math.max(until, p.at) + days * DAY;
    out.set(id, { paid_until: new Date(until).toISOString(), name: pays.at(-1).name || '' });
  }
  return out;
}

async function paymentLink(db, api, c, user, now) {
  const live = db.get('SELECT short_url FROM pro_link WHERE tg_id = ? AND expires_at > ?', user.id, new Date(now + 3600_000).toISOString());
  if (live) return live.short_url;
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || '';
  const expire = Math.floor(now / 1000) + 3 * 86400;
  const l = await api.rzp('/payment_links', {
    amount: c.price * 100, currency: 'INR', accept_partial: false, expire_by: expire,
    reference_id: `lw-${user.id}-${Math.floor(now / 1000)}`, description: `Live Wire Pro — ${c.days} days`,
    notes: { product: PRODUCT, tg_id: String(user.id), name: name.slice(0, 80) }, reminder_enable: false,
  });
  db.run('INSERT OR REPLACE INTO pro_link(id, tg_id, short_url, expires_at) VALUES (?,?,?,?)', l.id, String(user.id), l.short_url, new Date(expire * 1000).toISOString());
  return l.short_url;
}

async function invite(api, c, tgId, now) {
  const l = await api.tg('createChatInviteLink', { chat_id: c.channel, member_limit: 1, expire_date: Math.floor(now / 1000) + 86400, name: `pro-${tgId}`.slice(0, 32) });
  return l.invite_link;
}

const pitch = (c) => `<b>Live Wire Pro</b>\nA private channel for people who need Indian politics before it trends:\n• Breaking and developing political stories, cross-checked across outlets, minutes after they break\n• The 8 AM IST briefing: top developments, why they matter, opposition lines, states, what to watch (with Word file)\n\n<b>₹${inr(c.price)}</b> for ${c.days} days.`;

/** Answer bot messages: /start → pay link or (if active) invite; /status → expiry. */
async function handleUpdates(db, api, c, members, now) {
  const off = Number(db.get("SELECT v FROM meta WHERE k = 'pro_tg_offset'")?.v || 0);
  const ups = await api.tg('getUpdates', { offset: off, allowed_updates: ['message'], timeout: 0 });
  let handled = 0;
  for (const u of ups) {
    db.run("INSERT OR REPLACE INTO meta(k, v) VALUES ('pro_tg_offset', ?)", String(u.update_id + 1));
    const m = u.message;
    if (!m?.from || m.chat?.type !== 'private') continue;
    const id = String(m.from.id); const text = String(m.text || '').trim().toLowerCase();
    const mem = members.get(id); const active = mem && Date.parse(mem.paid_until) > now;
    try {
      if (text.startsWith('/status')) {
        await api.say(id, active ? `Your Pro access runs until <b>${istDay(mem.paid_until)}</b>.` : 'You do not have active Pro access. Send /start to subscribe.');
      } else if (active && (text.startsWith('/start') || text.startsWith('/join'))) {
        await api.say(id, `You are subscribed until <b>${istDay(mem.paid_until)}</b>. Your personal invite (one use, valid 24 hours):\n${html(await invite(api, c, id, now))}`);
      } else if (text.startsWith('/start') || text.startsWith('/join') || text.startsWith('/renew')) {
        await api.say(id, `${pitch(c)}\n\nPay securely by UPI, card or netbanking (Razorpay):\n${html(await paymentLink(db, api, c, m.from, now))}\n\nYour channel invite arrives here within about 5 minutes of payment.`);
      } else {
        await api.say(id, 'Send /start to subscribe to Live Wire Pro, or /status to see your access.');
      }
      handled++;
    } catch (e) { logger.warn('pro bot reply failed', { error: e.message }); }
  }
  return handled;
}

/** Invite new payers, remind 7 days before expiry, remove lapsed members. */
async function syncMembers(db, api, c, members, now) {
  const r = { invited: 0, reminded: 0, removed: 0 };
  for (const [id, m] of members) {
    db.run(`INSERT INTO pro_member(tg_id, name, paid_until) VALUES (?,?,?)
      ON CONFLICT(tg_id) DO UPDATE SET paid_until = excluded.paid_until, name = excluded.name`, id, m.name, m.paid_until);
  }
  for (const row of db.all('SELECT * FROM pro_member')) {
    const until = Date.parse(row.paid_until);
    try {
      if (until > now && row.invited_until !== row.paid_until) {
        const renewed = !!row.invited_until && !row.removed_until;
        await api.say(row.tg_id, renewed ? `Thank you — Live Wire Pro is renewed until <b>${istDay(row.paid_until)}</b>.`
          : `Payment received — welcome to Live Wire Pro (until <b>${istDay(row.paid_until)}</b>).\nJoin the channel with your personal invite (one use, valid 24 hours; send /start for a new one):\n${html(await invite(api, c, row.tg_id, now))}`);
        db.run('UPDATE pro_member SET invited_until = ?, removed_until = NULL WHERE tg_id = ?', row.paid_until, row.tg_id); r.invited++;
      } else if (until > now && until - now < 7 * DAY && row.reminded_until !== row.paid_until) {
        const u = { id: row.tg_id, first_name: row.name };
        await api.say(row.tg_id, `Your Live Wire Pro access ends on <b>${istDay(row.paid_until)}</b>. Renew for another ${c.days} days (₹${inr(c.price)}):\n${html(await paymentLink(db, api, c, u, now))}`);
        db.run('UPDATE pro_member SET reminded_until = ? WHERE tg_id = ?', row.paid_until, row.tg_id); r.reminded++;
      } else if (until <= now && row.removed_until !== row.paid_until && !c.admins.has(row.tg_id)) {
        await api.tg('banChatMember', { chat_id: c.channel, user_id: Number(row.tg_id), until_date: Math.floor(now / 1000) + 60 });
        await api.tg('unbanChatMember', { chat_id: c.channel, user_id: Number(row.tg_id), only_if_banned: true });
        await api.say(row.tg_id, 'Your Live Wire Pro access has ended. Send /renew to subscribe again.').catch(() => {});
        db.run('UPDATE pro_member SET removed_until = ? WHERE tg_id = ?', row.paid_until, row.tg_id); r.removed++;
      }
    } catch (e) { logger.warn('pro member sync failed', { tg_id: row.tg_id, error: e.message }); }
  }
  return r;
}

/** Breaking/developing stories from the last 30 minutes, each posted once (max 8 per pass). */
async function postStories(db, api, c, now) {
  const since = new Date(now - 30 * 60_000).toISOString();
  const rows = db.all(`SELECT f.event_key, f.payload_json FROM flash f LEFT JOIN pro_post p ON p.event_key = f.event_key
    WHERE f.status = 'published' AND f.is_demo = 0 AND p.event_key IS NULL AND f.sort_at >= ? AND f.urgency IN ('breaking','developing')
    ORDER BY f.sort_at ASC LIMIT 40`, since);
  let sent = 0;
  for (const r of rows) {
    const f = JSON.parse(r.payload_json);
    if (f.leader_only) continue;
    if (sent >= 8) break;
    try {
      await api.tg('sendMessage', { chat_id: c.channel, text: formatAlert(f, [f.urgency === 'breaking' ? 'BREAKING' : 'Developing']), parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
      db.run('INSERT OR IGNORE INTO pro_post(event_key, sent_at) VALUES (?,?)', r.event_key, new Date(now).toISOString()); sent++;
    } catch (e) { logger.warn('pro post failed', { error: e.message }); break; }
  }
  return sent;
}

export function briefText(b) {
  const a = b.analysis || {};
  const lines = [`☀️ <b>Live Wire Morning Briefing — ${html(istDay(`${b.day}T12:00:00+05:30`))}</b>`];
  for (const e of (a.executive_summary || []).slice(0, 4)) lines.push(`• ${html(e)}`);
  for (const t of (a.top_developments || []).slice(0, 6)) lines.push(`\n<b>${html(t.title)}</b>\n${html(t.what_happened)}\n<i>Why it matters:</i> ${html(t.why_it_matters)}`);
  if (!a.top_developments?.length) for (const t of (b.top_stories || []).slice(0, 6)) lines.push(`• ${html(t.headline)}`);
  if (a.what_to_watch?.length) lines.push(`\n<b>What to watch</b>\n${a.what_to_watch.slice(0, 5).map((w) => `• ${html(w)}`).join('\n')}`);
  let s = lines.join('\n');
  if (s.length > 4000) s = s.slice(0, 3990).replace(/<[^>]*$/, '') + '…';
  return s;
}

/** Post yesterday's final 8 AM edition once (summary + Word file). */
async function postBriefing(db, api, c, docx, now) {
  const final = db.all('SELECT json FROM daily_briefing ORDER BY day DESC LIMIT 2').map((r) => JSON.parse(r.json)).find((b) => !b.partial);
  // Only a fresh edition (made in the last 12 hours), so switching Pro on never floods the channel with old briefings.
  if (!final || now - Date.parse(final.generated_at) > 12 * 3600_000) return null;
  const key = `pro_brief_${final.day}`;
  if (db.get('SELECT v FROM meta WHERE k = ?', key)) return null;
  await api.tg('sendMessage', { chat_id: c.channel, text: briefText(final), parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  if (docx) {
    const form = new FormData();
    form.append('chat_id', c.channel);
    form.append('document', new Blob([docx(final)]), `Live-Wire-Briefing-${final.day}.docx`);
    await api.tg('sendDocument', null, form).catch((e) => logger.warn('pro brief file failed', { error: e.message }));
  }
  db.run('INSERT OR REPLACE INTO meta(k, v) VALUES (?, ?)', key, new Date().toISOString());
  return final.day;
}

export async function runPro(db, { env = process.env, fetchImpl = fetch, now = Date.now(), docx = null } = {}) {
  const c = proConfig(env);
  if (!c.token || !c.channel) return { status: 'not_configured' };
  const api = client(c, fetchImpl);
  const out = { status: 'ok' };
  try { out.posted = await postStories(db, api, c, now); } catch (e) { out.posts_error = e.message; }
  try { out.briefing = await postBriefing(db, api, c, docx, now) || 'none'; } catch (e) { out.briefing_error = e.message; }
  if (!c.keyId || !c.keySecret) return { ...out, payments: 'not_configured' };
  let members = new Map();
  try {
    const j = await api.rzp('/payment_links?count=100');
    members = membersFromLinks(j.payment_links || [], c.days);
    out.active = [...members.values()].filter((m) => Date.parse(m.paid_until) > now).length;
  } catch (e) { return { ...out, payments_error: e.message }; }
  try { out.bot_messages = await handleUpdates(db, api, c, members, now); } catch (e) { out.bot_error = e.message; }
  Object.assign(out, await syncMembers(db, api, c, members, now));
  return out;
}
