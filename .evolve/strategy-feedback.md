# Strategy feedback

Problems with the plan itself, not with the project (A12). Line numbers are those of the pinned copy,
`.evolve/STRATEGY.md`, at the version an entry was written against: entries F1 to F19 cite version 1.2.0, entries from
F20 on cite version 1.3.0. Dates are UTC.

## Open

### F4. The setup lease's 15-minute pushes each start a preview deployment

- Date: 2026-11-26
- Round: setup, A10 steps 0 to 3 (keeping the setup lease alive)
- Rule: A7.4, line 375
- Kind: cost
- What happened: "Until the setup PR is open, the setup agent pushes a commit to `evolve-setup` at least every 15
  minutes." On this host every push to any branch builds a preview deployment of the app, so each heartbeat cost a
  build. Steps 0 to 3 took several heartbeats. The same applies later to any lease kept on the code host (A9.4).
- Evidence: `gh api repos/<owner>/<repo>/commits/evolve-setup/status` showed a deployment status from the hosting
  provider after each push.
- Proposed change: in line 375 replace "Until the setup PR is open, the setup agent pushes a commit to `evolve-setup`
  at least every 15 minutes." with "The setup agent opens the setup PR, as a draft where the host has drafts, right
  after taking the lease and adds to it by later pushes; the open PR holds the lease."
- Status at version 1.3.0: not changed upstream (its changelog lists it under "Not changed"); line 375 still holds
  the sentence.

### F20. A string "found inside each prompt" forces every shared block to be written out once per prompt

- Date: 2026-11-26
- Round: setup, update of the templates to version 1.3.0 (A12, Update)
- Rule: A10 step 3, line 506
- Kind: cost
- What happened: the checklist string must now "be found inside each prompt that must carry the rule". Two rules here
  are blocks that two prompts share: the severity rubric (finder and verifier) and the protected-file list (lane and
  combine). The templates held each once and the prompts named it as copied in whole; a string from the block is then
  not inside the prompt. To satisfy the line as written I wrote the rubric out twice and the protected list twice, so
  the protected list now has three copies (with the rules file) that can drift apart, and I added a check that
  compares them.
- Evidence: `.evolve/templates/audit.md` (the rubric in both prompts); `.evolve/templates/fix-combine.md` (the list in
  the lane and combine prompts); the checklist rows whose string is the rubric's tie-breaker sentence.
- Proposed change: in line 506 replace "to be found inside each prompt that must carry the rule" with "to be found
  inside each prompt that must carry the rule, or inside a block that the prompt names as copied in whole".

### F21. Step 0 lists the checks on the last merged pull request, but not the host's rules or the bypasses the agents' account holds

- Date: 2026-11-26
- Round: setup, update of the rules file to version 1.3.0 (A10 step 0)
- Rule: A10 step 0, line 503; C9, line 102; A8.2, line 424
- Kind: no-fallback
- What happened: version 1.3.0 has step 0 "list in the rules file the checks the host ran on the last merged pull
  request". That list shows the required check here, but not the rules behind it: main changes only by pull request,
  signatures are required on main, and a push that changes a workflow file is refused on every branch except from an
  account with a bypass. The account agents use has that bypass, so an agent's push of a workflow change would pass
  with no sign that a bypass was used, against C9 ("Agents never use admin or bypass rights"), and step 5 has an agent
  draft exactly such a change. The setup session had been told main had no protection; that was true only of the
  host's older protection interface. The rules were found by reading the host's rules for the branch directly.
- Evidence: `gh api repos/<owner>/<repo>/rules/branches/main` (six rule types from organisation rulesets);
  the ruleset for workflow paths reports `current_user_can_bypass: always`, and so do three more: the two that stop
  main being deleted or force-pushed and the one that stops any tag being updated or deleted (found by the
  independent reviewer); `.evolve/rules.md`, "Host checks and rules".
- Proposed change: in line 503 replace "the checks the host ran on the last merged pull request (on main's head
  commit where there is none)" with "the checks the host ran on the last merged pull request (on main's head commit
  where there is none), the host's rules on main and on the branches the loop pushes (for GitHub, branch protection
  and rulesets, the organisation's included), and which of them the agents' account can bypass".

