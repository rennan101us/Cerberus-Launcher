import fs from "node:fs";
import path from "node:path";
import { resolveEmulatorExecutableTarget } from "../../../emulators/macos-app-bundle";
import { duckstationConfigCandidates, findExistingConfig, pcsx2ConfigCandidates } from "../../../emulators/emulator-config";
import { ppssppConfigCandidates } from "../../../emulators/ppsspp-paths";
import type { EmulatorSessionSystem } from "../../../emulators/emulator-session-tracker";
import { getIniValue, readDolphinAccount, readPcsx2Account, readPpssppUsername, readRetroArchAccount, shouldWriteEmulatorAccount, writeDolphinAccount, writePcsx2Account, writePcsx2Token, writePpssppUsername, writeRetroArchAccount } from "../emulator-credential-config";
import { retroArchCredentialConfigCandidates, readText, writeIfChanged, pcsx2SecretsPath, unixTimestamp, absolutePaths, ppssppTokenPath, readTextOrEmptyIfMissing, CREDENTIAL_FILE_MODE, resolveDolphinConfig, getCredentialEmulatorForSystem } from "./emulator-credential-sync-part-1";
import type { CredentialEmulator, CredentialHandler } from "./emulator-credential-sync-part-1";

export const HANDLERS: Record<CredentialEmulator, CredentialHandler> = {
  retroarch: {
    apply: async (executablePath, account) => {
      const configPath = findExistingConfig(
        retroArchCredentialConfigCandidates(executablePath)
      );
      if (!configPath) return null;

      const content = await readText(configPath);
      if (content === null) return null;
      if (
        !shouldWriteEmulatorAccount(
          readRetroArchAccount(content),
          account.username
        )
      ) {
        return null;
      }

      await writeIfChanged(
        configPath,
        content,
        writeRetroArchAccount(content, account.username, account.token)
      );
      return configPath;
    },
  },
  pcsx2: {
    apply: async (executablePath, account) => {
      const configPath = findExistingConfig(
        pcsx2ConfigCandidates(executablePath)
      );
      if (!configPath) return null;

      const content = await readText(configPath);
      if (content === null) return null;

      const secretsPath = pcsx2SecretsPath(configPath);
      const secretsContent = await readText(secretsPath);
      if (
        !shouldWriteEmulatorAccount(
          readPcsx2Account(content, secretsContent),
          account.username
        )
      ) {
        return null;
      }

      if (secretsContent === null) {
        await writeIfChanged(
          configPath,
          content,
          writePcsx2Token(
            writePcsx2Account(content, account.username, unixTimestamp()),
            account.token
          )
        );
      } else {
        const updatedSecrets = writePcsx2Token(secretsContent, account.token);
        await writeIfChanged(secretsPath, secretsContent, updatedSecrets);

        try {
          await writeIfChanged(
            configPath,
            content,
            writePcsx2Account(content, account.username, unixTimestamp())
          );
        } catch (error) {
          await writeIfChanged(secretsPath, updatedSecrets, secretsContent);
          throw error;
        }
      }

      return configPath;
    },
  },
  ppsspp: {
    apply: async (executablePath, account) => {
      const configPath = findExistingConfig(
        absolutePaths(ppssppConfigCandidates(executablePath ?? ""))
      );
      if (!configPath) return null;

      const content = await readText(configPath);
      if (content === null) return null;

      const tokenPath = ppssppTokenPath(configPath);
      const existingToken = await readTextOrEmptyIfMissing(tokenPath);
      if (existingToken === null) return null;
      if (
        !shouldWriteEmulatorAccount(
          {
            username: readPpssppUsername(content),
            hasToken: Boolean(existingToken),
          },
          account.username
        )
      ) {
        return null;
      }

      await fs.promises.writeFile(tokenPath, account.token, {
        encoding: "utf8",
        mode: CREDENTIAL_FILE_MODE,
      });

      try {
        await writeIfChanged(
          configPath,
          content,
          writePpssppUsername(content, account.username)
        );
      } catch (error) {
        await fs.promises.rm(tokenPath, { force: true });
        throw error;
      }

      return configPath;
    },
  },
  dolphin: {
    apply: async (executablePath, account) => {
      const configPath = resolveDolphinConfig(executablePath);
      if (!configPath) return null;

      const content = await readTextOrEmptyIfMissing(configPath);
      if (content === null) return null;
      if (
        !shouldWriteEmulatorAccount(
          readDolphinAccount(content),
          account.username
        )
      ) {
        return null;
      }

      await writeIfChanged(
        configPath,
        content,
        writeDolphinAccount(content, account.username, account.token),
        CREDENTIAL_FILE_MODE
      );
      return configPath;
    },
  },
};

export const readConfigText = (configPath: string | null) =>
  configPath ? readText(configPath) : Promise.resolve(null);

export const SIGNED_IN_USERNAME_READERS: Record<
  CredentialEmulator,
  (executablePath: string | null) => Promise<string | null>
> = {
  retroarch: async (executablePath) => {
    const content = await readConfigText(
      findExistingConfig(retroArchCredentialConfigCandidates(executablePath))
    );
    return content ? readRetroArchAccount(content).username : null;
  },
  pcsx2: async (executablePath) => {
    const content = await readConfigText(
      findExistingConfig(pcsx2ConfigCandidates(executablePath))
    );
    return content ? readPcsx2Account(content, null).username : null;
  },
  ppsspp: async (executablePath) => {
    const content = await readConfigText(
      findExistingConfig(
        absolutePaths(ppssppConfigCandidates(executablePath ?? ""))
      )
    );
    return content ? readPpssppUsername(content) : null;
  },
  dolphin: async (executablePath) => {
    const content = await readConfigText(resolveDolphinConfig(executablePath));
    return content ? readDolphinAccount(content).username : null;
  },
};

export const readDuckStationUsername = async (executablePath: string | null) => {
  const portableConfig = executablePath
    ? path.join(path.dirname(executablePath), "settings.ini")
    : null;
  const configPath =
    portableConfig && fs.existsSync(portableConfig)
      ? portableConfig
      : findExistingConfig(duckstationConfigCandidates());
  const content = await readConfigText(configPath);
  return content ? getIniValue(content, "Cheevos", "Username") : null;
};

export const readEmulatorSignedInUsername = async (
  system: EmulatorSessionSystem,
  executablePath: string | null
) => {
  const resolvedPath = executablePath
    ? (resolveEmulatorExecutableTarget(path.normalize(executablePath)) ??
      executablePath)
    : null;

  if (system === "ps1") {
    return readDuckStationUsername(resolvedPath).catch(() => null);
  }

  const emulator = getCredentialEmulatorForSystem(system);
  if (!emulator) return null;

  return SIGNED_IN_USERNAME_READERS[emulator](resolvedPath).catch(() => null);
};
