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
```
CI: `.github/workflows/crawl.yml` runs the crawler 3x/day with repo secrets `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` (optional `RESEND_API_KEY`).

`lib/` holds the TypeScript core the web app uses: `picks.ts` (deterministic picks, bit-exact with `reference/`), `schedule.ts` (VN-time calendar, expected ids, Bingo18 mapping), `planner.ts` (monthly budget plan).

Web app (`app/`, live at https://cyberskill-vietlott.vercel.app, Vercel project CyberSkill/vietlott, auto-deploys on push to main): client-only Next.js with the anon key; RLS is the security boundary. Tickets can be bought/undone only before sale closes and afterwards only `actual_won`/`note` change (enforced in Postgres). Sign-in is email + password; the first sign-in creates the settings row. Tabs: Hôm nay, Sổ vé (with actual-received entry), Kết quả (manual official results go to `vietlott_draw_sources`; the next crawl reconciles them, old draws included), Thiết lập (plan, .ics, JSON export/import incl. the artifact's format).

Crawler note: stored `draw_sources` rows vote in the consensus together with freshly fetched ones, so re-reading the last 60 draws never downgrades a draw verified by an older source.
