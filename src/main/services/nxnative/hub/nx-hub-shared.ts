import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { NxHubRegisteredGame } from "@types";

export const execFileAsync = promisify(execFile);

export interface ShellLibraryState {
  bundleID: string;
  team: string;
  games: NxHubRegisteredGame[];
}
