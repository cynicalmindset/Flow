# Flow for Linux

Search apps and files, start a focus session, and check on a build or download without opening a terminal.

**0.2.1 preview** · [Choose an edition](#choose-an-edition) · [Install Desktop](#install-flow-desktop) · [Install Notch](#install-flow-notch) · [Test results](#verification)

## Where are the .deb files?

**Local builds go in `dist/`** inside the Flow project folder. If you cloned Flow into `~/Flow`, look in `~/Flow/dist/`.

| Package | File |
| --- | --- |
| Flow Notch for Cinnamon 6.6 | `dist/flow-notch_0.2.1_all.deb` |
| Optional Flow Search launcher | `dist/flow-search_0.2.1_all.deb` |

**Downloading from GitHub?** Open [Releases](https://github.com/cynicalmindset/Flow/releases) and expand **Assets** under the matching version. For the [verified install steps](#install-flow-notch), download both packages and `SHA256SUMS`. If the release is missing, run `./packaging/build.sh` from the project folder to create them. Git clones and source ZIPs omit `dist/`.

For Ubuntu with GNOME, Arch or Fedora, see [Flow Desktop](#install-flow-desktop).

[![Meet Flow for Cinnamon. Select this preview to open the video.](assets/flow-preview.jpg)](assets/Flow-Upgrade.mp4?raw=true)

**[▶ Watch the one-minute Flow Notch demo](assets/Flow-Upgrade.mp4?raw=true)** · [Detailed guide](GUIDE.md) · [Privacy and storage](GUIDE.md#privacy-and-storage)

The video shows the Cinnamon edition. Flow Desktop opens in a smaller, movable window.

## Choose an edition

| | Flow Desktop | Flow Notch |
| --- | --- | --- |
| Best for | GNOME, KDE Plasma, Xfce and other GTK-compatible desktops | Cinnamon 6.6 on Debian-based systems |
| Interface | Compact window with a slide-down dashboard | Top-center notch that opens on hover |
| Included | App and file search, adjustable focus timer, CPU, RAM, battery and jobs | App switcher, system meters, focus controls, job tracking, clipboard shelf and advanced dashboards |
| Install | Per-user Linux archive | Debian package with optional Flow Search |

If you use Ubuntu, Arch or Fedora with their usual desktops, start with **Flow Desktop**. The full notch requires Cinnamon.

## Install Flow Desktop

### 1. Install the dependencies

Run the command for your distribution.

| Distribution | Terminal command |
| --- | --- |
| Ubuntu, Debian, Mint, Pop!_OS | `sudo apt install python3-gi gir1.2-gtk-3.0 python3-psutil xdg-utils tzdata` |
| Arch, EndeavourOS, Manjaro | `sudo pacman -Syu --needed python-gobject gtk3 python-psutil xdg-utils tzdata` |
| Fedora | `sudo dnf install python3-gobject gtk3 python3-psutil xdg-utils tzdata` |

For other distributions, install Python 3.10 or newer at `/usr/bin/python3`, PyGObject, GTK 3 with introspection data, psutil, xdg-utils and time zone data.

### 2. Get the archive

From the source folder, build the archive and enter the output directory.

```sh
./packaging/portable.sh
cd dist
```

If you already have a published build from [Releases](https://github.com/cynicalmindset/Flow/releases), open a terminal in the folder containing the matching `.tar.gz` and `.tar.gz.sha256` files.

### 3. Verify and install

Run as your regular user. The commands stop if the checksum fails.

```sh
sha256sum -c flow-linux-0.2.1.tar.gz.sha256 &&
tar -xzf flow-linux-0.2.1.tar.gz &&
cd flow-linux-0.2.1 &&
./install
```

Open **Flow** from your apps menu. To try it without installing, run `./flow` in the extracted folder instead of `./install`.

### Everyday controls

- Click **Flow ▾** to see system usage and jobs. Press **Esc** to collapse the dashboard.
- Choose **10, 25 or 50 minutes** and start a focus session. The countdown stays visible when collapsed. Use **Pause**, **Resume** or **End** in the dashboard.
- Click **Search** or press **Ctrl+K** while Flow has focus. Type a name, use the arrow keys and press **Enter**. **Ctrl+L** opens your home folder.
- To track a command from the extracted folder, try `./flow-job --name "Demo" -- sleep 30`. Open the dashboard while it runs.

On Wayland the compositor controls window placement and stacking. Listing open windows requires X11 and Wnck bindings. PDF previews use `pdftoppm`. GitHub browsing requires Rofi and GitHub CLI.

## Install Flow Notch

Using an older manual copy? Follow the [migration steps](GUIDE.md#migrating-from-a-manual-installation) first.

On Cinnamon 6.6, build from the source folder.

```sh
./packaging/build.sh
cd dist
```

If you downloaded both Debian packages and `SHA256SUMS` from the same release, start here in the download folder.

```sh
sha256sum -c SHA256SUMS &&
sudo apt install ./flow-notch_0.2.1_all.deb &&
flow-notch
```

Hover at the top center to expand. Press **Super + K** for commands. If a panel covers Flow, enable auto-hide in Cinnamon panel settings.

### Quick controls in the notch

Click **Sound**, **Brightness**, **Wi-Fi**, **Ethernet** or **Bluetooth** on Home. Drag or scroll either slider, mute audio or choose a different output. The tabs below the sliders let you switch connections without leaving Flow.

- **Wi-Fi** — Toggle the radio, scan, select a network and enter its password in the notch. Click the active network to disconnect.
- **Ethernet** — Connect or disconnect a wired interface.
- **Bluetooth** — Toggle Bluetooth and connect or disconnect paired devices.

Use **Refresh** after changing devices and **Back** to return. [Hardware support and limitations](GUIDE.md#quick-controls)


For the optional launcher, run `sudo apt install ./flow-search_0.2.1_all.deb` and then `flow-notch` to refresh shortcuts. See the [controls and features](GUIDE.md#everyday-use).

## Verification

| Check | Result for this preview |
| --- | --- |
| Local Mint package tests | Passed archive extraction, checksums, damaged Debian file rejection, menu entry validation, Desktop install, upgrade and removal |
| Desktop graphical smoke test | Graphical checks for this revision require a desktop session or Xvfb. |
| Cinnamon | Run the helper, page and interaction checks with tests/check.sh. Installed Cinnamon libraries enable additional widget property checks. Live desktop testing is separate. |
| Ubuntu, Arch and Fedora | [CI tests](.github/workflows/release.yml) configured. Distribution runs and native X11 and Wayland sessions remain unverified |

Run `./tests/portable.sh` from source for Desktop checks. With Xvfb, xvfb-run and xauth installed, run `FLOW_GUI_TEST=1 ./tests/portable.sh` to include graphical checks. For both editions run `./tests/check.sh` after installing the [test dependencies](GUIDE.md#build-from-source).

## Cinnamon helper performance

Median of ten runs per mode. RAM is each Python process’s peak resident memory. Each process exits after reporting its result.

| Helper | Previous peak RAM | New peak RAM | Previous time | New time |
| --- | ---: | ---: | ---: | ---: |
| Bluetooth | 16.97 MiB | 14.29 MiB | 43 ms | 26 ms |
| Dashboard | 17.10 MiB | 17.17 MiB | 189 ms | 203 ms |

The Bluetooth check used **16% less peak RAM**. The dashboard took 14 ms longer. Desktop services were unavailable during the benchmark. These measurements exclude Cinnamon itself and the standalone Desktop app.

Repeat with `/usr/bin/python3 tests/bench.py core/pulse.py`. For a rough estimate of the notch’s idle memory, run `./tests/ram` in Cinnamon. It briefly disables and restores Flow. Cinnamon may retain memory, making the estimate inconclusive.

## Troubleshooting and removal

- **Desktop won’t open** — Run `./flow --check` inside the extracted bundle. Launch the app from a graphical session after resolving any missing dependencies.
- **Checksum failed** — Download the archive and checksum from the same release again. Stop until verification passes.
- **Update Desktop** — Close Flow and run `./install` from the newly extracted bundle.
- **Remove Desktop** — Run `"${XDG_DATA_HOME:-$HOME/.local/share}/flow-desktop/install" --remove`.
- **Remove Notch** — Run `flow-notch --undo` before `sudo apt remove flow-notch`. Remove the optional launcher with `sudo apt remove flow-search`.

See the [full guide](GUIDE.md) for job progress, keyboard shortcuts, data storage and release instructions.
