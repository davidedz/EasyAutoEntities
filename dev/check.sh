#!/bin/sh
# Types, tests and build side by side:  docker exec eec-node sh dev/check.sh
npx tsc --noEmit > /tmp/t 2>&1 & T=$!
npx vitest run --reporter=dot > /tmp/v 2>&1 & V=$!
npx vite build --emptyOutDir=false > /tmp/b 2>&1 & B=$!
fail=0
wait $T || fail=1; wait $V || fail=1; wait $B || fail=1
echo "== types"; cat /tmp/t; echo "== tests"; grep -E "Tests|FAIL|Error" /tmp/v; echo "== build"; grep -E "error|kB" /tmp/b
exit $fail
