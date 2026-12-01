# Arcforge Browser

Arcforge is available for **Windows** and **Android**. Choose the installation guide for your device below.

## Download and install

### Windows

1. Open the [GitHub Actions page](https://github.com/M1lzz/Arcforge/actions).
2. Select the latest successful **Build Arcforge Windows installer** workflow run (green check mark).
3. Scroll to **Artifacts** and download **Arcforge-Windows-Installer**.
4. Open the downloaded ZIP archive and extract `Arcforge-Setup-16.0.0-x64.exe`.
5. Run the EXE and follow the installation wizard. Choose an installation folder if prompted.
6. Launch **Arcforge** from the desktop shortcut or Start menu.

**Windows security notice:** this installer is currently unsigned. Windows SmartScreen may show a warning. Only continue if you downloaded the installer from this official repository and are comfortable running unsigned software. Do not disable Windows security globally.

### Android

1. Open the [Arcforge Android Releases page](https://github.com/M1lzz/Arcforge/releases/tag/android-v1.0.0).
2. Under **Assets**, tap `app-debug.apk` to download the installer.
3. Open the downloaded APK file.
4. If Android asks, allow your browser or file manager to install apps from this source for this installation.
5. Tap **Install**, then open **Arcforge**.

**Android requirements:** Android 8.0 (API 26) or newer.

## Build from source

### Windows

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

### Android

The Android project is in the `android/` directory and is built with Gradle. GitHub Actions builds the debug APK and publishes it to the [Android Releases page](https://github.com/M1lzz/Arcforge/releases/tag/android-v1.0.0).

## Features

- Tabbed browsing with Chromium webviews
- Restore the previous tab session after restarting the browser
- Keyboard shortcuts: `Ctrl+T` (new tab), `Ctrl+W` (close tab), `Ctrl+Shift+T` (reopen closed tab), `Ctrl+L` (focus address bar), `Ctrl+R` (reload), `Ctrl+Tab` / `Ctrl+Shift+Tab` (switch tabs), and `Alt+Left` / `Alt+Right` (back / forward)
- Quick notes on the start page, saved locally on the device
- Custom themes, wallpapers, accent colors, widgets, and shortcut links
- Optional Spotify playback controls (requires Spotify setup; playback features may require Premium)
- Tracker request filtering
- Third-party cookie restrictions
- Do Not Track and Global Privacy Control request signals
- Optional clearing of browser storage and cache on exit
- Per-request permission prompts
- Encrypted storage for a VPN subscription string (this stores credentials only; it does not provide a VPN tunnel)

## Notes

The project is a browser shell. Review privacy behavior and permissions before relying on it for sensitive browsing. The Windows installer is unsigned unless a code-signing certificate is configured.
