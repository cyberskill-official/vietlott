# Vietlott Fortune

Plans Vietlott tickets on a fixed monthly budget. Each day it says which tickets are worth buying and with which numbers;
the player buys them in the Vietlott or MoMo app, taps "Tôi đã mua", and the app checks the results and counts the money
spent and received. Every screen shows the honest expected return (a 10.000 đ ticket brings back about 3.000–6.000 đ on
average, about 10.000 đ only on a Lotto 5/35 split day), so there is no promise of profit. The interface is plain
Vietnamese for players who are not technical.

Live at https://vietlott.cyberskill.world (Vercel team cyberskill-world, project vietlott; every push to `main`
deploys). Its `*.vercel.app` URLs are behind Vercel Authentication.

Design system: [design/notes.md](design/notes.md). This README describes the app as built; the last section lists the
decisions that changed it along the way.

## What players see
- **4-tab navigation** (`app/shell.tsx`): `Hôm nay` (`/`), `Sổ vé` (`/so-ve`), `Kết quả` (`/ket-qua`), and `Kế hoạch` (`/thiet-lap`), plus `Phương pháp` (`/phuong-phap`) and stateless `Phiếu mua chung` (`/nhom?v=...`).
- **Hôm nay** (`/`): the next ticket to buy (`Next`), monthly `BudgetStatusBar`, 14-day calendar strip (`Strip`), `Ghi vé / Dán SMS` unified `TicketSheet` modal (manual `NumberGrid`, SMS/9969 paste, saved favorites, 100% on-device camera/screenshot OCR via `lib/ocr.ts`, and `Mua chung nhóm bạn`), plus the chosen day's tickets (copy/read aloud, buy, undo, bought, missed, or greyed `Không mua` card with jackpot progress meter). A Lotto 5/35 split day renders `SplitCard` (groups of 6 lines A–F, per-group `Chép cụm`, `Đọc`, app handoff with pre-13:00 guardrail, and inline `Mua chung nhóm bạn` PNG card + read-only share link). On top, `Bạn có vé trúng cần lĩnh thưởng` (`claims()`) tracks shop claims and >10M MoMo claims within Vietlott's 60-day window.
- **Sổ vé** (`/so-ve`): personal ticket ledger (`app/ket-qua/mine.tsx`; signed-out visitors see a visual sample ledger preview in `app/so-ve/page.tsx`): spent/received/net totals, single-row filter bar (`Tất cả`, `Trúng thưởng`, `Chờ quay`, `Đã có kết quả`, plus game chips), ball-hit highlights, `Thống kê tháng`, `Thống kê của tôi`, `Năm … của bạn` shareable card, and Group Pool controls (`Nhóm N người`, `Mỗi người góp / nhận`, `Chia sẻ phiếu nhóm` 1080×1350 PNG card, and `Link dò chung` pointing to `/nhom?v=...`).
- **Kết quả** (`/ket-qua`): `Dò vé` (check any numbers, **Vé Bao** system bets `Bao 5` / `Bao 7–15` / `Bao 18` & Lotto `Bao ĐB`, SMS, or photo via on-device OCR with 90°/180°/270° auto-orientation & manual rotate against recent or historical draws via ID/date lookup, saved favorite chips, and `Dò với mọi kỳ` via `historyCheck`), `Tổng hợp kỳ mới nhất`, `Cả nhà trúng thưởng` (shared wins), paginated draw history with expandable per-draw `Xem bảng giải thưởng` (`DrawPrizes`), and collapsible `Cơ cấu giải & thuế TNCN` (`PrizeGuide`: fixed prizes and 10% PIT above `20.000.000 đ` per Luật 109/2025/QH15).
- **Phiếu mua chung** (`/nhom?v=...`): private, `noindex` / `robots.txt`-disallowed read-only page decoding Base64URL group tickets (`lib/group.ts`) with zero account/email/ticket-ID exposure; queries public `vietlott_draws` to settle per-line prizes & 20M PIT tax live and compute equal `Mỗi người góp` / `Mỗi người nhận` (kept private for personal/family sharing).
- **Phương pháp** (`/phuong-phap`): money back per 10.000 đ for each game, flattened 2-level strategy comparison tables, 3-year Power/Mega jackpot charts, 22-month causal backtest ("Nếu 22 tháng qua chơi theo từng kiểu"), tested/rejected selection methods, and full statistics.
- **Kế hoạch** (`/thiet-lap`): plan wizard (budget, buying time, strategy, per-game switches, avoid-popular toggle, saved favorite picks, "Nếu chơi như vậy 1 năm thì sao?" 400-run simulation), `Tạm nghỉ chơi`, alert email, push notifications, nickname & `Chia sẻ khi trúng`, password / email / Google linking, `.ics` auto-updating calendar, `?ke-hoach=` link sharing with dynamic `document.title`, backup/restore, and account deletion.
- **Guests, SEO, PWA & offline**: guests get the interactive preview home page (calculator, next draws, expected returns), `/so-ve` sample ledger, `/ket-qua`, `/phuong-phap`, `/nhom?v=...`, `/chinh-sach-rieng-tu`, and `/ung-ho` (`public/momo-qr.jpg`). `app/robots.ts` and `app/sitemap.ts` publish search metadata while disallowing/omitting private `/nhom`, `/so-ve`, `/lich/`, and `/share-target`. `app/opengraph-image.tsx` serves the 1200×630 OpenGraph/Twitter card and `app/theme.tsx` syncs dynamic `<meta name="theme-color">` between `#f8f6f2` (light) and `#121318` (dark). `app/manifest.ts` includes a `/so-ve` home-screen shortcut and Web Share Target (`/share-target` handled by `public/sw.js` + `app/share-target/route.ts` to hand off shared MoMo/9969 SMS text or ticket screenshots straight into `Dò vé`). Offline, `public/sw.js` (`/__vf-today`) serves today's & tomorrow's tickets including split-day `splitGroups` and tap-to-copy numbers.

