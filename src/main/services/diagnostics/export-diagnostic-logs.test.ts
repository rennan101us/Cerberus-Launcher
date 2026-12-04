import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildSanitizedDiagnosticBundle,
  sanitizeDiagnosticText,
} from "./export-diagnostic-logs.js";

test("sanitizeDiagnosticText redacts user paths and tokens", () => {
  const raw = [
    "Path: /Users/player/Games/EldenRing",
    "Win: C:\\Users\\Alice\\AppData\\Cerberus",
    "Auth: Bearer eyJhbGciOiJIUzI1NiJ9.secret.sig",
    "Key: AIzaSyD1234567890abcdefghijkLMNOP",
  ].join("\n");

  const clean = sanitizeDiagnosticText(raw);
  assert.doesNotMatch(clean, /rennan|Alice|eyJhbGci|AIzaSy/);
  assert.match(clean, /\/Users\/\[REDACTED\]/);
  assert.match(clean, /C:\\Users\\\[REDACTED\]/);
  assert.match(clean, /Bearer \[REDACTED\]/);
  assert.match(clean, /\[REDACTED_GOOGLE_KEY\]/);
});

test("buildSanitizedDiagnosticBundle reads and sanitizes log files", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-diag-"));
  t.after(async () => fs.rm(tmp, { recursive: true, force: true }));

  await fs.writeFile(
    path.join(tmp, "main.log"),
    "Error at /Users/secretuser/Desktop with sk-1234567890abcdefghijklmno\n",
    "utf8"
  );

  const report = await buildSanitizedDiagnosticBundle({
    logDir: tmp,
    appVersion: "0.1.0-beta.1",
  });

  assert.match(report, /App Version: 0\.1\.0-beta\.1/);
  assert.match(report, /--- FILE: main\.log ---/);
  assert.doesNotMatch(report, /secretuser|sk-1234567890/);
});
