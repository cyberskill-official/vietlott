# Rules file

Drafted by the setup agent under `.evolve/STRATEGY.md` 1.2.0 and brought to version 1.3.0 before the first merge
(section A10 steps 0 to 4). Nothing here is in force until
the maintainer merges the setup pull request; it then counts from the date of that merge commit on main. Every value
marked DRAFT is the setup agent's proposal, with its question open in `.evolve/decisions.md` under the id shown. To
change a value, edit this file in the setup pull request before merging it.

Entries for steps 5 to 11 (CI, bootstrap, fuzzing, fitness, release script, digest, schedules) are added later by their
own pull requests.

## 0. Tooling and gate

### Tooling (A2) and substitutes (A11.3)

| A2 item | Status | Substitute |
| --- | --- | --- |
| (a) several agents in parallel, each in its own working copy | provided: subagents in git worktrees of one clone | none |
| (b) a structured result from each | provided as text; the orchestrator checks each result against the fields its template lists and treats a mismatch as no result | none |
| (c) resume after an interruption | not provided | every step is idempotent and finished steps are recorded in the handoff |
| (d) model per agent | by alias only | aliases recorded in section 1; each handoff entry records the version an alias resolved to when the tooling reports it |
| (e) runs on a schedule and on events | no scheduler exists (D3) | the orchestrator checks at the start of every session which scheduled jobs are due, from last-run times in the handoff's current-state block, and runs them first |
| (f) cost of each agent and run | DRAFT: not reported (D5) | a count of agent runs per run and per week |

All sessions run on one machine, as worktrees of one clone (D3).

### Host checks and rules

The checks the host ran on the last merged pull request (number 114, merged 2026-11-26), read with `gh pr view`:

| Check | Where it comes from | Must pass to merge |
| --- | --- | --- |
| `commit-identity` | a workflow the organisation keeps outside this repository and requires on every pull request to main | yes |
| `checks` | this repository's `.github/workflows/checks.yml`; on a pull request it runs only when a file outside `**.md`, `design/**` and `LICENSE*` changes | no |
| `Vercel`, `Vercel Preview Comments` | the hosting provider's app, which builds a preview deployment of every pushed branch | no |
| `Proof` | a third-party app; it was skipped | no |

The rules the organisation sets, read with `gh api repos/<owner>/<repo>/rules/branches/<branch>`:

- Main changes only by pull request. No approving review is required; merge, squash and rebase are all allowed. The
  account agents use cannot bypass this, so a direct push to main is refused.
- A pull request to main merges only when `commit-identity` passes: every one of its commits is signed, shown as
  verified, and an organisation member's. The check also fails any pull request with 250 or more commits. Three bot
  logins are exempt from it (`dependabot[bot]`, `github-actions[bot]`, `renovate[bot]`). The account cannot bypass
  this.
- Commits on main must be signed. The account cannot bypass this.
- The pull-request, identity and signature rules also cover a branch named `staging`.
- Main cannot be deleted or force-pushed (two rulesets, `baseline-default-branch` and `protect-long-lived-branches`;
  the second also covers branches named `master`, `develop`, `next`, `release/**`, `backup*`, `legacy`, `legacy/**`
  and `main-*`). The account holds a bypass for these two rulesets; the pull-request rule still refuses the push to
  main.
- No tag can be updated or deleted (`lock-tags`); the account holds a bypass; agents never use it.
- On every branch, a push that changes `.github/workflows/**`, `.github/actions/**` or a CODEOWNERS file is refused,
  except from an account with a bypass (`owners-only-workflow-changes`). The maintainer's account, which agents use,
  has that bypass. Agents never use a bypass (C9, A8.2): no agent pushes a commit that changes one of those paths, on
  any branch (D15). Not confirmed: whether the host treats as such a push the combine agent's push of a merge of main
  into the integration branch, after the maintainer has merged a workflow change to main.
- The pull request rule also sets `require_extra_approval_for_unattributed_changes`; what it asks of changes made by
  agents is not confirmed.

