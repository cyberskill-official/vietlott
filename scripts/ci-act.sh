#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ "${SKIP_ACT:-}" = "1" ]; then
  echo "[ci:act] SKIP_ACT=1 — bỏ qua chạy act."
  exit 0
fi

FAST_MODE=0
DRY_RUN=0
EXTRA_ARGS=()

for arg in "$@"; do
  case "$arg" in
    --fast)
      FAST_MODE=1
      ;;
    -n|--dryrun|--dry-run)
      DRY_RUN=1
      EXTRA_ARGS+=("-n")
      ;;
    *)
      EXTRA_ARGS+=("$arg")
      ;;
  esac
done

if ! command -v act >/dev/null 2>&1; then
  echo "[ci:act] Lỗi: Không tìm thấy 'act' trong PATH. Cài bằng: brew install act" >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "[ci:act] Lỗi: Không tìm thấy 'docker' trong PATH." >&2
  exit 1
fi

if [ -z "${DOCKER_HOST:-}" ] && [ ! -S /var/run/docker.sock ]; then
  RESOLVED_HOST="$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null || true)"
  if [ -n "$RESOLVED_HOST" ]; then
    export DOCKER_HOST="$RESOLVED_HOST"
  fi
fi

if ! docker info >/dev/null 2>&1; then
  echo "[ci:act] Lỗi: Docker daemon (OrbStack/Docker Desktop) chưa chạy hoặc không kết nối được (DOCKER_HOST=${DOCKER_HOST:-mặc định}). Hãy khởi động OrbStack/Docker trước hoặc bỏ qua tạm bằng SKIP_ACT=1." >&2
  exit 1
fi

ARCH="$(uname -m)"
if [ "$ARCH" = "arm64" ] || [ "$ARCH" = "aarch64" ]; then
  CONTAINER_ARCH="linux/arm64"
else
  CONTAINER_ARCH="linux/amd64"
fi

mkdir -p .agents/act-cache .agents/act-artifacts

HEAD_SHA="$(git rev-parse HEAD)"
HEAD_REF="$(git symbolic-ref -q HEAD || echo refs/heads/main)"

ACT_ARGS=(
  workflow_dispatch
  -W .github/workflows/checks.yml
  -j checks
  --container-architecture "$CONTAINER_ARCH"
  --cache-server-path .agents/act-cache
  --artifact-server-path .agents/act-artifacts
  --container-options "-v vietlott-act-npm:/root/.npm -v vietlott-act-pip:/root/.cache/pip -v vietlott-act-playwright:/root/.cache/ms-playwright --shm-size=1g"
  --env "GITHUB_SHA=$HEAD_SHA"
  --env "GITHUB_REF=$HEAD_REF"
)

if [ "$FAST_MODE" = "1" ] || [ "${ACT_SKIP_E2E:-0}" = "1" ]; then
  ACT_ARGS+=(--env "ACT_SKIP_E2E=1")
else
  ACT_ARGS+=(--env "ACT_SKIP_E2E=0")
fi

if [ "${ACT_USE_ENV_LOCAL:-0}" = "1" ] && [ -f .env.local ]; then
  ACT_ARGS+=(--secret-file .env.local)
fi

act "${ACT_ARGS[@]}" ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}

if [ "$FAST_MODE" = "0" ] && [ "${ACT_SKIP_E2E:-0}" != "1" ] && [ "$DRY_RUN" = "0" ] && [ "${#EXTRA_ARGS[@]}" -eq 0 ] && git diff --quiet && git diff --cached --quiet; then
  printf '%s\n' "$HEAD_SHA" > .agents/act-last-passed-sha
fi
