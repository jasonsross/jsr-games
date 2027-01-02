#!/bin/bash
# Runs parts of a Blender kit script side by side, at most one per processor.
#
#   art/blender/bake.sh coast/build_park_kit.py houses "gates outer_wall" furniture
#
# Each argument after the script is one Blender, given those function names. Set ZB2_PYTHON if Blender isn't in `python3`.
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/$1"; shift
logs="$here/../_bakes"; mkdir -p "$logs"
i=0; pids=()
for group in "$@"; do
  i=$((i + 1))
  ( "${ZB2_PYTHON:-python3}" "$script" $group > "$logs/$(basename "$script" .py)$i.log" 2>&1; code=$?
    grep -hE "triangles,|Error|, line [0-9]+, in " "$logs/$(basename "$script" .py)$i.log" | tail -14; exit $code ) &
  pids+=($!)
  (( i % $(nproc) == 0 )) && wait "${pids[@]}"
done
bad=0; for p in "${pids[@]}"; do wait "$p" || bad=1; done; exit $bad
