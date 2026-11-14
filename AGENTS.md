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

## CI Workflow
Pull request validation runs in `.github/workflows/checks.yml`:
1. `npm ci`
2. `npm run lint:ts` (Biome verification)
3. `npm test` (Unit tests)
4. `npx tsc --noEmit -p .` (TypeScript compiler checks)
5. `pip install -r crawler/requirements.txt -r crawler/requirements-dev.txt`
6. `npm run lint:py` (Ruff verification)
7. Python selftests: crawler, remind, maintain
8. Playwright browser E2E tests

## Post-Task Git Workflow
Whenever an implementation or bug-fix task is completed and all applicable checks and tests pass (`npm run check`, `npx tsc --noEmit -p .`, `npm test`, Python `--selftest` scripts, and Playwright E2E tests):
- Automatically stage the task's changes, create a concise Conventional Commit (`feat:`, `fix:`, `chore:`, etc.), and push to `origin main` (`git push origin main`) without waiting for a separate prompt, unless the user explicitly asks not to commit or push.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
