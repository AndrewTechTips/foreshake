#!/bin/sh
# Download every region in parallel: sh scripts/download_all.sh
# Stop with Ctrl+C and start again whenever; it continues from where it was. Progress goes to logs/<region>.txt
cd "$(dirname "$0")/.." || exit 1
PY=${PY:-python}
mkdir -p logs
pids=""
stop() {
    for p in $pids; do kill $p $(pgrep -P $p) 2>/dev/null; done
    exit 1
}
trap stop INT TERM
for region in new_zealand california italy chile romania alaska; do
    # the second pass only repeats the requests that failed
    (for pass in 1 2; do $PY -u -W ignore -m foreshake.download $region; done > logs/$region.txt 2>&1) &
    pids="$pids $!"
done
wait $pids
tail -q -n 1 logs/*.txt
