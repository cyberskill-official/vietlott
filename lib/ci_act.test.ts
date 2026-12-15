import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(import.meta.dirname, '..');

test('.actrc and scripts/ci-act.sh configure Ubuntu 24.04 image mapping, host-detected arch, and .agents cache paths', () => {
  const actrc = fs.readFileSync(path.join(root, '.actrc'), 'utf8');
  assert.match(actrc, /-P ubuntu-24\.04=catthehacker\/ubuntu:act-24\.04/);
  assert.match(actrc, /-P ubuntu-latest=catthehacker\/ubuntu:act-24\.04/);
  assert.doesNotMatch(
    actrc,
    /--container-architecture|--pull=false|--cache-server-path|--artifact-server-path/,
  );

  const script = fs.readFileSync(path.join(root, 'scripts/ci-act.sh'), 'utf8');
  assert.match(script, /CONTAINER_ARCH=/);
  assert.match(script, /ACT_USE_ENV_LOCAL/);
  assert.match(script, /--cache-server-path \.agents\/act-cache/);
  assert.match(script, /--artifact-server-path \.agents\/act-artifacts/);
});

test('package.json defines ci:act and ci:act:fast scripts', () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
  ) as { scripts?: Record<string, string> };
  assert.equal(pkg.scripts?.['ci:act'], 'bash scripts/ci-act.sh');
  assert.equal(pkg.scripts?.['ci:act:fast'], 'bash scripts/ci-act.sh --fast');
});

test('scripts/ci-act.sh is executable, respects SKIP_ACT=1, and translates --fast and --dry-run flags', () => {
  const scriptPath = path.join(root, 'scripts/ci-act.sh');
  const st = fs.statSync(scriptPath);
  assert.ok((st.mode & 0o111) !== 0, 'scripts/ci-act.sh must be executable');

  const skipOut = execFileSync('bash', [scriptPath], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, SKIP_ACT: '1' },
  });
  assert.match(skipOut, /SKIP_ACT=1/);

  // Test --fast and --dry-run argument translation using a temporary mock bin directory
  const tmpBin = fs.mkdtempSync(path.join(os.tmpdir(), 'vf-act-test-'));
  try {
    const argsLog = path.join(tmpBin, 'act-args.log');
    fs.writeFileSync(
      path.join(tmpBin, 'docker'),
      '#!/usr/bin/env sh\nif [ "$1" = "context" ]; then echo "unix:///tmp/mock.sock"; fi\nexit 0\n',
      { mode: 0o755 },
    );
    fs.writeFileSync(
      path.join(tmpBin, 'act'),
      `#!/usr/bin/env sh\nprintf '%s\n' "$@" > "${argsLog}"\nexit 0\n`,
      { mode: 0o755 },
    );

    const mockEnv = {
      ...process.env,
      SKIP_ACT: '',
      DOCKER_HOST: 'unix:///tmp/mock.sock',
      PATH: `${tmpBin}:${process.env.PATH ?? ''}`,
    };

    execFileSync('bash', [scriptPath, '--fast', '--dry-run'], {
      cwd: root,
      encoding: 'utf8',
      env: mockEnv,
    });
    const fastDryArgs = fs.readFileSync(argsLog, 'utf8').split('\n');
    assert.ok(fastDryArgs.includes('workflow_dispatch'));
    assert.ok(fastDryArgs.includes('.github/workflows/checks.yml'));
    assert.ok(fastDryArgs.includes('ACT_SKIP_E2E=1'));
    assert.ok(fastDryArgs.includes('-n'));
  } finally {
    fs.rmSync(tmpBin, { recursive: true, force: true });
  }
});

test('.husky/pre-push is executable and exits 0 on SKIP_ACT=1, CI=true, or delete-only pushes', () => {
  const hookPath = path.join(root, '.husky/pre-push');
  const st = fs.statSync(hookPath);
  assert.ok((st.mode & 0o111) !== 0, '.husky/pre-push must be executable');

  const skipOut = execFileSync('sh', [hookPath], {
    cwd: root,
    encoding: 'utf8',
    input: '',
    env: { ...process.env, SKIP_ACT: '1' },
  });
  assert.match(skipOut, /SKIP_ACT=1/);

  const ciOut = execFileSync('sh', [hookPath], {
    cwd: root,
    encoding: 'utf8',
    input: '',
    env: { ...process.env, SKIP_ACT: '', CI: 'true' },
  });
  assert.equal(ciOut, '');

  const delOut = execFileSync('sh', [hookPath], {
    cwd: root,
    encoding: 'utf8',
    input:
      'refs/heads/tmp-cleanup 0000000000000000000000000000000000000000 refs/heads/tmp-cleanup 1111111111111111111111111111111111111111\n',
    env: { ...process.env, SKIP_ACT: '', CI: '', GITHUB_ACTIONS: '' },
  });
  assert.equal(delOut, '');

  const hookSrc = fs.readFileSync(hookPath, 'utf8');
  assert.match(hookSrc, /ACT_FAST/);
  assert.match(hookSrc, /FORCE_ACT/);
  assert.match(hookSrc, /\.agents\/act-last-passed-sha/);
});

test('playwright.config.ts enables parallel workers and PLAYWRIGHT_SKIP_BUILD reuse', () => {
  const pwCfg = fs.readFileSync(
    path.join(root, 'playwright.config.ts'),
    'utf8',
  );
  assert.match(pwCfg, /fullyParallel:\s*true/);
  assert.match(pwCfg, /availableParallelism/);
  assert.match(pwCfg, /PLAYWRIGHT_WORKERS/);
  assert.match(pwCfg, /PLAYWRIGHT_SKIP_BUILD === '1'/);
  assert.match(pwCfg, /existsSync\('\.next\/BUILD_ID'\)/);
});

test('.github/workflows/checks.yml uses fast main gate, paths-ignore, cancel-in-progress, and Decide E2E mode', () => {
  const wf = fs.readFileSync(
    path.join(root, '.github/workflows/checks.yml'),
    'utf8',
  );
  assert.match(wf, /paths-ignore:/);
  assert.match(wf, /cancel-in-progress:\s*true/);
  assert.match(wf, /id:\s*mode/);
  assert.match(wf, /Decide E2E mode/);
  assert.match(wf, /npm run check:ts/);
  assert.match(wf, /venv-3\.12/);
  assert.match(wf, /PLAYWRIGHT_SKIP_BUILD:\s*'1'/);
  assert.match(wf, /if:\s*\$\{\{\s*!env\.ACT\s*\}\}/);
});
