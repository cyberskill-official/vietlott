# Handoff

## Current state

- owner: none | heartbeat: none | expires: none | integration: audit-loop
  (a copy for readers; until the rules file is on main the lease is the branch `evolve-setup`, A7.4)
- state: running
- running: setup. The setup pull request, https://github.com/cyberskill-official/vietlott/pull/115, waits for the maintainer.
- next: after the setup pull request merges, the session that next takes the lease creates `audit-loop` from main,
  deletes `evolve-setup`, and runs the one-off triage of open bug issues (0 open at setup). Then step 5.
- scheduled jobs (no scheduler; last run of each): none exist yet.
- setup steps (A10):
  - 0 Tooling and gate: PR https://github.com/cyberskill-official/vietlott/pull/115
  - 1 Rules file and identity: PR https://github.com/cyberskill-official/vietlott/pull/115
  - 2 State files: PR https://github.com/cyberskill-official/vietlott/pull/115
  - 3 Templates: PR https://github.com/cyberskill-official/vietlott/pull/115
  - 4 Audit areas: PR https://github.com/cyberskill-official/vietlott/pull/115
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
