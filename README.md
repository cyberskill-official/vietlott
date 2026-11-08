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

Third source `html:xskt` (xskt.com.vn 30-day pages) for Lotto 5/35, Max 3D, Max 3D Pro; it also fills `draws.prizes`/`jackpot` for Lotto 5/35 and the current jackpot drives the split-draw alert (> 12 tỷ). One-off backfill: `XSKT_DAYS=200 REREAD=220 python3 crawler/crawl.py`. Bingo18 has no public results page (only the Vietlott SMS app), so it stays on the GitHub mirrors.

Plan settings history (`vietlott_settings_history`): every save records {budget, buyTime, plan} effective from that day; the planner uses, for each month, the entry in force on its last day, so changing settings never re-plans a past month (the current month does re-plan).

Crawler note: stored `draw_sources` rows vote in the consensus together with freshly fetched ones, so re-reading the last 60 draws never downgrades a draw verified by an older source.
