#!/usr/bin/env bash
bunx playwright test e2e/access.spec.ts -g "when access has ended" --project=desktop --repeat-each=120 --retries=0; code=$?
for f in $(ls -d test-results/*/error-context.md 2>/dev/null | head -3); do echo "=====SAW $f"; sed -n '/Page snapshot/,$p' "$f" | head -150; done
exit $code
