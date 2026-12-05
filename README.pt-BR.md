<div align="center">

<img src="./resources/icon-macos-official.png" width="128" alt="Cerberus Launcher Logo" />

# Cerberus Launcher

**Plataforma e gerenciador de biblioteca de jogos local-first e controller-first (Big Picture) — construído para macOS Apple Silicon (com suporte futuro para Windows e Linux).**

<p>
  <a href="./README.md">English</a> &nbsp;·&nbsp; <strong>Português (BR)</strong>
</p>

<p>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/licen%C3%A7a-MIT-000000?style=flat-square&labelColor=18181b" alt="Licença: MIT" />
  </a>
  <img src="https://img.shields.io/badge/plataforma-macOS%20Apple%20Silicon-000000?style=flat-square&labelColor=18181b" alt="Plataforma: macOS Apple Silicon" />
  <img src="https://img.shields.io/badge/Apple%20Silicon-M1%2B-000000?style=flat-square&labelColor=18181b" alt="Apple Silicon M1+" />
  <img src="https://img.shields.io/badge/UI-Big%20Picture%20%7C%20Gamepad--First-000000?style=flat-square&labelColor=18181b" alt="Big Picture Gamepad-First" />
  <img src="https://img.shields.io/badge/stack-Electron%20%7C%20React%20%7C%20Rust-000000?style=flat-square&labelColor=18181b" alt="Stack: Electron | React | Rust" />
  <a href="https://github.com/rennan101us/Cerberus-Launcher/releases">
    <img src="https://img.shields.io/github/v/release/rennan101us/Cerberus-Launcher?style=flat-square&color=000000&labelColor=18181b&include_prereleases" alt="Última Release" />
  </a>
</p>

<br />

<a href="https://github.com/rennan101us/Cerberus-Launcher/releases/download/v1.0.1/cerberus-launcher-promo.mp4">
  <img src="./docs/promo-preview.gif" width="100%" alt="Trailer Promocional Oficial do Cerberus Launcher" />
</a>
<p>
  <a href="https://github.com/rennan101us/Cerberus-Launcher/releases/download/v1.0.1/cerberus-launcher-promo.mp4">
    <strong>▶ Assistir ao Trailer Oficial Completo em 1080p (com Áudio)</strong>
  </a>
</p>

</div>

---

## Visão Geral

O **Cerberus Launcher** é uma plataforma open-source e autônoma projetada exclusivamente em torno de uma experiência **local-first** e **controle em primeiro lugar (Big Picture)**. Construído com Electron, React, TypeScript, Rust (`hydra-native`) e C++ (`libtorrent`), ele unifica suas lojas de PC, camadas de compatibilidade no macOS Apple Silicon, pipeline de porting `nxnative` & `nx2android`, serviços de Cloud Gaming e uma assistente de IA em uma única interface monocromática de console.

---

## Principais Recursos

### Biblioteca Unificada & Descoberta

- **100% Local-First**: jogos, tempo de jogo, favoritos, backlog e configurações ficam armazenados localmente em LevelDB — sem conta obrigatória na nuvem ou telemetria.
- **Organização de Biblioteca**: organize e filtre seus jogos por **plataforma**, **Favoritos**, **Backlog** e coleções personalizadas.
- **Lojas Oficiais**: integração com **Steam**, **Epic Games** (via Legendary) e **GOG**.
- **Busca com Catálogo & Feeds em Tempo Real**: catálogo pesquisável com feeds ao vivo por categoria (**Novidades**, **Em Alta**, **Lojas Oficiais**, **PC-Ports**, **Cloud Gaming** e **Fontes do Usuário**).
- **Backup de Saves**: snapshots integrados via Ludusavi com sincronização local e iCloud.

### macOS Apple Silicon: BloodWine, CrossOver, Apple GPTK & PC-Ports

- **BloodWine, CrossOver & Apple GPTK**: gerenciamento completo de garrafas Wine/CrossOver (estratégia compartilhada ou por jogo) com **Apple Game Porting Toolkit (GPTK / D3DMetal)**, **DXMT**, **DXVK**, MSync/ESync, Rosetta AVX/AVX2, mapeamento de controles via SDL, Modo Retina (HiDPI) e Metal HUD.
- **PC-Ports**: execução fluida de PC-Ports e recompilações estáticas rodando via **BloodWine** ou **CrossOver**.
- **Linux & Windows**: UMU Launcher, Proton-GE, prefixos Wine, Winetricks, GameMode e MangoHud no Linux; suporte nativo NSIS/portátil no Windows.

### Pipeline de Porting Nativo (`nxnative` & `nx2android`)

