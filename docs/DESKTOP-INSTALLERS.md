# ProtoFlow desktop installers (branch `release/desktop-installers`)

Every push to this branch builds the desktop app for **Windows, Linux and macOS**. Each system is
built by its own workflow, so you can download only the one you need.

## Where to download

1. Open the repository on GitHub, then **Actions**.
2. Pick the workflow for your system and open its latest run on the `release/desktop-installers` branch.
3. Scroll to **Artifacts** at the bottom of the run page and download the one you need.

| System | Workflow | Artifact to download | What is inside |
|---|---|---|---|
| Windows | Windows desktop packages | `windows-x64-installers` | `ProtoFlow.exe` (runs without installing), an installer `.exe` and an `.msi` |
| Linux | Linux packages | `linux-packages` | `.deb` (Debian, Ubuntu), `.rpm` (Fedora), `.AppImage` (any distro) |
| macOS, Apple Silicon (M1 or newer) | macOS desktop packages | `macos-arm64-packages` | `.dmg` and a zipped `.app` |
| macOS, Intel | macOS desktop packages | `macos-x86_64-packages` | `.dmg` and a zipped `.app` |

Windows and macOS artifacts are kept for 14 days; the Linux artifact is kept for GitHub's default of 90 days. The
Windows and macOS artifacts also contain a SHA-256 checksum file (`SHA256SUMS-windows.txt`, `SHA256SUMS.txt`) so you
can check the download.
To rebuild at any time, open a workflow in **Actions** and use **Run workflow** on this branch.

## First start (these builds are not signed)

* **Windows:** SmartScreen may say "Windows protected your PC". Choose **More info**, then **Run anyway**.
* **macOS:** the app is not notarized. Open the `.dmg`, drag ProtoFlow to Applications, then **right-click the app and
  choose Open** the first time. If macOS says the app is damaged, run
  `xattr -dr com.apple.quarantine /Applications/ProtoFlow.app` in Terminal.
* **Linux AppImage:** make it runnable first with `chmod +x ProtoFlow*.AppImage`, then start it.
  For `.deb` use `sudo apt install ./ProtoFlow*.deb`; for `.rpm` use `sudo dnf install ./ProtoFlow*.rpm`.

Signed Windows installers, and releases with permanent download links, are made when a version tag such as `v0.1.0`
is pushed (see `signed-windows-release.yml`).
