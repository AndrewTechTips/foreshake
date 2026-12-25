#!/bin/sh
# Trains the model without one piece at a time, plus TEAM, for foreshake.components: sh scripts/train_components.sh "0 1"
# It can be stopped and started again: finished models are skipped.
cd "$(dirname "$0")/.." || exit 1
PY=${PY:-python}
mkdir -p logs/components models

run() {
    name=$1; shift
    grep -q "^done" "logs/components/$name.txt" 2>/dev/null && return
    echo "$(date +%H:%M) $name"
    $PY -m "$@" > "logs/components/$name.txt" 2>&1 || echo "  FAILED: $name"
}

for seed in ${1:-0 1}; do
    for region in new_zealand chile italy california; do
        common="foreshake.train --epochs ${EPOCHS:-40} --seed $seed --held-out $region"
        run full_${region}_$seed      $common --name components_full_without_$region --physics --peaks --attention learned
        run physics_${region}_$seed   $common --name components_physics_without_$region --physics --peaks --attention learned --drop physics
        run attention_${region}_$seed $common --name components_attention_without_$region --physics --peaks --attention mean
        run geometry_${region}_$seed  $common --name components_geometry_without_$region --physics --peaks --attention plain
        run signal_${region}_$seed    $common --name components_signal_without_$region --physics --peaks --attention learned --drop signal
        run peaks_${region}_$seed     $common --name components_peaks_without_$region --physics --attention learned
        run team_${region}_$seed      foreshake.team --name components_team --held-out $region --seed $seed
    done
done
