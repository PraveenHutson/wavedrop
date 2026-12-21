# Cross-Platform AirDrop Plan ("WaveDrop")

A complete blueprint for building a fast, private, zero-setup file & text sharing app across **Android, Windows, macOS, and iOS (iPhone)** — before creating the FigJam workflow diagrams and Figma UI design.

> [!NOTE]
> **Why we can't use Apple's native AirDrop protocol directly:** Apple AirDrop relies on **AWDL** (Apple Wireless Direct Link), a closed proprietary Wi-Fi + BLE protocol unavailable to Android, Windows, or third-party iOS apps. Like **LocalSend**, **PairDrop**, and **Blip**, this app uses its own open, encrypted peer-to-peer protocol that works seamlessly across all four operating systems.

---

## 1. Product Goals & Non-Goals

| Goal | Target |
|---|---|
| **Cross-platform parity** | Send & receive seamlessly across every pair in the **4×4 matrix** (Android, Windows, macOS, iOS) |
| **Speed on local Wi-Fi** | ≥ 60 MB/s on Wi-Fi 6 LAN; no file-size cap; zero cloud upload on LAN |
| **Zero-account start** | Works immediately on first launch with no login required |
| **Privacy & security** | End-to-end encrypted (TLS 1.3 + Ed25519 identity + SHA-256 verification) |
| **OS-native convenience** | Share Sheets / Share Extensions, drag-and-drop tray app, clipboard sync |
| **Resilience** | Chunked resumable transfers + QR/relay fallback when Wi-Fi blocks peer discovery |

**Explicit Non-Goals for v1:** Full cloud drive backup, multi-device file sync/mirroring (Syncthing-style), or interoperating directly with Apple's native AirDrop toggle.

---

## 2. Recommended Architecture & Tech Stack

### Core Engine + Adaptive UI (Recommended)

```mermaid
flowchart LR
    subgraph UI ["Adaptive UI Layer (Flutter)"]
        iOS["iOS App + Share Ext"]
        AND["Android App + Share Sheet"]
        MAC["macOS App + Menu Bar"]
        WIN["Windows App + Tray"]
    end

    subgraph Bridge ["FFI Bridge (flutter_rust_bridge)"]
        API["Typed Async API + Progress Streams"]
    end

    subgraph Core ["Shared Engine (Rust: drop-core)"]
        DISC["Discovery (mDNS / UDP / BLE / QR)"]
        SEC["Identity & mTLS (Ed25519 + rustls)"]
        TRANS["Transport (QUIC/HTTP3 + WebRTC fallback)"]
        IO["Chunked File I/O + BLAKE3/SHA-256"]
        STORE["Local SQLite (History & Trusted Peers)"]
    end

    UI --> Bridge --> Core
```

### Stack Comparison

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| **Flutter UI + Rust `drop-core`** | Single UI codebase across all 4 OSes; fast native-speed Rust networking & crypto; proven by LocalSend-class apps | Slight extra setup for iOS/macOS Share Extensions & Windows Firewall helper | **Recommended** |
| **Full Native (SwiftUI + Compose + WinUI 3) + Rust UniFFI** | 100% OS-native look & animations | 3× UI engineering effort and maintenance | Best later if team scales |
| **Tauri (Web UI + Rust)** | Great on Windows/macOS, tiny desktop binaries | Mobile Share Extensions & background service polish are less mature | Better for desktop-only |

---

## 3. Discovery, Transport & Fallback Strategy

A reliable AirDrop clone succeeds by picking the fastest available path automatically and falling back gracefully when routers or OS sandboxes block peer-to-peer traffic.

| Tier | Condition | Discovery | Transport | Speed / Latency |
|---|---|---|---|---|
| **Tier 1 (Primary)** | Same Wi-Fi / LAN | mDNS / Bonjour (`_wavedrop._tcp.local.`) + UDP multicast beacon fallback | **QUIC / HTTPS over TLS 1.3** (direct LAN IP) | 50–200+ MB/s, < 2s discovery |
| **Tier 2 (Direct / Offline)** | No shared router | **QR Code** (encodes ephemeral IP, port, token, cert fingerprint) | Wi-Fi Direct / SoftAP (Android ↔ Desktop) or Personal Hotspot bridge (iOS) | 20–100 MB/s, offline |
| **Tier 3 (Remote / AP Isolation)** | Public Wi-Fi, VPN, or different networks | Lightweight WebSocket signaling room (6-digit code / QR) | **WebRTC DataChannel** (STUN direct, E2EE TURN relay fallback) | Network-limited, works anywhere |

> [!TIP]
> **Optional Phase 2 enhancement — BLE Proximity Beacon:** Broadcast a rotating 4-byte anonymous hash + device capability flag over Bluetooth Low Energy to detect nearby devices even before joining the same subnet, then hand off the heavy data transfer to Wi-Fi / LAN.

