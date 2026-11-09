# Vietlott Fortune

Plan Vietlott tickets on a fixed monthly budget, one fixed pick per draw, with the real expected return printed everywhere
(13% to 57%: there is no basis to expect a profit). Live at https://vietlott.cyberskill.world (Vercel team
cyberskill-world, project vietlott; auto-deploys on push to `main`). Its `*.vercel.app` URLs are behind Vercel
Authentication; the old `cyberskill-vietlott.vercel.app` alias no longer points anywhere.

Specs: [handoff.md](handoff.md) (the app) and [handoff-2.md](handoff-2.md) (public dashboard, Cả nhà, Hội). Design system:
[design/notes.md](design/notes.md). This README describes the app as built; where it differs from the specs, the
last section says so.

## Run it
Keys live in `.env.local` (gitignored): `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
```bash
set -a; . ./.env.local; set +a
npm run dev                              # web app on http://localhost:3000
npm test                                 # picks/schedule/planner/ledger/pool split vs test vectors and reference JS
python3 crawler/crawl.py --selftest      # offline crawler checks (parsers, consensus)
python3 crawler/crawl.py                 # fetch, reconcile, upsert, settle, email alerts, log sync_runs
python3 crawler/crawl.py --dry-run       # fetch the mirrors only
python3 crawler/seed.py                  # data/*.csv -> vietlott_draws/draw_sources (idempotent)
python3 crawler/backfill.py [--games lotto535,power655] [--since YYYY-MM-DD] [--no-fetch] [--report FILE]
python3 crawler/maintain.py watchdog|backup DIR|restore DIR
node scripts/methods.ts [--dry-run]      # strategy table + signal -> latest vietlott_sync_runs
supabase db query --linked --project-ref lvnzcwjxreamelewdwql -f supabase/policy_test.sql   # 24 RLS checks, rolled back
```

## How it fits together
- **Web app** (`app/`): client-only Next.js using the anon key. RLS in Postgres is the security boundary. Tabs: Hôm nay,
  Kết quả (Vé của tôi + draw results; `/so-ve` redirects there), Hội, Phương pháp, Thiết lập (bottom bar on phones).
- **Core logic** (`lib/`, TypeScript, tested): `picks.ts` (deterministic picks, bit-exact with `reference/`),
  `schedule.ts` (VN-time calendar, expected draw ids, Bingo18 ids), `planner.ts` (monthly budget plan, jackpot rules),
  `methods.ts` (strategy evaluation), `pool.ts` (Hội split rule), `app.ts` (data loading, ledger, formatting).
- **Crawler** (`crawler/`, Python): fetches results, reconciles sources, settles tickets, emails alerts. GitHub Actions
  runs it 3×/day (`.github/workflows/crawl.yml`, secrets `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, optional
  `RESEND_API_KEY`, `RESEND_FROM`), then `scripts/methods.ts`.
- **Database**: Supabase project **playground** (`lvnzcwjxreamelewdwql`), shared with other apps, so every table, enum and
  function is prefixed `vietlott_`. [supabase/schema.sql](supabase/schema.sql) is the source of truth;
  [supabase/handoff2.sql](supabase/handoff2.sql) is the handoff-2 migration (applied 2026-11-09, also appended to `schema.sql`).

## Accounts and access
- Auth is shared with the other apps in the project. Signing in is not enough: an account is **registered** here when
  `user_metadata.app = 'vietlott'`. "Tạo tài khoản" sets it. For an email that already exists in Auth, the sign-in modal
  shows "Chưa đăng ký" with a button that sets it (`app/shell.tsx`).
- **Guests** (signed out, or not registered) see the public dashboard on `/`, Kết quả (draw results only) and
  Phương pháp. Hội and Thiết lập show an empty state that opens the sign-in modal. Anon can read only `vietlott_draws`,
  `vietlott_draw_sources` and `vietlott_sync_runs`, plus the aggregate functions below.
