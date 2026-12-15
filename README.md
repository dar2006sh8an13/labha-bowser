# 🌐 Labha Browser

### A Lightweight. Modern. Privacy-Focused Browser.

<p align="center">
  <strong>Browse the web. Experience simplicity. Stay in control.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-1.0.0-2563EB?style=for-the-badge&logo=github" alt="Version"/>
  <img src="https://img.shields.io/badge/Electron-Desktop-47848F?style=for-the-badge&logo=electron" alt="Electron"/>
  <img src="https://img.shields.io/badge/Android-Kotlin-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android Kotlin"/>
  <img src="https://img.shields.io/badge/React-UI-61DAFB?style=for-the-badge&logo=react" alt="React"/>
  <img src="https://img.shields.io/badge/TypeScript-Development-3178C6?style=for-the-badge&logo=typescript" alt="TypeScript"/>
</p>

---

## ✨ About Labha Browser

**Labha Browser** is a lightweight browser project with desktop and Android applications.

The desktop application is built with Electron, React, TypeScript, and Vite, using Chromium-backed tabs. The Android application is a native Kotlin app using Android WebView, with local browser components and a bundled browser interface.

> 🚀 Our mission is to make everyday web browsing simple, fast, lightweight, and secure.

## 🎨 Key Features

<table>
<tr>
<td width="50%">

### 🌍 Web Browsing
- Chromium-backed desktop browsing
- Android WebView browsing
- Address bar and search
- HTTPS-first domain navigation
- Loading indicators

</td>
<td width="50%">

### 📑 Tab Management
- Multiple browser tabs
- Create and close tabs
- Google new-tab page
- New-window links open in tabs
- Keyboard shortcuts

</td>
</tr>
<tr>
<td width="50%">

### 🔒 Security Architecture
- Context-isolated desktop renderer
- Scoped preload API
- Secure IPC communication
- Android native bridge
- Local browser data storage

</td>
<td width="50%">

### ⚡ Development
- Electron desktop application
- Native Kotlin Android application
- React and TypeScript interface
- Vite development tooling
- Automated build workflows

</td>
</tr>
</table>

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| Electron | Desktop application framework |
| Chromium | Desktop website rendering engine |
| Kotlin | Native Android development |
| Android WebView | Android website rendering |
| React.js | Browser interface |
| TypeScript | Type-safe development |
| Vite | Development and build tooling |
| Node.js | Desktop development runtime |
| Gradle | Android build system |

## 📱 Applications & Packages

| Platform | Technology | Package |
|---|---|---|
| Windows | Electron | NSIS Installer |
| Linux | Electron | AppImage / DEB |
| macOS | Electron | DMG / ZIP |
| Android | Kotlin + Android WebView | APK |

*Packages must be successfully built and tested before being considered release-ready.*

## 📦 Desktop Installation

### Requirements
- Node.js 22.12 or newer
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/dar2006sh8an13/labha-bowser.git
```

### 2. Enter the project directory

```bash
cd labha-bowser
```

### 3. Install dependencies

```bash
npm install
```

### 4. Start the desktop application

```bash
npm run dev
```

## 📲 Android APK

The Android source project is located in the `android/` directory and uses Kotlin and Android WebView.

### Build the APK locally

Requirements:
- Android Studio / Android SDK
- JDK 17
- Node.js 22.12 or newer
- npm
- Gradle 8.11.1 (or use the configured Gradle wrapper if added)

From the repository root, run:

```bash
npm ci
npm run qa
npm run build:android-chrome
```

Then build the Android APK:

```bash
cd android
gradle assembleDebug
```

The debug APK is generated at:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

To build both debug and release variants:

```bash
gradle assembleDebug assembleRelease
```

The release APK produced by the current workflow is unsigned. Sign it with your own release key before distributing it to users.

### Download a GitHub Actions APK artifact

The repository includes an Android APK workflow. After a successful workflow run:

1. Open [Android APK workflow runs](https://github.com/dar2006sh8an13/labha-bowser/actions/workflows/android-apk.yml).
2. Select a successful run.
3. Find the **Artifacts** section.
4. Download `labha-browser-android-apk`.
5. Extract the ZIP file to access the APK files.

**Note:** GitHub Actions artifacts are available only after the workflow completes successfully and are retained for a limited period. The APK is not currently linked as a permanent GitHub Release download.

## ⚙️ Desktop Commands

| Command | Description |
|---|---|
| `npm run dev` | Start desktop development mode |
| `npm run build` | Build the desktop application |
| `npm start` | Launch production build |
| `npm test` | Run automated tests |
| `npm run qa` | Run typecheck, tests, and production build |
| `npm run dist:win` | Build Windows installer |
| `npm run dist:linux` | Build Linux packages |
| `npm run dist:mac` | Build macOS packages |

## ⌨️ Desktop Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl + T` | Open a new tab |
| `Ctrl + W` | Close current tab |
| `Ctrl + L` | Focus address bar |
| `Ctrl + R` | Reload current page |

