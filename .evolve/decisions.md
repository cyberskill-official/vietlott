# Decision queue

Agents ask here; the maintainer answers. Each entry has a status: open, answered, withdrawn or deferred. Agents read
only answered entries as direction, and silence is never approval.

How to answer the entries below: they are the open choices of the setup pull request. Each has a draft value written in
`.evolve/rules.md`. To change a draft, edit `rules.md` in the setup pull request before merging it, and write the answer
on the entry's `Answer:` line. Merging puts `rules.md` in force as written; an entry left without an answer stays open
and its draft, which is the stricter choice wherever there is one, holds meanwhile. After the merge, an answer counts
only in the way `rules.md` section 1 says (see D1 first: today no way exists).

## Open

### D1. Agents and the maintainer share one GitHub account: how will your answers count?

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: agents push, open pull requests and comment as the same account that approves. The plan then accepts
  an answer only as a commit signed with a key no agent can read, a host review approval, or a reply on a channel agents
  cannot post to. This repository has no signing key set up, and GitHub does not let an account approve its own pull
  request. So after setup, nothing the loop can read would count as your answer, and every decision would wait forever.
- Options:
  1. Give the agents their own identity (a machine account or a GitHub App with access to this repository only). Your
     own pushes, comments and review approvals then count as they are. Cost: one account or app to create and a token
     to store where agents can use it.
  2. Keep one account and sign your answer commits with a key the agents cannot read (for example a key on a hardware
     token, or one protected by a passphrase only you type). Cost: every answer is a signed commit made by hand.
  3. Keep one account and answer on a channel agents cannot post to (for example replies from your mailbox to a weekly
     digest email). Cost: needs the digest channel of step 10 before any answer counts.
- Draft in force: option 2's rule with no key listed, which means no answer counts yet.
- Recommendation: option 1. It also gives the least-privilege identity the plan asks for and lets host review approval
  work.
- Answer:

### D2. `AGENTS.md` tells agents to push finished work to main, and a hook runs the whole CI before every push

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: the plan allows agents to change main only through pull requests, and agents may not edit instruction
  files. Lane agents are given only their prompt, but their tooling may still load `AGENTS.md` and follow its
  "push to `origin main`" line. Separately, the pre-push hook runs the full CI in a local container; the loop pushes
  small state commits often.
- Options:
  1. You add a line to `AGENTS.md` saying that agents working for the loop in `.evolve/` never push to main and follow
     their prompt instead. Safest; needs your edit.
  2. Leave `AGENTS.md` as it is and rely on every agent prompt saying "never push to main". No edit; depends on each
     prompt winning over the file.
- Draft in force: option 2 is written into the templates, and pushes that change only `.evolve/` files use the
  project's documented `SKIP_ACT=1`; every other push lets the hook run.
- Recommendation: option 1, and protect main with a branch rule that requires a pull request, so a mistaken push is
  refused by the host.
- Answer:

### D3. Where sessions run: scheduler, lease and the cost of pushes

- Status: open
- Asked: 2026-11-26, setup steps 0 and 2
- Why it matters: no scheduler is chosen. The plan's hourly watcher, nightly jobs and weekly digest need one, or the
  orchestrator runs what is due whenever a session starts. Also, every push to any branch of this repository builds a
  preview deployment, so a lease kept on the code host (a push every 15 minutes) would build one each time.
- Options:
  1. No scheduler for now: you start sessions by hand on this machine, and each session first runs the jobs that are
     due. The lease is a local file. Cheapest; nothing runs while you are away.
  2. A scheduler on this machine (cron or a launch agent). The lease stays local. Runs unattended while the machine is
     on.
  3. Scheduled workflows on GitHub Actions. Needs model credentials stored as secrets, a state branch, a lease on the
     code host, and a hosting setting that skips builds for the lease and state branches.
- Draft in force: option 1, with the lease in the clone's shared git directory.
- Recommendation: option 1 until bootstrap is done, then option 2.
- Answer:

### D4. Which models, and the rotation

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: the plan wants exact model versions for finders, verifiers, lanes, combine and reviewers, with
  verifiers alternating between two models and finders changing model every fifth audit. The tooling offers aliases
  only, and the setup agent cannot see what each alias resolves to.
