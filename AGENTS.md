# Agent & Contributor Guidelines

This repository uses a unified static analysis and formatting toolchain:
- **Biome** for TypeScript, JavaScript, and JSON formatting and linting.
- **Ruff** for Python code analysis and formatting in `crawler/`.
- **Husky & lint-staged** for fast local pre-commit verification.

## Local Commands

### Linting
```bash
npm run lint         # Runs both TypeScript and Python linters
npm run lint:ts      # Runs Biome linter on app, lib, scripts, and e2e
npm run lint:py      # Runs Ruff linter on crawler/
```

### Formatting
```bash
npm run format       # Formats both TypeScript and Python files
npm run format:ts    # Formats TypeScript/JavaScript/JSON files with Biome
npm run format:py    # Formats Python files with Ruff
```

### Full Checks
```bash
npm run check        # Runs Biome check and Ruff check
npm run check:ts     # Runs Biome check (linter + formatter)
npm run check:py     # Runs Ruff check
```

## Pre-Commit Hooks
Git pre-commit hooks are managed by Husky and `lint-staged`.
On `git commit`:
- Staged TypeScript/JavaScript/JSON files are validated by `biome check`. Commits containing unformatted code or syntax errors are blocked.
- Staged Python files in `crawler/` are checked by `ruff check`.

Hook execution completes in milliseconds.

## CI Workflow & Local `nektos/act`
Fast-gate validation and full E2E checks are configured in `.github/workflows/checks.yml`, `.actrc`, `scripts/ci-act.sh`, and `.husky/pre-push`:
- **Push to `main` (GitHub Actions)**: runs only the Fast Gate (~40–60s: `npm run check:ts`, `npm test`, `npx tsc --noEmit -p .`, cached `npm run build`, `npm run lint:py`, and Python `--selftest` scripts). Documentation-only changes (`**.md`, `design/**`, `LICENSE*`) are ignored via `paths-ignore`.
- **Pull Requests, Manual Dispatch & Local `act`**: additionally install Chromium (cached) and run `npm run e2e` with `PLAYWRIGHT_SKIP_BUILD=1` across parallel workers (`playwright.config.ts`).
- **Local `act` commands**:
  - `npm run ci:act` — runs full `.github/workflows/checks.yml` locally in Linux container (including Playwright E2E) and records `.agents/act-last-passed-sha` for clean commits.
  - `npm run ci:act:fast` — runs local container Fast Gate (`ACT_SKIP_E2E=1`).
- **Git `pre-push` hook (`.husky/pre-push`)**: automatically runs `npm run ci:act` before pushing (skips duplicate run if clean `HEAD` matches `.agents/act-last-passed-sha`). Override flags: `SKIP_ACT=1` (skip), `ACT_FAST=1` (fast gate only), `FORCE_ACT=1` (force re-run).

## Post-Task Git Workflow
Whenever an implementation or bug-fix task is completed and all applicable checks and tests pass (`npm run check`, `npx tsc --noEmit -p .`, `npm test`, Python `--selftest` scripts, and Playwright E2E tests or `npm run ci:act`):
- Automatically stage the task's changes on a feature/chore branch, create a signed Conventional Commit (`feat:`, `fix:`, `chore:`, etc.), push the branch, open a PR against `main`, and merge using merge commits only (`--merge`, never `--squash` or `--rebase`) after all required CI checks pass — unless the user explicitly asks not to commit or push.
- Never push directly to `main` (blocked by CyberSkill `org-require-signed-commits` and `org-commit-identity` rulesets).
- Exception: an agent working for the auto-evolve loop (`.evolve/`) creates commits on its isolated loop branch/worktree and follows the prompt the loop gives it.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
