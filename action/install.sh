#!/usr/bin/env bash
# Installs debarrier for the action and puts its command on PATH.
set -euo pipefail

dir="$RUNNER_TEMP/debarrier"
if [ "$VERSION" = "source" ]; then
  # The code of the action itself, built here. Used by this repository's own tests.
  (cd "$ACTION_PATH" && npm ci --no-audit --no-fund && npm run build)
  mkdir -p "$dir/bin"
  printf '#!/usr/bin/env bash\nexec node "%s/dist/cli/index.js" "$@"\n' "$ACTION_PATH" > "$dir/bin/debarrier"
  chmod +x "$dir/bin/debarrier"
  playwright="$ACTION_PATH/node_modules/.bin/playwright"
else
  if [ -z "$VERSION" ]; then
    VERSION=$(node -p "require('$ACTION_PATH/package.json').version")
  fi
  npm install --prefix "$dir" --no-audit --no-fund --no-save "debarrier@$VERSION"
  mkdir -p "$dir/bin"
  ln -sf "$dir/node_modules/.bin/debarrier" "$dir/bin/debarrier"
  playwright="$dir/node_modules/.bin/playwright"
fi

"$playwright" install --with-deps chromium
echo "$dir/bin" >> "$GITHUB_PATH"
