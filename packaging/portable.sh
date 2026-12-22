#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
version=$(cat VERSION)
name="flow-linux-$version"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p dist "$tmp/$name"
cp portable/flow portable/install core/jobs.py core/flow-job core/activity.py search/*.py search/*.css search/*.svg search/*.rasi search/search search/search-rofi search/search-actions search/github search/projects README.md GUIDE.md VERSION "$tmp/$name/"
sed -i 's|(assets/|(https://raw.githubusercontent.com/cynicalmindset/Flow/main/assets/|g; s|(.github/|(https://github.com/cynicalmindset/Flow/blob/main/.github/|g' "$tmp/$name/README.md"
(cd "$tmp/$name" && touch FILES && printf "%s\n" * > FILES)
tar -C "$tmp" --sort=name --owner=0 --group=0 --mtime=@0 -czf "dist/$name.tar.gz" "$name"
(cd dist && sha256sum "$name.tar.gz" > "$name.tar.gz.sha256")
