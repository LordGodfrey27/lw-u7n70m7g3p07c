# Live Wire Pro — paid Telegram channel

Runs inside the existing 5-minute GitHub Actions pass. No server needed. Nothing happens until the secrets below are set.

## How a subscriber buys
1. Opens `pro.html` on the site and taps **Get Live Wire Pro on Telegram**. This opens `t.me/<ProBot>?start=pro`.
2. The bot replies with a personal Razorpay payment link (₹`PRO_PRICE_INR`, valid for 3 days).
3. Within about 5 minutes of payment, the bot sends a single-use invite to the private channel (valid for 24 hours; `/start` gets a new one).
4. Seven days before expiry, the bot sends a renewal link. On expiry, the member is removed from the channel. `/status` shows the expiry date.

Razorpay is the record of who paid: each paid link carries `notes.tg_id`. Losing the worker cache loses no subscribers.

## What the channel gets
- Each story the pipeline marks **breaking** or **developing** (first published in the last 30 minutes), posted once, up to 8 per pass.
- The final 8 AM IST briefing: executive summary, top developments with why they matter, what to watch, and the Word file.

## One-time setup (owner)
1. **Bot:** In Telegram, message @BotFather, send `/newbot`, and name it, e.g. `LiveWireProBot`. Use a new bot, not the watchlist-alert bot.
2. **Channel:** Create a **private** channel. Add the bot as an **admin** with *Invite users* and *Ban users*. Get the channel ID (`-100…`), for example by forwarding a channel post to @userinfobot.
3. **Razorpay:** Create and KYC-verify the account, then go to Settings → API Keys and generate **Live** keys. Test with **Test** keys first.
4. In the GitHub repo, go to Settings → Secrets and variables → Actions:
   - Secrets: `PRO_BOT_TOKEN`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
   - Variables: `PRO_CHANNEL_ID`, `PRO_BOT_USERNAME` (without the @), and optionally `PRO_PRICE_INR` (default 95000), `PRO_DAYS` (default 365), and `PRO_ADMIN_IDS` (your Telegram user IDs, which are never removed)
5. Each run reports a **Live Wire Pro** notice (posted, active, invited, reminded, removed).

## Note
The free site still shows the live feed and the daily briefing. To give people a reason to pay, consider limiting the free site later, for example by delaying it or holding back the briefing.
