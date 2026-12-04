#!/usr/bin/env node
/**
 * Modularity guardrail (The 300-Line Rule).
 * Fails if any new source file exceeds 300 lines or if an existing baseline file grows.
 * Usage:
 *   node scripts/check-modularity.mjs
 *   node scripts/check-modularity.mjs --update-baseline
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const BASELINE_PATH = path.join(ROOT, "scripts", "modularity-baseline.json");
const MAX_LINES = 300;
const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx"]);
const STYLE_EXTS = new Set([".scss", ".css"]);
const IGNORED_DIRS = new Set(["node_modules", "dist", "out", "__tests__"]);

const updateBaseline = process.argv.includes("--update-baseline");

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, results);
      continue;
    }
    const ext = path.extname(entry.name);
    if (!CODE_EXTS.has(ext) && !STYLE_EXTS.has(ext)) continue;
    if (entry.name.includes(".test.") || entry.name.includes(".spec.")) continue;

    const content = fs.readFileSync(full, "utf8");
    const lines = content === "" ? 0 : content.split("\n").length;
    const rel = path.relative(ROOT, full).replaceAll(path.sep, "/");
    results.push({ rel, lines, isStyle: STYLE_EXTS.has(ext) });
  }
  return results;
}

const files = walk(SRC_DIR);
const oversized = files
  .filter((f) => f.lines > MAX_LINES)
  .sort((a, b) => b.lines - a.lines || a.rel.localeCompare(b.rel));

if (updateBaseline) {
  const baseline = {
    maxLines: MAX_LINES,
    generatedAt: new Date().toISOString(),
    totalSourceFiles: files.length,
    oversizedCount: oversized.length,
    files: Object.fromEntries(oversized.map((f) => [f.rel, f.lines])),
  };
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + "\n");
  console.log(
    `[check-modularity] Baseline updated: ${oversized.length}/${files.length} files > ${MAX_LINES} lines.`
  );
  process.exit(0);
}

if (!fs.existsSync(BASELINE_PATH)) {
  console.error(
    "[check-modularity] Missing scripts/modularity-baseline.json. Run with --update-baseline first."
  );
  process.exit(1);
}

const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8"));
const baseFiles = baseline.files ?? {};

const newViolations = [];
const grewViolations = [];
let improvedCount = 0;

for (const f of oversized) {
  if (!(f.rel in baseFiles)) {
    newViolations.push(f);
  } else if (f.lines > baseFiles[f.rel]) {
    grewViolations.push({ ...f, prev: baseFiles[f.rel] });
  } else if (f.lines < baseFiles[f.rel]) {
    improvedCount++;
  }
}

const resolvedCount = Object.keys(baseFiles).filter(
  (rel) => !oversized.some((f) => f.rel === rel)
).length;

const compliant = files.length - oversized.length;
const pct = ((compliant / files.length) * 100).toFixed(1);
console.log(
  `[check-modularity] ${compliant}/${files.length} (${pct}%) <= ${MAX_LINES} lines | >${MAX_LINES}: ${oversized.length} (resolved: ${resolvedCount}, shrunk: ${improvedCount})`
);

if (newViolations.length > 0) {
  console.error(`\nNew files exceeding ${MAX_LINES} lines (${newViolations.length}):`);
  for (const v of newViolations.slice(0, 20)) {
    console.error(`  + ${v.lines}  ${v.rel}`);
  }
}

if (grewViolations.length > 0) {
  console.error(`\nBaseline files that grew (${grewViolations.length}):`);
  for (const v of grewViolations.slice(0, 20)) {
    console.error(`  ^ ${v.prev} -> ${v.lines}  ${v.rel}`);
  }
}

if (newViolations.length > 0 || grewViolations.length > 0) {
  process.exit(1);
}

console.log("[check-modularity] OK — no new modularity regressions.");
