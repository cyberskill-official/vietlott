# E2E Test Suite Ready: Vietlott Fortune Roadmap Upgrade

## Test Runner
- **Command**: `npx playwright test e2e/roadmap_features.spec.ts`
- **Single Tier 1 Run**: `npx playwright test e2e/roadmap_features.spec.ts -g "TC-F"`
- **Single Tier 2 Run**: `npx playwright test e2e/roadmap_features.spec.ts -g "BC-F"`
- **Single Tier 3 Run**: `npx playwright test e2e/roadmap_features.spec.ts -g "TC-P"`
- **Single Tier 4 Run**: `npx playwright test e2e/roadmap_features.spec.ts -g "SC-0"`
- **Lint & Typecheck**: `npx biome check e2e/roadmap_features.spec.ts && npx tsc --noEmit -p .`
- **Expected Outcome**: All 178 test definitions (356 runs across phone & desktop) pass with exit code 0 when all Implementation Track milestones (M1, M2, M3, and Final Milestone) are completed.

## Coverage Summary
| Tier | Count (Specs) | Runs (Phone + Desktop) | Description |
|---|---:|---:|---|
| **Tier 1: Feature Coverage** | 75 | 150 | 5 isolated happy-path tests per feature for F1 through F15 |
| **Tier 2: Boundary & Corner Cases** | 75 | 150 | 5 edge-case, limit, and invalid input tests per feature for F1 through F15 |
| **Tier 3: Cross-Feature Interactions** | 17 | 34 | Pairwise combinatorial interactions across all roadmap features |
| **Tier 4: Real-World Scenarios** | 5 | 10 | End-to-end multi-step flows simulating real-world user workflows |
| **Foundation / Baseline** | 6 | 12 | PWA manifest, offline service worker, accessibility baseline |
| **Total** | **178** | **356** | **Comprehensive 4-Tier Opaque-Box Test Suite** |

## Feature Checklist
| # | Feature Key | Feature Name | Tier 1 | Tier 2 | Tier 3 | Tier 4 | Target Milestone |
|---|---|---|:---:|:---:|:---:|:---:|:---:|
| 1 | **F1** | Bottom Sheet UI (`TicketSheet`, `OcrCrop`, `Login`) | 5 | 5 | ✓ | ✓ | M1 |
| 2 | **F2** | iOS Auto-Zoom Prevention & Numeric `inputMode` | 5 | 5 | ✓ | ✓ | M1 |
| 3 | **F3** | One-Touch Clipboard Paste (`navigator.clipboard`) | 5 | 5 | ✓ | ✓ | M1 |
| 4 | **F4** | NumberGrid Selected Balls Header & Fill Missing | 5 | 5 | ✓ | ✓ | M1 |
| 5 | **F5** | Bottom Nav Badges & Re-Tap Scroll with Haptics | 5 | 5 | ✓ | ✓ | M1 |
| 6 | **F6** | Swipe Day Transition on Hôm Nay (Gesture Nav) | 5 | 5 | ✓ | ✓ | M1 |
| 7 | **F7** | Web Share Target Direct Save (`/share-target`) | 5 | 5 | ✓ | ✓ | M2 |
| 8 | **F8** | Quick Check Direct Save (`/ket-qua`) | 5 | 5 | ✓ | ✓ | M2 |
| 9 | **F9** | Private Family Tag Chips in `TicketSheet` | 5 | 5 | ✓ | ✓ | M2 |
| 10 | **F10** | Sổ Vé Instant Search Filter (Number, Draw, Tags) | 5 | 5 | ✓ | ✓ | M2 |
| 11 | **F11** | Pinned Unclaimed Winning Tickets Cluster | 5 | 5 | ✓ | ✓ | M2 |
| 12 | **F12** | Sổ Vé Offline Cache (50 Tickets + 60-day expiry) | 5 | 5 | ✓ | ✓ | M3 |
| 13 | **F13** | Outbox Auto-Sync Queue (`vf_outbox_queue_v1`) | 5 | 5 | ✓ | ✓ | M3 |
| 14 | **F14** | Live Camera Guide with Rectangular Viewfinder | 5 | 5 | ✓ | ✓ | M3 |
| 15 | **F15** | PWA Installation & Web Push Notification Card | 5 | 5 | ✓ | ✓ | M3 |

## Gate Certification Status
- **Static Analysis (Biome)**: 0 errors, 0 warnings (verified by Reviewers R3-1, R3-2, Auditor R3-1).
- **TypeScript Integrity**: 0 errors in `e2e/` (verified across all gate agents).
- **Integrity Forensics**: 🟢 **CLEAN** (Certified by Forensic Integrity Auditor `auditor_e2e_r3_1`).
  - Zero boolean tautologies (`|| true` = 0, `expect(true).toBe(true)` = 0).
  - Zero hollow facades (`body.toBeVisible()` = 0).
  - Zero conditional skips (`if (count > 0)` = 0).
  - Zero error suppressions (`test.skip` = 0).
  - Authentic contract assertions for planned features (e.g. `vf_outbox_queue_v1`, `dialog.modal.live-camera-guide`).
- **Defect Remediation**: All 6 Round 2 defects verified 100% resolved by 2 Reviewers, 2 Challengers, and 1 Auditor.
- **Implementation Note**: `app/page.tsx:539-555` lacks date boundary clamping when swiping past Yesterday / Tomorrow. This application-level defect has been documented for remediation by `worker_m1` during Implementation Track execution.
