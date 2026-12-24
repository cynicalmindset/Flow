# Flow guide

[Quick start](README.md)

## Migrating from a manual installation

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
| Hover an app for about a second | Show sampled CPU share and resident memory including child processes |
| Scroll the app row or click the page counter | Switch app pages |
| Click the clock | Open Calendar on today’s date |
| Select a dashboard tab | Switch pages. Left and right arrows move between focused tabs. |
| Click the lock in the expanded top row | Keep Flow open for screenshots. Click again to restore hover behaviour |
| Press Super + K | Open the command palette |
| Arrow keys, Enter, Escape | Select, run or dismiss a command |
| Left or right Super alone | Open Search when installed and the shortcut is available |
| Super + Shift + Z | Open Zed if installed on PATH |
| Click the progress ring in the app strip | Inspect jobs and page through active work |

Select **Apps** on Home to see apps with open windows. Click a row to switch to that app or cycle its windows. CPU is a share of total processor capacity. Memory sums resident memory across the app and its child processes. A dash means no measurement is available.

Open Tools or a detail page for the app strip and job indicators. The focused app stays in colour. Inactive icons are grey. The red dot marks the highest combined CPU and memory share among running apps. Shared memory can be counted more than once. The app row reads system batteries from Linux power supplies, excluding peripheral batteries. It weights multiple packs by full energy when available. The System page uses psutil. Dates, focus streaks and clocks use India Standard Time with 12-hour clocks and AM/PM.

The closed notch is 208 × 32 and shows only the 12-hour clock and red dots. Hover to see the status graphics on Home.

- The ring shows battery charge. A bolt means charging. A red centre warns at 15% or less. No ring appears without a battery reading.
- The down and up arrows fill independently with transfer speed on a logarithmic scale up to 64 MiB/s. Dim arrows mean no sample. Flow follows the lowest-metric IPv4 default route, falling back to combined non-loopback traffic when there is no IPv4 default.
- The chip fills with total CPU load and turns red at 80%. CPU and network counters are sampled about once a second.
- Up to three open apps appear with the focused app first. A red bar below them tracks the first active job. A moving segment means the job has no known percentage. Open Apps or Jobs for the full list.

Click the battery or arrows to open System. Click the chip to highlight the highest CPU user, or the largest resident memory user when no app uses at least 1% CPU. Click the app icons to open active jobs or, when none are running, the Apps list. Red dots stay still when Cinnamon animations are off. The lock resets when the extension reloads.

### Calendar and account usage

Choose **Calendar** to see a full month beside the selected day. The three account rings sit under the daily summary. Pick a date to see active hours, developer-tool time and the two most-used apps. Chevrons browse months and Today jumps back. Grey shading indicates recorded activity, with stronger levels at two and six hours. A white date is selected. The streak counts consecutive days with non-idle foreground activity in IST, including yesterday if today has no data yet. This is independent of the focus timer and is not a timesheet. ActivityWatch must already have recorded the period.

Each ring shows the lowest reported remaining percentage, with grey for unavailable data. Hover for a quick reading. Select a ring to see the available windows, remaining amounts and reset times. Sign in through the provider's own CLI. After authentication, return to the ring and press Refresh. With no CLI installed, Open web goes to the provider page instead. Browser sign-in alone does not feed data to Flow.

- **GPT · Codex** uses the Codex CLI account limits interface. If offline it looks for the latest unexpired rate-limit event in local Codex session logs. A saved timestamp distinguishes cached usage. These are Codex limits, not general ChatGPT message caps.
- **Claude** uses Claude Code. After signing in choose **Start Claude + sync**. This starts a session with a temporary status line. After a response it saves only the supplied five-hour and weekly quota fields in `~/.cache/flow-claude-usage.json`. It does not replace global Claude settings. Limits depend on the plan and client version.
- **Antigravity** uses `agy usage --json`. The available groups and windows depend on the account and CLI version. API-key sessions may not expose quota information.

Flow requests CLI usage when Calendar is visible, with a two-minute refresh interval. CLI clients can contact their own providers using existing sessions. Flow does not request passwords, store access tokens or send prompts. An unavailable reading does not mean the limit is exhausted. Account sign-in opens a terminal and requires your participation.

### Tools

Choose **Tools** for System, Activity, Clipboard, Jobs, File shelf, Developer, LeetCode and Commands. From a dashboard, **‹ Tools** returns to that list. Press **Super+K** for commands including Terminal and Zed.

### Focus, clipboard and shelf

- Click the timer or **Change duration** to choose 15, 25, 30, 45, 60 or 90 minutes. Choose **Start focus**. The red dot tracks elapsed time. Pause or resume on Home or through Super+K. The timer saves the time left when paused. Completing a session adds at most one streak day per IST date. Stopping early gives no credit.
- Open **Clipboard** to save text manually or enable automatic history. History is off initially, holds five text clips in memory, and skips entries longer than 65,536 characters. Search clips from the palette or click an entry to copy it. Clear empties history and leaves the system clipboard unchanged. Pause history before copying sensitive information.
- Drag local files towards Flow, then drop them in the shelf. Alternatively use **File shelf → Add**. Drag rows out to another app. The shelf holds up to 50 local file references. Undo or Ctrl+Z restores the previous list after adding, removing or clearing links while the shelf stays open. Originals stay in place. Drag support depends on the desktop session.
- The LeetCode tile opens the next contest or the contest list.

