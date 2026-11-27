# Handoff

## Current state

- owner: none | heartbeat: none | expires: none | integration: audit-loop
  (a copy for readers; no lease file exists before the rules file is on main)
- state: running
- plan: `.evolve/STRATEGY.md`, version 1.3.0 (the first lines of the pinned copy name the version).
- running: setup. Steps 0 to 4 are drafted. The maintainer has said they will publish these files as one commit they
  sign, on a new branch from main with a new pull request, then close the first setup pull request (number 115) and
  delete its branch `evolve-setup` (decision D14, recorded by agent). That new pull request is the setup pull request
  and waits for the maintainer. No answer counts until the rules file on main records how the maintainer answers
  (decision D1).
- setup lease: it was the branch `evolve-setup`, taken by session `setup-20261126T182957Z`. When the maintainer
  deletes that branch the lease ends and nothing replaces it. The plan knows the setup pull request only by that
  branch name, so a session started after the deletion and before the new pull request merges may not recognise the
  new pull request and may start setup again (strategy feedback F25). To prevent that, either the new branch takes
  the name `evolve-setup` once the old one is deleted, or no session is started until the new pull request has
  merged.
- next: after the setup pull request merges, the session that next takes the lease creates `audit-loop` from main,
  deletes the setup pull request's branch if it still exists, and runs the one-off triage of open bug issues (0 open
  at setup). Then step 5, which is held by decision D15. Nothing meant for main starts until the first question of
  decision D14 (how agents sign) is answered.
- scheduled jobs (no scheduler; last run of each): none exist yet.
- review: an independent agent reviewed the templates, the checklist and the rules file in three passes; the third
  covered the changes made for version 1.3.0. The edits that apply the third pass have not been checked again.
- setup steps (A10):
  - 0 Tooling and gate: setup PR
  - 1 Rules file and identity: setup PR
  - 2 State files: setup PR
  - 3 Templates: setup PR
  - 4 Audit areas: setup PR
  - 5 CI as the full gate: not started (an agent may not push a workflow change; decision D15)
  - 6 Bootstrap: not started
  - 7 Fuzzers and corpus: not started
  - 8 Fitness score: not started
  - 9 Release script and template: not started
  - 10 Circuit breakers and digest: not started
  - 11 Schedules: not started
  - 12 Start in focused mode: not started

## Log

### 2026-11-26, setup session `setup-20261126T182957Z`

- No rules file on main and no open setup pull request, so this session became the setup agent and took the setup
  lease by creating `evolve-setup` on main's head `4c3d37f` with a create-only push.
- Drafted steps 0 to 4: the rules file, the state files, the templates and checklist, and the audit areas. Outside
  `.evolve/`, the only change is one entry in `.gitignore` for the repro directory (step 2).
- Gate commands run at `4c3d37f` on the setup machine: `npm ci`, `npm run check:ts`, `npx tsc --noEmit -p .`,
  `npm run lint:py` and the three `--selftest` scripts exit 0; `npm test` reports tests 279, pass 279, fail 0,
  skipped 0; `gitleaks` found no leaks in the setup diff. Not run: `npm run build` and the browser tests.
- Not done as the plan asks: the templates and checklist were not reviewed by an independent agent (A7.2), because
  this session could not start other agents. The author checked that every checklist string is present in the
  templates it names.
- Cost: one agent run (this session).
- Opened the setup pull request. Its `commit-identity` check, run by the organisation, fails because the setup
  commits are unsigned; this is entry D14. Nothing was rewritten.
- Ended the session. No step from 5 on has started. Open choices are now D1 to D14.

### 2026-11-26, setup session `setup-20261126T182957Z`, after review

- The templates, the checklist and the rules file were reviewed by an independent agent at commit `e3e3b09` (A7.2,
  A10 step 3). It raised 39 items: 17 to fix before merging, 1 question missing from the decision queue, 17 minor,
  and 4 defects that come from the plan itself.
- All 17 must-fix and all 17 minor items are applied. Two were applied with other wording than the reviewer gave: the
  checklist's strings for "never main" and "outside text is data" are per-prompt labels (`RULE main (<role>)`,
  `RULE data (<role>)`), because the reviewer's strings no longer matched after its own fix to the prompts' wording
  and also matched the orchestrator's lines.
- The missing question is now the second part of D7, with the stricter value drafted: a batch touching
  `lib/methods.ts`, `scripts/methods.ts` or `crawler/**` waits for the maintainer.
- The 4 plan defects are entries F16 to F19 in `strategy-feedback.md`. One of them is still true of the templates:
  the fix and combine template does not carry the bootstrap rules of A10.6 (F18).
- The gate in the rules file now has 13 commands (the two install steps of the CI workflow were added), so command
  numbers in the first log entry's wording do not apply; that entry names commands, not numbers.
- Checked after the edits: every checklist string is present in the template it names; every tracked file still
  falls in an area or the skip list; `gitleaks` found no leaks in the diff.
- Cost: one more agent run for the review.

### 2026-11-26, setup session `setup-20261126T182957Z`, after the second review pass

- The reviewer's second pass, on commit `5a6f13b`, confirmed the first-round fixes: 16 of 17 must-fix items and all
  17 minor items, with nothing dropped or weakened. It raised 5 more must-fix edits and 12 minor ones.
