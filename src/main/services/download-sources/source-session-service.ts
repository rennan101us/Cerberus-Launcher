import { createRequire } from "node:module";

const nodeRequire = createRequire(import.meta.url);
const SOURCES_PARTITION = "persist:download-sources";

export class CloudflareChallengeError extends Error {
  public readonly url: string;
  public readonly status: number;

  constructor(url: string, status = 403) {
    super(
      `Verificação Cloudflare necessária para acessar ${url}. Clique em "Resolver verificação" em Configurações.`
    );
    this.name = "CloudflareChallengeError";
    this.url = url;
    this.status = status;
  }
}

export function isCloudflareChallengeResponse(
  status: number,
  body: string
): boolean {
  if (status !== 403 && status !== 503) return false;
  const sample = body.slice(0, 4096).toLowerCase();
  return (
    sample.includes("challenges.cloudflare.com") ||
    sample.includes("_cf_chl_opt") ||
    sample.includes("just a moment...") ||
    sample.includes("cf-browser-verification")
  );
}

function getElectronModule(): typeof import("electron") | null {
  try {
    return nodeRequire("electron") as typeof import("electron");
  } catch {
    return null;
  }
}

class SourceSessionServiceImpl {
  private activeWindow: import("electron").BrowserWindow | null = null;

  public async fetchTextWithSessionFallback(
    url: string,
    options?: {
      fetchImpl?: typeof fetch;
      timeoutMs?: number;
      accept?: string;
    }
  ): Promise<{ text: string; status: number; etag?: string }> {
    const fetchImpl = options?.fetchImpl ?? fetch;
    const timeoutMs = options?.timeoutMs ?? 60_000;
    const accept = options?.accept ?? "application/json, text/plain, */*";

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetchImpl(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: accept,
        },
        signal: controller.signal,
      });

      const text = await res.text();
      if (res.ok) {
        return {
          text,
          status: res.status,
          etag: res.headers.get("etag") ?? undefined,
        };
      }

      if (!isCloudflareChallengeResponse(res.status, text)) {
        throw new Error(`Failed to fetch download source (${res.status}): ${url}`);
      }
    } finally {
      clearTimeout(timer);
    }

    // Retry via Electron persistent browser session (contains user-solved cf_clearance)
    const electron = getElectronModule();
    if (electron?.session && !options?.fetchImpl) {
      const ses = electron.session.fromPartition(SOURCES_PARTITION);
      const sesController = new AbortController();
      const sesTimer = setTimeout(() => sesController.abort(), timeoutMs);
      try {
        const sesRes = await ses.fetch(url, {
          headers: { Accept: accept },
          signal: sesController.signal,
        });
        const sesText = await sesRes.text();
        if (sesRes.ok && !isCloudflareChallengeResponse(sesRes.status, sesText)) {
          return {
            text: sesText,
            status: sesRes.status,
            etag: sesRes.headers.get("etag") ?? undefined,
          };
        }
        if (isCloudflareChallengeResponse(sesRes.status, sesText)) {
          throw new CloudflareChallengeError(url, sesRes.status);
        }
        throw new Error(
          `Failed to fetch download source (${sesRes.status}): ${url}`
        );
      } finally {
        clearTimeout(sesTimer);
      }
    }

    throw new CloudflareChallengeError(url, 403);
  }

  public async openVerificationWindow(url: string): Promise<boolean> {
    const electron = getElectronModule();
    if (!electron?.BrowserWindow) {
      console.warn("[SourceSessionService] Electron BrowserWindow unavailable");
      return false;
    }

    if (this.activeWindow && !this.activeWindow.isDestroyed()) {
      this.activeWindow.focus();
      await this.activeWindow.loadURL(url);
      return true;
    }

    return new Promise<boolean>((resolve) => {
      const win = new electron.BrowserWindow({
        width: 720,
        height: 760,
        title: "Resolver verificação da fonte",
        autoHideMenuBar: true,
        webPreferences: {
          partition: SOURCES_PARTITION,
          nodeIntegration: false,
          contextIsolation: true,
        },
      });

      this.activeWindow = win;
      let resolved = false;
      const finish = () => {
        if (resolved) return;
        resolved = true;
        this.activeWindow = null;
        resolve(true);
      };

      win.on("closed", finish);
      void win.loadURL(url);
    });
  }
}

export const SourceSessionService = new SourceSessionServiceImpl();
