# Handoff

## Current state

- owner: none | heartbeat: none | expires: none | integration: audit-loop
  (a copy for readers; no session has taken the lease yet, and no lease file exists)
- state: running
- plan: `.evolve/STRATEGY.md`, version 1.3.0 (the first lines of the pinned copy name the version).
- running: setup. The setup pull request (number 117, one commit signed by the maintainer) merged on 2026-11-27, so
  the rules file is in force. The maintainer answered decisions D1 to D17 on 2026-11-27; the pull request that
  carries this entry records them in the rules file, and each counts once the maintainer has merged it. No decision
  is open.
- waiting on the maintainer: the merge of that pull request. Signing is set up in this clone, the approver account
  and the private repository for security findings are named in the rules file (all on 2026-11-27).
- next: the session that next takes the lease does these first (A10 step 2): creates `audit-loop` from main; deletes
  the setup pull request's branch `evolve-setup-signed`, which still exists on the host (the first setup branch,
  `evolve-setup`, is already deleted); and runs the one-off triage of open bug issues (0 open on 2026-11-27). Then
  step 5, which an agent may now draft and push on a branch for a pull request the maintainer merges (D15). Before
  bootstrap (step 6) can push a lane: a pull request, merged by the maintainer, that makes `scripts/ci-act.sh` and
  its test work from a git worktree (D17).
- kill switch: a file `STOP` beside the lease, or `.evolve/STOP` on main (rules file, section 2). Neither exists.
- scheduled jobs (no scheduler; last run of each): none exist yet.
- review: an independent agent reviewed the templates, the checklist and the rules file in three passes before the
  setup pull request merged, and reviewed the changes that record the maintainer's answers before their pull request
  was opened (see the last log entry).
- left for the maintainer to say, none of them blocking: whether a patch-level batch that changes only
  `supabase/policy_test.sql` may merge without them (today it may, by D7); who applies a new migration file after
  its batch merges (no workflow does); and the two values still marked DRAFT in the rules file (the `SKIP_ACT=1`
  skip for pushes that change only `.evolve/` files, and reviewers on `opus`).
- setup steps (A10):
  - 0 Tooling and gate: done 2026-11-27
  - 1 Rules file and identity: done 2026-11-27
  - 2 State files: PR https://github.com/cyberskill-official/vietlott/pull/117 (merged; done once the three actions
    under "next" are)
  - 3 Templates: done 2026-11-27
  - 4 Audit areas: done 2026-11-27
  - 5 CI as the full gate: not started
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

### 2026-11-27, after the setup pull request merged: the maintainer's answers to D1 to D17

- The maintainer published the setup content as one commit they signed. Its pull request (number 117) merged on
  2026-11-27 and put the rules file in force; the first setup pull request (number 115) was closed and its branch
  `evolve-setup` deleted. The setup lease was that branch, so it ended with it. The warning in the earlier
  current-state block about a session started between the deletion and the merge no longer applies (strategy
  feedback F25 stays open for the plan).
- The maintainer then answered all fifteen decisions, directly in a session, choosing among written options that
  stated each trade-off. They are recorded in the decision queue as recorded by agent (A8.3) and written into the
  rules file, the templates and the checklist. They count from the merge of the pull request that carries them.
- Where an answer loosens what the merged setup had, by the maintainer's explicit instruction: agents sign with the
  maintainer's key and keep the maintainer's account (D14), with answers counting only from a second account (D1);
  agents may push workflow changes on branches for pull requests the maintainer merges (D15), and combine may push
  a merge of main that carries workflow changes the maintainer already merged (D16, asked while recording D15 and
  answered the same day); lanes may change `supabase/**` (D7); a batch touching code that runs with the project's
  secrets merges like any other (D7); the design files stay open to this loop while the `.dsaf/` loop exists (D11).
  What still makes a database change wait is in the rules file, section 1, "The database files".
- Other changes: the kill switch is a local `STOP` file beside the lease (D3); finders run on the stronger models,
  always the one the verifiers are not using (D4); no release is cut before the public-surface script exists (D12);
  `AGENTS.md` has one new sentence (D2), the only change outside `.evolve/`; the checklist rows that show the
  protected list reached a prompt now look for `.dsaf/**`, and a new row covers the stored-data rule of the batch
  step.
- The maintainer set up signing in this clone, named the approver account and created the private repository for
  security findings, all on 2026-11-27. Checked on the host that day: the approver account is a member of the
  organisation with access to this repository, and the repository for security findings exists and is private.
- An independent agent reviewed these changes at their first local commit, before anything was pushed. It raised 4
  items to fix before pushing and 17 minor ones; all are applied. The four: the commit was unsigned and the signing
  statements were out of date; the D15 exception named action and CODEOWNERS paths the maintainer was not asked
  about (now workflow files only); the stricter draft of D16 was not in the template (the maintainer has since
  answered D16, and the template stops before a merge of main that carries an action or CODEOWNERS change); and the
  rule about unsigned commits did not reach the lane and combine prompts. What it left for the maintainer is in the
  current-state block.
- The push of these changes was refused twice by the pre-push hook, for reasons outside the change: from the
  worktree one unit test could not find the repository inside the hook's container, and from a separate full clone
  the browser tests failed for want of live data (no `.env*` file was read or copied). Decision D17 records the
  problem and the maintainer's answer: fix the hook and its test. On the maintainer's instruction this one push,
  Markdown only, used `SKIP_ACT=1`.
- The maintainer also told the session to merge this pull request itself ("you merge"). An agent therefore merged
  it, once, on that instruction; the rule that agents never merge a pull request that changes the rules file stands.
- New strategy feedback: F26 to F29.
- Checked after the edits: every checklist string is found in the section its row names; the rubric is the same in
  both audit prompts; the protected list in the lane and combine prompts lists the same paths as the rules file; the
  dependency list and the stored-data paths in the template match the rules file; every tracked file falls in an
  area or the skip list; `gitleaks` found no leaks in the diff.
- Cost: the edits were made by the supervising session after the setup agent's run was cut short; one more agent
  run for the review.