- The 5 must-fix edits are applied and close the review: the D7 batch paths now cover everything that runs from main
  with secrets (`crawler/**`, `scripts/**` and the `lib/` files scripts import); the rules file and the template each
  say the protected list is kept in both; the checklist row for the protected-file check points into the combine
  prompt again; lanes take a push lock themselves; the orchestrator, not the combine agent, takes the merge lock.
- Minor items 1 to 8, 11 and 12 are applied. Minor 9 and 10 are not: they are listed in the current-state block as
  due before setup step 6, together with the bootstrap gap.
- Checked after the edits: every checklist string is present in the template it names; every role label sits only
  in the prompt it names; the protected block in the fix and combine template lists the same paths as the rules file;
  `gitleaks` found no leaks in the diff.

### 2026-11-26, setup session `setup-20261126T182957Z`, update to plan version 1.3.0

- The pinned copy was replaced with the tagged version 1.3.0 before the first merge (A12, Update); its first lines
  now say 1.3.0. What changed, from the canonical changelog: new rules-file entries
  (conflicting project instructions with the stricter rule holding meanwhile; hooks and the skip for `.evolve/`-only
  pushes; whether merging to main deploys; whether signed commits are required and the key agents sign with; the
  host's checks listed at step 0; no answer counting until the rules file on main records how); the first batch
  exempt from the release trigger where main deploys, and no other batch before step 9; the bootstrap variant in the
  fix and combine template; checklist strings taken from the rule's own sentence and found inside each prompt; a
  security repro returned only in the finder's result; the rejected-findings sample drawn with a recorded seed; the
  setup agent committing the feedback file, templates and checklist; and wording fixes to the setup lease, the lease's
  default place, the handoff's setup statuses and the reading rule.
- Templates and checklist brought to 1.3.0: labels removed; every checklist row names the prompt or section its
  string must be found in; the severity rubric and the protected list are written out in each prompt that carries
  them; the bootstrap variant is in the lane and combine prompts and in a "Bootstrap" section (this closes strategy
  feedback F18); the two items deferred from the second review are applied (answered entries passed to combine; the
  outside-cause case after a red gate); the batch step states the first-batch rule; the audit template carries the
  new path of a security repro.
- Two facts this session had been given were wrong and are corrected in the rules file, the decision queue and the
  templates. First, main is not unprotected: the organisation's rules let main change only by pull request, require
  the `commit-identity` check and signed commits, and refuse pushes that change workflow files except through a
  bypass that the account agents use happens to hold (new decision D15). Second, a squash merge does not get the
  setup pull request through: the host reports it as blocked, because the required check reads its own commits and
  they are unsigned. D14 and D1 are rewritten to say so.
- The setup lease was taken before the host's checks were listed; version 1.3.0 puts the listing first. The checks
  and rules are now in the rules file, section 0.
- Strategy feedback: the 18 entries fixed upstream moved to the closed list with upstream pull request 5; F4 stays
  open; three new entries, F20 to F22, came from applying version 1.3.0.
- Open choices are now D1 to D15.
- Checked after the edits: every checklist string is found in the section its row names; the protected list in the
  lane and combine prompts lists the same paths as the rules file; the rubric is the same in both audit prompts;
  every tracked file falls in an area or the skip list; `gitleaks` found no leaks in the diff.
- Not done: the template changes of this update have not been reviewed by an independent agent (see the
  current-state block).

### 2026-11-27, setup session `setup-20261126T182957Z`, third review pass and the maintainer's instruction on publishing

- The reviewer's third pass, on the update to version 1.3.0, found the rework sound and raised 6 edits to make before
  publishing and 9 minor ones, plus 2 defects that come from the plan. All 15 are applied. The 2 plan defects are
  strategy feedback F23 and F24.
- Facts checked on the host for this pass: the account agents use holds a bypass on four of the organisation's
  rulesets (workflow paths; deletion and force-push of main, twice; update and deletion of tags) and none on the
  pull-request, identity and signature rules; the identity check fails a pull request of 250 commits or more and
  exempts three bot logins. They are in the rules file, section 0.
- The maintainer's instruction on the second question of decision D14 is recorded there as told to the agent: the
  setup content is to be published as one commit the maintainer signs, on a new branch with a new pull request; the
  first setup pull request (number 115) is then closed and `evolve-setup` deleted. It is recorded, not counted as an
  answer; decision D1 and the first question of D14 stay open.
- Commit ids named in earlier entries of this log (`e3e3b09`, `5a6f13b` and the other ids of that branch) belong to
  the first setup pull request and will not exist on the new branch. `4c3d37f` is a commit of main and stays valid.
  Where earlier entries give the status of setup steps as a link to pull request 115, the current-state block now
  holds the status. Earlier entries are left as written.
- What happens to the setup lease is in the current-state block; the plan has no rule for it (strategy feedback F25).
- Checked after the edits: every checklist string is found in the section its row names; the rubric is the same in
  both audit prompts; the protected list in the lane and combine prompts lists the same paths as the rules file; the
  dependency list and the D7 batch paths in the template match the rules file; every tracked file falls in an area
  or the skip list; `gitleaks` found no leaks; no personal data; no statement that a squash merge would have got the
  first pull request through.
