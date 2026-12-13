#!/usr/bin/env bash
# Walks every URL, writes a summary for the job page and sets the outputs.
set -uo pipefail

urls=()
while IFS= read -r line; do
  line="$(printf '%s' "$line" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
  [ -n "$line" ] && urls+=("$line")
done <<< "$URLS"
if [ "${#urls[@]}" -eq 0 ]; then
  echo "::error::No url given"
  exit 1
fi

phone=()
[ "${PHONE:-false}" = "true" ] && phone=(--phone)

dirs=()
failed=0
for i in "${!urls[@]}"; do
  if [ "${#urls[@]}" -eq 1 ]; then d="$OUT"; else d="$OUT/$((i + 1))"; fi
  dirs+=("$d")
  [ "${#phone[@]}" -gt 0 ] && dirs+=("$d/phone")
  echo "::group::${urls[$i]}"
  debarrier tab-walk "${urls[$i]}" --out "$d" --max "$MAX" --width "$WIDTH" --height "$HEIGHT" ${phone[@]+"${phone[@]}"}
  code=$?
  echo "::endgroup::"
  if [ "$code" -ge 2 ]; then
    echo "::error::debarrier could not walk ${urls[$i]}"
    failed=1
  fi
done

node "$ACTION_PATH/action/summary.mjs" "${dirs[@]}" >> "$GITHUB_STEP_SUMMARY"
node "$ACTION_PATH/action/summary.mjs" --counts "${dirs[@]}" >> "$GITHUB_OUTPUT"
exit $failed