## Run it
Keys live in `.env.local` (gitignored): `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
```bash
set -a; . ./.env.local; set +a
npm run dev                              # web app on http://localhost:3000
npm run lint                             # static analysis: Biome (TS/JS) and Ruff (Python)
npm run format                           # format files: Biome and Ruff
npm run check                            # check format and lint: Biome and Ruff
npx tsc --noEmit -p .                    # TypeScript typecheck
npm test                                 # unit, OCR, group codec & contract tests
npm run e2e                              # browser tests (Playwright) on phone & desktop (prod build)
npm run ci:act                           # full CI + Playwright E2E locally in Linux container via nektos/act
npm run ci:act:fast                      # fast local CI gate via nektos/act (skip Playwright E2E)
node scripts/verify_m1_boundaries.mjs    # viewport boundary audit (320px/375px/390px/1280px)
python3 crawler/remind.py [--selftest]   # daily buying reminder by web push (CI: every 30 min, 06:00–21:30 ICT)
python3 crawler/crawl.py --selftest      # offline crawler checks (parsers, consensus, settlement, alerts)
python3 crawler/crawl.py                 # fetch, reconcile, upsert, settle, email alerts, log sync_runs
python3 crawler/crawl.py --dry-run       # fetch the mirrors only
python3 crawler/seed.py                  # data/*.csv -> vietlott_draws/draw_sources (idempotent)
python3 crawler/backfill.py [--games lotto535,power655] [--since YYYY-MM-DD] [--no-fetch] [--report FILE]
python3 crawler/maintain.py watchdog|backup DIR|restore DIR
node scripts/methods.ts [--dry-run]      # strategy table + signal -> latest vietlott_sync_runs
supabase db query --linked --project-ref lvnzcwjxreamelewdwql -f supabase/policy_test.sql   # 20 RLS checks, rolled back
```
If the dev server keeps serving an old version of a file after an edit, stop and start it again.

## How it fits together
- **Web app** (`app/`): client-only Next.js with the anon key; RLS in Postgres is the security boundary.
  `app/brand-icon.tsx` draws the logo (five lottery balls in the five game colours on the indigo tile) once, for the
  header, favicon, apple-touch icon, OpenGraph card (`app/opengraph-image.tsx`), and 192/512 manifest icons (PNG via `next/og`); `public/logo.svg` is a copy
  for documents.
- **Core logic** (`lib/`, TypeScript, tested): `picks.ts` (deterministic picks, bit-exact with `reference/picks_reference.js` and its test vectors),
  `schedule.ts` (VN-time calendar, expected draw ids, Bingo18 ids), `planner.ts` (monthly budget plan, expected return,
  jackpot rules, `breakEven`), `methods.ts` (strategy evaluation), `prizes.ts` (prize rules, Vé Bao combinatorial settlement, & date-aware 20M PIT rules, checked against the crawler's), `simulate.ts` (the
  one-year simulation), `ocr.ts` (pure-TS Canvas OCR with dual-window shadow binarization, projection deskew, 90°/180°/270° auto-orientation & dot-matrix closing), `group.ts` (group note metadata, split math & stateless Base64URL link codecs), `app.ts` (data loading, ledger, formatting).
- **Crawler** (`crawler/`, Python): fetches results, reconciles sources, settles tickets, emails alerts. GitHub Actions
  runs it 3×/day (`.github/workflows/crawl.yml`, secrets `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, optional
  `RESEND_API_KEY`, `RESEND_FROM`; `NOTIFY_EMAIL` is written in the workflow files), then `scripts/methods.ts`.