- **Orquestração Multiplataforma**: integra toolchains locais configurados pelo usuário (`nxnative` e `nx2android`) para portar jogos `nxnative` e `nx2android` legalmente obtidos para:
  - **macOS** (bundles `.app` nativos)
  - **iOS / iPadOS** (incluindo suporte a **Shell Bundle** — um único app contendo vários jogos portados)
  - **Android** (via `nx2android`)
- _Nota: nenhuma chave, firmware ou arquivo de jogo protegido é distribuído. O usuário fornece seus próprios arquivos legalmente obtidos e toolchains locais._

### Cloud Gaming

- Integração e lançamento direto no Big Picture para **Amazon Luna**, **Xbox Cloud Gaming** e **NVIDIA GeForce NOW**.

### Extensões, Providers, Plugins & Motor de Downloads

- **Extensões (`.cext`), Providers (`.cjs`) & Plugins de Runtime (`.cjs`)**: arquitetura modular com suporte a **Extensões**, **fontes JSON compatíveis com Hydra e Feed Providers CommonJS** (_Configurações → Fontes de Download_) e **Plugins de Runtime** (_Configurações → Compatibilidade_). Não inclui fontes de download embutidas.
- **Torrent Nativo & Serviços Debrid**: motor nativo `libtorrent` (Rust/C++) com suporte opcional a serviços **Debrid** configurados pelo usuário (Real-Debrid, TorBox, AllDebrid, etc.) e extração automática via 7-Zip / Inno Setup.

### Navegador Integrado (Big Picture Browser)

- Navegador web integrado com suporte a controle, **AdBlock**, **tradutor integrado** e **aceleração de hardware por GPU**.

### Experiência Controller-First & Remapeamento

- **Remapeamento de Controles**: suporte nativo e remapeamento completo para **Xbox Series X|S**, **PS4 (DualShock 4)**, **PS5 (DualSense)**, **Switch Pro Controller / Pro Controller 2** e **Steam Controller**.
- **Big Picture Exclusivo + Temas Customizáveis**: navegação 100% por controle com editor de temas Monaco em tempo real e áudio ambiente (_Cerberus Soundwave_).

### Cerberus Companion (Assistente de IA)

- **Gestão e Reparo de Jogos**: instala, desinstala e repara jogos; analisa logs e corrige problemas de execução ou compatibilidade.
- **Ajuda em Jogos & Walkthroughs**: oferece dicas in-game e busca walkthroughs em texto e **vídeo (YouTube)** diretamente pelo launcher.
- **Músicas e Vídeos do YouTube em PiP**: reproduz músicas e vídeos do YouTube em modo **Picture-in-Picture (PiP)** enquanto você navega ou joga.
- **Alertas & Notificações**: avisa em tempo real sobre downloads concluídos, status do sistema e alterações no `Cerberus.app`.

---

## Roadmap

### Implementado (macOS Apple Silicon)

- [x] **Big Picture Exclusivo & Experiência Controller-First** — Navegação e remapeamento completo para controles (Xbox Series X|S, DualShock 4, DualSense, Switch Pro / Pro 2, Steam Controller), temas customizáveis com editor Monaco ao vivo e áudio ambiente _Cerberus Soundwave_.
- [x] **Biblioteca 100% Local-First & Lojas Oficiais** — Persistência local em LevelDB, organização por plataforma/Favoritos/Backlog, Steam, Epic Games (via Legendary), GOG, busca de catálogo e feeds em tempo real.
- [x] **Hub de Compatibilidade macOS** — BloodWine, CrossOver & Apple GPTK (D3DMetal, DXMT, DXVK), MSync/ESync, Rosetta AVX/AVX2, Modo Retina (HiDPI), Metal HUD e execução de PC-Ports.
- [x] **Pipeline de Porting Nativo** — Orquestração local de `nxnative` e `nx2android` para macOS `.app`, iOS/iPadOS (incluindo Shell Bundle) e AndroidOS.
- [x] **Integração Cloud Gaming** — Lançamento direto no Big Picture para Amazon Luna, Xbox Cloud Gaming e NVIDIA GeForce NOW.
- [x] **Extensões, Providers & Motor de Downloads** — Extensões `.cext`, fontes JSON Hydra / Feed Providers `.cjs`, plugins de runtime `.cjs`, motor nativo `libtorrent` + Debrid e extração via 7-Zip / Inno Setup.
- [x] **Navegador Integrado (Big Picture Browser)** — Navegador adaptado para controle com AdBlock, tradutor integrado e aceleração de hardware por GPU.
- [x] **Backup e Sincronização de Saves** — Snapshots via Ludusavi com sincronização local e iCloud.
- [x] **Cerberus Companion (Assistente de IA)** — Instalação/reparo/diagnóstico de jogos, walkthroughs em texto e vídeo, YouTube Music/Video em PiP e alertas proativos.
- [x] **Atualizador via GitHub & Atalhos na Taskbar** — Verificação e download de atualizações pelo GitHub Releases no app e na barra de menu, além de atalhos rápidos de jogos.