## 📁 Project Structure

```text
labha-bowser/
│
├── android/
│   ├── app/
│   │   └── src/main/
│   │       ├── java/com/labhabrowser/app/
│   │       │   ├── MainActivity.kt
│   │       │   ├── TabManager.kt
│   │       │   ├── BrowserDatabase.kt
│   │       │   ├── ContentBlocker.kt
│   │       │   └── AndroidLabhaBridge.kt
│   │       └── assets/chrome/
│   ├── build.gradle.kts
│   └── settings.gradle.kts
│
├── electron/
│   ├── browser/
│   ├── security/
│   ├── main.ts
│   ├── navigation.ts
│   ├── preload.ts
│   └── shared.ts
│
├── src/
│   ├── components/
│   ├── styles/
│   └── App.tsx
│
├── docs/
├── website/
├── tests/
├── .github/workflows/
│   ├── android-apk.yml
│   └── release.yml
├── package.json
├── package-lock.json
├── SECURITY.md
└── RELEASE_NOTES.md
```

## 🔐 Security & Privacy

Labha Browser uses a security-conscious architecture:

- Context-isolated desktop renderer.
- Node.js integration disabled in the desktop renderer.
- Narrowly scoped preload communication.
- Main-process-controlled desktop IPC operations.
- Android native bridge for app-to-browser communication.
- Local browser data storage.

Security architecture is subject to ongoing testing and review. It does not constitute an independent security audit.

## 📚 Documentation

- [Installation Guide](docs/INSTALLATION.md)
- [Release Notes](RELEASE_NOTES.md)
- [Maintenance Guide](docs/MAINTENANCE.md)
- [Security Policy](SECURITY.md)
- [Android APK workflow](.github/workflows/android-apk.yml)

## 👨‍💻 Project Developers

<table>
<tr>
<td align="center" width="50%">

### Darshan PL

**Project Developer**

Product Development & Architecture

</td>
<td align="center" width="50%">

### Naqeeb

**Project Developer**

Software Development & Implementation

</td>
</tr>
</table>

**Project:** Labha Browser  
**Version:** 1.0.0  
**Platforms:** Desktop & Android

## 🚀 Project Roadmap

- [x] Electron desktop foundation
- [x] Chromium-backed desktop browsing
- [x] Native Android project structure
- [x] Kotlin Android browser implementation
- [x] Android APK build workflow configuration
- [ ] Complete quality assurance
- [ ] Verify Android APK build and install on devices
- [ ] Cross-platform release validation
- [ ] Publish signed Android APK and desktop installers

## 🤝 Contributions

Contributions, bug reports, suggestions, and improvements are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Implement your changes.
4. Test your changes.
5. Submit a Pull Request.

## 📬 Project Repository

<p align="center">
  <a href="https://github.com/dar2006sh8an13/labha-bowser">
    <img src="https://img.shields.io/badge/GitHub-Labha%20Browser-181717?style=for-the-badge&logo=github" alt="GitHub Repository"/>
  </a>
  <a href="https://github.com/dar2006sh8an13/labha-bowser/actions/workflows/android-apk.yml">
    <img src="https://img.shields.io/badge/Android-APK%20Build-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android APK workflow"/>
  </a>
</p>

<p align="center">
  <strong>LABHA BROWSER</strong><br/>
  Built with ❤️ by Darshan PL & Naqeeb.
  <br/><br/>
  <em>Simple Browsing. Better Experience.</em>
</p>
