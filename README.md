# Vietlott Fortune

Plans Vietlott tickets on a fixed monthly budget. Each day it says which tickets are worth buying and with which numbers;
the player buys them in the Vietlott or MoMo app, taps "Tôi đã mua", and the app checks the results and counts the money
spent and received. Every screen shows the honest expected return (a 10.000 đ ticket brings back about 3.000–6.000 đ on
average, about 10.000 đ only on a Lotto 5/35 split day), so there is no promise of profit. The interface is plain
Vietnamese for players who are not technical.

Live at https://vietlott.cyberskill.world (Vercel team cyberskill-world, project vietlott; every push to `main`
deploys). Its `*.vercel.app` URLs are behind Vercel Authentication.

Specs: [handoff.md](handoff.md) (the app) and [handoff-2.md](handoff-2.md) (public dashboard and community). Design
system: [design/notes.md](design/notes.md). This README describes the app as built; the last section lists where it
differs from the specs.

## What players see
- **Lịch chơi** (`/`): the next ticket to buy (game, draw, numbers, countdown to sale close, "Tôi đã mua" with price,
  payment and own numbers behind the options button), the month in one line, a 14-day strip with one dot per game, and
  the chosen day's tickets: buy, undo, bought, missed, or a greyed "Không mua" card with the jackpot now against the
  size that would make it worth buying. A Lotto 5/35 split day gets one card for all its tickets.
- **Kết quả** (`/ket-qua`): Vé của tôi (net first, then spent and received; each ticket with the draw's numbers and its
  own numbers that did not come out faded), "Cả nhà trúng thưởng" (shared wins, once anyone has one), and every draw of
  every game, 30 at a time with "Xem thêm". `/so-ve` redirects here.
- **Phương pháp**: money back per 10.000 đ for each game, the four things the app does about it, the number-picking
  methods tested and rejected, and the full statistics folded.
- **Thiết lập**: the plan wizard (budget, buying time, strategy, per-game switches; the "Áp dụng kế hoạch" bar follows
  the screen while there are unapplied changes), alert email and reminders, nickname and "Chia sẻ khi trúng", password,
  login email, Google link, backup and restore, sign-out.
- **Guests** get a public home page (how it works, next draws, money back per game), Kết quả and Phương pháp.
- `/chinh-sach-rieng-tu` is the privacy policy (Google sign-in needs it) and `/ung-ho` is "Ủng hộ tác giả" (the author's
  MoMo fund QR, `public/momo-qr.jpg`). Both are linked at the bottom of the guest home page and of Thiết lập.
- Phones get a bottom tab bar, and the app installs to the home screen (manifest plus icons drawn from the logo).

## Run it
Keys live in `.env.local` (gitignored): `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
```bash
set -a; . ./.env.local; set +a
npm run dev                              # web app on http://localhost:3000
npm test                                 # picks, schedule, planner, ledger vs test vectors and the reference JS
python3 crawler/crawl.py --selftest      # offline crawler checks (parsers, consensus, settlement, alerts)
python3 crawler/crawl.py                 # fetch, reconcile, upsert, settle, email alerts, log sync_runs
python3 crawler/crawl.py --dry-run       # fetch the mirrors only
python3 crawler/seed.py                  # data/*.csv -> vietlott_draws/draw_sources (idempotent)
python3 crawler/backfill.py [--games lotto535,power655] [--since YYYY-MM-DD] [--no-fetch] [--report FILE]
python3 crawler/maintain.py watchdog|backup DIR|restore DIR
node scripts/methods.ts [--dry-run]      # strategy table + signal -> latest vietlott_sync_runs
supabase db query --linked --project-ref lvnzcwjxreamelewdwql -f supabase/policy_test.sql   # 24 RLS checks, rolled back
```
If the dev server keeps serving an old version of a file after an edit, stop and start it again.

## How it fits together
- **Web app** (`app/`): client-only Next.js with the anon key; RLS in Postgres is the security boundary.
  `app/brand-icon.tsx` draws the logo (five lottery balls in the five game colours on the indigo tile) once, for the
  header, the favicon, the apple-touch icon and the 192/512 manifest icons (PNG via next/og); `public/logo.svg` is a copy
  for documents.
- **Core logic** (`lib/`, TypeScript, tested): `picks.ts` (deterministic picks, bit-exact with `reference/`),
  `schedule.ts` (VN-time calendar, expected draw ids, Bingo18 ids), `planner.ts` (monthly budget plan, expected return,
  jackpot rules, `breakEven`), `methods.ts` (strategy evaluation), `app.ts` (data loading, ledger, formatting).
- **Crawler** (`crawler/`, Python): fetches results, reconciles sources, settles tickets, emails alerts. GitHub Actions
  runs it 3×/day (`.github/workflows/crawl.yml`, secrets `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, optional
  `RESEND_API_KEY`, `RESEND_FROM`; `NOTIFY_EMAIL` is written in the workflow files), then `scripts/methods.ts`.
