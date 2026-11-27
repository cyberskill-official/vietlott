# Decision queue

Agents ask here; the maintainer answers. Each entry has a status: open, answered, withdrawn or deferred. Agents read
only answered entries as direction, and silence is never approval.

How to answer the entries below: they are the open choices of the setup pull request. Each has a draft value written in
`.evolve/rules.md`. To change a draft, edit `rules.md` in the setup pull request before merging it, and write the answer
on the entry's `Answer:` line. Merging puts `rules.md` in force as written; an entry left without an answer stays open
and its draft, which is the stricter choice wherever there is one, holds meanwhile. After the merge, an answer counts
only in the way `rules.md` section 1 says. Read D1 and D14 first: today no way exists for an answer to count, and
until agents can sign their commits the host blocks every pull request the loop opens.

## Open

### D1. Agents and the maintainer share one GitHub account: how will your answers count?

- Status: open
- Asked: 2026-11-26, setup step 1. Rewritten 2026-11-26 for plan version 1.3.0 and the host's rules.
- This is the setup pull request's first open choice (plan A10 step 1): no answer to any entry counts until the rules
  file on main records which way you chose.
- Why it matters: agents push, open pull requests and comment as the same account that approves, so a push or a
  comment from that account says nothing about who made it. The plan then accepts an answer in three ways only, and
  none is available today:
  - A commit signed with a key no agent can read, verified by the host. A signing setup exists for this account
    (earlier pull requests carry verified commits); the setup agent did not look at where its key is kept. If agent
    sessions can use that key, or are given it so that their commits pass the organisation's check (D14), a signed
    commit no longer shows that an answer is yours.
  - A review approval on the host. GitHub does not let an account approve its own pull request, and agents open every
    pull request with your account.
  - A reply on a digest channel agents cannot post to. No digest channel exists before setup step 10.
- Options:
  1. Give agents their own identity: a machine account that is a member of the organisation, with its own signing
     key (D14, option 1). Your own pushes, comments and review approvals then count as they are, and the bypasses
     your account holds (D15) stay yours alone. Cost: one account to create, a token and a key stored where agents can
     use them. A GitHub App does not fit here: by the host's documented behaviour, which was not tested, an App cannot
     hold a signing key, and its commits are shown as verified only when made through the host's API.
  2. Keep one account and set aside a key for answers only, which agents cannot read (a key on a hardware token, or
     one protected by a passphrase only you type). Agents then sign with a different key (D14, option 2). The host
     shows both keys as verified for the same account, so each session checks an answer commit against the answer
     key's fingerprint, listed in the rules file. Cost: every answer is a signed commit made by hand, and two keys to
     keep apart.
  3. Keep one account and answer on a channel agents cannot post to (for example replies from your mailbox to a
     weekly digest email). It then does not matter which key agents sign with. Cost: the digest channel of step 10 has
     to exist first, so setup waits for it.
- Draft in force: none of the three, so no answer counts. Agents keep to the stricter rule on every open question.
- Recommendation: option 1, together with D14 option 1.
- How to answer this entry while no answer counts: write your choice on the line below and in `rules.md` section 1,
  in the setup pull request, before you merge it. The merge is yours alone (agents never merge it) and puts the choice
  on main.
- Answer:

### D2. `AGENTS.md` tells agents to push finished work to main, and a hook runs the whole CI before every push

- Status: open
- Asked: 2026-11-26, setup step 1
- Why it matters: the plan allows agents to change main only through pull requests, and agents may not edit instruction
  files. Under the plan this conflict is an open choice, and the stricter of the two rules holds meanwhile. Lane
  agents are given only their prompt, but their tooling may still load `AGENTS.md` and follow its
  "push to `origin main`" line. Separately, the pre-push hook runs the full CI in a local container; the loop pushes
  small state commits often.
- Options:
  1. You add a line to `AGENTS.md` saying that agents working for the loop in `.evolve/` never push to main and follow
     their prompt instead. Safest; needs your edit.
  2. Leave `AGENTS.md` as it is and rely on every agent prompt saying "never push to main". No edit; depends on each
     prompt winning over the file.
