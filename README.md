# 🌐 Labha Browser

### A Lightweight. Modern. Privacy-Focused Desktop Browser.

\<p align="center">   \<strong>Browse the web. Experience simplicity. Stay in control.\</strong> \</p>

\<p align="center">   \<img src="[https://img.shields.io/badge/Version-1.0.0-2563EB?style=for-the-badge&logo=github](https://img.shields.io/badge/Version-1.0.0-2563EB?style=for-the-badge\&logo=github)" alt="Version 1.0.0"/>   \<img src="[https://img.shields.io/badge/Electron-Desktop-47848F?style=for-the-badge&logo=electron&logoColor=white](https://img.shields.io/badge/Electron-Desktop-47848F?style=for-the-badge\&logo=electron\&logoColor=white)" alt="Electron"/>   \<img src="[https://img.shields.io/badge/React-UI-61DAFB?style=for-the-badge&logo=react&logoColor=black](https://img.shields.io/badge/React-UI-61DAFB?style=for-the-badge\&logo=react\&logoColor=black)" alt="React"/>   \<img src="[https://img.shields.io/badge/TypeScript-Development-3178C6?style=for-the-badge&logo=typescript&logoColor=white](https://img.shields.io/badge/TypeScript-Development-3178C6?style=for-the-badge\&logo=typescript\&logoColor=white)" alt="TypeScript"/>   \<img src="[https://img.shields.io/badge/License-MIT-green?style=for-the-badge](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)" alt="License"/> \</p>

---

## ✨ About Labha Browser

**Labha Browser** is a lightweight desktop web browser developed using Electron, React, TypeScript, and Vite.

It provides a clean browsing experience with Chromium-powered website rendering, intuitive navigation, multiple tabs, and privacy-focused architecture.

The application uses a secure communication bridge between the Electron main process and renderer through a context-isolated preload API.

> 🚀 Our goal is to make everyday web browsing simple, fast, lightweight, and secure.

---

## 🎨 Features

\<table> \<tr> \<td width="50%">

### 🌍 Web Browsing

- Chromium-powered website rendering
- Fast website navigation
- Address bar and search
- HTTPS-first domain navigation
- Loading indicators

\</td> \<td width="50%">

### 📑 Tab Management

- Open multiple tabs
- Create and close tabs
- New tab opens Google
- New-window links open in tabs
- Keyboard shortcuts

\</td> \</tr> \<tr> \<td width="50%">

### 🔒 Security Architecture

- Context isolation
- Narrowly scoped preload API
- Secure IPC communication
- Main-process security controls

\</td> \<td width="50%">

### ⚡ Developer Experience

- Electron application
- React-based interface
- TypeScript codebase
- Vite development server
- Automated testing and builds

\</td>
\</tr>
\</table>

---

## 🛠️ Technology Stack

| Technology | Purpose                       |
| ---------- | ----------------------------- |
| Electron   | Desktop application framework |
| Chromium   | Website rendering engine      |
| React.js   | User interface                |
| TypeScript | Type-safe development         |
| Vite       | Development and build tooling |
| Node.js    | Development runtime           |
| npm        | Package management            |

---

## 🖥️ Supported Platforms

| Platform | Package        |
| -------- | -------------- |
| Windows  | NSIS Installer |
| Linux    | AppImage / DEB |
| macOS    | DMG / ZIP      |

*Platform packages should be considered supported only after successful builds and device testing.*

---

## 📦 Installation & Setup

### Prerequisites

Install the following before starting:

- Node.js 22.12 or newer
- npm
- Git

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

### 4. Start Labha Browser

```bash
npm run dev
```

Your Labha Browser desktop application should launch.

---

## ⚙️ Available Commands

| Command              | Description                                |
| -------------------- | ------------------------------------------ |
| `npm run dev`        | Start development mode                     |
| `npm run build`      | Build the application                      |
| `npm start`          | Launch production build                    |
| `npm test`           | Run automated tests                        |
| `npm run qa`         | Run typecheck, tests, and production build |
| `npm run dist:win`   | Generate Windows installer                 |
| `npm run dist:linux` | Generate Linux packages                    |
| `npm run dist:mac`   | Generate macOS packages                    |

---

## ⌨️ Keyboard Shortcuts

| Shortcut   | Action              |
| ---------- | ------------------- |
| `Ctrl + T` | Open a new tab      |
| `Ctrl + W` | Close current tab   |
| `Ctrl + L` | Focus address bar   |
| `Ctrl + R` | Reload current page |

---

## 📁 Project Structure

```text
labha-bowser/
│
├── electron/
│   ├── browser/
│   │   └── Tab management
│   │
│   ├── security/
│   │   └── Main-process IPC registration
│   │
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

---

## 🔐 Security & Privacy

Labha Browser follows a security-conscious Electron architecture:

- Context-isolated renderer.
- Node.js integration disabled in the renderer.
- Narrowly scoped preload communication.
- Main-process-controlled IPC operations.

Security features are subject to ongoing testing and review. These design measures should not be interpreted as a completed independent security audit.

---

## 📚 Documentation

| Resource           | Description                         |
| ------------------ | ----------------------------------- |
| Installation Guide | Setup for Windows, Linux, and macOS |
| Release Notes      | Version information                 |
| Maintenance Guide  | Maintenance and versioning          |
| Security Policy    | Security reporting guidelines       |

---

## 👨‍💻 Project Developers

\<table>
\<tr>
\<td align="center" width="50%">
\<strong>Darshan PL\</strong>\<br/>
Project Developer\<br/>
Product Development & Architecture
\</td>
\<td align="center" width="50%">
\<strong>Naqeeb\</strong>\<br/>
Project Developer\<br/>
Software Development & Implementation
\</td>
\</tr>
\</table>

**Project:** Labha Browser
**Version:** 1.0.0
**Category:** Desktop Web Browser

---

## 🚀 Project Roadmap

- [x] Electron desktop foundation
- [x] Chromium-backed browsing
- [x] Tab and navigation management
- [x] Secure preload architecture
- [ ] Complete quality assurance
- [ ] Cross-platform release validation
- [ ] Production release
- [ ] Future Android application

---

## 🤝 Contributions

Contributions, bug reports, suggestions, and improvements are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Implement your changes.
4. Test your changes.
5. Submit a Pull Request.

---

## 📬 Project Repository

\<p align="center">
&#x20; \<a href="[https://github.com/dar2006sh8an13/labha-bowser](https://github.com/dar2006sh8an13/labha-bowser)">
&#x20;   \<img src="[https://img.shields.io/badge/GitHub-Labha%20Browser-181717?style=for-the-badge&logo=github](https://img.shields.io/badge/GitHub-Labha%20Browser-181717?style=for-the-badge\&logo=github)" alt="GitHub Repository"/>
&#x20; \</a>
\</p>

\<p align="center">
&#x20; \<strong>LABHA BROWSER\</strong>\<br/>
&#x20; Built with ❤️ by Darshan PL & Naqeeb.
&#x20; \<br/>\<br/>
&#x20; \<em>Simple Browsing. Better Experience.\</em>
\</p>
