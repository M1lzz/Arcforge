# Arcforge Browser 16.0

Electron-based desktop browser for Windows x64.

## Run locally

```bash
npm install
npm start
```

## Build Windows installer

```bash
npm run dist
```

The installer is generated in `release/` as an NSIS `.exe` package. A GitHub Actions workflow also builds it on pushes to `main` and on manual dispatch.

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