### F22. Where the host requires signed commits, the key is an open choice of the setup pull request, which itself cannot merge unsigned

- Date: 2026-11-26
- Round: setup, update to version 1.3.0 (A10 steps 0 and 1)
- Rule: A10 step 1, line 504; A10 step 0, line 503; A7.4, line 375
- Kind: stuck
- What happened: version 1.3.0 records "the key agents sign with (never the key an approver signs answers with)" as a
  rules-file entry, which the maintainer settles through the setup pull request. But on a host that requires signed
  commits the setup pull request's own commits must already be signed with that key, before the maintainer has chosen
  it. Step 0 now makes the requirement known "before the first push", yet no line says what the setup agent does
  then. Here the setup pull request is blocked by the host, and the only ways through rewrite the lease branch or
  replace the pull request, both left to the maintainer.
- Evidence: the setup pull request's merge state is `BLOCKED` (`gh pr view <n> --json mergeStateStatus`); its
  `commit-identity` check fails on every commit; `.evolve/decisions.md`, the entry on signing.
- Proposed change: in line 503, after "so that a check kept outside the repository is known.", add "Where the host
  requires signed commits and the session has no signing key other than an approver's, stop before taking the lease
  and ask the maintainer, in the session's own output, which key agents sign with."

### F23. "Bootstrap is done when the full local gate passes" ends bootstrap at once where the gate already passes

- Date: 2026-11-27
- Round: setup, A10 step 3 (third pass of the independent review, on the bootstrap variant)
- Rule: A10 step 6, line 509
- Kind: no-fallback
- What happened: step 6 reads "Bootstrap is done when the full local gate passes on the integration branch", which
  assumes the gate is what bootstrap adds. In this project every gate command already exists and passes, so the first
  bootstrap combine would satisfy the sentence before any smoke test or example exists, and the example sweep would
  never come into being. The same step has combine run "only the gate commands that already exist and passed at the
  previous bootstrap combine" and does not say what "previous" is for the first one. The template now ends bootstrap
  only when every planned lane is merged as well, and has the orchestrator run each gate command once before the
  first bootstrap combine.
- Evidence: found by the independent reviewer of the setup templates; `.evolve/templates/fix-combine.md`, section
  "Bootstrap", items 3 and 8; `.evolve/rules.md`, the local gate (13 commands, all existing).
- Proposed change: in line 509 replace "Bootstrap is done when the full local gate passes on the integration branch"
  with "Bootstrap is done when every planned bootstrap lane is merged and the full local gate passes on the
  integration branch", and after "passed at the previous bootstrap combine" add "(before the first one, the
  orchestrator runs each gate command once on the integration head)".

### F24. No rule for a security-related finding when no private tracker is named

- Date: 2026-11-27
- Round: setup, A10 step 3 (third pass of the independent review, on the audit template)
- Rule: A3.1, line 163; A8.7, line 454
- Kind: no-fallback
- What happened: version 1.3.0 has the orchestrator file a finder's security repro "in the private tracker (A8.7)".
  Here the private place is still an open choice, and nothing says what the orchestrator does with such a finding
  meanwhile. The template now stops the audit at that step, tells the maintainer, and records in the handoff only
  that the audit stopped on a security-related finding and waits on the open choice.
- Evidence: found by the independent reviewer; `.evolve/templates/audit.md`, step 6; `.evolve/decisions.md`, the
  open entry on a private place for security findings.
- Proposed change: in line 163, after "gives it to that finding's verifier as an input,", add "or, where the rules
  file names no private tracker yet, stops the audit, tells the maintainer and records only that it stopped,".

### F25. No rule for the maintainer replacing the setup branch; the lease and the setup pull request are both known only by the name `evolve-setup`