### Protocol Handshake (Summary)
0. **Optional "Bring Devices Together" Tap Shortcut (AirDrop / NameDrop style):**
   - **Android ↔ Android:** Uses **NFC Host Card Emulation (`WaveDropHceService`, AID `F05741564544524F50`) + `NfcAdapter.enableReaderMode`** to exchange `{ id, name, ip, port }` in `< 50ms` when two phones tap together — triggering haptic vibration + AirDrop shockwave bloom and automatically starting Wi-Fi transfer if photos are staged (no need to keep phones touching after handshake!).
   - **Fallback without NFC:** Ultra-close **BLE RSSI proximity** (`RSSI >= -48 dBm`) detects phones held a few centimeters apart.
   - **Platform note:** Third-party iOS apps cannot use raw peer-to-peer NFC HCE like Apple AirDrop/NameDrop, so iOS uses **BLE close proximity + Wi-Fi mDNS + QR code**; Windows/macOS use **Wi-Fi mDNS/UDP + BLE + QR**.
1. **Announce:** Broadcast ephemeral ID, device nickname, OS type, device form factor, port, and protocol version (shown cleanly in **both** `Send` and the bottom of `Receive`).
2. **Connect & Authenticate:** Open mutual-TLS 1.3 connection; exchange Ed25519 public key and self-signed cert fingerprint.
3. **Offer Metadata:** Sender transmits file list (name, MIME type, byte size, optional tiny blurred thumbnail) — **no file bytes sent yet**.
4. **Consent Gate:**
   - If sender is in **Trusted Devices** *and* auto-accept is enabled → start immediately.
   - Otherwise → show incoming request prompt with **4-digit SAS verification code** (first-time pairing) and `Decline` / `Accept` / `Accept & Trust`.
5. **Stream & Resume:** Send files in **4 MB chunks** with sequence numbers and bitfield ACK tracking. If Wi-Fi drops, reconnect and request only missing chunks.
6. **Verify & Commit:** Compute incremental **SHA-256** (or BLAKE3) checksum, verify against manifest, atomically rename `.part` file into destination folder, and log to local history.

---

## 4. Security & Trust Model

- **Identity:** Device-unique Ed25519 keypair generated on first launch; stored in **iOS Keychain**, **Android Keystore**, **macOS Keychain**, and **Windows DPAPI / Credential Manager**.
- **Transport Encryption:** Mandatory **TLS 1.3** on LAN, Direct, and WebRTC DataChannels (even if a TURN relay is used, the relay only sees encrypted ciphertext).
- **Visibility Modes (matching AirDrop ergonomics):**
  - **Off (Stealth):** Stops announcing; ignores discovery pings.
  - **Trusted Only:** Visible and reachable only by paired devices.
  - **Everyone (10 min auto-revert):** Temporarily visible to any nearby device, automatically falls back to *Trusted Only* or *Off* after 10 minutes to prevent spam.
- **Anti-Spam & Safety:**
  - Rate limit incoming offers per IP/peer.
  - Filename sanitization (strip path traversal `../`, reserved Windows names `CON`, `NUL`, control chars).
  - Never auto-execute received files; flag executables (`.exe`, `.dmg`, `.apk`, `.sh`) with a warning badge.
  - Atomic temp writes + free-disk-space pre-check before accepting.

---

## 5. Platform-Specific Engineering Constraints

| Platform | Critical Constraint | Required Solution |
|---|---|---|
| **iOS (iPhone)** | Background suspension pauses sockets after ~30s; strict sandbox; requires local network permission | Keep screen awake toggle + **Live Activity / Dynamic Island** progress; `NSLocalNetworkUsageDescription` + `NSBonjourServices`; **Share Extension** (`UIActivityViewController`); save to Photos (`PHPhotoLibrary`) or Files |
| **Android** | Aggressive Doze/battery killers; Scoped Storage; Android 12/13+ granular Nearby/BT permissions | **Foreground Service** (`connectedDevice` / `dataSync`) with progress notification; `ACTION_SEND` / `ACTION_SEND_MULTIPLE` Share Sheet; **Quick Settings Tile**; save via `MediaStore` (`Downloads` / `DCIM`) |
| **macOS** | Sequoia (15+) Local Network permission prompt; Gatekeeper requires signing/notarization | **Menu bar popover app** + full window; Finder **Share Extension** + drag-and-drop onto menu bar icon; hardened runtime + notarization |
| **Windows 10/11** | **Windows Firewall** silently blocks inbound LAN discovery/transfer ports; Explorer integration | Installer/first-run helper adds scoped Private/Domain firewall rule; **System Tray** app; Explorer context menu / MSIX Share Target; code signing for SmartScreen |

---

