<div align="center">

<img src="./resources/icon-macos-official.png" width="128" alt="Cerberus Launcher Logo" />

# Cerberus Launcher

**A local-first, controller-first Big Picture game launcher, compatibility hub, and library manager — built for macOS Apple Silicon (with Windows & Linux planned).**

<p>
  <strong>English</strong> &nbsp;·&nbsp; <a href="./README.pt-BR.md">Português (BR)</a>
</p>

<p>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-000000?style=flat-square&labelColor=18181b" alt="License: MIT" />
  </a>
  <img src="https://img.shields.io/badge/platform-macOS%20Apple%20Silicon-000000?style=flat-square&labelColor=18181b" alt="Platform: macOS Apple Silicon" />
  <img src="https://img.shields.io/badge/Apple%20Silicon-M1%2B-000000?style=flat-square&labelColor=18181b" alt="Apple Silicon M1+" />
  <img src="https://img.shields.io/badge/UI-Big%20Picture%20%7C%20Gamepad--First-000000?style=flat-square&labelColor=18181b" alt="Big Picture Gamepad-First" />
  <img src="https://img.shields.io/badge/stack-Electron%20%7C%20React%20%7C%20Rust-000000?style=flat-square&labelColor=18181b" alt="Stack: Electron | React | Rust" />
  <a href="https://github.com/rennan101us/Cerberus-Launcher/releases">
    <img src="https://img.shields.io/github/v/release/rennan101us/Cerberus-Launcher?style=flat-square&color=000000&labelColor=18181b&include_prereleases" alt="Latest Release" />
  </a>
</p>

<br />

<a href="https://github.com/rennan101us/Cerberus-Launcher/releases/download/v1.0.1/cerberus-launcher-promo.mp4">
  <img src="./docs/promo-preview.gif" width="100%" alt="Cerberus Launcher Official Promo Trailer" />
</a>
<p>
  <a href="https://github.com/rennan101us/Cerberus-Launcher/releases/download/v1.0.1/cerberus-launcher-promo.mp4">
    <strong>▶ Watch Full 1080p Promo Trailer (with Audio)</strong>
  </a>
</p>

</div>

---

## Overview

**Cerberus Launcher** is an open-source, standalone game platform designed exclusively around a **local-first** and **controller-first (Big Picture)** experience. Built with Electron, React, TypeScript, Rust (`hydra-native`), and C++ (`libtorrent`), it unifies your PC storefronts, macOS Apple Silicon compatibility layers, `nxnative` & `nx2android` porting workflows, cloud gaming services, and an AI companion into a single monochrome console-style interface.

---

## Key Features

### Unified Library & Discovery

- **100% Local-First**: Games, playtime, favorites, backlog, and settings are stored locally in LevelDB — no mandatory cloud account or telemetry.
- **Library Organization**: Filter and organize games by **platform**, **Favorites**, **Backlog**, and custom collections.
- **Official Storefronts**: Integrated support for **Steam**, **Epic Games** (via Legendary), and **GOG**.
- **Catalog Search & Real-Time Feeds**: Searchable game catalog with live feeds across categories (**Latest**, **Trending**, **Official Stores**, **PC-Ports**, **Cloud Gaming**, and **User-Supplied Sources**).
- **Save Backups**: Integrated Ludusavi save snapshots with local and iCloud sync.

### macOS Apple Silicon: BloodWine, CrossOver, Apple GPTK & PC-Ports

- **BloodWine, CrossOver & Apple GPTK**: Full Wine/CrossOver bottle management (shared or per-game bottle strategy) with **Apple Game Porting Toolkit (GPTK / D3DMetal)**, **DXMT**, **DXVK**, MSync/ESync, Rosetta AVX/AVX2, SDL gamepad mapping, Retina HiDPI, and Metal HUD.
- **PC-Ports**: Run native PC-Ports and static recompilations seamlessly through **BloodWine** or **CrossOver**.
- **Linux & Windows**: UMU Launcher, Proton-GE, Wine prefixes, Winetricks, GameMode, and MangoHud on Linux; native NSIS/portable support on Windows.

