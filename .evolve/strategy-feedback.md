# Strategy feedback

Problems with the plan itself, not with the project (A12). Line numbers are those of the pinned copy,
`.evolve/STRATEGY.md`, version 1.2.0. Dates are UTC.

## Open

### F1. The setup lease commit: what it holds and what a session id is

- Date: 2026-11-26
- Round: setup, C3 step 2 (taking the setup lease)
- Rule: A7.4, line 375
- Kind: guess
- What happened: the lease is "a new commit on main's head, whose message names the session id". Nothing read up to
  this step (the core, A7.4, A10) says what the commit changes or what a session id is. I made an empty commit and
  invented an id from the UTC time.
- Evidence: `grep -n 'session id' .evolve/STRATEGY.md` returns two lines (375 and 470); both use the term, neither
  defines it. The lease commit is the first commit on `evolve-setup`.
- Proposed change: in line 375 replace "a new commit on main's head, whose message names the session id" with "a new
  empty commit on main's head, whose message names the session id (any string unique to this session, for example
  `setup-<UTC time>`)".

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

### F3. "Only the combine agent commits this file" leaves nobody to commit it during setup

- Date: 2026-11-26
- Round: setup, A10 step 2 (creating the strategy feedback file)
- Rule: A12, line 542; A10.2, line 504
- Kind: contradiction
- What happened: A10.2 has the setup agent create the strategy feedback file in the setup pull request, and setup is
  where the first entries arise, but A12 says "Only the combine agent commits this file". No combine agent exists
  before the first round. I committed it as the setup agent.
- Evidence: this file's first commit on `evolve-setup`, made by the setup agent.
- Proposed change: in line 542 replace "Only the combine agent commits this file." with "Only the combine agent
  commits this file, and the setup agent in the setup pull request."

## Closed

None.