- **Database**: Supabase project **playground** (`lvnzcwjxreamelewdwql`), shared with other apps, so every table, enum and
  function is prefixed `vietlott_`. [supabase/schema.sql](supabase/schema.sql) is the source of truth: every change is appended to it in the order it was
  applied, so running it on an empty project gives the live schema.

## State machines
Each has one function or type that answers "what state is this in now?". Change the rules there, not at a call site.

| What | States, in the order checked | Where |
|---|---|---|
| A planned ticket (Lịch chơi: top card, day rows, strip dots) | bought → skip (released) → missed (sale closed) → paused (a break covers its day) → open (today or tomorrow) → later | `slotState` in `lib/app.ts` |
| A bought ticket's result (Vé của tôi) | waiting (not drawn) → checking (drawn, no result) → conflict \| won / lost, provisional or final | `resultOf`, `hasResult` in `lib/app.ts`; statuses written by the crawler's `settle_tickets` |
| The account | loading → guest → unregistered ("Dùng tài khoản này?") → registered | `accountState` in `lib/app.ts`, used by `app/shell.tsx` |
| A break | on while `pause_until` is after today | `isPaused` in `lib/app.ts`; the crawler's `notify` applies the same rule |
| A draw's verification | single / mirror → verified \| conflict | `consensus()` in `crawler/crawl.py` |
| Phone notifications on this device | loading, unsupported, ios (add to home screen first), denied, off, on | `State` in `app/thiet-lap/push.tsx` |
| The plan wizard | saved ↔ changed (the sticky "Áp dụng kế hoạch" bar) | `dirty` in `app/thiet-lap/page.tsx` |

`lib/app.test.ts` pins the first four. `supabase/policy_test.sql` (19 checks) covers RLS and `vietlott_delete_me()`.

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
- **Deleting an account**: Thiết lập → Xóa tài khoản calls `vietlott_delete_me()`. It deletes the player's tickets
  (settlements cascade), settings and settings history, which have no foreign key to `auth.users`, then the Auth user
  (profiles, reactions and push subscriptions cascade). For a request by email (info@cyberskill.world, within 30 days),
  run the same deletes for that owner.

## Results and sources
- **Online web sources**: four independent web sources (GitHub mirrors were retired in 11/2026 after cross-checking the
  entire history against the web sources): `html:xskt` (xskt.com.vn), `html:kqdt` (ketquadientoan.com) and
  `html:minhngoc` (xosominhngoc.net.vn) for Power, Mega, Lotto 5/35, Max 3D and Max 3D Pro; and `html:minhngoc` (all 159
  draws/day) plus `html:minhchinh` (minhchinh.com: 15 latest, `/ajax/?view=ketqua&id=bingo18&page=P` and per-draw
  `/kqxs-bingo18-ky-<id>`) for live Bingo18 results. The parsers drop malformed blocks (and verify Bingo18's printed sum
  against the 3 dice) rather than fix them (fixtures in `crawler/fixtures/`).
