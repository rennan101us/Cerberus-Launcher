import { BrowserWindow, session } from "electron";
import { DEFAULT_DOWNLOAD_SELECTORS, DEFAULT_RESOLVER_TIMEOUT_MS, INTERACTIVE_RESOLVER_TIMEOUT_MS, HOSTER_BROWSER_USER_AGENT, collectSessionCookieHeader, HUMAN_GATE_REVEAL_DELAY_MS, POLL_INTERVAL_MS } from "./electron-resolver-part-1";
import type { BrowserHosterResolverOptions, ResolvedHosterDownload } from "./electron-resolver-part-1";

export async function resolveHosterViaBrowserWindow(
  uri: string,
  options: BrowserHosterResolverOptions = {}
): Promise<ResolvedHosterDownload | null> {
  const selectors = options.selectors?.length
    ? options.selectors
    : DEFAULT_DOWNLOAD_SELECTORS;
  const baseTimeoutMs = options.timeoutMs ?? DEFAULT_RESOLVER_TIMEOUT_MS;
  const interactiveTimeoutMs =
    options.interactiveTimeoutMs ?? INTERACTIVE_RESOLVER_TIMEOUT_MS;

  return new Promise((resolve) => {
    let settled = false;
    let revealedForHumanCheck = false;
    let pollTimer: NodeJS.Timeout | null = null;
    let timeoutTimer: NodeJS.Timeout | null = null;

    const resolverSession = session.fromPartition("persist:hoster_resolver");

    const win = new BrowserWindow({
      show: false,
      width: 1040,
      height: 760,
      title: "Cerberus — Preparando download...",
      webPreferences: {
        session: resolverSession,
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
      },
    });
    const originHost = (() => {
      try {
        return new URL(uri).hostname.replace(/^www\./i, "").toLowerCase();
      } catch {
        return "";
      }
    })();

    win.webContents.setUserAgent(HOSTER_BROWSER_USER_AGENT);
    win.webContents.setWindowOpenHandler((details) => {
      const target = details.url || "";
      if (/^https?:\/\//i.test(target) && !win.isDestroyed()) {
        try {
          const targetHost = new URL(target).hostname
            .replace(/^www\./i, "")
            .toLowerCase();
          const isSameHoster =
            originHost &&
            (targetHost === originHost || targetHost.endsWith(`.${originHost}`));
          const looksLikeFileUrl =
            /\/d\/|\/download\/|\.(?:zip|rar|7z|iso|exe|bin|tar|gz|part\d+)(?:$|\?)/i.test(
              target
            );
          if (isSameHoster || looksLikeFileUrl) {
            void win.loadURL(target).catch(() => {});
          }
        } catch {
          // ignore malformed popup url
        }
      }
      return { action: "deny" };
    });

    const cleanupTimers = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (timeoutTimer) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
    };

    const finish = (result: ResolvedHosterDownload | null) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      resolverSession.removeListener("will-download", onWillDownload);
      if (!win.isDestroyed()) {
        win.destroy();
      }
      resolve(result);
    };

    const resetTimeout = (ms: number) => {
      if (timeoutTimer) clearTimeout(timeoutTimer);
      timeoutTimer = setTimeout(() => finish(null), ms);
    };

    const onWillDownload = async (
      _event: Electron.Event,
      item: Electron.DownloadItem,
      webContents: Electron.WebContents
    ) => {
      if (settled || win.isDestroyed() || webContents.id !== win.webContents.id) {
        return;
      }
      const downloadUrl = item.getURL();
      const refererUrl = win.webContents.getURL() || uri;
      try {
        item.cancel();
      } catch {
        // ignore
      }

      if (!downloadUrl || !/^https?:\/\//i.test(downloadUrl)) return;

      const cookieHeader = await collectSessionCookieHeader(resolverSession, [
        downloadUrl,
        refererUrl,
        uri,
      ]);

      const headers: Record<string, string> = {
        "User-Agent": HOSTER_BROWSER_USER_AGENT,
        Referer: refererUrl,
      };
      if (cookieHeader) {
        headers.Cookie = cookieHeader;
      }

      finish({ url: downloadUrl, headers });
    };

    resolverSession.on("will-download", onWillDownload);
    resetTimeout(baseTimeoutMs);

    let humanGateFirstSeenAt: number | null = null;

    const inspectPage = async () => {
      if (settled || win.isDestroyed()) return;
      try {
        const result = (await win.webContents.executeJavaScript(
          `(function(selectors){
            const title = (document.title || "").toLowerCase();
            const turnstileInput = document.querySelector('input[name="cf-turnstile-response"]');
            const turnstileSolved = Boolean(turnstileInput && turnstileInput.value && turnstileInput.value.trim().length > 10);
            const hasHumanGate = Boolean(
              (!turnstileSolved && document.querySelector(
                'iframe[src*="challenges.cloudflare.com"], iframe[src*="turnstile"], iframe[src*="recaptcha"], iframe[src*="hcaptcha"], .cf-turnstile, .g-recaptcha, .h-captcha, #challenge-running, #challenge-stage'
              )) ||
              title.includes("just a moment") ||
              title.includes("attention required") ||
              title.includes("verify you are human")
            );
            if (hasHumanGate) {
              return { status: "human_gate" };
            }

            const now = Date.now();
            if (window.__cerberusLastClickAt && now - window.__cerberusLastClickAt < 2800) {
              return { status: "cooldown" };
            }

            const isVisibleAndEnabled = (el) => {
              if (!el || el.disabled) return false;
              if (el.getAttribute("aria-disabled") === "true") return false;
              const style = window.getComputedStyle(el);
              if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
              const rect = el.getBoundingClientRect();
              return rect.width > 0 && rect.height > 0;
            };

            for (const sel of selectors) {
              const el = document.querySelector(sel);
              if (isVisibleAndEnabled(el)) {
                const txt = (el.textContent || el.value || "").toLowerCase();
                if (/wait|aguarde|\\b\\d+\\s*s\\b/.test(txt) && el.tagName === "BUTTON") {
                  continue;
                }
                window.__cerberusLastClickAt = now;
                el.click();
                return { status: "clicked", selector: sel };
              }
            }

            const form = document.querySelector('form[name="F1"], form[action*="download"]');
            if (form) {
              const submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
              if (!submitBtn || isVisibleAndEnabled(submitBtn)) {
                window.__cerberusLastClickAt = now;
                if (submitBtn) submitBtn.click();
                else form.submit();
                return { status: "submitted" };
              }
            }

            return { status: "waiting" };
          })(${JSON.stringify(selectors)});`,
          true
        )) as { status?: string } | null;

        if (result?.status === "human_gate") {
          humanGateFirstSeenAt ??= Date.now();
          if (
            !revealedForHumanCheck &&
            Date.now() - humanGateFirstSeenAt >= HUMAN_GATE_REVEAL_DELAY_MS
          ) {
            revealedForHumanCheck = true;
            if (!win.isDestroyed()) {
              win.setTitle(
                "Cerberus — Complete a verificação para iniciar o download"
              );
              win.show();
              win.focus();
            }
            resetTimeout(interactiveTimeoutMs);
          }
        } else {
          humanGateFirstSeenAt = null;
        }
      } catch {
        // page may be navigating; retry on next poll tick
      }
    };

    const startPolling = () => {
      if (settled || pollTimer) return;
      void inspectPage();
      pollTimer = setInterval(() => {
        void inspectPage();
      }, POLL_INTERVAL_MS);
    };

    win.webContents.on("did-finish-load", startPolling);
    win.on("closed", () => finish(null));

    void win.loadURL(uri).catch(() => finish(null));
  });
}
