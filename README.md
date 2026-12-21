# WaveDrop

A minimal, ambient-glow, cross-platform file sharing prototype built for **Android, Windows, macOS, and iOS**.

## What's Inside
- **Interactive UI Prototype (`src/`)** — Built with React 19, TypeScript, Tailwind CSS v4, and `motion` (`motion/react`).
  - **Receive** screen with breathing radial blue aura and minimal floating `[ Receive | Send ]` pill toggle (no History tab).
  - **Top-right vertical three-dot (`⋮`) menu** housing **Settings**, **Trusted devices**, **Network status**, and **Light / Dark appearance**.
  - **Gallery Share Sheet flow** showing **WaveDrop** and direct-share peer bubbles right inside the share sheet, launching straight into the Send picker with selected photos pre-loaded.
  - **AirDrop-style connecting glow / pulse** morphing into a blurred photo preview card with circular SVG progress ring, optional SAS match code for untrusted peers, and emerald completion settle.
- **Full Architecture & Implementation Plan (`docs/PLAN.md`)** — Transport tiers (`mDNS` / `QUIC TLS 1.3` / `QR Direct` / `WebRTC E2EE`), security model, OS share sheet integrations, platform constraints, and 5-phase roadmap.

## Design Assets
- **FigJam Workflows & Architecture:** https://www.figma.com/board/S9umrt2ZIhNvYwxE0N4XLs
- **Figma UI Design File:** https://www.figma.com/design/zm9CyD7EFBY6UbCZdIrZa1

## Android Test APK
Every push to `main` automatically builds **`WaveDrop-debug.apk`** via GitHub Actions (`.github/workflows/build-apk.yml`) with **native Android Gallery Share Sheet** support (`ACTION_SEND` & `ACTION_SEND_MULTIPLE`).

- **Latest APK Download:** https://github.com/PraveenHutson/wavedrop/releases/tag/android-latest
- **CI Build Logs & Artifacts:** https://github.com/PraveenHutson/wavedrop/actions

## Run Locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```