- Draft in force: option 2 is written into the templates, and pushes that change only `.evolve/` files use the
  project's documented `SKIP_ACT=1`; every other push lets the hook run.
- Recommendation: option 1. The host already refuses a direct push to main (the organisation lets main change only by
  pull request, and this account cannot bypass that), so a mistaken push fails instead of landing. An agent that
  followed `AGENTS.md` could still open a pull request against main, which is why the prompts forbid that too.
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
- Also part of this choice, the kill switch. The draft keeps the plan's default, a file `.evolve/STOP` on main. Main
  changes only by pull request, so stopping the loop that way means a signed commit, a pull request and a merge that
  deploys. While every session runs on this machine, a file `STOP` beside the lease would stop the loop at once with
  no push; it would not work for sessions on other machines. Say which you want.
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
  commit. The host allows merge commits, squash and rebase on main; pull requests so far were squash-merged. With a
  merge commit every commit of the batch lands on main, where the organisation requires signatures, so every lane
  commit must be signed (D14). Squash-only would put one host-signed commit on main, but the organisation's check
  still reads every commit of the pull request, so it does not remove the need for agents to sign. That check also
  fails any pull request with 250 or more commits, which a merge-commit batch of ten rounds can reach; such a batch
  would have to be opened earlier and smaller.
- Draft in force: branch `audit-loop`; batch pull requests merge with a merge commit. The setup pull request,
  published as one commit you sign (D14), may be merged either way.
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

### D14. The host blocks the first setup pull request, and every pull request the loop opens, until agent commits are signed

- Status: open. The first decision is open. The second is recorded below as told to the agent; it is not an answer
  that counts under D1.
- Asked: 2026-11-26, after the first setup pull request (number 115) was opened. Rewritten 2026-11-26 after reading
  the organisation's rules on main; an earlier version of this entry said a squash merge would get that pull request
  through, which was wrong. Updated 2026-11-27 with the maintainer's instruction on the second decision.
- The situation:
  - The organisation's rules on main, none of which this account can bypass: main changes only by pull request; a
    required check, `commit-identity`, passes only when every commit of the pull request is signed, shown as verified,
    and an organisation member's; and commits on main must be signed.
  - Every commit of the first setup pull request is unsigned, because the git configuration the setup agent found has
    no signing set up. `commit-identity` fails and the host reports that pull request's merge state as blocked. A
    squash merge does not help: the check reads the pull request's own commits, not the commit a merge would create.
  - Earlier pull requests from the same account carry signed, verified commits, so a signing setup exists somewhere.
    The setup agent did not look for the key, did not change git configuration and did not try to sign: how agent
    commits get signed is your decision.