### Native Porting Pipeline (`nxnative` & `nx2android`)

- **Cross-Platform Porting Orchestration**: Integrates user-configured local `nxnative` and `nx2android` toolchains to port legally owned `nxnative` and `nx2android` games to:
  - **macOS** (native `.app` bundles)
  - **iOS / iPadOS** (including **Shell Bundle** support — a single app container holding multiple ported titles)
  - **AndroidOS** (via `nx2android`)
- _Note: No keys, firmware, or copyrighted game files are bundled or distributed. Users supply their own legally obtained files and local toolchains._

### Cloud Gaming

- Direct Big Picture launch and library integration for **Amazon Luna**, **Xbox Cloud Gaming**, and **NVIDIA GeForce NOW**.

### Extensions, Providers, Plugins & Download Engine

- **Extensions (`.cext`), Providers (`.cjs`) & Runtime Plugins (`.cjs`)**: Modular architecture supporting user-imported **Extensions**, **Hydra-compatible JSON sources & CommonJS Feed Providers** (_Settings → Download Sources_), and **Runtime Lifecycle Plugins** (_Settings → Compatibility_). Ships with **zero bundled download sources**.
- **Native Torrent & Debrid Support**: Built-in `libtorrent` (Rust/C++) download orchestrator with optional user-configured **Debrid** integrations (Real-Debrid, TorBox, AllDebrid, etc.) and automatic 7-Zip / Inno Setup extraction.

### Built-in Big Picture Browser

- Integrated controller-friendly web browser with **AdBlock**, **built-in page translator**, and **GPU hardware acceleration**.

### Controller-First UX & Remapping

- **Full Gamepad Remapping**: Native support and remapping for **Xbox Series X|S**, **PS4 (DualShock 4)**, **PS5 (DualSense)**, **Switch Pro Controller / Pro Controller 2**, and **Steam Controller**.
- **Big Picture Only + Custom Themes**: Console-grade D-Pad/analog navigation with a live Monaco theme editor and ambient audio (_Cerberus Soundwave_).

### Cerberus Companion (AI Assistant)

- **Game Management & Diagnostics**: Installs, uninstalls, and repairs games; inspects runtime logs and helps fix launch or compatibility issues.
- **In-Game Help & Walkthroughs**: Searches text guides and **YouTube video walkthroughs** directly from the launcher.
- **YouTube Music / Video in PiP**: Plays music and videos from YouTube in **Picture-in-Picture (PiP)** mode while you browse or play.
- **Proactive Alerts**: Real-time notifications for completed downloads, system status, and `Cerberus.app` updates.

---

## Roadmap

### Shipped (macOS Apple Silicon)

- [x] **Big Picture Only & Controller-First UX** — Full gamepad navigation & remapping (Xbox Series X|S, DualShock 4, DualSense, Switch Pro / Pro 2, Steam Controller), custom themes with live Monaco editor, and _Cerberus Soundwave_ ambient audio.
- [x] **100% Local-First Library & Storefronts** — LevelDB local persistence, platform/Favorites/Backlog organization, Steam, Epic Games (via Legendary), GOG, catalog search, and real-time feeds.
- [x] **macOS Compatibility Hub** — BloodWine, CrossOver & Apple GPTK (D3DMetal, DXMT, DXVK), MSync/ESync, Rosetta AVX/AVX2, HiDPI Retina, Metal HUD, and PC-Ports execution.
- [x] **Native Porting Pipeline** — Local `nxnative` & `nx2android` orchestration to port games to macOS `.app`, iOS/iPadOS (including Shell Bundle), and AndroidOS.
- [x] **Cloud Gaming Integration** — Direct Big Picture launch for Amazon Luna, Xbox Cloud Gaming, and NVIDIA GeForce NOW.
- [x] **Modular Extensions, Providers & Download Engine** — `.cext` extensions, Hydra JSON / `.cjs` feed providers, runtime `.cjs` plugins, native `libtorrent` + Debrid support, and 7-Zip / Inno Setup extraction.
- [x] **Built-in Big Picture Browser** — Controller-friendly browser with AdBlock, built-in translator, and GPU hardware acceleration.
- [x] **Save Backups & Sync** — Ludusavi save snapshots with local and iCloud sync.
- [x] **Cerberus Companion (AI Assistant)** — Game install/repair/diagnostics, in-game walkthroughs, YouTube Music/Video PiP, and proactive notifications.
- [x] **GitHub Auto-Updater & Taskbar Quick Launch** — In-app & Menu Bar update checks via GitHub Releases and quick game launch shortcuts.

