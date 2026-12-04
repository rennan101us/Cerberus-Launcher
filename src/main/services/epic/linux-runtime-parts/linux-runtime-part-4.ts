import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import stringArgv from "string-argv";
import type { Game } from "@types";
import { Wine } from "../../wine";
import { hasLinuxPrefixProcesses } from "../../umu-supervised-process";
import { EpicManagedError, type EpicManagedTarget } from "../legendary-managed-runtime";
import type { EpicInstalledGame } from "../installation";
import type { UmuStatusListener } from "../../umu-launch-monitor";
import { resolveEpicWindowsPath } from "../windows-path";
import { EPIC_PREREQUISITE_TIMEOUT_MS } from "../constants";
import { EPIC_LINUX_PATH_TIMEOUT_MS, EPIC_LINUX_RECEIPT_SCHEMA } from "../linux-runtime-constants";
import { epicLinuxPrerequisiteIdentity, parseEpicLinuxMappedPath, parseEpicPrerequisiteResult } from "../linux-runtime-protocol";
import { runTool, prepareUnlocked } from "./linux-runtime-part-3";
import { resolveEpicLinuxPrefixPath, fileHash, loadReceipt, prerequisiteHelperPath, writePrivateJson, privateJson, assertSignal, receiptPath } from "./linux-runtime-part-1";
import { withEpicLinuxPrefixMutation, protonFingerprint, getEpicLinuxPrefixGeneration } from "./linux-runtime-part-2";
import type { PreparedEpicLinuxContext } from "./linux-runtime-part-1";