- **Consensus** (`consensus()`):
  - `verified` needs ≥ 2 agreeing sources, at least one of them a web source (`html:*`, `official:*`, `press`, `manual`).
  - Mirrors agreeing among themselves only give `mirror`, which settles tickets provisionally like `single`.
  - Any disagreement is `conflict`, unless an `official:vietlott.vn` source settles it.
  - Stored sources vote together with fresh ones, so re-reading never downgrades a verified draw.
- **Players never see sources or verification status**: Kết quả shows the numbers, or "đang kiểm tra" for a conflict.
  Typing results by hand was removed from the app in 11/2026. Manual rows already stored still vote, and backups carry them.
- **Backfill**: the whole history was backfilled and cross-checked against the web sources (`crawler/backfill.py` and
  `reconcile_online` in `crawler/crawl.py`, resumable; `--no-fetch` only re-reconciles).

## Planner rules
- **Settings history** (`vietlott_settings_history`): each save records `{budget, buyTime, plan}` from that day. Each
  month uses the entry in force on its last day, so a change never re-plans a past month. A plan keeps applying to the
  following months until it is changed.
- **Jackpots and market**: every crawl writes `summary.jackpots = {power655: {jackpot1, jackpot2}, mega645: {jackpot},
  lotto535: {jackpot, split_next, split_date}}` (VND or null); CI then adds `summary.signal` and `summary.market`
  (`scripts/methods.ts`). Each decision uses the latest crawl at or before that draw's sale close (`jackpotsAt`), so past
  draws never change.
- **`expectedReturn(game, jk, split)`**, before the payment fee (equal for all games):
  - fixed prizes: theoretical RTP (and `ReturnBars` also displays standardized 1-year median retention to surface skewness);
  - jackpot tiers: Poisson co-winner sharing `sharedAfterTax(pot, λ)` where each co-winner pays 10% PIT above 20 tr on
    their own share `pot / (1 + K)` (`λ = tickets sold ÷ odds`, `sales ≈ a·J^b` fitted with Duan smearing on Power,
    Mega, and ordinary Lotto 5/35; Power 6/55 `JP1 > 300 tỷ` unwon overflow added to `JP2`);
  - a Lotto 5/35 split draw: the realised after-tax return of the last 6 split days (`market.splitReturn`, ≈ 100% in
    11/2026).
- **Order by return** (`monthPlan`):
  - Fixed-prize games come first in skewness-adjusted steady retention order (`Bingo18 > Max 3D > Max 3D+ > Max 3D Pro`),
    while `returnFloor` uses exact mathematical `expectedReturn`.
  - A Power, Mega or Lotto draw is bought only when its return beats the best enabled fixed-prize game (`returnFloor`).
    Otherwise it is released and its budget can buy later draws.
  - Unplanned draws that beat the floor are bought in time order, if needed by dropping the lowest-return later ticket.
  - With no jackpot data the base plan is unchanged.
  - One ticket per draw, so the budget is a ceiling: what is not scheduled is kept for split days or left unused
    (Thiết lập shows the breakdown).
- **The threshold stays automatic**: there is no user setting for "how big a jackpot". `breakEven` finds the smallest
  main jackpot at which a ticket reaches the floor. "Ít lỗ nhất" in Thiết lập and
  the greyed "Không mua" cards on Lịch chơi show it.
- **Plan wizard** (Thiết lập): budget, buying time, then a strategy (`suggestPlan`: Ít lỗ nhất, Trúng nhỏ đều, Săn
  jackpot) shown as a live plan for the month that can be adjusted before "Áp dụng kế hoạch"; `strategyOf` recognises an
  unchanged suggestion. "Trúng nhỏ đều" (`steady`) enables only low-variance `Bingo18`, `Max 3D`, and `Lotto 5/35` split
  days. Split tickets scale with the budget (`splitFor`: ~30 per 1 tr, 5 to 30).