- Date: 2026-11-27
- Round: setup, after the setup pull request was blocked by the host
- Rule: A7.4, line 375; A11.2, line 525; A10 step 2, line 505
- Kind: no-fallback
- What happened: the first setup pull request could not merge (its commits were unsigned), and the maintainer chose
  to publish the same content as one signed commit on a new branch with a new pull request, then close the first and
  delete `evolve-setup`. A7.4 covers a setup pull request "closed unmerged by the maintainer" (sessions wait "until
  the maintainer reopens it or deletes the branch") and an expired lease, but not a replacement. After the old branch
  is deleted, a new session finds no rules file on main and no branch `evolve-setup`; nothing tells it that an open
  pull request from another branch is the setup pull request, so by line 375 it may take the lease and start setup
  again. Step 2's "deleted `evolve-setup`" also names a branch that no longer exists.
- Evidence: `.evolve/decisions.md`, the entry on signing ("Recorded by agent"); `.evolve/handoff.md`, current-state
  block.
- Proposed change: in line 375, after "look for an open setup pull request", add "(one from `evolve-setup`, or any
  open pull request to main that adds `.evolve/rules.md`)".

### F26. An instruction given in a session "takes effect once the maintainer confirms it in writing", and no written form counts yet

- Date: 2026-11-27
- Round: setup, after the setup pull request merged (recording the maintainer's answers to its open choices)
- Rule: A8.3, line 430; A10 step 1, line 504
- Kind: no-fallback
- What happened: the maintainer answered every open choice directly in a session. A8.3 has the agent record each as
  `recorded by agent`, in force "once the maintainer confirms it in writing". Agents use the maintainer's account
  here, and the way answers will count was itself one of the choices, so no writing of theirs counted yet: not a
  comment, a push or a signed commit. The only act left was the maintainer merging a rules-file pull request that
  carries the answers (A10: rules take effect on that merge). Nothing in A8.3 says that this merge is the
  confirmation, and the decision queue has no status for an answer that is recorded but does not count yet.
- Evidence: `.evolve/decisions.md`, the answers to D1 to D15 ("counts from the date the pull request that carries
  this file merges into main"); `.evolve/rules.md`, section 1, "How an answer counts".
- Proposed change: in line 430, after "it takes effect once the maintainer confirms it in writing", add "(in a way
  that counts under A10 step 1, or by merging a rules-file pull request that records it)".

### F27. "Do not count for that approver": unclear whether a second account of the same person, which no agent uses, counts

- Date: 2026-11-27
- Round: setup, after the setup pull request merged (recording how answers count)
- Rule: A10 step 1, line 504; A10 step 10, line 513
- Kind: guess
- What happened: step 1 says that where an agent acts with an approver's account, "the push-account and
  comment-account tests in step 10 do not count for that approver", and then lists three ways an answer counts. The
  maintainer chose a fourth arrangement: agents keep the first account, and answers come as comments and review
  approvals from a second account of the same person that no agent uses. Read by person, "that approver" rules out
  the second account's comments as well; read by account, they count as step 10 says. I read it by account.
- Evidence: `.evolve/rules.md`, section 1, "Approvers" and "How an answer counts".
- Proposed change: in line 504 replace "do not count for that approver" with "do not count for that account (another
  account of the same approver, which no agent uses, counts as step 10 says)".

### F28. No rule for what an answer that weakens a guardrail becomes once the maintainer has given it

- Date: 2026-11-27
- Round: setup, after the setup pull request merged (recording answers that loosen a default)
- Rule: A8.3, line 430; C9, line 102
- Kind: guess
- What happened: where "an instruction would weaken a guardrail, the agent does not pick one: it asks in the decision
  queue and keeps to the stricter rule meanwhile". The agent asked, and the maintainer chose the looser option on
  four points, one of them against a core guardrail ("Agents never use admin or bypass rights", C9): agents may push
  workflow changes through the account's bypass, on branches for pull requests the maintainer merges. The plan does
  not say what happens after such an answer: whether any guardrail may be lifted this way, and where the exception
  must be written so that a later session does not take the core rule as still whole. I wrote each as a named
  exception in the rules file, with the trade-off the maintainer accepted and its limits.