## 6. Information Architecture, Gallery Share & AirDrop-Style Motion Spec

Based on the reference experience (AirDrop / Samsung Quick Share style), WaveDrop uses a **minimal, ambient-glow UI** with **instant native Gallery Share Sheet integration** on every platform.

### 6.1 Native Gallery & OS Share Sheet Integration ("Select → Share → WaveDrop")

When a user selects 1 or multiple photos/videos in their Gallery, Photos app, Files, Finder, or Explorer and taps **Share**, **WaveDrop** appears right in the system share sheet and opens **directly into the nearby device picker** with the selected items pre-loaded (without losing gallery context).

| Platform | How WaveDrop Appears in Share Sheet | Key Implementation Detail |
|---|---|---|
| **Android (Gallery / Google Photos)** | `ACTION_SEND` & `ACTION_SEND_MULTIPLE` intent filters (`image/*`, `video/*`, `*/*`) + **Direct Share Shortcuts** | Uses `ShortcutManagerCompat` so nearby/trusted devices appear as quick-tap bubbles directly inside the share sheet; translucent overlay activity opens right over the Gallery |
| **iOS (Apple Photos / Files)** | Native **iOS Share Extension** (`NSExtensionActivationRule` for images, videos, files, text, URLs) | Shared **App Group** (`group.com.wavedrop.app`) passes file URLs safely; streams via `NSItemProvider` to stay under iOS's ~120 MB Share Extension memory limit |
| **macOS (Photos / Finder)** | Native **macOS Share Extension** + drag-and-drop onto menu bar icon | Launches compact nearby-device popover pre-filled with selected media |
| **Windows 10/11 (Photos / Explorer)** | Windows **Share Target** (MSIX sparse package) + Explorer `"Send with WaveDrop"` context menu | Opens floating hub window with selected files staged immediately |

> [!IMPORTANT]
> **Critical UX detail:** When launched from the Gallery Share Sheet (e.g., 17 photos selected), **skip the Home/Receive screen completely** — jump straight to the **Send to Nearby Devices** sheet with a compact thumbnail preview (`17 items · 52 MB · Edit`), circular nearby peer avatars, and a **`QR code or link`** fallback button.

### 6.2 Connecting Glow, Pulse & AirDrop-Style Animation Spec

Inspired by the reference screenshots, the app uses clean GPU-accelerated animations (`Flutter CustomPainter` + `AnimationController` + optional shader glow) — **zero heavy lag, 60–120 fps**:

| State | Visual Effect | Timing & Feedback |
|---|---|---|
| **Ready to Receive (Idle)** | Soft breathing radial blue aura (`#3B82F6` → `#60A5FA` → transparent) centered behind `"Ready to receive..."` & `"You're visible to everyone nearby while this screen is on"` | 3.2s smooth sine breathing loop (`scale 0.94 → 1.06`, opacity `0.55 → 0.85`) |
| **Device Discovered** | Circular peer avatar pops in with spring scale + subtle ripple ring radiating once | 320ms elastic spring + light haptic tick |
| **Connecting ("AirDrop Glow / Glitch-Pulse")** | Triggered on tap / incoming handshake: concentric shockwave ring expands across the screen, brief **chromatic shimmer / scanline pulse** around the aura and peer avatar, and frosted glass blur bloom before morphing into the transfer card | 600ms bloom + `HapticFeedback.mediumImpact()` (respects OS **Reduce Motion** setting) |
| **Receiving / Sending Active Card** | Full-bleed blurred **preview card** of the incoming photo/video with centered **circular progress ring**, live `%`, `"Receiving..."` / `"Sending..."`, and floating pill **`Cancel`** button | Smooth interpolated progress arc + subtle edge glow tracking throughput |
| **Complete** | Progress ring closes into a crisp emerald checkmark flash + soft aura settle to green for 800ms before returning to idle | Success haptic + OS notification with `"Open in Gallery"` action |

### 6.3 Core Screens & Layout Spec (Minimal Quick-Share Ergonomics)

- **Floating Dual Pill Toggle (Mobile Main Chrome):** Replace heavy multi-tab bars on the primary screen with a single clean floating bottom pill toggle: **`[ ↓ Receive | ↑ Send ]`** (active side filled electric blue `#3B6BFF`). **History is intentionally removed** for a focused, ephemeral AirDrop-like feel. All secondary options (`Settings`, `Trusted devices`, `Network status`, `Theme`) live inside the **vertical three-dot (`⋮`) menu in the top-right corner**.

#### Shared Design System Foundations
- Color tokens (semantic Light + Dark modes: frosted white & soft blue aura for Light; obsidian glass & electric blue/cyan aura for Dark)
- Typography scale (clean geometric sans matching system readability)
- Spacing, corner-radius, elevation, and device/OS badge components (iOS, Android, macOS, Windows)

