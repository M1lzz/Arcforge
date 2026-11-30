# Arcforge Browser 16.0

Electron-based desktop browser for Windows x64.

## Download and install (Windows)

1. Open the repository's [Actions](https://github.com/M1lzz/Arcforge/actions) page.
2. Select the latest successful **Build Arcforge Windows installer** workflow run (green check mark).
3. Scroll to **Artifacts** and download **Arcforge-Windows-Installer**.
4. Open the downloaded ZIP archive and extract `Arcforge-Setup-16.0.0-x64.exe`.
5. Run the EXE and follow the installation wizard. Choose an installation folder if prompted.
6. Launch **Arcforge** from the desktop shortcut or Start menu.

**Windows security notice:** this installer is currently unsigned. Windows SmartScreen may show a warning. Only continue if you downloaded the installer from this official repository and are comfortable running unsigned software. Do not disable Windows security globally.

## Build from source

Requirements: Windows x64, Node.js 22 or later, and npm.

```bash
npm install
npm start
```

To create the Windows installer locally:

```bash
npm run dist
```

The installer is generated in `release/` as an NSIS `.exe` package. GitHub Actions also builds it on pushes to `main` and on manual workflow dispatch. The generated artifact is named **Arcforge-Windows-Installer**.

## Features

- Tabbed browsing with Chromium webviews
- Tracker request filtering
- Third-party cookie restrictions
- Do Not Track and Global Privacy Control request signals
- Optional clearing of browser storage and cache on exit
- Per-request permission prompts
- Encrypted storage for a VPN subscription string (this stores credentials only; it does not provide a VPN tunnel)

## Notes

The project is an Electron browser shell. Review privacy behavior and permissions before relying on it for sensitive browsing. The Windows installer is unsigned unless a code-signing certificate is configured.
