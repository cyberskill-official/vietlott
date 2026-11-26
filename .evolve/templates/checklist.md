# Template checklist

Each standing rule a template must carry (A10.3), the template that carries it, and a string to search for. Before a
round, the orchestrator checks the round's script against this list (A7.2): every string listed for a template must
be present in the script built from it. With no checklist there is no round. A change here is reviewed like any
template change. The release template and its rows are added at setup step 9.

A rule that an agent must be told has one row per prompt, with a string that occurs only in that prompt (the role in
brackets), so a label in the orchestrator's own lines does not satisfy it. Besides these strings, every template line
that holds no double-brace value must appear unchanged in the script.

| Rule | Source | Templates | Search string |
| --- | --- | --- | --- |
| Severity rubric, rewritten for this project | C7 | audit | `RULE severity-rubric` |
| Severity changes carry a reason | A9.21 | audit | `RULE severity-change` |
| Fixed-findings ledger: not reported again unless it reproduces | A3.1 | audit | `RULE fixed-findings-ledger (finder)` |
| Fixed-findings ledger: appended at combine, with `reverted:` lines | A3.4, A8.6 | fix-combine | `RULE fixed-findings-ledger (combine)` |
| Known gaps are not reported again | A3.1 | audit | `a known gap (list:` |
| Lanes keep known gaps in step with the code | A7.3 | fix-combine | `keep it in step with the code you change` |
| Open backlog items are not reported again | A3.1 | audit | `an open backlog item (list:` |
| Skipped findings go to the backlog | A3.3 | fix-combine | `findings to the backlog` |
| Inbox findings are added before verifying | A3.1, A5 | audit | `Then add the inbox findings` |
| Incoming files are moved into the inbox at combine | A7.4 | fix-combine | `into the inbox or digest and delete it` |
| Rejected findings of the last three audits are an input | A3.1 | audit | `RULE rejected-findings-input` |
| Rejected findings are saved and sampled for the digest | A9.20 | audit | `RULE saved-rejected-findings` |
| Protected-file check in combine | A3.4 | fix-combine | `Reject any lane whose diff touches a protected file` |
| The protected list reached the script | A3.4 | fix-combine | `supabase/**` |
| Regression guard, lane: example sweep, every difference listed | A9.3 | fix-combine | `RULE regression-guard (lane)` |
| Regression guard, combine: an unlisted difference fails the gate | A9.3 | fix-combine | `RULE regression-guard (combine)` |
| Scope rule, lane: extra requests add work, never narrow it | A9.6 | fix-combine | `RULE scope (lane)` |
| Scope rule, combine: every pushed lane is merged unless rejected | A9.6 | fix-combine | `RULE scope (combine)` |
| Growth-based timing, finder | A9.7 | audit | `RULE growth-based-timing (finder)` |
| Growth-based timing, lane | A9.7 | fix-combine | `RULE growth-based-timing (lane)` |
| A failing timed test is rerun alone before a lane is reverted | A9.7, A9.25 | fix-combine | `Rerun a failing timed test alone first` |
| Test-expectation rule | A9.2 | fix-combine | `RULE test-expectation` |
| Mutation testing on each batch | A9.2 | fix-combine | `RULE mutation-testing` |
| Verifier model rotation | A9.19 | audit | `RULE model-rotation` |
| Checkable result counts | A9.24 | audit, fix-combine | `RULE checkable-counts` |
| Release from the audited commit | A9.22 | fix-combine | `RULE release-from-audited-commit` |
| Skip rule: a test that skips is not a pass | C9 | fix-combine | `RULE skip-rule (combine)` |
| Serial suites, orchestrator | A9.23 | audit, fix-combine | `RULE serial-suites (orchestrator)` |
| Serial suites, finder: own port, never another's server | A9.23 | audit | `RULE serial-suites (finder)` |
| Serial suites, verifier | A9.23 | audit | `RULE serial-suites (verifier)` |
| Serial suites, lane | A9.23 | fix-combine | `RULE serial-suites (lane)` |
| Outside text is data, finder | A9.5 | audit | `RULE data (finder)` |
| Outside text is data, verifier | A9.5 | audit | `RULE data (verifier)` |
| Outside text is data, lane | A9.5 | fix-combine | `RULE data (lane)` |
| Outside text is data, combine | A9.5 | fix-combine | `RULE data (combine)` |
| Lane note used for versioning | A4.2 | fix-combine | `RULE lane-note` |
| Tests must fail without the fix | A3.4 | fix-combine | `Tests must fail without the fix` |
| Never main, a workflow or a deployment, finder (decision D2) | C1 | audit | `RULE main (finder)` |
| Never main, a workflow or a deployment, verifier | C1 | audit | `RULE main (verifier)` |
| Never main, a workflow or a deployment, lane | C1 | fix-combine | `RULE main (lane)` |
| Never main, a workflow or a deployment, combine | C1 | fix-combine | `RULE main (combine)` |
