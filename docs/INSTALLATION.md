# Labha Browser — Windows Installation Guide

## System Requirements

- **Operating System:** Windows 10 or Windows 11 (64-bit / x64)
- **Disk Space:** ~300 MB free space
- **Memory:** 4 GB RAM minimum (8 GB recommended for many open tabs)

## Clean Installation

1. Download `Labha-Browser-Setup-1.0.0.exe` from the release artifacts (`release/` when built locally).
2. Double-click the installer.
   - *Note:* If Windows SmartScreen appears for an unsigned build, click **More info** → **Run anyway**.
3. Choose your installation directory (default: `%LOCALAPPDATA%\Programs\Labha Browser`) and complete the setup wizard.
4. Launch **Labha Browser** from the Desktop shortcut or Start Menu.

## Upgrading from an Earlier Version

1. Close any running **Labha Browser** windows.
2. Run the newer `Labha-Browser-Setup-<version>.exe` installer.
3. The NSIS installer replaces the application binaries while preserving your profile data (`%APPDATA%\labha-browser\`, including `labha-browser.sqlite` bookmarks/history/downloads/permissions and `settings.json`).

## Uninstallation

1. Open **Windows Settings → Apps → Installed apps** (or **Control Panel → Programs and Features**).
2. Select **Labha Browser** and click **Uninstall**.
3. User profile data in `%APPDATA%\labha-browser\` is kept unless manually removed.

## Building & Code Signing (Maintainers)

To build the Windows installer and unpacked application package locally:

```powershell
npm.cmd run qa
npm.cmd run dist:win
```

Outputs are written to `release/`:
- `release/Labha-Browser-Setup-1.0.0.exe` — NSIS Windows installer
- `release/win-unpacked/Labha Browser.exe` — Portable/unpacked Windows application package

### Code Signing

`electron-builder` automatically signs the executable and installer when a code-signing certificate is configured via environment variables:

```powershell
$env:CSC_LINK = "path\to\certificate.pfx"
$env:CSC_KEY_PASSWORD = "your-certificate-password"
npm.cmd run dist:win
```

---

## Linux (Ubuntu / Debian & AppImage)

### Supported Formats

- **AppImage (`Labha-Browser-1.0.0-x64.AppImage`):** Portable single-file bundle for Ubuntu 22.04+, Ubuntu 25.04, Fedora, and other x64 distributions.
- **Debian Package (`Labha-Browser-1.0.0-x64.deb`):** Native package for Ubuntu / Debian with desktop entry and `http`/`https` URL handler registration.

### Installation

```bash
# AppImage
chmod +x Labha-Browser-1.0.0-x64.AppImage
./Labha-Browser-1.0.0-x64.AppImage

# Debian / Ubuntu (.deb)
sudo apt install ./Labha-Browser-1.0.0-x64.deb
```

*Note on Ubuntu 24.04+ / 25.04:* If Chromium's SUID/user-namespace sandbox is restricted by AppArmor for AppImage builds, install via the `.deb` package or configure the AppArmor profile for `Labha-Browser`.

### Building on Linux

```bash
npm ci
npm run qa
npm run dist:linux
```

---

## macOS (Intel x64 & Apple Silicon arm64)

### Supported Formats

- **Disk Image (`Labha-Browser-1.0.0-arm64.dmg` / `x64.dmg`):** Drag **Labha Browser.app** into **Applications**.
- **Archive (`Labha-Browser-1.0.0-arm64.zip` / `x64.zip`):** Extract and move **Labha Browser.app** into **Applications**.

### Permissions & Entitlements

macOS builds use Hardened Runtime with [build/entitlements.mac.plist](../build/entitlements.mac.plist) enabling Chromium JIT, network client access, camera, microphone, and user-selected download folder access.

### Building, Signing & Notarization on macOS

Must be built on a macOS host (or `macos-latest` GitHub Actions runner):

```bash
export CSC_LINK="/path/to/DeveloperID.p12"
export CSC_KEY_PASSWORD="your-p12-password"
export APPLE_ID="developer@example.com"
export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"
export APPLE_TEAM_ID="TEAMID1234"

npm ci
npm run qa
npm run dist:mac
```