- Evidence: `.evolve/rules.md`, section 0 (the workflow-path rule) and section 1 ("Code that runs on main with the
  project's secrets", "The database files"); `.evolve/decisions.md`, the answers to D7 and D15.
- Proposed change: in line 430, after "keeps to the stricter rule meanwhile", add "Once the maintainer answers in a
  way that counts, the exception is written in the rules file with the guardrail it weakens, its limits and the
  trade-off the maintainer accepted."

### F29. Setup records the project's hooks but never runs one from where agents work

- Date: 2026-11-27
- Round: setup, after the setup pull request merged (first push that the hook had to check in full)
- Rule: A10 step 1, line 504; A10 step 0, line 503
- Kind: no-fallback
- What happened: step 1 has the rules file record "the project's commit and push hooks" and whether a push of only
  `.evolve/` files may skip them. Every setup push so far changed only those files and used the skip, so the hook
  never ran. The first push that had to let it run was refused: the hook runs the CI in a container, and from a git
  worktree one test cannot find the repository; from a separate clone the browser tests need settings agents may not
  read. Lanes work in worktrees, so every lane push would have failed the same way, and this would have surfaced
  only at the first bootstrap round.
- Evidence: `.evolve/decisions.md`, the entry on the pre-push hook and worktrees; `.evolve/rules.md`, section 1,
  "Hooks".
- Proposed change: in line 504, after "the project's commit and push hooks", add "(each run once from a working
  copy of the kind lanes use; one that cannot pass there is listed as an open choice)".

## Closed

### F1. The setup lease commit: what it holds and what a session id is

- Date: 2026-11-26
- Round: setup, C3 step 2 (taking the setup lease)
- Rule: A7.4, line 375
- Kind: guess
- What happened: the lease is "a new commit on main's head, whose message names the session id". Nothing read up to
  this step (the core, A7.4, A10) says what the commit changes or what a session id is. I made an empty commit and
  invented an id from the UTC time.
- Evidence: `grep -n 'session id' .evolve/STRATEGY.md` returns two lines (375 and 470); both use the term, neither
  defines it. The lease commit was the first commit of the first setup pull
  request (number 115 in the project).
- Proposed change: in line 375 replace "a new commit on main's head, whose message names the session id" with "a new
  empty commit on main's head, whose message names the session id (any string unique to this session, for example
  `setup-<UTC time>`)".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F2. The plan never mentions project hooks, and the setup lease asks for a push every 15 minutes

- Date: 2026-11-26
- Round: setup, C3 step 2 (first push of `evolve-setup`)
- Rule: A7.4, line 375; A10.1, line 503
- Kind: no-fallback
- What happened: the project has a pre-push hook that runs the whole CI in a local container before every push. The
  plan has "the setup agent pushes a commit to `evolve-setup` at least every 15 minutes" and, for the later lease, a
  heartbeat push, but no rule for a project hook: whether an agent runs it each time, may use the project's own
  documented skip, or must stop. A full container run per heartbeat would outlast the heartbeat interval. I used the
  project's documented skip variable only because my supervisor allowed it; the plan gave me nothing.
- Evidence: `.husky/pre-push` (runs `npm run ci:act` unless `SKIP_ACT=1`); `grep -n -i 'hook' .evolve/STRATEGY.md`
  returns line 153 ("webhooks") and line 202, which lists hook files as protected; neither says what an agent's own
  push does about a hook.
- Proposed change: add to A10.1's list, after "the project's own rules for prose and commit messages if it has any":
  "its commit and push hooks, and for each whether a push that changes only `.evolve/` files may use the project's
  documented skip (never a blanket bypass such as `--no-verify`)".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F3. "Only the combine agent commits this file" leaves nobody to commit it during setup

- Date: 2026-11-26
- Round: setup, A10 step 2 (creating the strategy feedback file)
- Rule: A12, line 542; A10.2, line 504
- Kind: contradiction
- What happened: A10.2 has the setup agent create the strategy feedback file in the setup pull request, and setup is
  where the first entries arise, but A12 says "Only the combine agent commits this file". No combine agent exists
  before the first round. I committed it as the setup agent.
- Evidence: this file's first commit, made by the setup agent in the first setup pull request (number 115).
- Proposed change: in line 542 replace "Only the combine agent commits this file." with "Only the combine agent
  commits this file, and the setup agent in the setup pull request."
