#!/bin/sh

set -e

COVERAGE_THRESHOLD=70
WEB_DIR=web

# Run a command quietly, show output only on failure
run_check() {
    title=$1
    shift
    echo ">> $title..."
    if ! output=$("$@" 2>&1); then
        echo "❌ ERROR: $title failed"
        echo "----------------------------------------"
        echo "$output"
        echo "----------------------------------------"
        exit 1
    fi
}

# ---------- Backend (Go) ----------
run_check "Security audit" govulncheck ./...
run_check "Dependency check" go mod verify

echo ">> Running go fmt..."
FMT_OUT=$(gofmt -l cmd internal)
if [ -n "$FMT_OUT" ]; then
    echo "❌ ERROR: Code not formatted. Run 'go fmt ./...'"
    echo "Files needing format: $FMT_OUT"
    exit 1
fi

run_check "Linter" golangci-lint run
run_check "Tests with race detection" go test -race -coverprofile=coverage.out ./...

coverage=$(go tool cover -func=coverage.out | awk '/^total:/ {print $3 + 0}')
rm coverage.out
if [ "$(awk -v cov="$coverage" -v thr="$COVERAGE_THRESHOLD" 'BEGIN {print (cov < thr)}')" -eq 1 ]; then
    echo "⚠️ Warning: Coverage is ${coverage}% (minimum: ${COVERAGE_THRESHOLD}%)"
else
    echo "✅ Coverage is ${coverage}%"
fi

run_check "Go build" go build -o /dev/null ./...

# ---------- Frontend (SvelteKit) ----------
run_check "Frontend dependencies" npm --prefix "$WEB_DIR" ci
run_check "Frontend security audit" npm --prefix "$WEB_DIR" audit --omit=dev --audit-level=high
run_check "Svelte type check" npm --prefix "$WEB_DIR" run check
run_check "Frontend lint" npm --prefix "$WEB_DIR" run lint
run_check "Frontend build" npm --prefix "$WEB_DIR" run build
