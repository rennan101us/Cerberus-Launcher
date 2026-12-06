import os from "node:os";
import path from "node:path";
import { NxPathsService } from "../../nx-paths";
import { findAndroidNdkDirectory } from "../../nx-build-helpers";
import { quickCmd, findBin } from "./nx-toolchain-shared-part-1";
import type { DependencyDef } from "./nx-toolchain-shared-part-1";

export const DEPENDENCY_DEFS: DependencyDef[] = [
  {
    id: "xcode",
    name: "Xcode & Command Line Tools",
    category: "apple",
    isProtected: true,
    downloadSizeBadge: "~1.5 GB",
    installedSizeBadge: "~3.5 GB",
    installCommand: "xcode-select --install",
    repairCommand: "xcode-select --reset",
    check: () => {
      const res = quickCmd("/usr/bin/xcode-select", ["-p"]);
      return res.ok && res.out
        ? { isAvailable: true, details: res.out }
        : { isAvailable: false, details: "Não instalado" };
    },
  },
  {
    id: "homebrew",
    name: "Homebrew Package Manager",
    category: "core",
    isProtected: true,
    downloadSizeBadge: "~50 MB",
    installedSizeBadge: "~120 MB",
    recommendation: "Necessário para instalar compiladores, SDKs e ferramentas",
    installCommand:
      'NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" && (if [ -x /opt/homebrew/bin/brew ]; then eval "$(/opt/homebrew/bin/brew shellenv)"; elif [ -x /usr/local/bin/brew ]; then eval "$(/usr/local/bin/brew shellenv)"; fi)',
    repairCommand: "brew update",
    check: () => {
      const bin = findBin(["/opt/homebrew/bin/brew", "/usr/local/bin/brew"]);
      if (!bin) return { isAvailable: false, details: "Não encontrado" };
      const v = quickCmd(bin, ["--version"]);
      return {
        isAvailable: true,
        details: v.out.split(/\r?\n/)[0] || bin,
      };
    },
  },
  {
    id: "git",
    name: "Git Version Control",
    category: "core",
    isProtected: true,
    downloadSizeBadge: "~60 MB",
    installedSizeBadge: "~110 MB",
    installCommand: "brew install git",
    repairCommand: "brew reinstall git",
    check: () => {
      const bin = findBin([
        "/opt/homebrew/bin/git",
        "/usr/local/bin/git",
        "/usr/bin/git",
      ]);
      if (!bin) return { isAvailable: false, details: "Não encontrado" };
      const v = quickCmd(bin, ["--version"]);
      return { isAvailable: v.ok, details: v.out || bin };
    },
  },
  {
    id: "python",
    name: "Python 3 (3.12 – 3.14)",
    category: "core",
    isProtected: false,
    downloadSizeBadge: "~85 MB",
    installedSizeBadge: "~160 MB",
    installCommand: "brew install python@3.13",
    repairCommand: "brew reinstall python@3.13",
    uninstallCommand: "brew uninstall python@3.13",
    check: () => {
      const py = NxPathsService.findBestPython();
      return {
        isAvailable: Boolean(py.path && py.isStable),
        details: py.path ? `${py.version} (${py.path})` : "Não encontrado",
      };
    },
  },
  {
    id: "python_packages",
    name: "Python Modules (lz4, capstone, fonttools, zbic, pillow, pyyaml)",
    category: "core",
    isProtected: false,
    downloadSizeBadge: "~65 MB",
    installedSizeBadge: "~140 MB",
    installCommand:
      'PY_BIN="${CERBERUS_PYTHON_BIN:-}"; if [ -z "$PY_BIN" ]; then for c in /opt/homebrew/bin/python3.13 /usr/local/bin/python3.13 /opt/homebrew/bin/python3.14 /opt/homebrew/bin/python3.12 /opt/homebrew/bin/python3 /usr/local/bin/python3 $(which python3); do if [ -x "$c" ]; then PY_BIN="$c"; break; fi; done; fi; if [ -n "$PY_BIN" ]; then if "$PY_BIN" -m pip install --help 2>&1 | grep -q -- \'--break-system-packages\'; then "$PY_BIN" -m pip install --break-system-packages lz4 capstone fonttools zbic pycryptodome pillow pyyaml && ("$PY_BIN" -m pip install --break-system-packages backports.zstd 2>/dev/null || true) && ("$PY_BIN" -m pip install --break-system-packages nsz 2>/dev/null || true); else "$PY_BIN" -m pip install lz4 capstone fonttools zbic pycryptodome pillow pyyaml && ("$PY_BIN" -m pip install backports.zstd 2>/dev/null || true) && ("$PY_BIN" -m pip install nsz 2>/dev/null || true); fi; fi',
    repairCommand:
      'PY_BIN="${CERBERUS_PYTHON_BIN:-}"; if [ -z "$PY_BIN" ]; then for c in /opt/homebrew/bin/python3.13 /usr/local/bin/python3.13 /opt/homebrew/bin/python3.14 /opt/homebrew/bin/python3.12 /opt/homebrew/bin/python3 /usr/local/bin/python3 $(which python3); do if [ -x "$c" ]; then PY_BIN="$c"; break; fi; done; fi; if [ -n "$PY_BIN" ]; then if "$PY_BIN" -m pip install --help 2>&1 | grep -q -- \'--break-system-packages\'; then "$PY_BIN" -m pip install --force-reinstall --break-system-packages lz4 capstone fonttools zbic pycryptodome pillow pyyaml && ("$PY_BIN" -m pip install --force-reinstall --break-system-packages backports.zstd 2>/dev/null || true) && ("$PY_BIN" -m pip install --force-reinstall --break-system-packages nsz 2>/dev/null || true); else "$PY_BIN" -m pip install --force-reinstall lz4 capstone fonttools zbic pycryptodome pillow pyyaml && ("$PY_BIN" -m pip install --force-reinstall backports.zstd 2>/dev/null || true) && ("$PY_BIN" -m pip install --force-reinstall nsz 2>/dev/null || true); fi; fi',
    uninstallCommand:
      'PY_BIN="${CERBERUS_PYTHON_BIN:-}"; if [ -z "$PY_BIN" ]; then for c in /opt/homebrew/bin/python3.13 /usr/local/bin/python3.13 /opt/homebrew/bin/python3.14 /opt/homebrew/bin/python3.12 /opt/homebrew/bin/python3 /usr/local/bin/python3 $(which python3); do if [ -x "$c" ]; then PY_BIN="$c"; break; fi; done; fi; if [ -n "$PY_BIN" ]; then "$PY_BIN" -m pip uninstall -y --break-system-packages lz4 capstone fonttools zbic pycryptodome pillow pyyaml backports.zstd nsz 2>/dev/null || "$PY_BIN" -m pip uninstall -y lz4 capstone fonttools zbic pycryptodome pillow pyyaml backports.zstd nsz 2>/dev/null || true; fi',
    check: () => {
      const py = NxPathsService.findBestPython();
      const allPresent = py.isSufficient && Boolean(py.hasAndroidModules);
      return {
        isAvailable: allPresent,
        details: allPresent
          ? "lz4, capstone, fontTools, zbic, pillow, pyyaml instalados"
          : py.isSufficient
            ? "Módulos core OK, módulos Android ausentes (pillow/pyyaml)"
            : "Módulos Python ausentes",
      };
    },
  },
  {
    id: "dotnet",
    name: ".NET SDK",
    category: "core",
    isProtected: false,
    downloadSizeBadge: "~220 MB",
    installedSizeBadge: "~900 MB",
    installCommand: "brew install --cask dotnet-sdk",
    repairCommand: "brew reinstall --cask dotnet-sdk",
    uninstallCommand: "brew uninstall --cask dotnet-sdk",
    check: () => {
      const bin = findBin([
        "/usr/local/share/dotnet/dotnet",
        "/opt/homebrew/bin/dotnet",
        "/usr/local/bin/dotnet",
      ]);
      if (!bin) return { isAvailable: false, details: "Não encontrado" };
      const v = quickCmd(bin, ["--version"]);
      return { isAvailable: v.ok, details: v.ok ? `v${v.out}` : "Erro" };
    },
  },
  {
    id: "xcodegen",
    name: "XcodeGen",
    category: "apple",
    isProtected: false,
    downloadSizeBadge: "~15 MB",
    installedSizeBadge: "~35 MB",
    installCommand: "brew install xcodegen",
    repairCommand: "brew reinstall xcodegen",
    uninstallCommand: "brew uninstall xcodegen",
    check: () => {
      const bin = findBin([
        "/opt/homebrew/bin/xcodegen",
        "/usr/local/bin/xcodegen",
      ]);
      if (!bin) return { isAvailable: false, details: "Não encontrado" };
      const v = quickCmd(bin, ["--version"]);
      return { isAvailable: v.ok, details: v.out || bin };
    },
  },
  {
    id: "zstd",
    name: "zstd",
    category: "core",
    isProtected: false,
    downloadSizeBadge: "~5 MB",
    installedSizeBadge: "~12 MB",
    installCommand: "brew install zstd",
    repairCommand: "brew reinstall zstd",
    uninstallCommand: "brew uninstall zstd",
    check: () => {
      const bin = findBin(["/opt/homebrew/bin/zstd", "/usr/local/bin/zstd"]);
      if (!bin) return { isAvailable: false, details: "Não encontrado" };
      const v = quickCmd(bin, ["--version"]);
      return { isAvailable: v.ok, details: v.out.slice(0, 48) || bin };
    },
  },
  {
    id: "spirv_cross",
    name: "spirv-cross",
    category: "core",
    isProtected: false,
    downloadSizeBadge: "~10 MB",
    installedSizeBadge: "~25 MB",
    installCommand: "brew install spirv-cross",
    repairCommand: "brew reinstall spirv-cross",
    uninstallCommand: "brew uninstall spirv-cross",
    check: () => {
      const bin = findBin([
        "/opt/homebrew/bin/spirv-cross",
        "/usr/local/bin/spirv-cross",
      ]);
      return bin
        ? { isAvailable: true, details: bin }
        : { isAvailable: false, details: "Não encontrado" };
    },
  },
  {
    id: "glslang",
    name: "glslang",
    category: "core",
    isProtected: false,
    downloadSizeBadge: "~25 MB",
    installedSizeBadge: "~60 MB",
    installCommand: "brew install glslang",
    repairCommand: "brew reinstall glslang",
    uninstallCommand: "brew uninstall glslang",
    check: () => {
      const bin = findBin([
        "/opt/homebrew/bin/glslangValidator",
        "/opt/homebrew/bin/glslang",
        "/usr/local/bin/glslangValidator",
        "/usr/local/bin/glslang",
      ]);
      return bin
        ? { isAvailable: true, details: bin }
        : { isAvailable: false, details: "Não encontrado" };
    },
  },
  {
    id: "libimobiledevice",
    name: "libimobiledevice (afcclient)",
    category: "ios",
    isProtected: false,
    downloadSizeBadge: "~20 MB",
    installedSizeBadge: "~45 MB",
    installCommand: "brew install libimobiledevice",
    repairCommand: "brew reinstall libimobiledevice",
    uninstallCommand: "brew uninstall libimobiledevice",
    check: () => {
      const bin = findBin([
        "/opt/homebrew/bin/afcclient",
        "/opt/homebrew/bin/idevice_id",
        "/usr/local/bin/afcclient",
        "/usr/local/bin/idevice_id",
      ]);
      return bin
        ? { isAvailable: true, details: bin }
        : { isAvailable: false, details: "Não encontrado" };
    },
  },
  {
    id: "android_adb",
    name: "Android Platform-Tools (adb)",
    category: "android",
    isProtected: false,
    downloadSizeBadge: "~15 MB",
    installedSizeBadge: "~50 MB",
    recommendation:
      "Necessário para comunicação USB, instalação de APK e push RomFS",
    installCommand:
      'NX2A="${NX2A_HOME:-$HOME/Library/Application Support/nx2android}"; TMPDIR="${CERBERUS_TEMP_DIR:-/tmp}"; if which brew >/dev/null 2>&1; then brew install --cask android-platform-tools; else mkdir -p "$NX2A/toolchains" && curl -fsSL https://dl.google.com/android/repository/platform-tools-latest-darwin.zip -o "$TMPDIR/platform-tools.zip" && unzip -qo "$TMPDIR/platform-tools.zip" -d "$NX2A/toolchains" && rm -f "$TMPDIR/platform-tools.zip"; fi',
    repairCommand:
      'NX2A="${NX2A_HOME:-$HOME/Library/Application Support/nx2android}"; TMPDIR="${CERBERUS_TEMP_DIR:-/tmp}"; if which brew >/dev/null 2>&1; then brew reinstall --cask android-platform-tools; else rm -rf "$NX2A/toolchains/platform-tools" && mkdir -p "$NX2A/toolchains" && curl -fsSL https://dl.google.com/android/repository/platform-tools-latest-darwin.zip -o "$TMPDIR/platform-tools.zip" && unzip -qo "$TMPDIR/platform-tools.zip" -d "$NX2A/toolchains" && rm -f "$TMPDIR/platform-tools.zip"; fi',
    uninstallCommand:
      'NX2A="${NX2A_HOME:-$HOME/Library/Application Support/nx2android}"; brew uninstall --cask android-platform-tools 2>/dev/null || rm -rf "$NX2A/toolchains/platform-tools"',
    check: () => {
      const defaultNx2a = NxPathsService.getDefaultNx2AndroidHomeDirectory();
      const bin = findBin([
        "/opt/homebrew/bin/adb",
        "/usr/local/bin/adb",
        path.join(defaultNx2a, "toolchains", "platform-tools", "adb"),
        path.join(
          os.homedir(),
          "Library",
          "Application Support",
          "nx2android",
          "toolchains",
          "platform-tools",
          "adb"
        ),
        path.join(
          os.homedir(),
          "Library",
          "Android",
          "sdk",
          "platform-tools",
          "adb"
        ),
      ]);
      return bin
        ? { isAvailable: true, details: bin }
        : { isAvailable: false, details: "Não encontrado" };
    },
  },
  {
    id: "android_ndk",
    name: "Android NDK (r27c)",
    category: "android",
    isProtected: false,
    downloadSizeBadge: "~1.1 GB",
    installedSizeBadge: "~2.6 GB",
    recommendation:
      "Necessário para compilar a camada nativa ARM64/Vulkan no Android",
    installCommand:
      'NX2A="${NX2A_HOME:-$HOME/Library/Application Support/nx2android}"; TMPDIR="${CERBERUS_TEMP_DIR:-/tmp}"; mkdir -p "$NX2A/toolchains" && curl -fsSL https://dl.google.com/android/repository/android-ndk-r27c-darwin.zip -o "$TMPDIR/android-ndk-r27c.zip" && unzip -qo "$TMPDIR/android-ndk-r27c.zip" -d "$NX2A/toolchains" && rm -f "$TMPDIR/android-ndk-r27c.zip"',
    repairCommand:
      'NX2A="${NX2A_HOME:-$HOME/Library/Application Support/nx2android}"; TMPDIR="${CERBERUS_TEMP_DIR:-/tmp}"; rm -rf "$NX2A/toolchains/android-ndk-r27c" && mkdir -p "$NX2A/toolchains" && curl -fsSL https://dl.google.com/android/repository/android-ndk-r27c-darwin.zip -o "$TMPDIR/android-ndk-r27c.zip" && unzip -qo "$TMPDIR/android-ndk-r27c.zip" -d "$NX2A/toolchains" && rm -f "$TMPDIR/android-ndk-r27c.zip"',
    uninstallCommand:
      'NX2A="${NX2A_HOME:-$HOME/Library/Application Support/nx2android}"; rm -rf "$NX2A/toolchains/android-ndk-r27c"',
    check: () => {
      const defaultNx2a = NxPathsService.getDefaultNx2AndroidHomeDirectory();
      const found = findAndroidNdkDirectory(defaultNx2a);
      return found
        ? { isAvailable: true, details: found }
        : { isAvailable: false, details: "Não encontrado" };
    },
  },
];