- Draft in force: finders `sonnet` (every fifth audit, whichever of `opus` and `fable` the verifiers are not using);
  verifiers `opus` in odd audits and `fable` in even ones; lanes and combine `sonnet`; reviewers `opus`.
- Options: accept the draft (balanced cost), or put the strongest model on finders and verifiers (more findings, higher
  cost), or name exact versions if your tooling can pin them (most reproducible).
- Recommendation: accept the draft and revisit after the first two audits.
- Answer:

### D5. Spending ceilings and how cost is measured

- Status: open
- Asked: 2026-11-26, setup steps 0 and 1
- Why it matters: every run and every week needs a ceiling. The setup agent could not confirm that the tooling reports
  cost per agent, so the draft counts agent runs instead.
- Draft in force: 60 agent runs per run, 250 per week, 15 a week for triage and outside pull request review.
- Options: accept the draft; or give ceilings in money or tokens if your tooling reports them (truer to cost); or lower
  the weekly number to slow the loop.
- Recommendation: accept the draft for bootstrap, then set money ceilings from the first week's real cost.
- Answer:

### D6. Sending code to outside services

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: the plan needs a written answer before the first round.
- Draft in force: only the model provider behind the AI tooling you already use on this repository may receive code,
  issues and test data; nothing else.
- Options: confirm the draft; or name further approved services; or restrict further (for example no issue text).
- Recommendation: confirm the draft.
- Answer:

### D7. Merging to main deploys, and some merges touch the live database and the crawler

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: the README says every push to main deploys. Under the plan the batch merge is then the release:
  batches are opened only when the release rule passes, and agents merge a batch alone only for a patch-level batch
  after a clean audit and two reviews. One workflow also applies SQL to the live database when `supabase/migrations/`
  or `supabase/policy_test.sql` change on main, and another runs the crawler when `lib/methods.ts` or
  `scripts/methods.ts` change.
- Options:
  1. Protect `supabase/**`: agents never change it in a lane; such a change is a pull request you merge. Safest for
     stored data.
  2. Let lanes change it like any file. Faster; a wrong migration reaches the live database with a batch.
- Draft in force: option 1. The merge of the setup pull request itself will deploy; it changes no application file.
- Recommendation: option 1. Consider a hosting setting that skips builds when only `.evolve/` changes.
- Answer to the first question (`supabase/**`):
- A second question, raised by the independent review: code under `crawler/**` and `scripts/**`, and every `lib/`
  file that a script under `scripts/` imports (today: `backtest`, `methods`, `picks`, `planner`, `prizes`,
  `schedule`), runs from main with the project's secrets: on a push that touches `lib/methods.ts` or
  `scripts/methods.ts`, and on the crawler's and the maintenance workflow's schedules. Once the release script exists,
  agents could merge a patch-level batch that changes these files without you. These paths cover most of the planning
  area, so option 1 means most planner fixes wait for you. Options:
  1. A batch touching those paths always waits for you. Safest; slows fixes to the crawler, the planner and the
     strategy table.
  2. Such a batch merges like any other patch-level batch (clean audit, two reviews, green CI). Faster; code you have
     not read then runs with the service key.
  3. Protect those paths like `supabase/**`, so lanes cannot change them at all. Strictest; every crawler fix becomes
     your pull request.
- Draft in force for the second question: option 1. Recommendation: option 1.
- Answer to the second question (code that runs with secrets):

### D8. The local gate: browser tests on live data, the build, and the secret scanner

- Status: open
- Asked: 2026-11-26, setup step 0
- Why it matters: the gate must be exact commands with allowed skips. The browser tests run against a production build
  that reads the live public data, so they can fail or skip without a code change, and the plan's example sweep needs
  repeatable output. The setup agent did not run the build or the browser tests. The secret scanner in the draft
  (`gitleaks`) is installed on this machine but is not a project dependency and is not in CI.