### Quick controls

On Home, click the round Wi-Fi or Bluetooth icon to switch the radio on or off. Turning it off disconnects devices immediately. Click the name or chevron to see connection details. Use **Controls → Ethernet** for wired connections.

Drag or scroll the Sound and Brightness sliders on Home. Choose **Mute** to silence the current output. Select **Brightness** to see presets or **Sound** to switch audio outputs.

Open **Controls** from a device name on Home, or use the network, Bluetooth or laptop cards under **Tools → System**. The battery and earbud indicators also open controls. Click **Home** to return. Pin the notch to keep it open while changing devices. Output shows the volume slider and Display shows brightness. Use **Settings** for the current device category. The list refreshes every three seconds while idle.

| Control | What you can do |
| --- | --- |
| Sound | Drag or scroll from 0 to 100%, mute and unmute, or select the default output. Applications pinned to another output can stay there. |
| Brightness | Drag or scroll from 1 to 100% on displays supported by Cinnamon’s power service. Choose **Display** for 20%, 40%, 70% and 100% presets. External monitors may lack this control. |
| Wi-Fi | Turn Wi-Fi on or off, scan nearby networks, view signal strength, connect or disconnect. Flow supports visible open networks, personal WPA networks and compatible saved profiles. Enterprise networks need a configured profile. |
| Ethernet | Connect or disconnect an interface managed by NetworkManager. Disconnecting can interrupt downloads and remote sessions. |
| Bluetooth | Turn the adapter on or off and connect or disconnect previously paired devices. Initial pairing requires a separate pairing tool. |

The panel uses the first wireless and Bluetooth adapters. On a manual installation, install `pulseaudio-utils`, `network-manager`, `bluez` and `python3-dbus`. Hardware switches and system permissions still apply. **N/A** means the service could not provide a value.

The masked Wi-Fi field sends a password through a private input pipe. Flow clears the field and passes new profiles to NetworkManager, which can save credentials for reconnection. A system authorization prompt or a captive portal may still appear.

### Downloads, builds and long jobs

Flow checks Cinnamon window progress and samples local processes approximately every two seconds. It looks for active partial files across directories, known transfer and build commands, and recent home-directory writes by connected processes. Chromium-family browser databases can supply the total for a matching in-progress file. Detection is best effort. Private, sandboxed or short-lived transfers can be missed and other network writes can look like downloads.

A measured percentage fills the ring in the app strip. A spinning arc means the total is unknown. Flow can show elapsed time or transferred bytes instead. For a job that does not expose progress, wrap it explicitly.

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

Filter with **All**, **Apps**, **Files**, **Projects** or **Windows** using Ctrl+1 through Ctrl+5. Windows is available on X11. Select a category with an empty search to browse its entries. Use Ctrl+1 to return to all categories.

Start typing to show results and an automatic preview. Use the arrow keys to move, Enter to open, Ctrl + L for home, Alt + Up for the parent folder, Ctrl + Enter to reveal an item, and Escape to close. Type a full path or a path beginning with `~/` to browse beyond the bounded index. Type `files ` followed by a name to narrow the search.

- Files show paths, size, modification time and supported text, image or first-page PDF previews. Folder trees are depth- and length-limited.
- Apps show package, executable, version and installed size where available. Installation dates come from retained dpkg logs. Last use and active time require ActivityWatch. Missing history stays unknown.
- Hover action icons for tooltips. Supported apps offer uninstall through Linux Mint's native review dialog. Flow asks before handing off and never removes a package silently.
- Project results open in Zed when installed, otherwise the system file handler. The GitHub browser uses Rofi and the authenticated GitHub CLI. Search uses Rofi as a fallback if GTK window setup fails.

## Privacy and storage

Flow runs locally. It reads the current user's process information, open file paths, network socket metadata and selected browser download totals. The shelf stores references. File previews read selected local content. Clipboard history may contain secrets. No tokens or runtime data are included in the packages.

| Location | Purpose |
| --- | --- |
| `~/.local/share/flow/focus.json` | Focus duration, end time, paused time remaining, streak and last contest alert |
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
sudo apt install nodejs rofi python3-psutil python3-gi python3-dbus gir1.2-gtk-3.0
./tests/check.sh
```

Tests check syntax, Rofi theme parsing, archive extraction and basic helper behaviour. A live desktop is still required to validate rendering, hotkeys, charger detection, drag and drop, and service connections.

| Source | Contents |
| --- | --- |
| [core](core/) | Notch, Cinnamon metadata, styles, widgets, activation and background helpers |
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
