import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createDefaultRuntimeConfig } from "./default-runtime-config";

export const execFileAsync = promisify(execFile);

export { createDefaultRuntimeConfig };
