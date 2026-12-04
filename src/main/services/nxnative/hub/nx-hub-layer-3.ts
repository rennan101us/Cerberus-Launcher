import type { NxIosDevice, NxSigningTeam } from "@types";
import { NxHubServiceLayer2 } from "./nx-hub-layer-2";
import { execFileAsync } from "./nx-hub-shared";

export class NxHubServiceLayer3 extends NxHubServiceLayer2 {
  public static async discoverSigningTeams(): Promise<NxSigningTeam[]> {
    const teams: NxSigningTeam[] = [];
    const seenIds = new Set<string>();

    const [keychainStdout, xcodeJsonStdout] = await Promise.all([
      execFileAsync(
        "/usr/bin/security",
        ["find-identity", "-v", "-p", "codesigning"],
        { encoding: "utf8", timeout: 3500 }
      )
        .then((r) => r.stdout)
        .catch(() => ""),
      execFileAsync(
        "/bin/sh",
        [
          "-c",
          "/usr/bin/defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null | /usr/bin/plutil -convert json -o - - 2>/dev/null",
        ],
        { encoding: "utf8", timeout: 3500 }
      )
        .then((r) => r.stdout)
        .catch(() => ""),
    ]);

    // 1. Parse Xcode Accounts (IDEProvisioningTeamByIdentifier)
    if (xcodeJsonStdout.trim().startsWith("{")) {
      try {
        const rawJson = JSON.parse(xcodeJsonStdout) as Record<string, any>;
        const map = (rawJson.IDEProvisioningTeamByIdentifier ?? rawJson) as Record<
          string,
          Array<{
            teamID?: string;
            teamName?: string;
            teamType?: string;
            isFreeProvisioningTeam?: boolean | number | string;
          }>
        >;
        for (const arr of Object.values(map)) {
          if (!Array.isArray(arr)) continue;
          for (const item of arr) {
            const tid = item.teamID?.trim();
            if (!tid || seenIds.has(tid)) continue;
            seenIds.add(tid);
            const tname = item.teamName?.trim() || tid;
            const isFree =
              item.isFreeProvisioningTeam === true ||
              item.isFreeProvisioningTeam === 1 ||
              item.isFreeProvisioningTeam === "1";
            const hasCert =
              keychainStdout.includes(tid) || keychainStdout.includes(tname);
            const suffix = isFree ? " (Personal Team)" : "";
            teams.push({
              id: tid,
              name: tname,
              displayName: `${tname}${suffix} [${tid}]`,
              isFreeProvisioningTeam: isFree,
              hasCertificateInKeychain: hasCert,
            });
          }
        }
      } catch {
        // ignore JSON parse errors
      }
    }

    // 2. Parse Keychain Signing Identities
    const certMatches = keychainStdout.split(/\r?\n/);
    for (const line of certMatches) {
      const m =
        /"((?:Apple Development|iPhone Developer|Apple Distribution|iPhone Distribution|iOS Development):\s*([^"]+))"/.exec(
          line
        );
      if (!m) continue;
      const fullCert = m[1].trim();
      const subject = m[2].trim();
      const teamIdMatch = /\(([A-Z0-9]{10})\)/.exec(subject);
      const tid = teamIdMatch?.[1] || subject;
      if (seenIds.has(tid)) continue;
      seenIds.add(tid);
      teams.push({
        id: tid,
        name: subject,
        displayName: teamIdMatch ? `${subject}` : fullCert,
        isFreeProvisioningTeam: false,
        hasCertificateInKeychain: true,
      });
    }

    return teams;
  }

  public static async listIosDevicesAndTeams(force = false): Promise<{
    devices: NxIosDevice[];
    teams: NxSigningTeam[];
  }> {
    if (
      !force &&
      this.iosInfoCache &&
      Date.now() - this.iosInfoCache.at < 15_000
    ) {
      return this.iosInfoCache.value;
    }

    const [devices, teams] = await Promise.all([
      this.discoverConnectedIosDevices(),
      this.discoverSigningTeams(),
    ]);

    const value = { devices, teams };
    this.iosInfoCache = { at: Date.now(), value };
    return value;
  }
}