#### Mobile Screens (iOS & Android — 390×844)
1. **Receive Screen (Idle Aura):** Minimal `"Ready to receive..."` headline, visibility subtitle, breathing radial blue aura glow, top device pill, floating **`[ ↓ Receive | ↑ Send ]`** pill toggle.
2. **Gallery Share Sheet → WaveDrop Entry:** Native system share sheet showing **WaveDrop** icon + Direct Share nearby device bubbles directly after selecting photos (e.g., 17 items selected).
3. **Send — Nearby Devices Sheet:** Top sender pill (`Your Phone`), selected items summary card (`17 photos · 52 MB · Edit`), circular **nearby devices avatar grid** (with OS badge & trusted dot), **`QR code or link`** pill button, *"Share to contacts"* row, and bottom **`[ Receive | Send ]`** pill toggle (`Send` active).
4. **Connecting Glitch-Pulse & Incoming Preview Card:** Expanding radial wave + brief chromatic shimmer/glow connecting state → morphs into the **blurred photo preview card** with centered **circular progress ring (`62%`)**, `"Receiving..."`, and floating pill **`Cancel`** button (plus 4-digit SAS verification code for first-time untrusted senders).
5. **Top-Right Vertical Three-Dot (`⋮`) Menu & Settings Sheet:** Opens a clean floating popover with `Settings` (device name, visibility mode, auto-revert 10m timer, save folder, Light/Dark mode, reduced motion), `Trusted devices`, and `Network status` (mDNS, TLS 1.3, Firewall, WebRTC fallback). No transfer history screen.

#### Desktop Screens (macOS & Windows — 1080×700 + 360×480 Tray Popover)
6. **Desktop Main Hub:** Split workspace — left drag-and-drop zone + quick clipboard send, right nearby devices grid & live transfers queue bar, sidebar navigation.
7. **Menu Bar / System Tray Popover:** Compact instant-send surface showing nearby devices, active transfer progress bar, and visibility toggle without opening the full window.

---

## 7. FigJam Workflows Plan

We will generate **two clean, editable diagrams** in a new FigJam file:
1. **System Architecture Diagram:** Shows iOS/Android/macOS/Windows clients, local discovery & transport (`mDNS`, `QUIC/TLS 1.3`, `QR/Direct`), optional Signaling + STUN/TURN relay for AP-isolated networks, and local SQLite/Keystore storage.
2. **End-to-End Transfer Workflow Flowchart:** Walks from user selecting files → discovery & tier fallback → mTLS + offer metadata → Trusted auto-accept vs user consent & SAS code → chunked streaming + resume loop → SHA-256 verification → save & completion/history.

---

## 8. Phased Implementation Roadmap

| Phase | Timeline | Deliverables | Exit Criteria |
|---|---|---|---|
| **Phase 0: Plan & Design** | Now | Architecture plan, FigJam workflow diagrams, Figma Design System + Mobile & Desktop screens | Approved plan & Figma prototype |
| **Phase 1: Core Engine** | Weeks 1–3 | Rust `drop-core` + CLI test harness (mDNS, TLS 1.3, Ed25519, chunked send/receive, SHA-256) | Send a 2 GB file macOS ↔ Windows CLI at ≥ 60 MB/s with checksum match |
| **Phase 2: Cross-Platform MVP** | Weeks 4–7 | Flutter app wired via `flutter_rust_bridge` across all 4 OSes (aura receive, send grid, `⋮` settings menu) | Full 4×4 OS matrix passes LAN file & text transfer tests |
| **Phase 3: OS Native Polish** | Weeks 8–10 | iOS/macOS Share Extensions, Android Share Sheet & Foreground Service, Windows Firewall rule + tray/context menu, Trusted Devices & QR pairing | Native share works from Photos/Files/Finder/Explorer |
| **Phase 4: Reliability & Fallbacks** | Weeks 11–13 | Resumable chunk recovery, Wi-Fi Direct / Hotspot assist, E2EE WebRTC relay fallback for strict/AP-isolated Wi-Fi | Transfers recover from brief Wi-Fi drops & succeed across separate networks |
| **Phase 5: Launch & Signing** | Weeks 14–16 | Code signing, macOS notarization, Windows SmartScreen signing, App Store / Play Store / MS Store / Homebrew / winget | Public v1.0 release with < 1% transfer failure rate |

---

## 9. Next Step: Verification Matrix (Target for v1.0)
- **4×4 interoperability test:** Every OS sends to and receives from every other OS (Android, Windows, macOS, iOS).
- **Stress & edge cases:** 10 GB 4K video, 500-photo batch, Unicode/emoji filenames, duplicate filename collision (`file (1).jpg`), low disk space abort, mid-transfer Wi-Fi toggle resume, iOS screen lock behavior, public Wi-Fi AP isolation fallback.
