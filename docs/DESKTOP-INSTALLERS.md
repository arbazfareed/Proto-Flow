# Download and install ProtoFlow (Windows, Linux, macOS)

Each system is built by its own workflow, so you can download only the one you need.

## Where to download

1. Open the repository on GitHub and click **Actions**.
2. Click the workflow for your system (links below) and open the latest green run.
3. Scroll to **Artifacts** at the bottom of the run page and click the one you need. You must be signed in to GitHub.

| System | Workflow | Artifact to download | What is inside |
|---|---|---|---|
| Windows | [Windows desktop packages](https://github.com/arbazfareed/Proto-Flow/actions/workflows/windows-packages.yml) | `windows-x64-installers` | `ProtoFlow.exe` (runs without installing), an installer `.exe` and an `.msi` |
| Linux | [Linux packages](https://github.com/arbazfareed/Proto-Flow/actions/workflows/linux-packages.yml) | `linux-packages` | `.deb` (Debian, Ubuntu), `.rpm` (Fedora), `.AppImage` (any distribution) |
| macOS, Apple Silicon (M1 or newer) | [macOS desktop packages](https://github.com/arbazfareed/Proto-Flow/actions/workflows/macos-packages.yml) | `macos-arm64-packages` | `.dmg` and a zipped `.app` |
| macOS, Intel | [macOS desktop packages](https://github.com/arbazfareed/Proto-Flow/actions/workflows/macos-packages.yml) | `macos-x86_64-packages` | `.dmg` and a zipped `.app` |

The Windows and macOS downloads are kept for 14 days and the Linux download for 90 days. When a download has expired,
open the workflow in **Actions**, click **Run workflow**, choose a branch and run it again (it takes roughly 15 to 30 minutes).
The Windows and macOS downloads include a SHA-256 checksum file so you can check them.

## First start

These builds are not signed, so each system asks for confirmation once.

* **Windows:** run the installer, or `ProtoFlow.exe` directly. If it says "Windows protected your PC", click
  **More info**, then **Run anyway**.
* **macOS:** open the `.dmg` and drag ProtoFlow to Applications. The first time, right-click the app and choose
  **Open**. If macOS says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/ProtoFlow.app` in Terminal.
* **Linux:**
  * `.deb`: `sudo apt install ./ProtoFlow*.deb`
  * `.rpm`: `sudo dnf install ./ProtoFlow*.rpm`
  * AppImage: `chmod +x ProtoFlow*.AppImage`, then start it.

## Permanent download page (optional)

Downloads from **Actions** expire. A GitHub **Release** does not expire and needs no sign-in. The workflows attach the
installers to a Release automatically when a version tag such as `v0.1.0` is pushed. The signed Windows installer needs the
signing certificate secrets described in `.github/workflows/signed-windows-release.yml`.
