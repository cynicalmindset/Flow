#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
version=$(cat VERSION)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p dist
export SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct 2>/dev/null || echo 1767225600)}
for name in flow-notch flow-search; do
    root=$tmp/$name
    mkdir -p "$root/DEBIAN" "$root/usr/bin" "$root/usr/share/applications" "$root/usr/share/doc/$name"
    cp README.md GUIDE.md "$root/usr/share/doc/$name/"
    sed -i 's|(assets/|(https://raw.githubusercontent.com/cynicalmindset/Flow/main/assets/|g; s|(.github/|(https://github.com/cynicalmindset/Flow/blob/main/.github/|g' "$root/usr/share/doc/$name/README.md"
    if [ "$name" = flow-notch ]; then
        dir=/usr/share/cinnamon/extensions/flow@potato
        mkdir -p "$root$dir"
        cp core/*.py core/*.js core/*.css core/metadata.json core/activate core/start core/flow-job "$root$dir/"
        ln -s "$dir/activate" "$root/usr/bin/flow-notch"
        ln -s "$dir/flow-job" "$root/usr/bin/flow-job"
        title="Start Flow"
        icon=preferences-desktop-display
        exec="$dir/start"
        depends="cinnamon (>= 6.6), python3 (>= 3.10), python3-psutil, pulseaudio-utils, network-manager, bluez, tzdata, python3-dbus, python3-gi, gir1.2-gtk-3.0, libnotify-bin, zenity, xdg-utils, fonts-noto-core"
        suggests="flow-search, gh, git, docker.io, blueman, gnome-system-monitor, network-manager-gnome"
        desc="Top-center Cinnamon notch with an app switcher, focus timer and job tracking"
    else
        dir=/usr/share/flow-search
        mkdir -p "$root$dir"
        cp search/*.py search/*.css search/*.svg search/*.rasi search/search search/search-actions search/search-rofi search/github search/projects core/activity.py "$root$dir/"
        ln -s "$dir/search" "$root/usr/bin/flow-search"
        title="Flow Search"
        icon=system-search
        exec=flow-search
        depends="python3 (>= 3.10), python3-gi, gir1.2-gtk-3.0, gir1.2-gdkpixbuf-2.0, rofi (>= 1.7), xdg-utils, poppler-utils, tzdata"
        suggests="flow-notch, gh, gir1.2-wnck-3.0, flatpak, alacritty"
        desc="Optional GTK application launcher with file and application previews"
    fi
    cat > "$root/DEBIAN/control" <<CONTROL
Package: $name
Version: $version
Architecture: all
Section: utils
Priority: optional
Maintainer: Flow Maintainers <flow@localhost.invalid>
Depends: $depends
Suggests: $suggests
Description: $desc
CONTROL
    cat > "$root/usr/share/applications/$name.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=$title
Exec=$exec
Icon=$icon
Terminal=false
Categories=Utility;
DESKTOP
    chmod -R go-w "$root"
    dpkg-deb --root-owner-group --build "$root" "dist/${name}_${version}_all.deb"
done
(cd dist && sha256sum flow-*_"$version"_all.deb > SHA256SUMS)
