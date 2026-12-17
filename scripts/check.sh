#!/usr/bin/env bash
# Run this project's test suite from any working directory.
# Exit status is non-zero when a test fails, so callers can chain on success.
set -euo pipefail
cd "$(dirname "$0")/.."
exec npm test