- **Database**: Supabase project **playground** (`lvnzcwjxreamelewdwql`), shared with other apps, so every table, enum and
  function is prefixed `vietlott_`. [supabase/schema.sql](supabase/schema.sql) is the source of truth; the other files in
  `supabase/` are migrations already applied (handoff-2, fee per ticket, plan by return, dropped pools and settings).

## Accounts and sign-in
- **Two ways in**: email and password, or Google (`signInWithGoogle` in `app/shell.tsx`, `prompt=select_account`).
- **Registration**: Auth is shared with the other apps in the project, so an account is **registered** here when
  `user_metadata.app = 'vietlott'`. "Tạo tài khoản" sets it; a Google sign-in started from this app sets it on return
  (`vf-google` in sessionStorage); any other signed-in but unregistered account is asked "Dùng tài khoản này?".
- **Google and email are one account** when the email matches and is confirmed (Supabase links the identities). Thiết lập
  shows "Liên kết Google" for an account without Google (manual linking, any Google email), "Đã liên kết Google" once
  linked, and "Đặt mật khẩu" instead of "Đổi mật khẩu" for an account made with Google.
- **Google setup** (11/2026):
  - Google Cloud project "Vietlott Fortune": a web OAuth client whose redirect URI is
    `https://lvnzcwjxreamelewdwql.supabase.co/auth/v1/callback`.
  - Consent screen in production, scopes email/profile/openid, homepage and privacy policy URLs set. No logo was
    uploaded: a logo would require Google's brand verification.
  - Supabase Auth: Google provider on, "Allow manual linking" on, redirect URLs `https://vietlott.cyberskill.world/**`
    and `http://localhost:3000/**`.
- **Đăng xuất** signs out this device only (`scope: 'local'`).
- **What each account can see**:
  - Guests can read only `vietlott_draws`, `vietlott_draw_sources`, `vietlott_sync_runs` and the aggregate functions below.
  - A registered account reads and writes only its own tickets, settlements, settings, settings history, profile and
    reactions (`owner = auth.uid()`). Its first sign-in creates its settings row with its own random salt.
- **Tickets** can be bought or undone only before sale closes (`vietlott_close_at`); afterwards only `actual_won` and
  `note` change. Ticket ids are `${game}_${drawKey}_${owner}`.
