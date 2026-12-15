# 🌐 Labha Browser

### A Lightweight. Modern. Privacy-Focused Desktop Browser.

\<p align="center">
&#x20; \<strong>Browse the web. Experience simplicity. Stay in control.\</strong>
\</p>

\<p align="center">
&#x20; \<img src="[https://img.shields.io/badge/Version-1.0.0-2563EB?style=for-the-badge&logo=github](https://img.shields.io/badge/Version-1.0.0-2563EB?style=for-the-badge\&logo=github)" alt="Version"/>
&#x20; \<img src="[https://img.shields.io/badge/Electron-Desktop-47848F?style=for-the-badge&logo=electron](https://img.shields.io/badge/Electron-Desktop-47848F?style=for-the-badge\&logo=electron)" alt="Electron"/>
&#x20; \<img src="[https://img.shields.io/badge/React-UI-61DAFB?style=for-the-badge&logo=react](https://img.shields.io/badge/React-UI-61DAFB?style=for-the-badge\&logo=react)" alt="React"/>
&#x20; \<img src="[https://img.shields.io/badge/TypeScript-Development-3178C6?style=for-the-badge&logo=typescript](https://img.shields.io/badge/TypeScript-Development-3178C6?style=for-the-badge\&logo=typescript)" alt="TypeScript"/>
\</p>

---

## ✨ About Labha Browser

**Labha Browser** is a lightweight desktop web browser developed using Electron, React, TypeScript, and Vite.

It delivers a clean browsing experience with Chromium-powered website rendering, intuitive navigation, multiple tabs, and a security-conscious architecture.

> 🚀 Our mission is to make everyday web browsing simple, fast, lightweight, and secure.

## 🎨 Key Features

\<table>
\<tr>
\<td width="50%">

### 🌍 Web Browsing

- Chromium-powered rendering
- Website navigation
- Address bar and search
- HTTPS-first domain navigation
- Loading indicators

\</td>
\<td width="50%">

### 📑 Tab Management

- Multiple browser tabs
- Create and close tabs
- Google new-tab page
- New-window links open in tabs
- Keyboard shortcuts

\</td>
\</tr>
\<tr>
\<td width="50%">

### 🔒 Security Architecture

- Context isolation
- Scoped preload API
- Secure IPC communication
- Main-process security controls

\</td>
\<td width="50%">

### ⚡ Development

- Electron desktop framework
- React interface
- TypeScript codebase
- Vite development server
- Automated tests and builds

\</td>
\</tr>
\</table>

## 🛠️ Technology Stack

| Technology | Purpose                       |
| ---------- | ----------------------------- |
| Electron   | Desktop application framework |
| Chromium   | Website rendering engine      |
| React.js   | User interface                |
| TypeScript | Type-safe development         |
| Vite       | Development and build tooling |
| Node.js    | Runtime environment           |
| npm        | Package management            |

## 🖥️ Platform Packages

| Platform | Package Format |
| -------- | -------------- |
| Windows  | NSIS Installer |
| Linux    | AppImage / DEB |
| macOS    | DMG / ZIP      |

*Platform support is subject to successful builds and testing.*

## 📦 Installation & Setup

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

### 4. Start the application

```bash
npm run dev
```

Labha Browser should now launch in development mode.

## ⚙️ Available Commands

| Command              | Description                                |
| -------------------- | ------------------------------------------ |
| `npm run dev`        | Start development mode                     |
| `npm run build`      | Build the application                      |
| `npm start`          | Launch production build                    |
| `npm test`           | Run automated tests                        |
| `npm run qa`         | Run typecheck, tests, and production build |
| `npm run dist:win`   | Build Windows installer                    |
| `npm run dist:linux` | Build Linux packages                       |
| `npm run dist:mac`   | Build macOS packages                       |

## ⌨️ Keyboard Shortcuts

| Shortcut   | Action              |
| ---------- | ------------------- |
| `Ctrl + T` | Open a new tab      |
| `Ctrl + W` | Close current tab   |
| `Ctrl + L` | Focus address bar   |
| `Ctrl + R` | Reload current page |

## 📁 Project Structure

```text
labha-bowser/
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
│   ├── INSTALLATION.md
│   └── MAINTENANCE.md
│
├── website/
│   └── index.html
│
├── tests/
├── package.json
├── package-lock.json
├── vite.config.mts
├── SECURITY.md
└── RELEASE_NOTES.md
```

## 🔐 Security & Privacy

Labha Browser uses a security-conscious Electron architecture:

- Context-isolated renderer.
- Node.js integration disabled in the renderer.
- Narrowly scoped preload communication.
- Main-process-controlled IPC operations.

Security architecture is subject to ongoing testing and review. It does not constitute an independent security audit.

## 📚 Documentation

- [Installation Guide](docs/INSTALLATION.md)
- [Release Notes](RELEASE_NOTES.md)
- [Maintenance Guide](docs/MAINTENANCE.md)
- [Security Policy](SECURITY.md)

## 👨‍💻 Project Developers

\<table>
\<tr>
\<td align="center" width="50%">

### Darshan PL

**Project Developer**

Product Development & Architecture

\</td>
\<td align="center" width="50%">

### Naqeeb

**Project Developer**

Software Development & Implementation

\</td>
\</tr>
\</table>

**Project:** Labha Browser
**Version:** 1.0.0
**Category:** Desktop Web Browser

## 🚀 Project Roadmap

- [x] Electron desktop foundation
- [x] Chromium-backed browsing
- [x] Tab and navigation management
- [x] Secure preload architecture
- [ ] Complete quality assurance
- [ ] Cross-platform release validation
- [ ] Production release
- [ ] Future Android application

## 🤝 Contributions

Contributions, bug reports, suggestions, and improvements are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Implement your changes.
4. Test your changes.
5. Submit a Pull Request.

## 📬 Project Repository

\<p align="center">   \<a href="[https://github.com/dar2006sh8an13/labha-bowser](https://github.com/dar2006sh8an13/labha-bowser)">     \<img src="[https://img.shields.io/badge/GitHub-Labha%20Browser-181717?style=for-the-badge&logo=github](https://img.shields.io/badge/GitHub-Labha%20Browser-181717?style=for-the-badge\&logo=github)" alt="GitHub Repository"/>   \</a> \</p>

\<p align="center">   \<strong>LABHA BROWSER\</strong>\<br/>   Built with ❤️ by Darshan PL & Naqeeb.   \<br/>\<br/>   \<em>Simple Browsing. Better Experience.\</em> \</p>
