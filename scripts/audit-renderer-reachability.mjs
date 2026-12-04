#!/usr/bin/env node
/**
 * Static reachability audit for src/renderer/src.
 * Starts from src/big-picture/src/** and src/renderer/src/main.tsx,
 * resolves relative and @renderer/* imports, and reports unreachable files.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RENDERER_SRC = path.join(ROOT, "src", "renderer", "src");
const BIG_PICTURE_SRC = path.join(ROOT, "src", "big-picture", "src");
const RESOLVE_EXTS = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".scss",
  ".css",
  ".json",
  ".svg",
  ".png",
  "/index.ts",
  "/index.tsx",
  "/index.js",
  "/index.jsx",
];

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "__tests__") continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, exts, out);
    else if (exts.includes(path.extname(e.name)) && !e.name.includes(".test.") && !e.name.includes(".spec.")) {
      out.push(full);
    }
  }
  return out;
}

function extractSpecifiers(filePath) {
  const txt = fs.readFileSync(filePath, "utf8");
  const specs = new Set();
  const patterns = [
    /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
    /require\s*\(\s*["']([^"']+)["']\s*\)/g,
    /@(?:use|import|forward)\s+["']([^"']+)["']/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(txt)) !== null) {
      specs.add(m[1].split("?")[0]);
    }
  }
  return [...specs];
}

function resolveImport(fromFile, spec) {
  let base = null;
  if (spec.startsWith("@renderer/")) {
    base = path.join(RENDERER_SRC, spec.slice("@renderer/".length));
  } else if (spec.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null;
  }

  for (const ext of RESOLVE_EXTS) {
    const candidate = base + ext;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  // SCSS partial fallback (_name.scss)
  const dir = path.dirname(base);
  const name = path.basename(base);
  for (const cand of [path.join(dir, `_${name}.scss`), path.join(dir, `_${name}`)]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
  }
  return null;
}

const seedFiles = [
  ...walkFiles(BIG_PICTURE_SRC, [".ts", ".tsx", ".js", ".jsx", ".scss", ".css"]),
  path.join(RENDERER_SRC, "main.tsx"),
].filter((f) => fs.existsSync(f));

const visited = new Set();
const queue = [...seedFiles];

while (queue.length > 0) {
  const cur = queue.shift();
  if (visited.has(cur)) continue;
  visited.add(cur);
  const ext = path.extname(cur);
  if (![".ts", ".tsx", ".js", ".jsx", ".scss", ".css"].includes(ext)) continue;
  for (const spec of extractSpecifiers(cur)) {
    const target = resolveImport(cur, spec);
    if (target && !visited.has(target)) queue.push(target);
  }
}

const allRendererFiles = walkFiles(RENDERER_SRC, [".ts", ".tsx", ".js", ".jsx", ".scss", ".css"])
  .filter((f) => !f.endsWith(".d.ts"));

const reachable = allRendererFiles.filter((f) => visited.has(f));
const unreachable = allRendererFiles.filter((f) => !visited.has(f));

const lineCount = (f) => fs.readFileSync(f, "utf8").split("\n").length;
const unreachableOversized = unreachable
  .map((f) => ({ rel: path.relative(ROOT, f), lines: lineCount(f) }))
  .filter((x) => x.lines > 300)
  .sort((a, b) => b.lines - a.lines);

console.log(`Renderer source files (excl. .d.ts): ${allRendererFiles.length}`);
console.log(`  Reachable from big-picture + renderer/main.tsx: ${reachable.length}`);
console.log(`  Unreachable: ${unreachable.length} (oversized >300L: ${unreachableOversized.length})`);
console.log("\nTop 15 unreachable oversized files:");
for (const u of unreachableOversized.slice(0, 15)) {
  console.log(`  ${String(u.lines).padStart(5)}  ${u.rel}`);
}