### Local gate

DRAFT (D8). Run from the repository root, in this order, one after another, never side by side. The commands are the
steps of `.github/workflows/checks.yml`, its two install steps included, plus a secret scan. The project's own wrapper
`npm run ci:act` runs the same workflow in a local container and is what the pre-push hook calls.

| # | Command | How pass, fail and skip counts are read | Allowed skips |
| --- | --- | --- | --- |
| 1 | `npm ci --prefer-offline --no-audit` | one check, exit code | 0 |
| 2 | `npm run check:ts` | one check, exit code | 0 |
| 3 | `npm test` | the runner's summary lines `ℹ tests`, `ℹ pass`, `ℹ fail`, `ℹ skipped` (`ℹ cancelled` and `ℹ todo` must be 0) | 0 |
| 4 | `npx tsc --noEmit -p .` | one check, exit code | 0 |
| 5 | `npm run build` with `NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=public-anon-placeholder`, the values the CI workflow falls back to when its secrets are not set | one check, exit code | 0 |
| 6 | `pip install -r crawler/requirements.txt -r crawler/requirements-dev.txt`, in the Python environment the gate uses | one check, exit code | 0 |
| 7 | `npm run lint:py` | one check, exit code | 0 |
| 8 | `python crawler/crawl.py --selftest` | one check, exit code | 0 |
| 9 | `python crawler/remind.py --selftest` | one check, exit code | 0 |
| 10 | `python crawler/maintain.py --selftest` | one check, exit code | 0 |
| 11 | `npx playwright install chromium` | one check, exit code | 0 |
| 12 | `CI=true PLAYWRIGHT_SKIP_BUILD=1 npm run e2e -- --reporter=json` (`CI=true` is set on this command only, never exported: with it the tests start their own server and never reuse one already on the port) | the `stats` object of the JSON report: `expected` (pass), `unexpected` (fail), `skipped`, `flaky` | not yet known (D8) |
| 13 | `gitleaks git --log-opts="<merge base>..<head>" --redact` over the diff being merged | one check, exit code | 0 |

Commands 5 and 12 write build output and use a fixed port, so they never run beside another suite (C9). In CI the
build uses the real project's public values when its secrets are set, and one browser test file falls back to the live
project's address, so whether command 12 reads the live public data in the local gate is not confirmed; it is settled
at bootstrap (D8). Gate commands need no secret, and the gate runs only in a worktree that holds no `.env*` file
(checked by name, never opened): the build and the server it starts would load one.

