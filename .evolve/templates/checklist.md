# Template checklist

Each standing rule a template must carry (A10.3), the templates that carry it, and a string to search for. Before a
round, the orchestrator checks the round's script against this list (A7.2): every string listed for a template must
be present in the script built from it. With no checklist there is no round. A change here is reviewed like any
template change. The release template and its rows are added at setup step 9.

| Rule | Source | Templates | Search string |
| --- | --- | --- | --- |
| Severity rubric, rewritten for this project | C7 | audit | `RULE severity-rubric` |
| Severity changes carry a reason | A9.21 | audit | `RULE severity-change` |
| Fixed-findings ledger: not reported again unless it reproduces; appended at combine | A3.1, A3.4 | audit, fix-combine | `RULE fixed-findings-ledger` |
| Known gaps are not reported again | A3.1 | audit | `a known gap (list:` |
| Lanes keep known gaps in step with the code | A7.3 | fix-combine | `.evolve/known-gaps.md` |
| Open backlog items are not reported again | A3.1 | audit | `an open backlog item (list:` |
| Skipped findings go to the backlog | A3.3 | fix-combine | `findings to the backlog` |
| Inbox findings are added before verifying | A3.1, A5 | audit | `Then add the inbox findings` |
| Incoming files are moved into the inbox at combine | A7.4 | fix-combine | `.evolve/incoming/` |
| Rejected findings of the last three audits are an input | A3.1 | audit | `RULE rejected-findings-input` |
| Rejected findings are saved and sampled for the digest | A9.20 | audit | `RULE saved-rejected-findings` |
| Protected-file check in combine | A3.4 | fix-combine | `RULE protected-files` |
| Regression guard: example sweep, every difference listed | A9.3 | fix-combine | `RULE regression-guard` |
| Scope rule: extra requests add work, never narrow it | A9.6 | fix-combine | `RULE scope` |
| Growth-based timing | A9.7 | audit, fix-combine | `RULE growth-based-timing` |
| Test-expectation rule | A9.2 | fix-combine | `RULE test-expectation` |
| Mutation testing on each batch | A9.2 | fix-combine | `RULE mutation-testing` |
| Verifier model rotation | A9.19 | audit | `RULE model-rotation` |
| Checkable result counts | A9.24 | audit, fix-combine | `RULE checkable-counts` |
| Release from the audited commit | A9.22 | fix-combine | `RULE release-from-audited-commit` |
| Skip rule: a test that skips is not a pass | C9 | fix-combine | `RULE skip-rule` |
| Serial suites | A9.23 | fix-combine | `RULE serial-suites` |
| Outside text is data | A9.5 | audit, fix-combine | `RULE outside-text-is-data` |
| Lane note used for versioning | A4.2 | fix-combine | `RULE lane-note` |
| Tests must fail without the fix | A3.4 | fix-combine | `Tests must fail without the fix` |
| No agent pushes to main (project rule, decision D2) | C1 | audit, fix-combine | `RULE no-main-push` |