### Planned (Future Releases)

- [ ] **Windows Support** — Native NSIS installer & portable builds with full Big Picture parity.
- [ ] **Linux Support** — `AppImage`, `.deb`, and `.rpm` packages with UMU Launcher, Proton-GE, GameMode, and MangoHud integration.

---

## Installation

### macOS (Apple Silicon)

1. Download the latest `.dmg` or `.zip` from [Releases](https://github.com/rennan101us/Cerberus-Launcher/releases).
2. Drag `Cerberus.app` into `Applications`.
3. _(Unsigned beta builds)_: If Gatekeeper shows an unverified developer warning, run:
   ```bash
   xattr -cr /Applications/Cerberus.app
   ```

> **Windows & Linux**: Planned for future releases (see [Roadmap](#roadmap)).

---

## Local Development

### Prerequisites

- **Node.js 22+** and **Yarn**
- **Rust toolchain** (`native/hydra-native`)
- **C++ toolchain** (Xcode Command Line Tools on macOS, Visual Studio C++ Build Tools on Windows, GCC/Clang on Linux)

### Commands

```bash
yarn install            # Install dependencies and build native addon
yarn dev                # Start in development mode
npm run typecheck       # TypeScript check
npm test                # Run targeted tests
npm run build:mac:app   # Package macOS Apple Silicon .app
```

---

## Open-Source Credits & Upstream Projects

Cerberus Launcher is built on top of and integrates with several open-source projects. External binaries are never stored in this repository — they are fetched from their official releases or invoked externally when installed by the user. See [NOTICE.md](./NOTICE.md) for full attribution.

| Project                                                                                                                 | License               | What is used                                                                                                                             |
| :---------------------------------------------------------------------------------------------------------------------- | :-------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| **[Hydra Launcher](https://github.com/hydralauncher/hydra)**                                                            | MIT                   | Base Electron/React/TypeScript architecture, LevelDB layer, IPC bridge, and `hydra-native` Rust addon (`Copyright (c) 2024 Los Broxas`). |
| **[libtorrent](https://github.com/arvidn/libtorrent)**                                                                  | BSD-3-Clause          | Native C++ BitTorrent engine used by the download orchestrator.                                                                          |
| **[Legendary](https://github.com/derrod/legendary)**                                                                    | GPL-3.0               | External CLI integration for Epic Games Store login, library sync, and downloads.                                                        |
| **[Ludusavi](https://github.com/mtkennerly/ludusavi)**                                                                  | MIT                   | Savegame backup snapshots, local/iCloud sync, and restore engine.                                                                        |
| **[UMU Launcher](https://github.com/Open-Wine-Components/umu-launcher)**                                                | GPL-3.0               | Unified Linux launcher for Proton-GE and Wine prefixes.                                                                                  |
| **[7-Zip](https://www.7-zip.org)** & **[innoextract](https://github.com/dscharrer/innoextract)**                        | LGPL-2.1+ / zlib      | Archive and Inno Setup package extraction.                                                                                               |
| **[Wine](https://www.winehq.org) / [DXVK](https://github.com/doitsujin/dxvk) / [DXMT](https://github.com/3Shain/dxmt)** | LGPL-2.1 / zlib / MIT | Windows compatibility layers orchestrated on macOS Apple Silicon and Linux.                                                              |

---

## Security & Legal

- **Security**: See [SECURITY.md](./SECURITY.md) for responsible vulnerability disclosure.
- **Disclaimer**: See [DISCLAIMER.md](./DISCLAIMER.md). Cerberus Launcher does not host, index, or distribute copyrighted content, BIOS, firmware, or keys.
- **License**: Distributed under the [MIT License](./LICENSE).
