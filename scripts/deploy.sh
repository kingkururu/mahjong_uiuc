#!/usr/bin/env bash
# Publishes the app to GitHub Pages: builds it, adds the club data files and the bundled importer, then
# commits the built files to a separate public repository (this source repository stays private).
# Run `npm run import-club` first to include the newest club games; after that, the daily job in the
# site repository keeps the current semester's data fresh.
set -euo pipefail

SITE_REPO="${SITE_REPO:-kingkururu/uiuc-riichi-companion}"
OUT_DIR="dist-pages"

if ! ls club-data/*.json >/dev/null 2>&1; then
  echo "No club data found. Run: npm run import-club -- fa26 su26 sp26 fa25" >&2
  exit 1
fi

npx tsc
npx vite build --mode pages --outDir "$OUT_DIR"
# The site fetches the club data as separate files, so the daily job can replace them.
mkdir -p "$OUT_DIR/club-data"
cp club-data/*.json "$OUT_DIR/club-data/"
# The importer as one self-contained file, for the daily refresh job (it has no source code to build).
npx esbuild scripts/importClub.ts --bundle --platform=node --format=esm --target=node20 --log-level=warning \
  --outfile="$OUT_DIR/tools/import-club.mjs"
# GitHub Pages shouldn't run the files through Jekyll.
touch "$OUT_DIR/.nojekyll"

if ! gh repo view "$SITE_REPO" >/dev/null 2>&1; then
  echo "Creating the public site repository $SITE_REPO..."
  gh repo create "$SITE_REPO" --public --description "UIUC Riichi Companion (built site)"
fi

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT
if git clone --quiet --depth 1 "https://github.com/$SITE_REPO.git" "$WORK_DIR" 2>/dev/null && git -C "$WORK_DIR" rev-parse HEAD >/dev/null 2>&1; then
  # The daily job may have published newer club data than this laptop has. Keep the newer copy of
  # each semester (and bring it into club-data/ here), so publishing never rolls the data back.
  node scripts/keepNewerClubData.mjs "$WORK_DIR/club-data" club-data "$OUT_DIR/club-data"
  # Replace the old build with the new one (keeping the repository's history).
  find "$WORK_DIR" -mindepth 1 -maxdepth 1 ! -name .git ! -name .github -exec rm -rf {} +
else
  rm -rf "$WORK_DIR" && mkdir -p "$WORK_DIR"
  git -C "$WORK_DIR" init --quiet -b main
  git -C "$WORK_DIR" remote add origin "https://github.com/$SITE_REPO.git"
fi
cp -R "$OUT_DIR"/. "$WORK_DIR"/
# The club data refresh runs in the site repository; keep its copy in step with site-workflows/.
mkdir -p "$WORK_DIR/.github/workflows"
cp site-workflows/*.yml "$WORK_DIR/.github/workflows/"

git -C "$WORK_DIR" add -A
if git -C "$WORK_DIR" diff --cached --quiet; then
  echo "The published site is already up to date."
else
  git -C "$WORK_DIR" commit --quiet -m "Publish site $(date '+%Y-%m-%d %H:%M')"
  git -C "$WORK_DIR" push --quiet origin main
fi

# Turn on GitHub Pages the first time (serving the main branch).
if ! gh api "repos/$SITE_REPO/pages" >/dev/null 2>&1; then
  gh api -X POST "repos/$SITE_REPO/pages" -f "source[branch]=main" -f "source[path]=/" >/dev/null
fi

# Also fetch the newest club games now: GitHub starts the scheduled refresh hours late or skips it
# when busy (Nov 2026), so every publish doubles as a refresh. A failure here doesn't undo the publish.
if gh workflow run refresh.yml --repo "$SITE_REPO" >/dev/null 2>&1; then
  echo "Started a club data refresh (new games appear in a few minutes)."
else
  echo "Couldn't start a club data refresh; the scheduled one will still run."
fi

OWNER="${SITE_REPO%%/*}"
NAME="${SITE_REPO##*/}"
echo "Published: https://$OWNER.github.io/$NAME/ (GitHub takes a minute or two to update it)"