- Options:
  1. Keep the draft gate: every CI command plus `gitleaks`, with the browser tests' allowed skips taken from the run
     that ends bootstrap.
  2. Make the gate the project's own `npm run ci:act` plus `gitleaks`. Same checks in a container; counts are harder to
     read from its output.
  3. Leave the browser tests out of the local gate and rely on CI for them. Faster rounds; the gate no longer covers
     what users see.
- Draft in force: option 1.
- Recommendation: option 1, and let a bootstrap lane point the browser tests at fixed data.
- Answer:

### D9. Integration branch name and how batches merge

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: fixes collect on a long-lived branch and reach main in batch pull requests merged with a merge
  commit. The repository allows merge commits, but pull requests so far were squash-merged.
- Draft in force: branch `audit-loop`; batch pull requests merge with a merge commit; you may merge the setup pull
  request either way.
- Options: accept the draft; or say that main is squash-only, which switches the loop to the plan's squash-only
  procedure (a fresh integration branch after every batch).
- Recommendation: accept the draft.
- Answer:

### D10. A private place for security findings

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: a security finding must be tracked where only you can see it until its fix ships. The setup agent
  could not confirm that private advisories are available for this repository.
- Draft in force: none named; an agent that suspects a security finding writes no detail anywhere and tells you in its
  own output.
- Options: GitHub private advisories if available; or a separate private repository only you can read; or keep the
  draft (every such finding waits for you).
- Recommendation: name one before the first audit.
- Answer:

### D11. The other agent loop in `.dsaf/`

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: the repository already holds the state of another automated loop, for the design system. Two loops
  changing the same interface files can undo each other.
- Draft in force: this loop does not audit or change `.dsaf/**`.
- Options: keep both and tell this loop which files the other one owns; or retire one of them.
- Recommendation: say which loop owns `app/globals.css` and the design tokens before the first fix round.
- Answer:

### D12. The public surface

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: a change to the public surface makes a release minor or major, and those wait for your approval.
- Draft in force: the list in `rules.md` section 1 (page URLs, API routes, kept links, stored data, the numbers shown
  for the same inputs, the app manifest), compared by hand at each release.
- Options: accept; add or remove items; or ask for a script that diffs it.
- Recommendation: accept, and add anything users rely on that the list misses.
- Answer:

### D13. Audit areas and the skip list

- Status: open
- Asked: 2026-11-26, setup step 4
- Why it matters: each audit runs one finder per area, so the areas set both coverage and cost.
- Draft in force: the eight areas and the skip list in `rules.md` section 4. The skip list treats
  `lib/prize_vectors.json`, `reference/test_vectors.json`, the crawler fixtures, past audit reports and images as data
  that audits do not read.
- Options: accept; merge areas to cut cost; or move a skipped file into an area.
- Recommendation: accept.
- Answer:

### D14. The organisation's commit check fails on this pull request: agent commits are unsigned

- Status: open
- Asked: 2026-11-26, after the setup pull request was opened
- Why it matters: a check named `commit-identity`, run by the organisation on every pull request, fails unless each
  commit is signed and verified as an organisation member's. The five commits of the setup pull request are unsigned,
  because the setup agent used the repository's git configuration as it found it and that holds no signing key. Every
  later pull request the loop opens will fail the same check. Main has no branch protection, so the failed check does
  not block a merge. This choice is tied to D1: agents need a key to pass the check, and your answers need a key the
  agents cannot read, so they cannot be the same key.
- Options:
  1. Give agents their own identity with its own signing key (D1 option 1) and add it to the organisation or to the
     check's allowed list. The loop's commits then pass, and your own key stays yours.
  2. Let agents sign with a key of yours kept on this machine. The check passes, but a signature then proves nothing
     about who answered, so D1 needs option 3.
  3. Leave agent commits unsigned and accept the failed check on the loop's pull requests. No setup; the plan's "CI
     green" then has to leave this check out, by a rules-file change.
- Draft in force: none. Agents do not rewrite pushed commits to sign them, and do not change git configuration.
- For this pull request: squash-merging it puts one commit on main that the host signs itself; or re-sign the five
  commits yourself.
- Recommendation: option 1.
- Answer:

## Answered

None.

## Withdrawn or deferred

None.