- **Buying** (Lịch chơi): "Tôi đã mua" records the ticket with the defaults in one tap. The options button opens:
  - the price (Max 3D family, Bingo18);
  - the payment: MoMo +3%, or another way with any fee in đ, 0 by default; the first choice repeats the latest purchase's;
  - the player's own numbers (`parsePick`, method 'Tự chọn', settled like any ticket);
  - a note.

  The fee is stored on the ticket, and plans count tickets at their price.
- **Settlement uses what Vietlott paid**: for a won jackpot (share per winner) and every Lotto 5/35 tier, the amount
  comes from the draw's prize table (`paid()`), so split-day and jackpot wins need no typing. Max 3D, Max 3D+, and
  Max 3D Pro sum cumulative multi-tier hits (including `a == b` identical pairs) per official Vietlott rules; historical
  Max 3D tickets can be resettled via `python crawler/maintain.py resettle-max3d`. Kết quả shows Nhận as text,
  with "Sửa" on winning tickets only.
- **Bingo18 ids**:
  - Ids are counted from the latest anchor (first id of a day) on or before each day.
  - The crawler publishes `summary.bingo_ref` when a day's lowest id follows the previous day-with-draws' highest id.
    This keeps ids right after a break (Tết: ids run on, the days off have no draws).
  - An anchor never moves an earlier day's keys (`setBingoRefs`).
- **Split days** (`splitTickets`, Lotto 5/35, default 10):
  - Tickets are bought on the split draw: the 21:00 draw of the day AFTER an unwon jackpot passed 12 tỷ (`split_date`;
    passing it at 13:00 leaves that evening an ordinary draw).
  - Extra tickets are keyed `${date}T21#n`, generated from an algebraic $\mathbb{F}_7$ Transversal Design `TD(5, 7)`
    covering wheel (`overlap = 0` inside every 7-ticket block, `≤ 1` across 49 tickets), and allocate specials via
    Smooth Weighted Round-Robin across up to Top-3 least-picked specials when `splitTickets ≥ 6` (Top-1 when `< 6`).
  - Lịch chơi shows them on one card, lines grouped by 6 (one Vietlott order each), with one "Tôi đã mua cả N vé"
    button (or the first n) and one Hoàn tác (`buyMany` / `undoMany`).
