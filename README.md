# Vietlott Fortune

Spec: [handoff.md](handoff.md). This file only records how this repo differs from it and how to run things.

## Supabase
- Project **playground** (`lvnzcwjxreamelewdwql`), shared with other apps: every table, enum and function is prefixed `vietlott_`.
- Access model ([supabase/schema.sql](supabase/schema.sql)): Auth is shared with the other apps, so an account from there can sign in but is not registered here: registration is `user_metadata.app = 'vietlott'`, set by "Tạo tài khoản" or, for an email that already exists in Auth, by the "Đăng ký tài khoản này" button after signing in (`app/shell.tsx`). A registered account sees public draws/sync runs plus only its own tickets, settlements, settings and history (`owner = auth.uid()`). Entering manual results changes shared data, so it needs an email in `vietlott_members` (`vietlott_is_member()`); add one with `insert into vietlott_members values ('x@y');` via `supabase db query --linked --project-ref lvnzcwjxreamelewdwql "..."`.
- Policy test (rolled back by construction): `supabase db query --linked --project-ref lvnzcwjxreamelewdwql "$(cat supabase/policy_test.sql)"` — the "error" text is the 15-line report (buy before/after close, pick edit refused, stranger sees draws but cannot insert manual sources, other users' tickets invisible).
- Login email vs alert email: Thiết lập has "Đổi email đăng nhập" (`auth.updateUser`): the confirmation link opens another app's page because Auth is shared, but the change still applies. The alert/.ics address is the separate `vietlott_settings.email` field (prefilled with the auth email at first sign-in).
- Keys live in `.env.local` (gitignored): `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `NEXT_PUBLIC_SUPABASE_*`.

## Commands
```bash
set -a; . ./.env.local; set +a
python3 crawler/crawl.py --selftest      # offline checks
python3 crawler/seed.py                  # CSV -> vietlott_draws/draw_sources (idempotent)
python3 crawler/crawl.py --dry-run       # fetch mirrors only
python3 crawler/crawl.py                 # fetch, reconcile, upsert, settle, log sync_runs
npm test                                 # TS picks/schedule/planner/ledger vs test_vectors + reference JS
npm run dev                              # web app on http://localhost:3000
python3 crawler/maintain.py watchdog|backup DIR|restore DIR   # see docstring
node scripts/methods.ts [--dry-run]      # strategy table + signal -> latest vietlott_sync_runs (CI runs it after each crawl)
```
CI: `.github/workflows/crawl.yml` runs the crawler 3x/day with repo secrets `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` (optional `RESEND_API_KEY`).

`lib/` holds the TypeScript core the web app uses: `picks.ts` (deterministic picks, bit-exact with `reference/`), `schedule.ts` (VN-time calendar, expected ids, Bingo18 mapping), `planner.ts` (monthly budget plan).

Web app (`app/`, live at https://cyberskill-vietlott.vercel.app, Vercel project CyberSkill/vietlott, auto-deploys on push to main): client-only Next.js with the anon key; RLS is the security boundary. Tickets can be bought/undone only before sale closes and afterwards only `actual_won`/`note` change (enforced in Postgres). Sign-in is email + password; the first sign-in creates the settings row. Tabs: Hôm nay, Sổ vé (with actual-received entry), Kết quả (manual official results go to `vietlott_draw_sources`; the next crawl reconciles them, old draws included), Thiết lập (plan, .ics, JSON export/import incl. the artifact's format).

Methods (`lib/methods.ts`, port of engine.js evals): CI recomputes after every crawl and stores `summary.methods` / `summary.signal`; the app derives Max 3D picks from `signal` and shows the table in Phương pháp. Alerts: the crawler emails (Resend, optional secrets `RESEND_API_KEY`, `RESEND_FROM`) one message per user per run, to each user's `vietlott_settings.email`, with only the alerts new since the previous run for that user (`summary.alerts` = `{owner: [keys]}`): that user's wins, plus results still missing after 3 h, source conflicts and the Lotto split-draw warning for everyone. `NOTIFY_EMAIL` is now only the watchdog recipient (maintenance workflow). Reminder: daily 17:30 Google Calendar event on anh.trinh@phoenix-dx.com (email + popup 15 min before).

Maintenance (`.github/workflows/maintenance.yml`): daily watchdog fails the job (GitHub emails the repo owner; plus Resend if configured) when the last crawl is > 36 h old; the app shows the same warning. Weekly (Mon 08:53 ICT) backup of tickets, settlements, settings and manual results to the `backups` branch; restore with `maintain.py restore`. Draws are not backed up: CSV seed + crawler rebuild them.

## Sources and verification
Web sources, independent of the GitHub mirrors: `html:xskt` (xskt.com.vn: 30-day pages in regular runs, per-date pages `/{slug}/ngay-D-M-YYYY` back to draw #1) and `html:kqdt` (ketquadientoan.com per-date pages `/ket-qua-xo-so-dien-toan-{slug}/DD-MM-YYYY.html`, each listing the 5 latest draws up to that date), for Power, Mega, Lotto 5/35, Max 3D, Max 3D Pro. Parsers: `parse_xskt`, `parse_kqdt` in `crawler/crawl.py`, fixtures in `crawler/fixtures/`, checked by `--selftest`; malformed blocks are dropped, never fixed. Bingo18 has no public results page (only the Vietlott SMS app), so it stays on the GitHub mirrors.

Verification rule (`consensus()`), stricter than handoff §0 because the mirrors share crawl bugs: `verified` needs ≥ 2 agreeing sources **of which at least one is a web source** (`html:*`, `official:*`, `press`, `manual`); mirrors agreeing among themselves only give `mirror` ("khớp kho GitHub, chưa có web"), which settles tickets provisionally like `single`; any disagreement is `conflict` (no source is primary). `mirror` was added to the enum with `alter type vietlott_verify_status add value 'mirror'`.

Both web sources also fill `draws.prizes`/`jackpot` (Lotto 5/35 prize table; Power/Mega/Lotto pots). Jackpot contract for the planner: every crawl writes `summary.jackpots = {power655: {jackpot1, jackpot2}, mega645: {jackpot}, lotto535: {jackpot, split_next}}` to the new `vietlott_sync_runs` row (VND integers or null, from xskt's "Jackpot … hiện tại" lines; xskt shows no current Jackpot 2, so it stays null; `split_next` is true above 12 tỷ, i.e. the next 21:00 Lotto draw is a split draw). `summary.lotto_jackpot` is kept for the split alert.

One-off backfill of the whole history from both sites (≈6,000 requests at 1/s, resumable, re-runs consensus over all stored sources and rewrites `draws.status`): `python3 crawler/backfill.py [--games lotto535,power655] [--since YYYY-MM-DD] [--no-fetch] [--report FILE]`; `--no-fetch` only re-reconciles. Ran once on 2026-11-08 (see the PR).

Plan settings history (`vietlott_settings_history`): every save records {budget, buyTime, plan} effective from that day; the planner uses, for each month, the entry in force on its last day, so changing settings never re-plans a past month (the current month does re-plan).

Jackpot rules (`lib/planner.ts`, rules not predictions): `expectedReturn(game, jackpots)` = fixed-prize RTP + Σ jackpot / odds per 10,000 đ ticket (Power J1 1/28,989,675, J2 1/4,831,612.5, Mega 1/8,145,060, Lotto 5/35 1/3,895,584; gross, before tax and sharing). Two settings inside `settings.plan` (so settings history applies): per-game `minJackpot` (đ; null = always play) for Power/Mega/Lotto — while the main jackpot in force at a draw's sale close is below it, that draw is released (`slot.released`: not bought, not "không chơi") and its ticket goes to the earliest later unplanned draw of the next game in priority; and `splitTickets` for Lotto 5/35 (default 10) — on a split draw (`split_next`, i.e. the first 21:00 draw after the crawl that reported it) that many tickets are bought on that draw, paid from free budget first, then from Lotto's own planned draws dropped from the end of the month; extra tickets are keyed `${date}T21#n` (own pick, own ticket id, own row on Hôm nay). Past draws never change: every decision uses the `summary.jackpots` of the latest `vietlott_sync_runs` row at or before that draw's close (`jackpotsAt`, last 1000 runs loaded). Without `summary.jackpots` (`{power655: {jackpot1, jackpot2}, mega645: {jackpot}, lotto535: {jackpot, split_next}}`, VND or null) nothing changes: the default November plan stays 100 tickets.

Crawler note: stored `draw_sources` rows vote in the consensus together with freshly fetched ones, so re-reading the last 60 draws never downgrades a draw verified by an older source.

## Handoff 2: public dashboard, Cả nhà, Bảng tin, Hội (how this repo differs from [handoff-2.md](handoff-2.md))
SQL: [supabase/handoff2.sql](supabase/handoff2.sql) (applied 2026-11-09, also appended to `schema.sql`). Pool split rule: `lib/pool.ts` (`npm test`).
- **Ticket ids carry the owner** (`${game}_${key}_${owner}`, `lib/app.ts` `buy`). The old `${game}_${key}` was a global primary key, so a second person could not buy the same draw at all. The crawler treats the id as opaque. Importing an old artifact backup keeps its ids.
- **New accounts get their own salt** (`vietlott_settings.salt` default is now `VF-` + 8 random hex chars). The old default `VF-2026` gave every account the same picks, so a household could never cover more than one line. Existing rows keep their salt, so their picks do not change.
- Creating a pool goes through `vietlott_create_pool(name)` (security definer: pool plus the creator's membership in one step). Neither table has an insert policy.
- The rule that `pool_id` changes only before sale close, and only into one of my pools, is enforced by the trigger `vietlott_pool_lock`, not in the "tickets edit" policy, because RLS cannot compare old and new values. A ticket keeps its pool after its owner leaves, so `actual_won`/`note` stay editable. The insert policy also checks membership.
- Extra function `vietlott_pool_roster(pool)`: member nicknames for the member list, since other people's profiles are not readable. `vietlott_pool_tickets` returns more than the handoff lists: `member` (a per-pool hash, used to group a person's tickets), `mine`, `draw_key`, `draw_at`, `prize_label`, and `got` (the ledger rule: no fixed-prize amount → `actual_won`).
- `vietlott_community(date)`:
  - lines and coverage count tickets for that date's draws not yet drawn (`draw_at > now()`), all of them, not only the nearest one. Shape: `lines_today = {game: {lines, tickets, covered}}`.
  - It adds `players` (people who ever bought). Money fields (`spent_*`, `returned_total`, `on_budget`) are null until 2 people have bought, since before that they would be one person's numbers.
  - The percentage is `returned_total / spent_settled` (stake of settled or provisional tickets), not `/ spent_total`: tickets not yet drawn would understate it.
- Bingo18 on the coverage map: the app only places "1 số" bets, so the map shows the 6 numbers with ticket counts, not three bet types.
- Feed system items come from the latest results in `vietlott_draws` (Power, Mega, Lotto over the last 4 days, with `draws.jackpot`), not from `sync_runs`. The upcoming draw with its current jackpot is in the guest list "Kỳ sắp quay"; signed-in users see it on their ticket cards. The feed shows 6 items. A win is one item per person per draw, dated at the draw.
- Profiles: the owner can read their own row (needed to edit it); other people's rows only through the functions.
- Guests: `loadCtx` returns a public-only context (`user: null`) when signed out or when the account is not registered here. A cached session of a deleted account is signed out and continues as a guest, no longer shown as an error. Tabs are visible to guests. Sổ vé and Thiết lập show an empty state whose button opens the modal. Kết quả hides manual entry for guests.
- Hội in Sổ vé: the ledger's "Hội" column shows the pool name. My share per draw is in the pool's per-draw table ("Phần mỗi người"), not on each ledger row. Tally: "nhận từ hội (vé góp của tôi trúng …)" on Hôm nay and Sổ vé.
- Leaving a pool keeps your contributed tickets in its ledger. An empty pool is not deleted.
- `supabase/policy_test.sql`: the "stranger" now uses a non-member email (zintaen@gmail.com is in `vietlott_members`, so check 12 had been failing).
- 🎉 is the only emoji in the UI (an exception to the SVG-icons-only rule in `design/notes.md`).