- First decision: how agent commits are signed from now on.
  1. Agents get their own identity and their own key: a machine account that is a member of the organisation (D1,
     option 1; a GitHub App cannot hold a signing key, by the host's documented behaviour). A signature then says "an
     agent made this", and yours keeps meaning "the maintainer made this". Cost: the account and key to set up.
  2. Agents sign with a second key on your account, kept apart from the key you answer with. The check passes. The
     host shows both keys as verified for the same account, so the host cannot tell an agent's commit from yours;
     your answers then count only by key fingerprint (D1, option 2) or on another channel (D1, option 3). Cost: two
     keys to keep apart, and a mix-up does not show on the host.
  3. Agents sign with the same key you use. Simplest, and the check passes. But a signed commit then no longer proves
     that an answer is yours, so signed commits cannot be the way your answers count. The plan forbids this key for
     agents unless you answer another way, which leaves only D1, option 3.
  4. Agents stay unsigned. Then no pull request from the loop can merge, unless you re-sign its commits each time.
- Second decision: how the setup content gets through. Signing later commits does not repair the ones already pushed,
  because the check reads every commit of the pull request. The options were:
  1. You re-sign the commits yourself (a rebase that signs each commit, then a force-push of `evolve-setup`). The pull
     request and its number stay; every commit id changes. It rewrites the branch that is also the setup lease;
     agents may not do that, you may.
  2. You put the same content in one signed commit on a new branch, open a new pull request from it, close the first
     one and delete `evolve-setup`. Clean history; the commits and the review trail of the first pull request are
     left behind on a closed one, and no commit id of the old branch exists on the new one.
  3. Once agents can sign, you tell an agent in writing to redo the branch. That lifts, for this one branch, the rule
     that agents never rewrite pushed history, so it weakens a guardrail and must be explicit; and while D1 is open
     no instruction of yours counts, so this option cannot be used before D1 is settled.
- Recorded by agent (plan A8.3), 2026-11-27, channel: relayed to the setup session by its supervisor, on the second
  decision: "they will sign the content themselves. The final `.evolve/` files and the `.gitignore` entry will be
  published as ONE commit signed by the maintainer, on a new branch from main, with a new pull request; pull request
  #115 will then be closed and `evolve-setup` deleted by the maintainer." That is option 2. It is recorded, not
  counted: no answer counts until D1 is settled. No agent acts on it; publishing is the maintainer's own act, and the
  signed commit that carries this file is its confirmation in writing.
- What that means for these files:
  - Commit ids of the first pull request's branch do not exist on the new branch. Where a file cites that work, it
    now says "the first setup pull request (number 115)" instead of a commit id; the handoff log's earlier entries
    are left as written, with a later entry that says so.
  - The handoff's setup steps 0 to 4 read `setup PR` until the new pull request's link can be added.
  - The setup lease was the branch `evolve-setup`, and the plan knows the setup pull request by that branch name. Once
    you delete it, a session started before the new pull request merges may not recognise the new pull request and
    may begin setup again. Either give the new branch the name `evolve-setup` once the old one is deleted (renaming
    a branch on the host keeps its pull request open), or start no session until the new pull request has merged.
- Draft in force for the first decision: none. Agents do not sign, do not look for a key, do not change git
  configuration and do not rewrite pushed commits. Nothing meant for main starts until it is answered: with
  merge-commit batches (D9) every commit on the integration branch lands on main and must be signed, combine's merge
  commits and state commits included.
- Recommendation: option 1 for the first decision.
- Answer to the first decision (how agents sign):
- Answer to the second decision (the setup content): none that counts yet; see "Recorded by agent" above.

### D15. Workflow files can be changed only through your account's bypass, and the account holds three more

- Status: open
- Asked: 2026-11-26, while updating to plan version 1.3.0
- Why it matters: on every branch the organisation refuses a push that changes `.github/workflows/**`,
  `.github/actions/**` or a CODEOWNERS file, except from an account with a bypass. Your account has that bypass, and
  agents use your account, so such a push by an agent would go through unnoticed. The plan forbids agents to use a
  bypass. Setup step 5 (CI as the full gate on pull requests) and any later fix to a workflow are changes of this
  kind, and the plan has an agent draft them as pull requests.
- Your account holds three more bypasses that agents must never use: on the two rules that stop main (and other
  long-lived branches) from being deleted or force-pushed, and on the rule that no tag may be updated or deleted. The
  tag rule matters for releases: the plan never moves or re-creates a pushed tag, and with your account an agent's
  attempt to do so would not be refused.
- Not confirmed: after you merge a workflow change to main, the combine agent's merge of main into the integration
  branch carries that change. Whether the host treats that push as a restricted one, passing only through the bypass,
  is not known and was not tested.
- Options:
  1. Agents never push such a change. They write the proposed change as a diff in a decision queue entry, and you
     commit and push it yourself. Safe; every change to CI waits for your hands.
  2. Agents get their own identity, without the bypass (D1, option 1). The host then refuses such a push from an
     agent by itself, and option 1's handover still applies.
  3. You allow agents, in writing, to push workflow changes on branches for pull requests that you merge. Fastest; it
     is an agent using a bypass, so it weakens a guardrail of the plan and must be an explicit instruction.
- Draft in force: option 1.
- Recommendation: option 2, with option 1 until it is in place.
- Answer:

## Answered

None.

## Withdrawn or deferred

None.
