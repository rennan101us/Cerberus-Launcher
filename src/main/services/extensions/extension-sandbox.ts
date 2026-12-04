import vm from "node:vm";
import { createRequire } from "node:module";
import axios from "axios";

const ACTION_ALLOWED_MODULES = new Set([
  "node:fs",
  "fs",
  "node:path",
  "path",
  "node:os",
  "os",
  "node:child_process",
  "child_process",
  "node:util",
  "util",
]);
const hostRequire = createRequire(import.meta.url);
import type {
  ExtensionBundlePayload,
  ExtensionContext,
  ExtensionExports,
  ExtensionHttpClient,
  ExtensionLogger,
} from "./extension-types.js";

const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export interface LoggerLike {
  info: (message: string, ...args: any[]) => void;
  warn: (message: string, ...args: any[]) => void;
  error: (message: string, ...args: any[]) => void;
}

const fallbackLogger: LoggerLike = {
  info: (msg, ...args) => console.log(msg, ...args),
  warn: (msg, ...args) => console.warn(msg, ...args),
  error: (msg, ...args) => console.error(msg, ...args),
};

let activeLogger: LoggerLike = fallbackLogger;

export function setExtensionSandboxLogger(customLogger: LoggerLike): void {
  activeLogger = customLogger;
}

export function createExtensionHttpClient(): ExtensionHttpClient {
  return {
    async get<T = any>(
      url: string,
      options?: {
        headers?: Record<string, string>;
        timeout?: number;
        params?: Record<string, any>;
      }
    ) {
      const response = await axios.get<T>(url, {
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          ...(options?.headers ?? {}),
        },
        timeout: options?.timeout ?? 15000,
        params: options?.params,
        maxContentLength: 10 * 1024 * 1024,
      });

      return {
        data: response.data,
        status: response.status,
        statusText: response.statusText,
        headers: response.headers as Record<string, string>,
      };
    },

    async post<T = any>(
      url: string,
      body?: any,
      options?: {
        headers?: Record<string, string>;
        timeout?: number;
      }
    ) {
      const response = await axios.post<T>(url, body, {
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          ...(options?.headers ?? {}),
        },
        timeout: options?.timeout ?? 15000,
        maxContentLength: 10 * 1024 * 1024,
      });

      return {
        data: response.data,
        status: response.status,
        statusText: response.statusText,
        headers: response.headers as Record<string, string>,
      };
    },
  };
}

export function createExtensionLogger(
  extensionId: string,
  loggerOverride?: LoggerLike
): ExtensionLogger {
  const prefix = `[Extension:${extensionId}]`;
  const baseLogger = loggerOverride ?? activeLogger;
  return {
    info: (msg: string, ...args: any[]) => baseLogger.info(`${prefix} ${msg}`, ...args),
    warn: (msg: string, ...args: any[]) => baseLogger.warn(`${prefix} ${msg}`, ...args),
    error: (msg: string, ...args: any[]) => baseLogger.error(`${prefix} ${msg}`, ...args),
  };
}

export function executeExtensionScript(
  payload: ExtensionBundlePayload,
  extraParams?: Record<string, any>
): { exports: ExtensionExports; context: ExtensionContext } {
  const httpClient = createExtensionHttpClient();
  const extLogger = createExtensionLogger(payload.manifest.id);

  const context: ExtensionContext = {
    http: httpClient,
    logger: extLogger,
    params: extraParams ?? {},
    env: {
      PLATFORM: process.platform,
      ARCH: process.arch,
    },
  };

  const moduleObj = { exports: {} as ExtensionExports };

  const scopedRequire =
    payload.manifest.type === "action"
      ? (specifier: string) => {
          if (!ACTION_ALLOWED_MODULES.has(specifier)) {
            throw new Error(`Module "${specifier}" is not allowed in extension sandbox`);
          }
          return hostRequire(specifier);
        }
      : undefined;

  const sandboxContext = vm.createContext({
    console: {
      log: (...args: any[]) => extLogger.info(args.join(" ")),
      info: (...args: any[]) => extLogger.info(args.join(" ")),
      warn: (...args: any[]) => extLogger.warn(args.join(" ")),
      error: (...args: any[]) => extLogger.error(args.join(" ")),
    },
    context,
    module: moduleObj,
    exports: moduleObj.exports,
    ...(scopedRequire ? { require: scopedRequire } : {}),
    process: {
      platform: process.platform,
      arch: process.arch,
    },
    URL,
    URLSearchParams,
    Buffer,
    setTimeout,
    clearTimeout,
  });

  const script = new vm.Script(payload.code, {
    filename: `cerberus-ext://${payload.manifest.id}.js`,
  });

  script.runInContext(sandboxContext, {
    timeout: 15000,
  });

  return {
    exports: moduleObj.exports,
    context,
  };
}