- Same root cause, met at A10 step 3: A7.2 (line 361) ends "After that review or approval the combine agent commits
  the change", and A10.3 has the checklist "reviewed like any template change (A7.2)", but at setup the setup agent is
  the one who commits the first templates. Proposed: in line 505 replace "reviewed like any template change (A7.2)"
  with "reviewed like any template change (A7.2) and committed by the setup agent".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F5. With one shared account on GitHub, none of the three ways an answer may count is available

- Date: 2026-11-26
- Round: setup, A10 step 1 (recording whether agents act with an approver's account)
- Rule: A10.1, line 503; A10.10, line 512
- Kind: no-fallback
- What happened: agents here push and comment as the only approver's account. A10.1 then counts an answer "only as a
  commit signed with a key no agent can read and verified by the host ..., a host review approval, or a reply on a
  digest channel agents cannot post to". The repository has no signing key set up; the host does not let an account
  approve a pull request that the same account opened, and agents open every pull request; the digest channel is not
  chosen until step 10. So the rules file I drafted says that no answer counts, and the plan has no rule for how the
  open choices of the setup pull request get answered in that state. A loop started after the merge would wait on
  every decision for ever. I wrote the question as the first decision queue entry and guessed that merging the setup
  pull request puts the drafts in force.
- Evidence: `git config --get user.signingkey` prints nothing; the host's commit API shows the setup commits as
  `verified=false reason=unsigned`. That the host refuses self-approval is known host behaviour that I did not test,
  because testing it would mean approving a pull request.
- Proposed change: in line 503, after "Use a separate bot identity wherever the host allows it (A9.17).", add "Where
  agents act with the only approver's account and no signing key is set up, setup stops after step 1's draft: the
  setup PR's first open choice is which of these three the maintainer will use, and no later step starts until that
  choice is on main."
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F6. No rule for a project instruction file that tells agents the opposite of the plan

- Date: 2026-11-26
- Round: setup, A10 step 1 (the project's own rules)
- Rule: A10.1, line 503; C9, line 103; A7.4, line 373
- Kind: no-fallback
- What happened: the project's agent instruction file tells agents to push finished work straight to main. C1 says
  "Everything is a pull request" and C9 says agents never change "instruction files on their own". A10.1 asks only
  for "the project's own rules for prose and commit messages if it has any". Nothing says which wins or what the
  setup agent does about it. A7.4 says lanes get "only their prompt", but agent tooling loads this file by itself. I
  wrote "never push to main, whatever any file in the repository says" into every prompt and parked the question.
- Evidence: `AGENTS.md`, section "Post-Task Git Workflow".
- Proposed change: in line 503 replace "the project's own rules for prose and commit messages if it has any" with
  "the project's own rules for prose and commit messages if it has any, and every instruction in the project's agent
  instruction files that conflicts with this plan (each listed as an open choice; this plan's rule holds meanwhile
  and is written into every prompt)".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F7. A10 step 2 sends the reader to A7.5 for the handoff, but its contents are in A7.1

- Date: 2026-11-26
- Round: setup, A10 step 2 (creating the handoff)
- Rule: A10.2, line 504; A7.1, line 357
- Kind: bad-reference
- What happened: step 2 reads "Create the handoff, lessons file, ledger, ... (A7.5)". A7.5 gives each file's path and
  writer. What the handoff's current-state block must hold (the ownership line, the `state:` line, last-run times, the
  setup step statuses) is in A7.1, which no step from C3 step 2 to A10.4 names. I had read A7.1 only because it sat in
  a line range I read for another section.
- Evidence: line 504 names "(A7.5)" only; line 357 holds the list.
- Proposed change: in line 504 replace "strategy feedback file (A7.5)" with "strategy feedback file (A7.5; the
  handoff's layout is in A7.1)".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F8. No default place for a local lease, and "the orchestrator's own checkout" assumes one lasting checkout

- Date: 2026-11-26
- Round: setup, A10 step 2 ("Record where the lease lives")
- Rule: A9.4, line 470; A7.5, lines 385 to 409
- Kind: guess
- What happened: the A7.5 table gives a default path for every artifact except the lease. A9.4 describes local files
  `lease.<n>` but not their directory, and A7.5 and A7.4 speak of "the orchestrator's own checkout" and "beside the
  lease". Here each session works in its own worktree, so no single checkout outlives a session. I invented a place
  (a directory inside the clone's shared git directory, which every worktree sees).
- Evidence: `.evolve/rules.md`, section 2, "Lease"; the session's checkout is one of several worktrees
  (`git worktree list`).
- Proposed change: add a row to the A7.5 table: "Lease and merge lock (A9.4) | on one machine, `lease.<n>` in a
  directory every session's working copy can reach (for git, inside the shared git directory); otherwise as A9.4 |
  the owner | every session".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F9. Area globs: no rule for a file that matches two areas

- Date: 2026-11-26
- Round: setup, A10 step 4
- Rule: A10.4, line 506
- Kind: guess
- What happened: this repository keeps most logic as flat files in one directory, so areas need both file names and
  a catch-all glob for the rest, and files match two areas. A10.4 rules only on files that "match no area's globs". I
  wrote "belongs to the first one listed" into the rules file.
- Evidence: `.evolve/rules.md`, section 4: `lib/picks.ts` matches area 1 by name and area 4 by `lib/*.ts`.
- Proposed change: in line 506, after "Record the areas in the rules file as names with path globs", add "(a file
  that matches several areas belongs to the first one listed)".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F10. Setup is written for a main that does not deploy; where merging to main deploys, three steps break

- Date: 2026-11-26
- Round: setup, A10 steps 1 and 3 (writing the batch step of the fix and combine template)
- Rule: A10.1, line 503; A10.3, line 505; A10.6, line 508; A3.6, line 228; A4.7, line 311
- Kind: contradiction
- What happened: this project's README says every push to main deploys. (1) A10.1's list never asks for that fact,
  though C9, A3.6 and A8.1 branch on it; I recorded it unasked. (2) A3.6 says that then "a batch is opened only when
  the release trigger (A4.0) passes", and the trigger needs a clean audit; A10.6 says "a batch pull request takes
  bootstrap to main ... Audits start after it merges". Read together, the first batch can never open. I wrote the
  template to follow A10.6 for the first batch. (3) A10.3 has the fix and combine template carry the batch step from
  "A3.3 to A3.6", but with deploys A4.7 puts the release audit, reviews and smoke test on the batch, and A10.3 defers
  the release template to step 9. I wrote "no batch except the first until step 9".
- Evidence: `README.md` lines 9 and 10; `.evolve/templates/fix-combine.md`, section "Batch to main".
- Proposed change: in line 503 add "whether merging to main deploys (A4.7)" to the list; in line 228 replace "a batch
  is opened only when the release trigger (A4.0) passes" with "a batch other than the first (A10.6) is opened only
  when the release trigger (A4.0) passes, and none before step 9's pull request merges".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F11. The create-only lease push uses a force option that project and tool rules commonly forbid

- Date: 2026-11-26
- Round: setup, C3 step 2 (taking the setup lease)
- Rule: A7.4, line 375; A10.1, line 503
- Kind: guess
- What happened: the lease command is `git push --force-with-lease=evolve-setup: ...`. I work under a "never
  force-push" limit, and the plan's own A10.1 says "never rebase or force-push shared branches". I had to work out for
  myself that this form cannot overwrite anything before running it. An agent or a permission layer that matches on
  the word would refuse and the session would exit without a lease.
- Evidence: the push that created `evolve-setup`, the branch of the first setup pull request (number 115).
- Proposed change: in line 375, after "pushing main's head proves nothing, because that push is accepted even when
  the branch exists", add "; with an empty expected value this option can only create the branch and never overwrites
  one, so it is not a force-push under A10.1".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F12. "An appendix section only before a step that names it": unclear for sections named by a named section

- Date: 2026-11-26
- Round: setup, A10 steps 0 to 4
- Rule: C3 step 1, line 42
- Kind: guess
- What happened: A10 steps 0 to 4 name about 30 appendix items directly (A1, A2, A3.1 to A3.6, A4.2, A5, A7.2, A7.3,
  A7.5, A8.8, eleven A9 risks, A11.1 to A11.4), and those name more (A3.6 names A4.7 and A8.1; A4.7 names A4.0, A4.1
  and A4.3; A3.1 names A8.7; C9 names A8.4 for the ceilings A10.1 asks for). The rule does not say whether a section
  named by a named section is to be read. I read each one only when the text I was writing depended on it, and in
  each of those cases it changed what I wrote. The reading rule saved little during setup: I had read all of the
  appendix except A3.7, A3.8, A4.4 to A4.6, A4.8, A8.2, A8.5, A8.6 and twelve A9 risks before opening the pull
  request.
- Evidence: the sections listed above; `.evolve/templates/fix-combine.md` "Batch to main" depends on A4.7 and A4.1.
- Proposed change: in line 42 replace "and an appendix section only before a step that names it" with "and an
  appendix section only before a step that names it, following a reference inside that section only when the step
  depends on it".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F13. Nothing says what the setup agent does once the setup pull request is open

- Date: 2026-11-26
- Round: setup, after A10 step 4
- Rule: A10, line 496; A7.4, line 375; A11.2, line 524
- Kind: guess
- What happened: A10 says "nothing from step 5 on starts before then", and A7.4 tells a session that finds an open
  setup PR to "wait for it to merge". Neither says whether the setup agent ends its session or stays and polls. Only
  the no-review case in A11.2 has an ending ("ends by telling the maintainer, in its own output, the branch name, the
  merge command and the open decision queue entries"). I ended the session with that report.
- Evidence: the handoff's current-state block (`running: setup. The setup pull request waits for the maintainer.`).
- Proposed change: in line 496, after "nothing from step 5 on starts before then", add ", and the setup agent ends its
  session by telling the maintainer the pull request's link and its open choices".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F14. The handoff must hold the setup pull request's link, which exists only after the pull request is open

- Date: 2026-11-26
- Round: setup, after opening the setup pull request
- Rule: A10, line 500
- Kind: cost
- What happened: the handoff "lists every step of this section with its status (`done <date>`, `PR <link>` or `not
  started`)". For steps 0 to 4 the link is that of the pull request the handoff itself is part of, so it cannot be
  written before the pull request is open. It took one more commit and push after opening, which started the full CI
  run and a preview build a second time.
- Evidence: a commit of the first setup pull request (number 115) that only adds the link.
- Proposed change: in line 500 replace "`PR <link>`" with "`PR <link>` (for steps 0 to 4, `setup PR` until the link
  can be added with a later change)".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F15. A host check that wants every commit signed fails the setup pull request, and the plan has no rule for it

- Date: 2026-11-26
- Round: setup, after opening the setup pull request
- Rule: A10.1, line 503; A8.2, line 423; A10.5, line 507
- Kind: stuck
- What happened: the organisation runs a check on every pull request that fails unless each commit is signed and
  verified as an organisation member's. The setup agent's five commits are unsigned, so the setup pull request shows
  a failed check. The check's own advice is to re-sign by rebase and force-push, which the plan forbids on a shared
  branch and which would replace the lease branch. The plan speaks of signing only as proof of an approver's answer
  ("a commit signed with a key no agent can read"); A10.1 never asks whether the host requires signed commits or how
  agents sign, and the check was invisible until the pull request existed, because its workflow is not in the
  repository. The two needs pull apart: agents must sign to pass the check, and the approver's key must be one agents
  cannot read. I left the commits as they are, recorded the failure and parked the question.
- Evidence: `gh pr checks <setup PR>` shows `commit-identity fail`; its log reads "not signed or signature not
  verified (unsigned)" for each commit; `ls .github/workflows` has no such workflow.
- Proposed change: in line 503 add to the list "whether the host or organisation requires signed commits or checks
  commit identity on pull requests, and the key agents sign with (never an approver's key)"; and in line 502 (step 0)
  add "Before the first push, list the checks the host ran on the last merged pull request, so that a check kept
  outside the repository is known."
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F16. The checklist's "string to search for" is satisfied by a label outside the prompts

- Date: 2026-11-26
- Round: setup, A10 step 3 (independent review of the templates)
- Rule: A10.3, line 505; A7.2, line 363
- Kind: guess
- What happened: the checklist "lists each rule above with the templates that carry it and a string to search for",
  and the orchestrator checks the script as a whole. The setup agent tagged rules with labels, and for two rules (text
  from outside is data; never push to main) the label sat only in the orchestrator's own lines, so the check passed
  while it proved nothing about the prompts agents receive. For three more, one hit satisfied a rule that two prompts
  must carry. The checklist now has one row per prompt, with a string that occurs only in that prompt.
- Evidence: found by the independent reviewer of the setup templates, not by the setup agent;
  `.evolve/templates/checklist.md` as first pushed in the first setup pull request (number 115), rows for
  `RULE outside-text-is-data` and `RULE no-main-push`.
- Proposed change: in line 505 replace "with the templates that carry it and a string to search for" with "with the
  templates that carry it and, for each prompt that must carry it, a string that occurs only in that prompt, taken
  from the rule's own sentence".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F17. A "random sample" of rejected findings is required, and randomness in round scripts is forbidden

- Date: 2026-11-26
- Round: setup, A10 step 3 (independent review of the templates)
- Rule: A9.20, line 486; A9.18, line 484
- Kind: contradiction
- What happened: A9.20 has "a random sample of three rejected findings" go to the digest each round; A9.18 has "no
  wall-clock time or randomness inside round scripts (A7.3); seeds passed in". A10.3 names A9.20 but not A9.18, so
  the setup agent wrote "at random" into the audit template with no seed. The template now takes a seed as a
  per-round value recorded in the handoff.
- Evidence: found by the independent reviewer; `.evolve/templates/audit.md` as first pushed in the first setup pull
  request (number 115), step 8.
- Proposed change: in line 486 replace "a random sample of three rejected findings" with "a sample of three rejected
  findings drawn with a seed recorded in the handoff".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F18. No template is asked to carry the bootstrap rules, so the fix and combine template cannot run bootstrap

- Date: 2026-11-26
- Round: setup, A10 step 3 (independent review of the templates)
- Rule: A10.3, line 505; A10.6, line 508
- Kind: no-fallback
- What happened: A10.3 has the fix and combine template written from "A3.3 to A3.6". A10.6 then runs bootstrap lanes
  and a combine under other rules ("Combine runs only the gate commands that already exist and passed at the previous
  bootstrap combine"; the fail-without-fix rule and the example sweep "apply only once the sweep's examples exist"),
  and names no template for them. The template written at step 3 cannot run a bootstrap combine as it stands: its
  first step needs a sweep baseline that does not exist yet. It was left unchanged on this point.
- Evidence: found by the independent reviewer; `.evolve/templates/fix-combine.md`, combine prompt, step 1.
- Proposed change: in line 505, after "for fix and combine (A3.3 to A3.6)", add "(with the bootstrap variant of
  A10.6: which gate commands run, and no sweep or fail-without-fix check until the examples exist)".
- Closed: fixed in version 1.3.0, upstream pull request 5.

### F19. A finder is told to write a security repro "to the private tracker", which may not exist and which it cannot reach

- Date: 2026-11-26
- Round: setup, A10 step 3 (independent review of the templates)
- Rule: A3.1, line 163; A8.7, line 453
- Kind: no-fallback
- What happened: A3.1 says a finder that suspects a security finding "writes its repro only to the private tracker
  (A8.7)". Here no private place is named yet (it is an open choice). The setup agent had to write something else
  into the finder prompt: no repro in the shared directory, and the finding described only in the finder's result.
- Evidence: found by the independent reviewer; `.evolve/templates/audit.md`, finder prompt ("describe it only in
  your result"); `.evolve/decisions.md`, the open entry on a private place for security findings.
- Proposed change: in line 163 replace "writes its repro only to the private tracker (A8.7), not to the shared repro
  directory" with "writes no repro to the shared repro directory and returns it only in its result, which the
  orchestrator files in the private tracker (A8.7)".
- Closed: fixed in version 1.3.0, upstream pull request 5.
