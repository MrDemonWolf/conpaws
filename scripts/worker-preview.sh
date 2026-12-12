#!/usr/bin/env bash
# Source once per CI step. Only the admin test may read the private sign-in log.
start_worker_preview() {
  local port=$1 path=$2
  shift 2
  worker_origin="http://127.0.0.1:$port"
  worker_log=$(mktemp "${RUNNER_TEMP:?}/worker-preview.XXXXXX")

  # Give the launcher and its Wrangler children their own process group.
  set -m
  "$@" --ip 127.0.0.1 --port "$port" >"$worker_log" 2>&1 &
  worker_pid=$!
  set +m
  trap 'kill -- "-$worker_pid" 2>/dev/null || true; rm -f "$worker_log"' EXIT

  local deadline=$((SECONDS + 60)) status=0 http_code
  while (( SECONDS < deadline )); do
    if ! kill -0 "$worker_pid" 2>/dev/null; then
      wait "$worker_pid" || status=$?
      echo "::error::Local Worker on port $port exited before readiness (exit $status)."
      return 1
    fi
    if http_code=$(curl --silent --fail --max-time 5 --output /dev/null --write-out "%{http_code}" "$worker_origin$path"); then
      return 0
    fi
    sleep 1
  done
  echo "::error::Local Worker on port $port did not become ready (last HTTP status ${http_code:-unknown})."
  return 1
}
