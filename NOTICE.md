# Third-Party Notices & Open-Source Attribution

Cerberus Launcher is an independent open-source fork of **[Hydra Launcher](https://github.com/hydralauncher/hydra)** (`Copyright (c) 2024 Los Broxas`, MIT License — see [LICENSE](./LICENSE)).

All third-party open-source projects and tools below remain the property of their respective authors and are governed by their own licenses. External binaries are **not** stored in this repository; they are fetched from their official upstream releases at build time or first run, or invoked externally when installed by the user.

| Project | License | Repository / Site | What Cerberus Uses |
| :--- | :--- | :--- | :--- |
| **Hydra Launcher** | MIT | https://github.com/hydralauncher/hydra | Base Electron/React/TypeScript architecture, LevelDB storage, IPC bridge, Big Picture foundation, and `hydra-native` Rust addon. |
| **libtorrent** | BSD-3-Clause | https://github.com/arvidn/libtorrent | Native C++ BitTorrent engine powering the download orchestrator. |
| **Legendary** | GPL-3.0 | https://github.com/derrod/legendary | External CLI process for Epic Games Store authentication, library sync, and downloads. |
| **Ludusavi** | MIT | https://github.com/mtkennerly/ludusavi | Savegame discovery, local/iCloud backup snapshots, and restore engine. |
| **UMU Launcher** | GPL-3.0 | https://github.com/Open-Wine-Components/umu-launcher | Unified Linux runner for launching Windows games with Proton-GE and Wine prefixes. |
| **7-Zip** | LGPL-2.1+ / unRAR | https://www.7-zip.org | Archive extraction for user-downloaded packages. |
| **innoextract** | zlib | https://github.com/dscharrer/innoextract | Extraction of Inno Setup installer packages. |
| **DXVK / DXMT / Wine** | zlib / MIT / LGPL-2.1 | https://github.com/doitsujin/dxvk · https://github.com/3Shain/dxmt · https://www.winehq.org | Compatibility layers orchestrated on macOS Apple Silicon and Linux (not redistributed in source). |
| **RetroArch & Standalone Emulators** | Various (GPL / MIT / BSD) | RetroArch, DuckStation, PCSX2, RPCS3, shadPS4, PPSSPP, Dolphin | External emulator launch & ROM library integration (Cerberus Classics). No emulator binaries, BIOS, firmware, or keys are bundled. |