export async function mapEpicLinuxPath(
  context: PreparedEpicLinuxContext,
  posixPath: string,
  signal = new AbortController().signal
) {
  const real = await fs.realpath(posixPath).catch(() => null);
  // Proton's getnativepath requires an existing path. Map and roundtrip the
  // existing parent, then append only a validated Windows basename for output.
  if (!real) {
    const name = path.basename(posixPath);
    if (!name || name === "." || name === ".." || /[<>:"|?*\\\0]/.test(name))
      throw new EpicManagedError("invalid-path");
    return path.win32.join(
      await mapEpicLinuxPath(
        context,
        await fs.realpath(path.dirname(posixPath)),
        signal
      ),
      name
    );
  }
  const canonical = real;
  if (!path.isAbsolute(canonical) || canonical.includes("\0"))
    throw new EpicManagedError("invalid-path");
  const mapped = parseEpicLinuxMappedPath(
    (
      await runTool(context, canonical, [], {
        signal,
        verb: "getcompatpath",
        captureOutput: true,
        timeoutMs: EPIC_LINUX_PATH_TIMEOUT_MS,
      })
    ).stdout,
    true
  );
  const roundtrip = parseEpicLinuxMappedPath(
    (
      await runTool(context, mapped, [], {
        signal,
        verb: "getnativepath",
        captureOutput: true,
        timeoutMs: EPIC_LINUX_PATH_TIMEOUT_MS,
      })
    ).stdout,
    false
  );
  const back = await fs
    .realpath(roundtrip)
    .catch(() =>
      path.join(path.resolve(path.dirname(roundtrip)), path.basename(roundtrip))
    );
  if (path.relative(canonical, back) !== "")
    throw new EpicManagedError("invalid-path");
  return mapped;
}

export async function ensureEpicLinuxPrerequisites(input: {
  game: Game;
  target: EpicManagedTarget;
  installed: EpicInstalledGame;
  signal: AbortSignal;
  offline?: boolean;
  onStatus?: UmuStatusListener;
}): Promise<PreparedEpicLinuxContext> {
  const prefix = await resolveEpicLinuxPrefixPath(
    input.game,
    input.target.owner,
    input.target.artifactId
  );
  return withEpicLinuxPrefixMutation(
    prefix,
    async () => {
      const context = await prepareUnlocked(
        input.game,
        input.target,
        prefix,
        { ...input, installPath: input.installed.installPath },
        input.installed.version
      );
      const info = input.installed.prereq_info;
      if (!info) return context;
      if (typeof info.path !== "string" || typeof info.args !== "string")
        throw new EpicManagedError("prerequisites-required");
      const executable = await resolveEpicWindowsPath(
        input.installed.installPath,
        info.path
      );
      if (!executable || !/\.(?:exe|msi)$/i.test(executable))
        throw new EpicManagedError("prerequisites-required");
      const args = stringArgv(info.args);
      const fingerprint = epicLinuxPrerequisiteIdentity(
        input.installed.version,
        await fileHash(executable, input.signal),
        args,
        context.prefixGeneration,
        context.protonFingerprint
      );
      const receipt = await loadReceipt(input.target);
      if (receipt?.prerequisite === fingerprint) return context;
      if (input.offline) throw new EpicManagedError("prerequisites-required");
      const helper = prerequisiteHelperPath();
      if (!(await fs.stat(helper).catch(() => null))?.isFile())
        throw new EpicManagedError("compatibility-runtime-unavailable");
      const directory = await fs.mkdtemp(
        path.join(prefix, ".hydra-prerequisite-")
      );
      const requestFile = path.join(directory, "request.json"),
        resultFile = path.join(directory, "result.json");
      let preserveDirectory = false;
      try {
        // Each UMU mapping touches the same prefix/runtime. Keep these operations
        // ordered instead of launching four concurrent Wine/container sessions.
        const windowsExecutable = await mapEpicLinuxPath(
          context,
          executable,
          input.signal
        );
        const cwd = await mapEpicLinuxPath(
          context,
          path.dirname(executable),
          input.signal
        );
        const resultPath = await mapEpicLinuxPath(
          context,
          resultFile,
          input.signal
        );
        const requestPath = await mapEpicLinuxPath(
          context,
          requestFile,
          input.signal
        );
        const executeRequest = async (
          kind: "exe" | "msi" | "reboot",
          executable: string,
          args: string[]
        ) => {
          const nonce = randomUUID();
          await fs.rm(resultFile, { force: true });
          await writePrivateJson(requestFile, {
            schemaVersion: 1,
            kind,
            executable,
            args,
            cwd,
            nonce,
            resultPath,
          });
          await runTool(context, helper, [requestPath], {
            ...input,
            captureOutput: false,
            timeoutMs: EPIC_PREREQUISITE_TIMEOUT_MS,
          });
          try {
            return parseEpicPrerequisiteResult(
              await privateJson(resultFile),
              nonce
            );
          } catch {
            throw new EpicManagedError("prerequisites-required");
          }
        };
        const exitCode = await executeRequest(
          /\.msi$/i.test(executable) ? "msi" : "exe",
          windowsExecutable,
          args
        );
        if (![0, 3010, 1641].includes(exitCode))
          throw new EpicManagedError("prerequisites-required");
        if (exitCode !== 0 && (await executeRequest("reboot", "", [])) !== 0)
          throw new EpicManagedError("prerequisites-required");
        assertSignal(input.signal);
        if (await hasLinuxPrefixProcesses(prefix))
          throw new EpicManagedError("compatibility-prefix-busy");
        if (
          !Wine.isPrefixReadyForRestore(prefix) ||
          (await getEpicLinuxPrefixGeneration(prefix)) !==
            context.prefixGeneration ||
          (await protonFingerprint(context.protonPath)) !==
            context.protonFingerprint
        )
          throw new EpicManagedError("compatibility-runtime-unavailable");
        await writePrivateJson(receiptPath(input.target), {
          ...receipt,
          schemaVersion: EPIC_LINUX_RECEIPT_SCHEMA,
          umuVersion: context.umuVersion,
          umuFingerprint: context.umuFingerprint,
          artifactId: input.target.artifactId,
          platform: input.target.platform,
          buildVersion: input.installed.version,
          installPath: context.installPath,
          winePrefixPath: prefix,
          prefixGeneration: context.prefixGeneration,
          protonPath: context.protonPath,
          protonFingerprint: context.protonFingerprint,
          prerequisite: fingerprint,
        });
        return context;
      } catch (error) {
        preserveDirectory =
          (error as { code?: string }).code === "cleanup-failed";
        throw error;
      } finally {
        if (!preserveDirectory)
          await fs.rm(directory, { recursive: true, force: true });
      }
    },
    undefined,
    input.signal
  );
}
