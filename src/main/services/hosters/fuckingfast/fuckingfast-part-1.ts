import axios from "axios";
import { setTimeout as sleep } from "node:timers/promises";

export const HOSTER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:144.0) Gecko/20100101 Firefox/144.0";

export async function extractHosterFilename(
  url: string,
  directUrl?: string
): Promise<string> {
  if (url.includes("#")) {
    const fragment = url.split("#")[1];
    if (fragment && !fragment.startsWith("http")) {
      return fragment;
    }
  }

  if (directUrl) {
    try {
      const response = await axios.head(directUrl, {
        timeout: 10000,
        headers: { "User-Agent": HOSTER_USER_AGENT },
      });

      const contentDisposition = response.headers["content-disposition"];
      if (contentDisposition) {
        const filenameMatch = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(
          contentDisposition
        );
        if (filenameMatch && filenameMatch[1]) {
          return filenameMatch[1].replace(/['"]/g, "");
        }
      }
    } catch {
      // Ignore errors
    }

    const urlPath = new URL(directUrl).pathname;
    const filename = urlPath.split("/").pop()?.split("?")[0];
    if (filename) {
      return filename;
    }
  }

  return "downloaded_file";
}

export function handleHosterError(error: unknown): never {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 404) {
      throw new Error("File not found");
    }
    if (error.response?.status === 429) {
      throw new Error("Rate limit exceeded. Please try again later.");
    }
    if (error.response?.status === 403) {
      throw new Error("Access denied. File may be private or deleted.");
    }
    throw new Error(`Network error: ${error.response?.status || "Unknown"}`);
  }
  throw error;
}

export const FUCKINGFAST_PARTITION = "persist:hydra-fuckingfast";

export const PAGE_TIMEOUT_MS = 45_000;

export const PAGE_POLL_INTERVAL_MS = 500;

export const WINDOW_IDLE_CLOSE_MS = 60_000;

export type PageState = "ready" | "pending" | "not-found" | "rate-limited";

export const withDeadline = async <T>(
  promise: Promise<T>,
  deadline: number,
  fallback: T
): Promise<T> => {
  const timer = new AbortController();
  try {
    return await Promise.race([
      promise,
      sleep(Math.max(0, deadline - Date.now()), fallback, {
        signal: timer.signal,
      }),
    ]);
  } finally {
    timer.abort();
  }
};

export const readPageState = (goPath: string) => `(() => {
  if (document.querySelector('[hx-post="' + ${JSON.stringify(goPath)} + '"]')) return "ready";
  const text = document.body ? document.body.innerText : "";
  if (text.includes("File Not Found Or Deleted")) return "not-found";
  if (/rate limit/i.test(text)) return "rate-limited";
  return "pending";
})()`;

export const requestDownloadLink = (goPath: string) => `(async () => {
  const response = await fetch(${JSON.stringify(goPath)}, {
    method: "POST",
    headers: { "HX-Request": "true", "HX-Current-URL": location.href },
  });
  return { status: response.status, redirect: response.headers.get("HX-Redirect") };
})()`;