### Planejado (Versões Futuras)

- [ ] **Suporte a Windows** — Instalador nativo NSIS e build portátil com paridade completa do Big Picture.
- [ ] **Suporte a Linux** — Pacotes `AppImage`, `.deb` e `.rpm` com integração UMU Launcher, Proton-GE, GameMode e MangoHud.

---

## Instalação

### macOS (Apple Silicon)

1. Baixe o `.dmg` ou `.zip` mais recente na página de [Releases](https://github.com/rennan101us/Cerberus-Launcher/releases).
2. Arraste `Cerberus.app` para `Aplicativos`.
3. _(Builds Beta sem notarização Apple)_: caso o Gatekeeper exiba aviso de desenvolvedor não verificado, execute no Terminal:
   ```bash
   xattr -cr /Applications/Cerberus.app
   ```

> **Windows & Linux**: Planejados para versões futuras (veja o [Roadmap](#roadmap)).

---

## Desenvolvimento Local

### Requisitos

- **Node.js 22+** e **Yarn**
- **Rust toolchain** (`native/hydra-native`)
- **C++ toolchain** (Xcode Command Line Tools no macOS, Visual Studio C++ Build Tools no Windows, GCC/Clang no Linux)

### Comandos

```bash
yarn install            # Instalar dependências e compilar addon nativo
yarn dev                # Rodar em modo desenvolvimento
npm run typecheck       # Checagem de tipos TypeScript
npm test                # Rodar testes cirúrgicos
npm run build:mac:app   # Empacotar .app para macOS Apple Silicon
```

---

## Créditos Open-Source & Projetos Upstream

O Cerberus Launcher é construído sobre e integrado a diversos projetos open-source. Binários de terceiros nunca ficam armazenados neste repositório — são obtidos das releases oficiais ou invocados externamente quando instalados pelo usuário. Consulte [NOTICE.md](./NOTICE.md) para os avisos completos.

| Projeto                                                                                                                 | Licença               | O que é utilizado                                                                                                                    |
| :---------------------------------------------------------------------------------------------------------------------- | :-------------------- | :----------------------------------------------------------------------------------------------------------------------------------- |
| **[Hydra Launcher](https://github.com/hydralauncher/hydra)**                                                            | MIT                   | Arquitetura base Electron/React/TypeScript, camada LevelDB, ponte IPC e addon Rust `hydra-native` (`Copyright (c) 2024 Los Broxas`). |
| **[libtorrent](https://github.com/arvidn/libtorrent)**                                                                  | BSD-3-Clause          | Motor nativo C++ de BitTorrent utilizado pelo orquestrador de downloads.                                                             |
| **[Legendary](https://github.com/derrod/legendary)**                                                                    | GPL-3.0               | Integração CLI externa para login, sincronização de biblioteca e downloads da Epic Games Store.                                      |
| **[Ludusavi](https://github.com/mtkennerly/ludusavi)**                                                                  | MIT                   | Motor de backup, snapshots e restauração de saves (local e iCloud).                                                                  |
| **[UMU Launcher](https://github.com/Open-Wine-Components/umu-launcher)**                                                | GPL-3.0               | Runner unificado no Linux para execução com Proton-GE e prefixos Wine.                                                               |
| **[7-Zip](https://www.7-zip.org)** & **[innoextract](https://github.com/dscharrer/innoextract)**                        | LGPL-2.1+ / zlib      | Extração de arquivos compactados e pacotes Inno Setup.                                                                               |
| **[Wine](https://www.winehq.org) / [DXVK](https://github.com/doitsujin/dxvk) / [DXMT](https://github.com/3Shain/dxmt)** | LGPL-2.1 / zlib / MIT | Camadas de compatibilidade Windows orquestradas no macOS Apple Silicon e Linux.                                                      |

---

## Segurança & Aviso Legal

- **Segurança**: consulte [SECURITY.md](./SECURITY.md) para reportar vulnerabilidades de forma privada.
- **Aviso Legal**: consulte [DISCLAIMER.md](./DISCLAIMER.md). O Cerberus Launcher não hospeda, indexa nem distribui conteúdo protegido, BIOS, firmware ou chaves.
- **Licença**: distribuído sob a [Licença MIT](./LICENSE).