- A **registered account** reads and writes only its own tickets, settlements, settings, settings history, profile and
  reactions (`owner = auth.uid()`). The first sign-in creates the settings row with its own random salt.
- **Manual results** change shared data (everyone's consensus), so they need an email in `vietlott_members`
  (`vietlott_is_member()`). Add one: `supabase db query --linked --project-ref lvnzcwjxreamelewdwql "insert into vietlott_members values ('x@y');"`.
- **Tickets** can be bought or undone only before sale closes (`vietlott_close_at`). Afterwards only `actual_won` and
  `note` change. Ticket ids are `${game}_${drawKey}_${owner}`.
- Login email vs alert email: "Đổi email đăng nhập" in Thiết lập changes the Auth email (the confirmation link opens
  another app's page because Auth is shared, but the change applies). The alert and .ics address is the separate
  `vietlott_settings.email`.

## Community: Cả nhà, Bảng tin, Hội
Community numbers only leave the database through `security definer` functions that return aggregates, never an
owner id, ticket id or email. Nothing here changes anyone's expected return.
- **Cả nhà** (`vietlott_community(date)`): accounts, people and tickets bought today, distinct lines and number coverage
  for today's draws not yet drawn, the share of money returned, and how many kept their monthly budget. Money figures
  stay hidden until 3 people have bought, so nobody can work out another person's numbers. The return percentage is
  over settled tickets only.
- **Bảng tin** (`vietlott_feed(limit)`): wins of people who set a nickname and turned on "Chia sẻ khi trúng"
  (Thiết lập → Cộng đồng), plus recent Power/Mega/Lotto results with their jackpot. One 🎉 per person per item
  (`vietlott_reactions`). No comments, no leaderboard.
- **Bản đồ phủ số**: which numbers the household covers for draws still open today (Power/Mega/Lotto numbers,
  Max 3D by hundreds, Bingo18 by bet number).
- **Hội** (own tab, `/hoi`): create a pool (`vietlott_create_pool`), share its invite code, join by code (`vietlott_join_pool`),
  leave (deletes your membership; open contributions are taken back, closed ones stay in the ledger). A bought ticket
  can be contributed on Hôm nay before sale close (trigger `vietlott_pool_lock`). Members see contributed tickets only
  (`vietlott_pool_tickets`) and the member list (`vietlott_pool_roster`). Split rule (`lib/pool.ts`): within one draw,
  all winnings of contributed tickets are split among the members who contributed to that draw, by ticket count. The
  app only records; members pay each other themselves.

## Results: sources and verification
- Sources: three GitHub mirrors of vietlott.vn, plus two web sources independent of them: `html:xskt` (xskt.com.vn) and
  `html:kqdt` (ketquadientoan.com), for Power, Mega, Lotto 5/35, Max 3D and Max 3D Pro. Bingo18 has no public results
  page, so it stays on the mirrors. Parsers `parse_xskt` / `parse_kqdt` drop malformed blocks rather than fixing them
  (fixtures in `crawler/fixtures/`).
- `consensus()`: `verified` needs ≥ 2 agreeing sources, at least one of them a web source (`html:*`, `official:*`,
  `press`, `manual`). Mirrors agreeing among themselves only give `mirror`, which settles tickets provisionally like
  `single`. Any disagreement is `conflict`, unless an `official:vietlott.vn` source settles it. Stored sources vote
  together with fresh ones, so re-reading never downgrades a verified draw.
- Manual results (Kết quả) are one more source, never an overwrite; the next crawl reconciles them.
- The whole history was backfilled from both web sites once, on 2026-11-08 (`crawler/backfill.py`, resumable;
  `--no-fetch` only re-reconciles).

## Planner rules
- **Settings history** (`vietlott_settings_history`): each save records `{budget, buyTime, plan}` from
  that day. Each month uses the entry in force on its last day, so a change never re-plans a past month.
- **Jackpots and market**: every crawl writes `summary.jackpots = {power655: {jackpot1, jackpot2}, mega645: {jackpot},
  lotto535: {jackpot, split_next, split_date}}` (VND or null); CI then adds `summary.signal` and `summary.market`
  (`scripts/methods.ts`). Each decision uses the latest crawl at or before that draw's sale close (`jackpotsAt`), so past
  draws never change.
- `expectedReturn(game, jk, split)`, before the payment fee (equal for all games): fixed-prize RTP × the Max 3D units-digit
  boost (signal mean / 10%, the hot digit's rate over the last 150 draws of both products; the on/off gate stays on the
  full walk-forward test); jackpot tiers after the 10% tax above 20 tr, times the share kept when other tickets win too
  ((1 − e^−λ)/λ, λ = tickets sold ÷ odds, sales ≈ a·J^b fitted on 3-match winners); a Lotto 5/35 split draw returns the
  realised after-tax return of the last 6 split days (`market.splitReturn`, ≈ 100% in 11/2026).
- **Order by return** (`monthPlan`): fixed-prize games (Bingo18, Max 3D family) first, best return first; a Power, Mega or
  Lotto draw is bought only when its return beats the best enabled fixed-prize game (`returnFloor`), otherwise released (not
  bought, not "không chơi") and its budget can buy later draws. Unplanned draws that beat the floor are bought in time
  order, if needed by dropping the lowest-return later ticket. With no jackpot data the base plan is unchanged. One
  ticket per draw, so the budget is a ceiling: what is not scheduled is kept for split days or unused (Thiết lập shows it).
- **Plan wizard** (Thiết lập): budget, buying time, then a strategy (`suggestPlan`: Hoàn trả cao nhất, Ổn định, Săn
  jackpot) shown as a live plan for the month that can be adjusted before "Áp dụng kế hoạch"; `strategyOf` recognises an
  unchanged suggestion. Split tickets scale with the budget (`splitFor`: ~30 per 1 tr, 5 to 30).
- **Payment fee**: chosen per purchase ("Trả qua MoMo (+3%)" next to "Đã mua", starting on the latest purchase's choice)
  and stored on the ticket; plans count tickets at their price. Columns `fee_pct` and `jackpot_cap` of
  `vietlott_settings` are no longer read.
- **Settlement uses what Vietlott paid**: for a won jackpot (share per winner) and every Lotto 5/35 tier, the amount
  comes from the draw's prize table (`paid()`), so split-day and jackpot wins need no typing; Kết quả shows Nhận as text
  with "Sửa" on winning tickets only.
- **Bingo18 ids**: counted from the latest anchor (first id of a day) on or before each day. The crawler publishes
  `summary.bingo_ref` when a day's lowest id follows the previous day-with-draws' highest id, so ids stay right after a
  break (Tết: ids run on, the days off have no draws) and an anchor never moves an earlier day's keys (`setBingoRefs`).
- `splitTickets` (Lotto 5/35, default 10): bought on the split draw, the 21:00 draw of the day AFTER an unwon jackpot passed
  12 tỷ (`split_date`; passing it at 13:00 leaves that evening an ordinary draw). Extra tickets are keyed `${date}T21#n`
  and use the least-picked special number (`signal.lotto535`, currently 01 at 0.71× the average), so shared prizes split
  among fewer winners. Hôm nay shows them on one card, lines grouped by 6 (one Vietlott order each), with one
  "Đã mua cả N vé" button (or the first n) and one Hoàn tác (`buyMany` / `undoMany`, one insert or delete).
- **Methods** (Phương pháp): CI recomputes the strategy table after each crawl and stores `summary.methods` and
  `summary.signal`. Max 3D picks follow the signal only while it passes the pre-registered threshold.

## Alerts and maintenance
- **Emails** (Resend, optional): one message per user per crawl, to that user's `vietlott_settings.email`, with only the
  alerts new since the last run (`summary.alerts`): their wins and the Lotto split-draw warning; results missing after
  3 h, source conflicts and prize-table mismatches (a fixed tier of Power, Mega or Lotto paid ≠ `PRIZES`, last 3 draws,
  Lotto split days excluded; `prize_mismatches`) go only to members (`vietlott_members`). Players never see sources or verification status:
  Kết quả shows the numbers ("đang xác minh" for a conflict), and manual entry is shown only to members. Daily reminder: a 17:30 Google Calendar event (or the .ics from Thiết lập).
- **Crawl failure** (`crawl.yml`): the crawler selftest runs first (parsers, settlement and alerts on an in-memory
  `FakeDB` that rejects mixed-key batches like PostgREST), so broken code never writes. If any step fails,
  `maintain.py crawl-failed` emails `NOTIFY_EMAIL` the run link and the last log lines, secrets masked.
- **Deploy check** (`crawl.yml`, every crawl): `/version` reports the commit the live site was built from
  (`VERCEL_GIT_COMMIT_SHA`); `maintain.py deploy-check` emails `NOTIFY_EMAIL` how to redeploy when main's head is over 1 h
  old and the site still runs another commit (Vercel skipped two merges silently in 11/2026).
- **Watchdog** (`.github/workflows/maintenance.yml`, daily): fails the job and emails `NOTIFY_EMAIL` when the last crawl
  is more than 36 h old. The app shows players a plain "kết quả chưa được cập nhật" notice.
- **Backups** (weekly, Mon 08:53 ICT, to the `backups` branch): settings and their history, tickets, settlements, pools,
  pool members, profiles, reactions and manual results. `maintain.py restore DIR` upserts them back (older backups
  without the newer files are skipped per file). Draws are not backed up: the CSV seed and the crawler rebuild them.

## Differences from the handoffs
From [handoff.md](handoff.md):
- Verification is stricter than §0: mirrors share crawl bugs, so `verified` needs a web source (`mirror` status added
  to the enum with `alter type vietlott_verify_status add value 'mirror'`).
- Multi-user from the start (registration tag, per-owner RLS) instead of a single user.

From [handoff-2.md](handoff-2.md):
- **Ticket ids carry the owner.** The old `${game}_${key}` was a global primary key, so two people could not buy the same
  draw. The crawler treats ids as opaque. Importing an old artifact backup keeps its ids.
- **New accounts get their own salt** (`VF-` + 8 random hex). The old default gave everyone the same picks. Existing
  accounts keep theirs, so their picks do not change.
- **Money totals need 3 players, not 2**, and the return percentage is over settled tickets (`spent_settled`), using the
  same amount rule as the ledger (`vietlott_got`). `vietlott_community` also returns `players`; lines and coverage cover
  all of today's draws not yet drawn; shape `lines_today = {game: {lines, tickets, covered}}`.
- Pools are created through `vietlott_create_pool`. The before-close and membership checks on `pool_id` are a trigger
  (`vietlott_pool_lock`), because RLS cannot compare old and new values. Leaving takes back open contributions (trigger
  `vietlott_pool_left`). Extra function `vietlott_pool_roster` for member nicknames. `vietlott_pool_tickets` also
  returns `member` (per-pool hash), `mine`, `draw_key`, `draw_at`, `prize_label` and `got`.
- Nicknames are unique regardless of case. The owner can read their own profile row.
- Feed system items are recent results from `vietlott_draws`, not `sync_runs`. Upcoming draws with current jackpots are
  in the guest "Kỳ sắp quay" list and on signed-in ticket cards. The feed shows 6 items; a win is one item per person per draw.
- Bingo18 on the coverage map shows the 6 numbers, since the app only places "1 số" bets.
- The ledger's "Hội" column shows the pool name; each person's share per draw is in the pool's own table.
- 🎉 is the only emoji in the UI.