Observed at commit `4c3d37f` (main's head when setup started), on the setup machine: commands 1, 2, 4, 7, 8, 9 and 10
exit 0; command 3 reports tests 279, pass 279, fail 0, skipped 0; command 13 found no leaks over the setup branch's
diff. Commands 5, 6, 11 and 12 were not run by the setup agent (the Python packages were already installed). These are
not the recorded counts: the run that ends bootstrap records the first counts (A10.0).

## 1. Identity and project rules

- Repository: a private GitHub repository. Version control is git; the code host and issue tracker are GitHub (pull
  requests, issues, labels, release entries). No equivalents are needed (A11.1, A11.2).
- Default branch (main): `main`.
- Integration branch: DRAFT `audit-loop` (D9).
- Who commits and pushes: every agent commits with the repository's configured git identity and pushes, opens pull
  requests and comments through the maintainer's GitHub account, `zintaen`. No separate bot identity exists (D1).
- Signed commits: required by the organisation, on main and on every commit of a pull request to main (section 0).
  The key agents sign with: none yet (D14). It is never the key an approver signs answers with. No signing is set up
  in the git configuration the setup agent found, so the commits of the first setup pull request (number 115) were
  unsigned and the host blocked its merge; the maintainer has said they will publish the setup content as one commit
  they sign (D14). Earlier pull requests from the same account carry verified commits, so a signing setup exists
  somewhere else. Agents do not look for a key, do not change git configuration, and never rewrite pushed commits to
  sign them.
- Approvers: `zintaen`, the only maintainer. They approve releases and rule changes, receive the digest and answer the
  decision queue. Team members: none besides the maintainer. Every other author is an outside contributor. Dependabot
  is a bot identity; its pull requests are not triaged by the loop.
- Agents act with an approver's account: yes. So the push-account and comment-account tests of A10.10 do not count for
  `zintaen`. Of the three ways an answer may then count, none is available yet: no key is set aside for answers that
  agents cannot read, the host does not let an account approve its own pull request, and no digest channel exists
  (step 10). Which one the maintainer will set up is the setup pull request's first open choice (D1), and no answer
  counts until the rules file on main records it. Until then agents keep to the stricter rule on every open question.
  Merging the setup pull request is the maintainer's act (agents never merge it) and puts this file in force as
  written.
- Merge rules: never rebase or force-push a shared branch (the create-only and conditional-delete pushes of the setup
  lease are not force-pushes, A7.4). Main changes only by pull request, and the host allows merge commits, squash and
  rebase there; the maintainer's own pull requests so far were squash-merged. DRAFT (D9): batch pull requests merge
  with a merge commit. A merge commit puts every commit of the batch on main, so each of them must be signed (D14).
- Merging to main deploys: yes. The README says every push to main deploys the live site, so A4.7 applies: the batch
  merge is the release. Two more workflows act on a push to main: one applies SQL to the live database when files under
  `supabase/migrations/` or `supabase/policy_test.sql` change, and one runs the crawler when `lib/methods.ts` or
  `scripts/methods.ts` change (D7). That run, every scheduled run of `crawler/*.py` from main, and the scheduled
  maintenance runs of `scripts/crowd_audit.ts` and `scripts/backtest.ts` have the project's secrets. DRAFT (D7): a
  batch touching `crawler/**`, `scripts/**`, or a `lib/` file that a script under `scripts/` imports (today:
  `backtest`, `methods`, `picks`, `planner`, `prizes`, `schedule`) waits for the maintainer. Every push to any other
  branch builds a preview deployment (seen on the setup branch).
- What may never be modified by an agent outside a pull request to main that the maintainer merges (protected files,
  A3.4):
  - `.evolve/STRATEGY.md`, `.evolve/rules.md`, `.evolve/templates/**`, `.evolve/roadmap.md`, `.evolve/STOP`, and the
    answer lines of `.evolve/decisions.md`;
  - CI configuration and code-owner files: `.github/**`, `CODEOWNERS`, `docs/CODEOWNERS`, `.actrc`,
    `scripts/ci-act.sh`;
  - hook files: `.husky/**`; ignore files: `.gitignore`;
  - configuration that gate commands read: `biome.json`, `tsconfig.json`, `next.config.ts`, `playwright.config.ts`,
    `crawler/pyproject.toml`;
  - the secret scanner's and the deploy's configuration, should either file be added: `.gitleaks.toml`,
    `.gitleaksignore`, `vercel.json`, `.vercelignore`;
  - in `package.json`: `scripts`, `lint-staged`, `private` and `version`;
  - instruction files: `AGENTS.md`, `.claude/**`;
  - DRAFT (D7): `supabase/**`, because a change there reaches the live database on merge;
  - DRAFT (D11): `.dsaf/**`, the state of another agent loop.
  The protected core-test list, the mutation scope and the smoke commands are set at the end of bootstrap (A10.6).
- Dependencies (never changed without an approver's answer): `package.json` dependency fields, `package-lock.json`,
  `crawler/requirements.txt`, `crawler/requirements-dev.txt`, and the pinned actions in `.github/workflows/**`.
- The protected list, the dependency list and the D7 batch paths are copied into `.evolve/templates/fix-combine.md`;
  change both in the same pull request.
- The project's own rules:
  - Commit messages: Conventional Commits (`feat:`, `fix:`, `chore:` and so on, with an optional scope), from
    `AGENTS.md`.
  - Prose: the interface is plain Vietnamese for players who are not technical; the party emoji is the only emoji in
    the interface; the README describes the app as built (all from the README).
  - Formatting and lint: Biome for TypeScript, JavaScript and JSON; Ruff for Python (`AGENTS.md`).
- Project instructions that conflict with this plan: one. `AGENTS.md` ("Post-Task Git Workflow") tells agents to
  commit finished work and push it straight to `origin main`; this plan lets main change only through the pull
  requests it names. It is an open choice (D2). The stricter of the two holds meanwhile (C9) and is written into every
  prompt: an agent never pushes to main, and a finder, verifier, lane or combine agent never merges into main, opens
  a pull request against it, or starts a workflow or a deployment. `AGENTS.md` itself is left unchanged. The host
  refuses a direct push to main as well.
- Hooks: the pre-commit hook runs `lint-staged` on every commit. The pre-push hook runs the whole CI in a local
  container (`npm run ci:act`). The project documents a skip for it, `SKIP_ACT=1`, and a second override,
  `ACT_FAST=1`, which leaves out the browser tests; the hook also exits at once when `CI=true` is set. DRAFT (D2): a
  push that changes only `.evolve/` files may use `SKIP_ACT=1`; every other push lets the hook run in full.
  `ACT_FAST=1`, `CI=true` on a push, and a blanket bypass such as `--no-verify` are never used.
- Where secrets live: GitHub Actions secrets, the hosting provider's environment variables, and a gitignored
  `.env.local` on a developer's machine. Agents never read `.env*` files and need none of these secrets for the gate.
- Outside services (A8.8): DRAFT (D6). The model provider behind the AI tooling the maintainer already uses on this
  repository may receive code, issues and test data. No other outside service is approved.
- Security findings (A8.7): DRAFT (D10). No private place is named yet. Until one is, an agent that suspects a security
  finding writes no detail of it anywhere in the repository or on the code host, stops, and tells the maintainer in its
  own output.
- Models (A9.19): DRAFT (D4). The tooling offers aliases only: `sonnet`, `opus`, `haiku`, `fable`.
  - Finders: `sonnet`; in every audit whose number is a multiple of five, whichever of `opus` and `fable` the
    verifiers are not using in that audit.
  - Verifiers: `opus` in odd audits, `fable` in even audits.
  - Lanes and combine: `sonnet`. Reviewers: `opus`.
  - Rotation set: `sonnet`, `opus`, `fable`.
- Spending ceilings (A8.4): DRAFT (D5), counted in agent runs. Per run: 60. Per week: 250. Triage and outside pull
  request review: 15 a week, inside the weekly ceiling. Week: ISO week, Monday to Sunday, UTC.
- Version scheme (A11.4): semantic versions. The version is the `version` field of `package.json` (7.5.0 at setup), the
  tag is `v<version>`, and each release has a GitHub release entry. Fix maps to patch, feature to minor, breaking to
  major. The project has released before, so the never-released rule does not apply.
- Public surface (A4.2): DRAFT (D12). No tool diffs it; the release agent compares this list by hand against the diff
  since the last release tag:
  - the pages and their URLs: `/`, `/so-ve`, `/ket-qua`, `/thiet-lap`, `/phuong-phap`, `/thong-ke`, `/nhom?v=...`,
    `/ung-ho`, `/chinh-sach-rieng-tu`, `/share-target`, `/version`;
  - the HTTP routes under `app/api/` and their responses;
  - links people keep: the group-ticket link format (`lib/group.ts`) and the calendar feed route
    `/lich/<token>` (`app/lich/[token]/route.ts`);
  - stored data: the database schema (`supabase/schema.sql`, `supabase/migrations/`), what the app keeps in the
    browser, and the service worker (`public/sw.js`);
  - the numbers a player is shown for the same inputs: the deterministic picks (`lib/picks.ts`, checked against
    `reference/`) and the prize rules (`lib/prizes.ts`);
  - the installable-app manifest (`app/manifest.ts`).

## 2. State and where it lives

- Runtime state (handoff, decision queue, inbox, incoming results, backlog, audits, ledger, flaky list, strategy
  feedback, digests, round scripts) is kept in the repository at the default paths of A7.5 and is read from and written
  to the head of the integration branch. No state branch is used. No state holds personal data or secrets.
- Lease (A9.4): DRAFT (D3), the default of A7.5 for one machine. Local numbered files `lease.<n>` in the directory
  `evolve/` inside the clone's shared git
  directory (`git rev-parse --git-common-dir`), which every worktree of the one clone sees and git never tracks. Merges
  into the integration branch and main take a lock the same way (`merge-lock.<n>` in the same directory). A lane takes
  the push lock before it pushes: the directory `push-lock` in the same place, created by the lane and removed when its
  push ends. The times of A9.4 are unchanged. This holds only while every session runs on this one machine.
- Kill switch: `.evolve/STOP` on main. Main changes only by pull request, so an approver creates the file by a pull
  request whose commit is signed (the host's web editor signs its own commits), and that merge deploys. Whether to
  keep it beside the lease instead is part of D3.
- Repro directory: `.evolve/repro/<round>/` in the orchestrator's checkout, listed in `.gitignore`. Agents get its
  absolute path in their prompt.
- Keeping `.evolve/` out of what ships: the only shipped artifact is the hosted build of the Next.js app, which
  contains only what `app/` imports and what is in `public/`; nothing under `.evolve/` is imported or served. The
  package is `private` and is never published to a registry.
- Scheduled jobs: none exist yet (step 11). No scheduled job reads outside input yet; the first one that does needs the
  state branch of A7.5, by a rules-file pull request.

## 4. Audit areas

DRAFT (D13). Eight areas. A tracked file that matches more than one area belongs to the first one listed.

| # | Area | Path globs |
| --- | --- | --- |
| 1 | planning | `lib/picks.ts`, `lib/planner.ts`, `lib/schedule.ts`, `lib/methods.ts`, `lib/backtest.ts`, `lib/simulate.ts`, `lib/prizes.ts`, `scripts/*.ts`, `scripts/*.mjs`, `reference/picks_reference.js` |
| 2 | ticket-entry | `lib/ocr.ts`, `app/ticket-sheet.tsx`, `app/ocr-crop.tsx`, `app/live-camera-guide.tsx`, `app/share-cards.ts`, `app/share-target/**` |
| 3 | unit-tests | `lib/*.test.ts` |
| 4 | app-data-and-server | `lib/*.ts`, `app/api/**`, `app/version/**`, `app/manifest.ts`, `app/robots.ts`, `app/sitemap.ts`, `public/sw.js`, `next.config.ts` |
| 5 | pages | `app/ket-qua/**`, `app/thiet-lap/**`, `app/so-ve/**`, `app/phuong-phap/**`, `app/thong-ke/**`, `app/nhom/**`, `app/lich/**`, `app/ung-ho/**`, `app/chinh-sach-rieng-tu/**` |
| 6 | home-and-shell | `app/*`, `app/icons/**` |
| 7 | e2e-tests | `e2e/**`, `playwright.config.ts` |
| 8 | crawler-database-and-ops | `crawler/*`, `supabase/**`, `data/**`, `.github/**`, `.husky/**`, `scripts/*.sh`, `README.md`, `AGENTS.md`, `design/notes.md`, `.actrc`, `.gitignore`, `biome.json`, `tsconfig.json`, `package.json`, `.claude/**` |

Skip list (audits do not read these): `.evolve/**`, `.dsaf/**`, `package-lock.json`, `lib/prize_vectors.json`,
`reference/test_vectors.json`, `crawler/fixtures/**`, `design/audits/**`, `public/momo-qr.jpg`, `public/logo.svg`,
`usability_report.md`, `usability_report_mobile.md`, `usability_report_mobile_v2.md`.

Most areas an area split may reach: 10. Once there, the coverage window of A3.1 widens from three audits to four.