- **Methods** (Phương pháp): CI recomputes the historical audit table after each crawl and stores `summary.methods` and
  `summary.signal`. Because every draw is independent, all Max 3D/3D+/Pro picks are always uniform random (`active: null`).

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
    run (`summary.alerts`): their wins, the Lotto split-draw warning, and "sắp có ngày chia giải" once the Lotto jackpot reaches 11 tỷ (with how
    much to set aside for the plan's split-day tickets; Lịch chơi shows the same notice).
  - Operator alerts go only to verified accounts in `vietlott_admin_owners` (joining `auth.users` with `vietlott_members`): results missing after 3 h, source conflicts, and
    prize-table mismatches (a fixed tier of Power, Mega or Lotto paid ≠ `PRIZES`, last 3 draws, Lotto split days
    excluded; `prize_mismatches`).
  - Add a member: `supabase db query --linked --project-ref lvnzcwjxreamelewdwql "insert into vietlott_members values ('x@y');"`.
  - Also per player: "đáng mua" when a Power/Mega jackpot passes `summary.worth` (published by `scripts/methods.ts`) and
    their plan has that game, and "Tổng kết tháng" in the first 3 days of a month. A player on a break
    (`vietlott_settings.pause_until`) gets no buying alerts, only wins.
  - **Phone notifications** (web push): the same new alerts go to every device a player turned on in Thiết lập
    (`vietlott_push`, `public/sw.js`). Needs the GitHub secret `VAPID_PRIVATE_KEY` and the Vercel env var
    `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (one pair, made 11/2026). On iPhone it works only once the app is added to the home screen (from Safari or Chrome, iOS 16.4+).
  - **Lịch tự cập nhật** (Thiết lập): a calendar link per player, `/lich/<token>.ics` (`app/lich/[token]/route.ts`),
    that Google Lịch, Apple or Outlook subscribe to: one event per day with tickets in the next 14 days, at the buying
    time with the player's alarm, listing every ticket (game, draw time, sale close, numbers, the same as Lịch chơi via `pickFor`), so the player can buy from the calendar alone; days on a break are left out. The token is
    `vietlott_settings.calendar_token` (random uuid; "Đổi link" replaces it, "Tắt" clears it). The route has only the
    anon key and reads through `vietlott_calendar(token)` (security definer: plan settings and the newest jackpots,
    nothing else). Calendar apps re-read it every few hours.
- **Branch and pull request checks** (`checks.yml`): runs on `ubuntu-24.04` (Node 24-native SHA-pinned actions) on pushes to `main`, pull requests, and manual dispatch.
  Verifies zero-warning Biome lint/check (`npm run lint:ts` with `biome.json` rules enforced at `"error"`), unit tests, types, standalone production build (`npm run build`), Ruff lint (`npm run lint:py`), crawler and reminder selftests, then `npm run e2e`
  against a production build (secrets `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`). Top-level concurrency cancels superseded
  pull request runs while ensuring `main` runs never cancel in progress (`cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}`).
  No signed-in flows: a test account in the live project would show up in shared numbers.
- **RLS test** (`rls.yml`, Monday 09:05 ICT and on demand): `supabase/policy_test.sql` on the live project, rolled
  back; fails on any FAIL line. Needs the secret `SUPABASE_ACCESS_TOKEN` (a Supabase personal access token).
- **Reminders** (`remind.yml`): `crawler/remind.py` every 30 minutes, 06:00–21:30 ICT: the buying reminder,
  "Bạn đã mua chưa?" 45 minutes after the buying time when the player has no ticket of that day, and `crawl.run(db)` whenever
  any bought ticket drawn in the last 12 h is still unsettled (so Bingo18 and daytime tickets settle within ≤ 30 min).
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
- **Backtest** (`maintenance.yml`, with the backup): `scripts/backtest.ts` replays each strategy causally (fitting
  market/specials strictly prior to each month) on the last 24 complete months with 1.000.000 đ a month, buying at 17:30
  across 200 deterministic salts, settles with `lib/prizes.ts` (and the paid prize table for jackpots and Lotto split
  days, with date-aware PIT thresholds), and stores `summary.backtest` (`median`, `p5`, `p95`, `got`, `expected`) on the
  newest sync run.
  `--dry-run` prints without writing.
- **Backups** (weekly, Mon 08:53 ICT, to the `backups` branch):
  - They cover settings and their history, tickets, settlements, profiles, reactions and manual results.
  - Exported JSON tables are compressed (`.tar.gz`) and encrypted with AES-256-GCM (`.tar.gz.enc`) using `BACKUP_ENCRYPTION_KEY` before being committed.
  - `maintain.py restore SRC` decrypts the archive and upserts rows back; older backups without the newer files are skipped per file.
  - Draws are not backed up: `crawler/backfill.py` and `crawler/crawl.py` rebuild them from the online web sources.

## History
- Verification is strict: mirrors share crawl bugs, so `verified` needs a web source (`mirror` status added to the enum).
- Multi-user from the start (registration tag, per-owner RLS); Google sign-in added in 11/2026.
- **Ticket ids carry the owner**: the first `${game}_${key}` was a global primary key, so two people could not buy the
  same draw. The crawler treats ids as opaque.
- **Each account has its own salt** (`VF-` + 8 random hex), so people do not all get the same picks. Accounts made before
  this keep theirs, so their picks do not change.
- **Removed in 11/2026**: Hội (pools: tables, functions and `vietlott_tickets.pool_id` dropped), most of Cả nhà (counts,
  coverage map, the feed's result lines; only shared wins remain, on Kết quả), typing results by hand, the month calendar
  (replaced by the 14-day strip), and the specs and prototype files this app started from (in git history before
  11/2026).
- Nicknames are unique regardless of case. The owner can read their own profile row.
- 🎉 is the only emoji in the UI.
