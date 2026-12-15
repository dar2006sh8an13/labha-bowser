# 🌐 Labha Browser

### A Lightweight, Secure & Modern Desktop Web Browser

**Labha Browser** is a lightweight desktop web browser built using **Electron, React, TypeScript, and Vite**. It provides a clean browsing experience with Chromium-powered website rendering, tab management, navigation controls, and a security-focused architecture.

Designed for simplicity, performance, and privacy, Labha Browser aims to deliver an accessible browsing experience across Windows, Linux, and macOS.

---

## ✨ Features

### 🌍 Web Browsing
- Chromium-powered website rendering.
- Multi-tab browsing.
- New tabs open Google by default.
- Smart address bar with search support.
- Automatic HTTPS for bare domains.
- Search queries handled through the default search engine.
- Website loading indicators.
- In-browser error pages for failed navigation.

### 🧭 Navigation Controls
- Back and forward navigation.
- Reload current website.
- Open and close tabs.
- Automatically open new-window links in browser tabs.
- Keyboard shortcuts for faster navigation.

### 🔐 Security Architecture
- Context-isolated renderer process.
- Disabled Node.js integration in the renderer.
- Sandboxed browser configuration.
- Narrowly scoped preload API.
- Controlled communication between the renderer and Electron main process.

### ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl + T` | Open a new tab |
| `Ctrl + W` | Close current tab |
| `Ctrl + L` | Focus address bar |
| `Ctrl + R` | Reload current page |

---

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| Electron | Desktop application framework |
| Chromium | Website rendering engine |
| React | User interface |
| TypeScript | Type-safe development |
| Vite | Development and build tooling |
| Node.js | JavaScript runtime |
| npm | Package management |

---

## 📋 System Requirements

Before installing Labha Browser, ensure that you have:

- Node.js **22.12 or newer**
- npm
- Git (recommended)

Check your installed versions:

```bash
node --version
npm --version
git --version
```

---

## 🚀 Installation & Setup

### 1. Clone the Repository

```bash
git clone https://github.com/dar2006sh8an13/labha-bowser.git
```

### 2. Navigate to the Project

```bash
cd labha-bowser
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Start Development

```bash
npm run dev
```

Labha Browser will launch in development mode.

---

## ⚙️ Available Commands

| Command | Description |
|---|---|
| `npm run dev` | Start development server and launch the desktop browser |
| `npm run build` | Build Electron processes and production renderer |
| `npm start` | Launch the production build |
| `npm test` | Run the test suite |
| `npm run qa` | Run type checking, tests, and production build |
| `npm run dist:win` | Generate Windows NSIS installer and unpacked package |
| `npm run dist:linux` | Generate Linux AppImage and DEB packages |
| `npm run dist:mac` | Generate macOS DMG and ZIP packages |

---

## 📁 Project Structure

```text
labha-bowser/
│
├── electron/
│   ├── browser/
│   │   └── Chromium-backed tab management
│   │
│   ├── security/
│   │   └── Main-process IPC registration
│   │
│   ├── main.ts
│   │   └── Electron main process
│   │
│   ├── navigation.ts
│   │   └── Address and search resolution
│   │
│   ├── preload.ts
│   │   └── Secure renderer bridge
│   │
│   └── shared.ts
│       └── Shared IPC types
│
├── src/
│   ├── components/
│   ├── styles/
│   ├── store/
│   └── App.tsx
│
├── docs/
│   ├── INSTALLATION.md
│   └── MAINTENANCE.md
│
├── website/
│   └── index.html
│
├── .github/
│   └── workflows/
│
├── SECURITY.md
├── RELEASE_NOTES.md
├── package.json
├── package-lock.json
└── README.md
```

---

## 🧪 Testing & Quality Assurance

Run the complete quality assurance process:

```bash
npm run qa
```

This command runs:

1. TypeScript type checking.
2. Automated test suite.
3. Production build.

Run individual tests:

```bash
npm test
```

**Note:** Successful execution of these commands is required before declaring a release ready.

---

## 📦 Building Installers

Labha Browser supports platform-specific packaging configurations.

| Platform | Output |
|---|---|
| Windows | NSIS installer |
| Linux | AppImage and DEB |
| macOS | DMG and ZIP |

Build for Windows:

```bash
npm run dist:win
```

Build for Linux:

```bash
npm run dist:linux
```

Build for macOS:

```bash
npm run dist:mac
```

Platform-specific builds should be tested on their target operating systems before distribution.

---

## 📚 Documentation

- [Installation Guide](docs/INSTALLATION.md)
- [Release Notes](RELEASE_NOTES.md)
- [Maintenance & Versioning Guide](docs/MAINTENANCE.md)
- [Security Policy](SECURITY.md)
- [Official Website](website/index.html)

---

## 🔒 Privacy & Security

Labha Browser follows a security-focused Electron architecture.

- Isolated renderer and main processes.
- Restricted renderer access to Node.js APIs.
- Sandboxed browser configuration.
- Controlled IPC communication through preload.
- Local browser data management.

For security-related concerns, please follow the reporting instructions in [SECURITY.md](SECURITY.md).

---

## 🗺️ Development Roadmap

- [x] Electron desktop foundation
- [x] Chromium-backed browsing
- [x] Tab and navigation management
- [x] Secure preload architecture
- [ ] Final quality assurance
- [ ] Cross-platform installer validation
- [ ] Production release

---

## 🤝 Contributing

Contributions, suggestions, and bug reports are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Run the test suite.
5. Submit a pull request.

Please follow the existing code structure and security practices.

---

## 📄 License

Please refer to the repository's license file for licensing and distribution terms.

---

## 👨‍💻 Project

**Labha Browser**

Built with Electron, React, TypeScript, and Chromium.

**GitHub Repository:**  
https://github.com/dar2006sh8an13/labha-bowser

---

<p align="center">

**LABHA BROWSER**

*Simple. Lightweight. Secure.*

</p>