- **Login email vs alert email**: "Đổi email đăng nhập" changes the Auth email (its confirmation link opens another
  app's page because Auth is shared, but the change applies). Alerts and the .ics go to the separate
  `vietlott_settings.email`.
- **Deleting an account** (the privacy page promises it within 30 days of an email to info@cyberskill.world):
  - First delete the owner's rows from `vietlott_tickets` (settlements cascade), `vietlott_settings` and
    `vietlott_settings_history`. These have no foreign key to `auth.users`.
  - Then delete the user in Supabase Auth; profiles and reactions cascade.

## Results and sources
- **Sources**: three GitHub mirrors of vietlott.vn, plus two web sources independent of them: `html:xskt`
  (xskt.com.vn) and `html:kqdt` (ketquadientoan.com), for Power, Mega, Lotto 5/35, Max 3D and Max 3D Pro. Bingo18 has no
  public results page, so it stays on the mirrors. `parse_xskt` / `parse_kqdt` drop malformed blocks rather than fix them
  (fixtures in `crawler/fixtures/`).
- **Consensus** (`consensus()`):
  - `verified` needs ≥ 2 agreeing sources, at least one of them a web source (`html:*`, `official:*`, `press`, `manual`).
  - Mirrors agreeing among themselves only give `mirror`, which settles tickets provisionally like `single`.
  - Any disagreement is `conflict`, unless an `official:vietlott.vn` source settles it.
  - Stored sources vote together with fresh ones, so re-reading never downgrades a verified draw.
- **Players never see sources or verification status**: Kết quả shows the numbers, or "đang kiểm tra" for a conflict.
  Typing results by hand was removed from the app in 11/2026. Manual rows already stored still vote, and backups carry them.
- **Backfill**: the whole history was backfilled from both web sites once, on 2026-11-08 (`crawler/backfill.py`,
  resumable; `--no-fetch` only re-reconciles).

## Planner rules
- **Settings history** (`vietlott_settings_history`): each save records `{budget, buyTime, plan}` from that day. Each
  month uses the entry in force on its last day, so a change never re-plans a past month. A plan keeps applying to the
  following months until it is changed.
- **Jackpots and market**: every crawl writes `summary.jackpots = {power655: {jackpot1, jackpot2}, mega645: {jackpot},
  lotto535: {jackpot, split_next, split_date}}` (VND or null); CI then adds `summary.signal` and `summary.market`
  (`scripts/methods.ts`). Each decision uses the latest crawl at or before that draw's sale close (`jackpotsAt`), so past
  draws never change.
- **`expectedReturn(game, jk, split)`**, before the payment fee (equal for all games):
  - fixed prizes: RTP × the Max 3D units-digit boost (signal mean / 10%: the hot digit's rate over the last 150 draws of
    both products; the on/off gate stays on the full walk-forward test);
  - jackpot tiers: after the 10% tax above 20 tr, times the share kept when other tickets win too ((1 − e^−λ)/λ,
    λ = tickets sold ÷ odds, sales ≈ a·J^b fitted on 3-match winners);
  - a Lotto 5/35 split draw: the realised after-tax return of the last 6 split days (`market.splitReturn`, ≈ 100% in
    11/2026).
- **Order by return** (`monthPlan`):
  - Fixed-prize games (Bingo18, Max 3D family) come first, best return first.
  - A Power, Mega or Lotto draw is bought only when its return beats the best enabled fixed-prize game (`returnFloor`).
    Otherwise it is released and its budget can buy later draws.
  - Unplanned draws that beat the floor are bought in time order, if needed by dropping the lowest-return later ticket.
  - With no jackpot data the base plan is unchanged.
  - One ticket per draw, so the budget is a ceiling: what is not scheduled is kept for split days or left unused
    (Thiết lập shows the breakdown).
- **The threshold stays automatic**: there is no user setting for "how big a jackpot". `breakEven` finds the smallest
  main jackpot at which a ticket reaches the floor (11/2026: Power ≈ 129 tỷ, Mega ≈ 46 tỷ). "Ít lỗ nhất" in Thiết lập and
  the greyed "Không mua" cards on Lịch chơi show it.
- **Plan wizard** (Thiết lập): budget, buying time, then a strategy (`suggestPlan`: Ít lỗ nhất, Trúng nhỏ đều, Săn
  jackpot) shown as a live plan for the month that can be adjusted before "Áp dụng kế hoạch"; `strategyOf` recognises an
  unchanged suggestion. Split tickets scale with the budget (`splitFor`: ~30 per 1 tr, 5 to 30).
- **Buying** (Lịch chơi): "Tôi đã mua" records the ticket with the defaults in one tap. The options button opens:
  - the price (Max 3D family, Bingo18);
  - the payment: MoMo +3%, or another way with any fee in đ, 0 by default; the first choice repeats the latest purchase's;
  - the player's own numbers (`parsePick`, method 'Tự chọn', settled like any ticket);
  - a note.

  The fee is stored on the ticket, and plans count tickets at their price.
- **Settlement uses what Vietlott paid**: for a won jackpot (share per winner) and every Lotto 5/35 tier, the amount
  comes from the draw's prize table (`paid()`), so split-day and jackpot wins need no typing. Kết quả shows Nhận as text,
  with "Sửa" on winning tickets only.
- **Bingo18 ids**:
  - Ids are counted from the latest anchor (first id of a day) on or before each day.
  - The crawler publishes `summary.bingo_ref` when a day's lowest id follows the previous day-with-draws' highest id.
    This keeps ids right after a break (Tết: ids run on, the days off have no draws).
  - An anchor never moves an earlier day's keys (`setBingoRefs`).
- **Split days** (`splitTickets`, Lotto 5/35, default 10):
  - Tickets are bought on the split draw: the 21:00 draw of the day AFTER an unwon jackpot passed 12 tỷ (`split_date`;
    passing it at 13:00 leaves that evening an ordinary draw).
  - Extra tickets are keyed `${date}T21#n` and use the least-picked special number (`signal.lotto535`), so shared
    prizes split among fewer winners.
  - Lịch chơi shows them on one card, lines grouped by 6 (one Vietlott order each), with one "Tôi đã mua cả N vé"
    button (or the first n) and one Hoàn tác (`buyMany` / `undoMany`).
- **Methods** (Phương pháp): CI recomputes the strategy table after each crawl and stores `summary.methods` and
  `summary.signal`. Max 3D picks follow the signal only while it passes the pre-registered threshold.

## Shared wins
- Community numbers leave the database only through `security definer` functions that return aggregates, never an
  owner id, ticket id or email.
- `vietlott_feed(limit)` returns wins of people who set a nickname and turned on "Chia sẻ khi trúng", plus recent
  Power/Mega/Lotto results. The app asks for 40 items and shows the newest 5 wins on Kết quả, with one 🎉 per person
  (`vietlott_reactions`). Nothing shows until someone has shared a win.
- The rest of Cả nhà (today's buyers and tickets, money returned, number coverage) was removed from the app in 11/2026.
  `vietlott_community(date)` is still in the database, unused.

## Alerts and maintenance
- **Emails** (Resend, optional):
  - One message per user per crawl, to that user's `vietlott_settings.email`, with only the alerts new since the last
    run (`summary.alerts`): their wins and the Lotto split-draw warning.
  - Operator alerts go only to emails in `vietlott_members`: results missing after 3 h, source conflicts, and
    prize-table mismatches (a fixed tier of Power, Mega or Lotto paid ≠ `PRIZES`, last 3 draws, Lotto split days
    excluded; `prize_mismatches`).
  - Add a member: `supabase db query --linked --project-ref lvnzcwjxreamelewdwql "insert into vietlott_members values ('x@y');"`.
  - Reminders: the .ics from Thiết lập, one event a day at the buying time.
- **Crawl failure** (`crawl.yml`):
  - The crawler selftest runs first (parsers, settlement and alerts on an in-memory `FakeDB` that rejects mixed-key
    batches like PostgREST), so broken code never writes.
  - If any step fails, `maintain.py crawl-failed` emails `NOTIFY_EMAIL` the run link and the last log lines, secrets
    masked.
- **Deploy check** (`crawl.yml`, every crawl): `/version` reports the commit the live site was built from
  (`VERCEL_GIT_COMMIT_SHA`). `maintain.py deploy-check` emails `NOTIFY_EMAIL` how to redeploy when main's head is over
  1 h old and the site still runs another commit (Vercel skipped two merges silently in 11/2026).
- **Watchdog** (`.github/workflows/maintenance.yml`, daily): fails the job and emails `NOTIFY_EMAIL` when the last crawl
  is more than 36 h old. Players see a plain "Kết quả chưa được cập nhật" notice.
- **Backups** (weekly, Mon 08:53 ICT, to the `backups` branch):
  - They cover settings and their history, tickets, settlements, profiles, reactions and manual results.
  - `maintain.py restore DIR` upserts them back; older backups without the newer files are skipped per file.
  - Draws are not backed up: the CSV seed and the crawler rebuild them.

## Differences from the handoffs
From [handoff.md](handoff.md):
- Verification is stricter than §0: mirrors share crawl bugs, so `verified` needs a web source (`mirror` status added
  to the enum).
- Multi-user from the start (registration tag, per-owner RLS) instead of a single user; Google sign-in added in 11/2026.

From [handoff-2.md](handoff-2.md):
- **Ticket ids carry the owner.** The old `${game}_${key}` was a global primary key, so two people could not buy the same
  draw. The crawler treats ids as opaque. Importing an old artifact backup keeps its ids.
- **New accounts get their own salt** (`VF-` + 8 random hex). The old default gave everyone the same picks. Existing
  accounts keep theirs, so their picks do not change.
- **Hội (pools) was removed** in 11/2026; `supabase/drop_pools.sql` dropped its tables, functions and
  `vietlott_tickets.pool_id`.
- **Most of Cả nhà was removed** in 11/2026 (counts, coverage map, the result lines of the feed); only shared wins remain,
  on Kết quả. The month calendar on Lịch chơi was replaced by the 14-day strip.
- Nicknames are unique regardless of case. The owner can read their own profile row.
- 🎉 is the only emoji in the UI.
