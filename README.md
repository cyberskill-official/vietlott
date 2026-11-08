# Vietlott Fortune

Spec: [handoff.md](handoff.md). This file only records how this repo differs from it and how to run things.

## Supabase
- Project **playground** (`lvnzcwjxreamelewdwql`), shared with other apps: every table, enum and function is prefixed `vietlott_`.
- Because Auth is shared too, RLS lets only the owner email in (`vietlott_is_owner()` in [supabase/schema.sql](supabase/schema.sql)), not every authenticated user.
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

Methods (`lib/methods.ts`, port of engine.js evals): CI recomputes after every crawl and stores `summary.methods` / `summary.signal`; the app derives Max 3D picks from `signal` and shows the table in Phương pháp. Alerts: the crawler emails (Resend, optional secrets `RESEND_API_KEY`, `RESEND_FROM`) only alerts that are new since the previous run: wins, results still missing after 3 h, source conflicts. Reminder: daily 17:30 Google Calendar event on anh.trinh@phoenix-dx.com (email + popup 15 min before).

Maintenance (`.github/workflows/maintenance.yml`): daily watchdog fails the job (GitHub emails the repo owner; plus Resend if configured) when the last crawl is > 36 h old; the app shows the same warning. Weekly (Mon 08:53 ICT) backup of tickets, settlements, settings and manual results to the `backups` branch; restore with `maintain.py restore`. Draws are not backed up: CSV seed + crawler rebuild them.

Third source `html:xskt` (xskt.com.vn 30-day pages) for Lotto 5/35, Max 3D, Max 3D Pro; it also fills `draws.prizes`/`jackpot` for Lotto 5/35 and the current jackpot drives the split-draw alert (> 12 tỷ). One-off backfill: `XSKT_DAYS=200 REREAD=220 python3 crawler/crawl.py`. Bingo18 has no public results page (only the Vietlott SMS app), so it stays on the GitHub mirrors.

Plan settings history (`vietlott_settings_history`): every save records {budget, buyTime, plan} effective from that day; the planner uses, for each month, the entry in force on its last day, so changing settings never re-plans a past month (the current month does re-plan).

Jackpot rules (`lib/planner.ts`, rules not predictions): `expectedReturn(game, jackpots)` = fixed-prize RTP + Σ jackpot / odds per 10,000 đ ticket (Power J1 1/28,989,675, J2 1/4,831,612.5, Mega 1/8,145,060, Lotto 5/35 1/3,895,584; gross, before tax and sharing). Two settings inside `settings.plan` (so settings history applies): per-game `minJackpot` (đ; null = always play) for Power/Mega/Lotto — while the main jackpot in force at a draw's sale close is below it, that draw is released (`slot.released`: not bought, not "không chơi") and its ticket goes to the earliest later unplanned draw of the next game in priority; and `splitTickets` for Lotto 5/35 (default 10) — on a split draw (`split_next`, i.e. the first 21:00 draw after the crawl that reported it) that many tickets are bought on that draw, paid from free budget first, then from Lotto's own planned draws dropped from the end of the month; extra tickets are keyed `${date}T21#n` (own pick, own ticket id, own row on Hôm nay). Past draws never change: every decision uses the `summary.jackpots` of the latest `vietlott_sync_runs` row at or before that draw's close (`jackpotsAt`, last 1000 runs loaded). Without `summary.jackpots` (`{power655: {jackpot1, jackpot2}, mega645: {jackpot}, lotto535: {jackpot, split_next}}`, VND or null) nothing changes: the default November plan stays 100 tickets.

Crawler note: stored `draw_sources` rows vote in the consensus together with freshly fetched ones, so re-reading the last 60 draws never downgrades a draw verified by an older source.
