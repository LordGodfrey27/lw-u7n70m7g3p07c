-- Live Wire Pro: paid Telegram channel. Razorpay stays the record of who paid; these tables only remember what was sent.
CREATE TABLE IF NOT EXISTS pro_member (
  tg_id TEXT PRIMARY KEY,
  name TEXT,
  paid_until TEXT NOT NULL,
  invited_until TEXT,          -- paid_until value an invite was last sent for
  reminded_until TEXT,         -- paid_until value a renewal reminder was last sent for
  removed_until TEXT           -- paid_until value the member was removed at
);
CREATE TABLE IF NOT EXISTS pro_link (
  id TEXT PRIMARY KEY,
  tg_id TEXT NOT NULL,
  short_url TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pro_post (
  event_key TEXT PRIMARY KEY,
  sent_at TEXT NOT NULL
);
