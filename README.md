# Flow for Cinnamon

Flow puts an app switcher, clock, battery, focus timer and live jobs at the top centre of a Cinnamon desktop. Hover to expand it. Click Pip, the small pixel mascot, to open the command palette.

![Pip following the pointer, sleeping and waking](assets/pip.gif)

**Version 0.2.0 · Preview build · Target: Linux Mint with Cinnamon 6.6**

| Package | What it installs |
| --- | --- |
| `flow-notch` | Cinnamon extension, Start Flow menu entry, command palette, file shelf and `flow-job` |
| `flow-search` | Optional standalone GTK launcher with previews, app actions and a Rofi fallback |

Both are architecture-independent Debian packages. They can be installed separately. This is a local package build, not an APT repository. Live Cinnamon compatibility needs testing on your desktop.

## Install

Download the desired package files into one directory, then open a terminal there. If you have the source instead, follow [Build from source](#build-from-source) first and change into `dist/`.

### Flow notch

```sh
sudo apt install ./flow-notch_0.2.0_all.deb
flow-notch
```

Run the second command **as your normal user from Cinnamon**, or choose **Start Flow** in the desktop menu. It enables Flow for that user and reloads it if already active. The package does not remove, move or hide panels. If your top panel overlaps Flow, use Cinnamon panel settings to move it or enable auto-hide.

### Optional Flow Search

```sh
sudo apt install ./flow-search_0.2.0_all.deb
flow-search
```

Launch it from the menu or with `flow-search`. If using both packages, rerun `flow-notch` after adding or removing Search to refresh shortcuts. Without Search, the notch uses its built-in command palette. The optional launcher can also be used on its own.

### Migrating from a manual installation

Cinnamon loads a per-user extension before the system package. Check for an existing copy and user launchers first.

```sh
ls -ld ~/.local/share/cinnamon/extensions/flow@potato
type -a flow-search flow-job
```

If that directory is your earlier Flow installation, install the packages first. Disable the previous extension, preserve its files and enable the packaged version with the following commands. Skip this section on a fresh machine.

```sh
/usr/bin/flow-notch --undo
backup="$HOME/flow-backup-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup"
mv "$HOME/.local/share/cinnamon/extensions/flow@potato" "$backup/"
for tool in flow-search flow-job; do
    file="$HOME/.local/bin/$tool"
    case "$(readlink "$file")" in
        *flow@potato/*) mv "$file" "$backup/" ;;
    esac
done
/usr/bin/flow-notch
```

Older desktop shortcuts may still point to the old directory. Use the new application menu entries. If Cinnamon caches the old path, log out and back in. The former installer could change panel layout. This version leaves existing panel settings alone.

## Everyday use

| Gesture or shortcut | Action |
| --- | --- |
| Hover over the top centre | Expand Home. Move away to collapse |
| Click an app icon | Activate or cycle its windows |
| Hover an app for three seconds | Show sampled CPU share and resident memory including child processes |
| Scroll the app row | Switch app pages |
| Click the lock in the expanded top row | Keep Flow open for screenshots. Click again to restore hover behaviour |
| Click Pip or press Super + K | Open the command palette |
| Arrow keys, Enter, Escape | Select, run or dismiss a command |
| Left or right Super alone | Open Search when installed and the shortcut is available |
| Super + Shift + Z | Open Zed if installed on PATH |
| Click the progress ring after Pip | Inspect jobs and page through active work |

The focused app stays in colour. Inactive icons are grey. The red dot marks the highest combined CPU and memory share among running apps. Shared memory can be counted more than once. Battery information in the compact row currently expects Linux BAT0. The expanded system page uses psutil. Dates, focus streaks and clocks use India Standard Time with AM/PM.

Plugging in your laptop lights up the notch with animated flames and embers, even at full charge. Unplugging turns them off. Flow leaves your system power profile unchanged.

Pip watches the pointer, sleeps after a minute without pointer movement, wakes on movement, bounces on hover and runs during tracked work. A failed wrapped command or a newly detected failed GitHub Actions check triggers a short angry reaction.

![Pip showing Codex working, done and failed](assets/pip-codex.gif)

Pip holds animated dots during local Codex turns, a checkmark for 20 seconds on completion, or a red warning on an explicit failure. Cancellation clears the sign. Flow checks recent Codex session event headers every two seconds, without displaying prompts or replies. It checks the 16 most recently modified session files from the last 30 minutes. A silent or remote session can be missed, and a session interrupted without a closing event may appear busy until it expires. The lock controls hover collapse only and resets when the extension reloads.

### Home calendar and account usage

Hover over Flow to see the monthly activity calendar and three small account rings in its top-right corner. Pick a date to see active hours, developer-tool time and the two most-used apps. Chevrons browse months and Today jumps back. Grey shading indicates recorded activity, with stronger levels at two and six hours. A white date is selected. The streak counts consecutive days with non-idle foreground activity in IST, including yesterday if today has no data yet. This is independent of the focus timer and is not a timesheet. ActivityWatch must already have recorded the period.

Each ring shows the lowest reported remaining percentage, with grey for unavailable data. Hover for a quick reading. Select a ring to see the available windows, remaining amounts and reset times. Sign in through the provider's own CLI. After authentication, return to the ring and press Refresh. With no CLI installed, Open web goes to the provider page instead. Browser sign-in alone does not feed data to Flow.

- **GPT · Codex** uses the Codex CLI account limits interface. If offline it looks for the latest unexpired rate-limit event in local Codex session logs. A saved timestamp distinguishes cached usage. These are Codex limits, not general ChatGPT message caps.
- **Claude** uses Claude Code. After signing in choose **Start Claude + sync**. This starts a session with a temporary status line. After a response it saves only the supplied five-hour and weekly quota fields in `~/.cache/flow-claude-usage.json`. It does not replace global Claude settings. Limits depend on the plan and client version.
- **Antigravity** uses `agy usage --json`. The available groups and windows depend on the account and CLI version. API-key sessions may not expose quota information.

Flow requests CLI usage when Home is visible, with a two-minute refresh interval. CLI clients can contact their own providers using existing sessions. Flow does not request passwords, store access tokens or send prompts. An unavailable reading does not mean the limit is exhausted. Account sign-in opens a terminal and requires your participation.

### Focus, clipboard and shelf

- Choose 15, 25, 30, 45, 60 or 90 minutes before starting. Completing a session adds at most one streak day per IST date. Stopping early gives no credit.
- Open **Clipboard** to save text manually or enable automatic history. History is off initially, holds five text clips in memory, and skips entries longer than 65,536 characters. Search clips from the palette or click an entry to copy it. Clear empties history and leaves the system clipboard unchanged. Pause history before copying sensitive information.
- Drag local files towards Flow, then drop them in the shelf. Alternatively use **File shelf → Add**. Drag rows out to another app. The shelf holds up to 50 local file references. Removing a reference does not delete the original. Drag support depends on the desktop session.
- The Home grid also opens audio, battery, Bluetooth, network, activity and Cinnamon settings. The LeetCode tile opens the next contest or the contest list.

### Downloads, builds and long jobs

Flow checks Cinnamon window progress and samples local processes approximately every two seconds. It looks for active partial files across directories, known transfer and build commands, and recent home-directory writes by connected processes. Chromium-family browser databases can supply the total for a matching in-progress file. Detection is best effort. Private, sandboxed or short-lived transfers can be missed and other network writes can look like downloads.

A measured percentage fills the ring to the right of Pip. A spinning arc means the total is unknown. Flow can show elapsed time or transferred bytes instead. For a job that does not expose progress, wrap it explicitly.

```sh
flow-job --name "Build" -- make -j4
flow-job --name "Tests" -- python3 -m unittest
```

For a known final size, supply the actual output path and byte count. The following local demonstration creates a temporary 10 MiB file.

```sh
out=$(mktemp)
flow-job --name "Demo" --file "$out" --total 10485760 -- python3 -c '
import sys, time
with open(sys.argv[1], "wb") as f:
    for i in range(10):
        f.write(bytes(1048576))
        f.flush()
        time.sleep(1)
' "$out"
rm -f "$out"
```

### Developer and activity

Open **Super + K → Developer**. The panel discovers Git worktrees from local process working directories. Use Next for branches and More for listening ports. Click a port to copy it. Docker shows the running count and cycles through container names when clicked.

GitHub Actions checks the selected GitHub origin and current commit using the GitHub CLI. Docker and CI are optional. To enable CI, install Git and the GitHub CLI and authenticate in your own account.

```sh
sudo apt install git gh
gh auth login
gh auth status
docker ps
```

Run the last command only if Docker is installed. Flow needs existing access to the Docker daemon and never changes permissions. No GitHub origin, no runs, unavailable, failed and passed are distinct states. Docker refreshes about every 10 seconds and CI every minute while Developer is in use.

ActivityWatch is optional. Flow reads the local SQLite database for foreground application and idle events. It excludes idle time. Usage means recorded active time, not lifetime use before tracking began. It does not request historical window titles. Live window search does display open window titles.

### Flow Search controls

Start typing to show results and an automatic preview. Use the arrow keys to move, Enter to open, Ctrl + L for home, Alt + Up for the parent folder, Ctrl + Enter to reveal an item, and Escape to close. Type a full path or a path beginning with `~/` to browse beyond the bounded index. Type `files ` followed by a name to narrow the search.

- Files show paths, size, modification time and supported text, image or first-page PDF previews. Folder trees are depth- and length-limited.
- Apps show package, executable, version and installed size where available. Installation dates come from retained dpkg logs. Last use and active time require ActivityWatch. Missing history stays unknown.
- Hover action icons for tooltips. Supported apps offer uninstall through Linux Mint's native review dialog. Flow asks before handing off and never removes a package silently.
- Project results open in Zed when installed, otherwise the system file handler. The GitHub browser uses Rofi and the authenticated GitHub CLI. Search uses Rofi as a fallback if GTK window setup fails.

## Privacy and storage

Flow runs locally. It reads the current user's process information, open file paths, network socket metadata and selected browser download totals. The shelf stores references. File previews read selected local content. Clipboard history may contain secrets. No tokens or runtime data are included in the packages.

| Location | Purpose |
| --- | --- |
| `~/.local/share/flow/focus.json` | Focus duration, end time, streak and last contest alert |
| `~/.cache/flow-jobs/` | Temporary wrapped-job metadata and failure timestamp |
| `~/.cache/flow-contests.json` | Last successful public contest schedule |
| `$XDG_RUNTIME_DIR/flow-shelf.json` | File shelf references for this login session |
| `~/.cache/flow-notch.log` | Start Flow activation log under the default cache directory |

LeetCode schedule checks contact LeetCode roughly every 15 minutes while Flow runs. Failed requests retry sooner. Cached data expires after one day. Confirmed contests can trigger a 30-minute desktop reminder. Separate ChatGPT schedules are not part of the package. GitHub features contact GitHub through the user's configured CLI.

## Build from source

From the repository root on a Debian-based system with Bash or another POSIX shell, GNU coreutils and dpkg-deb installed, run the following.

```sh
./packaging/build.sh
cd dist
sha256sum -c SHA256SUMS
```

The builder uses an explicit file list and does not run sudo, install packages, or modify Cinnamon. To test from the repository root on Mint with the runtime dependencies installed, run the following.

```sh
sudo apt install nodejs rofi python3-gi python3-dbus gir1.2-gtk-3.0
./tests/check.sh
```

Tests check syntax, Rofi theme parsing, archive extraction and basic helper behaviour. A live desktop is still required to validate rendering, hotkeys, charger detection, drag and drop, and service connections.

| Source | Contents |
| --- | --- |
| [core](core/) | Notch, Pip, Cinnamon metadata, styles, widgets, activation and background helpers |
| [search](search/) | Optional GTK launcher, previews, app history, GitHub browser and Rofi fallback |
| [packaging](packaging/) | Debian build script and package metadata |
| [tests](tests/) | Smoke checks |
| [VERSION](VERSION) | Shared package version |

## Troubleshooting and removal

- If Flow does not appear, run `/usr/bin/flow-notch` in a Cinnamon terminal, check Cinnamon's extension manager and inspect the activation log. Confirm the installed Cinnamon version with `cinnamon --version`.
- If Super is already assigned to another launcher, use the menu entry or `flow-search`. A separate Search install needs a Flow reload for hotkey registration.
- Missing stats usually mean the app has no readable process, package log or ActivityWatch record. Check optional tools independently with `gh auth status` and `docker ps`.

Disable Flow **before** removing the core package. Remove only the packages you installed.

```sh
flow-notch --undo
sudo apt remove flow-notch
sudo apt remove flow-search
```

Disabling leaves the Cinnamon panel layout and user state intact. To restore a manual copy, move its saved directory and any saved symlinks back to their original locations after disabling the package.

## Preparing a GitHub release

The [packaging workflow](.github/workflows/release.yml) can be run manually to produce downloadable build artifacts. Pushing a version tag matching `VERSION` also creates a **draft** release containing both Debian packages and SHA-256 checksums. Review the draft on GitHub before publishing it. Use a new version for each release.

```sh
./tests/check.sh
git tag "v$(cat VERSION)"
git push origin main
git push origin "v$(cat VERSION)"
```

If the tag already exists locally, skip the tag creation command. GitHub Actions needs permission to create releases. The workflow does not publish to an APT repository or sign packages.
