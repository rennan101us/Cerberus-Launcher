import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import type { RecompilationPrepareStep, RecompilationRef, RecompilationRomMeta, User } from "@types";
import { db, levelKeys } from "@main/level";
import { t } from "i18next";
import { WindowManager } from "@main/services";
import { HydraApi } from "@main/services/hydra-api";
import { readInstallMarker, resolveRecompilationPath } from "../recompilation-paths";
import { pickPortFile, writeIniValues } from "../recompilation-port-settings";
import { readInstallerEvent } from "../recompilation-prepare";
import { findInstallerExecutable, fillRomPlaceholders } from "./recompilation-rom-part-3";
import { fileExists, getRecompilationRomMeta } from "./recompilation-rom-part-1";
import { getRecompilationRomState } from "./recompilation-rom-part-2";
import type { MetaPlatform } from "./recompilation-rom-part-1";

export const runRomInstaller = async (
  command: string[],
  installDirectory: string,
  romPath: string,
  onStep?: (step: RecompilationPrepareStep) => void
) => {
  const [name, ...args] = command;
  const executable = await findInstallerExecutable(name, installDirectory);

  return new Promise<void>((resolve, reject) => {
    if (!executable) {
      reject(new Error(`ROM installer ${name} not found`));
      return;
    }

    const child = spawn(
      executable,
      args.map((arg) => fillRomPlaceholders(arg, romPath)),
      {
        cwd: installDirectory,
        stdio: ["ignore", "pipe", "ignore"],
        shell: false,
      }
    );
    let current: RecompilationPrepareStep = {};
    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      const next = readInstallerEvent(line.trim(), current);
      if (!next) return;
      current = next;
      onStep?.(next);
    });
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`ROM installer exited with ${code}`))
    );
  });
};

export const writeRomConfig = async (
  config: NonNullable<NonNullable<RecompilationRomMeta["path"]>["config"]>,
  baseDirectory: string,
  romPath: string
) => {
  const template =
    typeof config.file === "string"
      ? config.file
      : config.file[process.platform as MetaPlatform];
  if (!template) return;
  const file = resolveRecompilationPath(template, baseDirectory, "");
  if (path.extname(file).toLowerCase() === ".ini") {
    await writeIniValues(file, { [config.key.at(-1)!]: romPath });
    return;
  }
  let root: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(await fs.promises.readFile(file, "utf-8"));
    if (parsed && typeof parsed === "object") root = parsed;
  } catch {
    root = {};
  }

  const parentKeys = config.key.slice(0, -1);
  let node = root;
  for (const key of parentKeys) {
    const next = node[key];
    node[key] =
      next && typeof next === "object" && !Array.isArray(next) ? next : {};
    node = node[key] as Record<string, unknown>;
  }
  node[config.key.at(-1)!] = romPath;

  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(file, JSON.stringify(root, null, 2));
};

export const getPortName = async (installDirectory: string) =>
  (await readInstallMarker(installDirectory))?.name ??
  path.basename(installDirectory);

export const warnUnsupportedRom = async (installDirectory: string) => {
  const name = await getPortName(installDirectory);
  WindowManager.mainWindow?.webContents.send("on-show-toast", {
    type: "warning",
    title: t("rom_version_warning", { ns: "recompilation", name }),
  });
};

export const getRequiredVersionLabel = (meta: RecompilationRomMeta) =>
  (meta.appVersions?.[0] ?? "").replace(/^0+(?=\d)/, "");

export const refuseOutdatedGame = async (
  installDirectory: string,
  meta: RecompilationRomMeta
) => {
  WindowManager.mainWindow?.webContents.send("on-show-toast", {
    type: "error",
    title: t("rom_update_required", {
      ns: "recompilation",
      name: await getPortName(installDirectory),
      version: getRequiredVersionLabel(meta),
    }),
  });
};

export const writePortSettings = async (
  meta: RecompilationRomMeta,
  baseDirectory: string
) => {
  for (const setting of meta.path?.settings ?? []) {
    const template = pickPortFile(setting.file);
    if (!template) continue;
    const file = resolveRecompilationPath(template, baseDirectory, "");
    if (setting.seedFrom && !(await fileExists(file))) {
      const seed = resolveRecompilationPath(
        setting.seedFrom,
        baseDirectory,
        ""
      );
      if (await fileExists(seed)) {
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        await fs.promises.copyFile(seed, file);
      }
    }
    await writeIniValues(file, setting.values);
  }
};

export const getHydraAccount = async () => {
  if (!HydraApi.isLoggedIn()) return null;
  const user = await db
    .get<string, User | null>(levelKeys.user, { valueEncoding: "json" })
    .catch(() => null);
  return user?.displayName ? { displayName: user.displayName } : null;
};

export const shouldPrepareAfterUpdate = async (ref: RecompilationRef) => {
  if (!getRecompilationRomMeta(ref.slug)?.prepareOnUpdate) return false;
  return Boolean((await getRecompilationRomState(ref))?.romPath);
};

export type RecompilationLaunch =
  | { ok: true; args: string[]; env: Record<string, string> }
  | { ok: false; reason: string };
