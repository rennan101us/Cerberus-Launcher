import fs from "node:fs";
import path from "node:path";

export function ensureConcurrentShaderCompilePatch(nxnativeDir: string): {
  patchedFiles: string[];
} {
  const patchedFiles: string[] = [];
  if (!nxnativeDir) return { patchedFiles };

  const targets: Array<{
    relPath: string;
    anchor: string;
    devVar: string;
    indent: string;
    addIncludes?: boolean;
  }> = [
    {
      relPath: path.join("dm", "gfx", "metal", "mtl_backend.m"),
      anchor:
        'if (!dev.hasUnifiedMemory) { err("unified-memory device check (needed for Shared render targets)", nil); return NULL; }',
      devVar: "dev",
      indent: "        ",
      addIncludes: true,
    },
    {
      relPath: path.join("dm", "gfx", "nvn", "nvn_mtl.m"),
      anchor:
        'if (!g_dev.hasUnifiedMemory) MDIE("needs a unified-memory device (zero-copy memory pools)");',
      devVar: "g_dev",
      indent: "    ",
    },
  ];

  for (const target of targets) {
    const fullPath = path.join(nxnativeDir, target.relPath);
    if (!fs.existsSync(fullPath)) continue;
    try {
      let content = fs.readFileSync(fullPath, "utf8");
      if (content.includes("DM_MTL_MAX_CONCURRENT_COMPILE")) continue;
      if (!content.includes(target.anchor)) continue;

      if (target.addIncludes) {
        if (!content.includes("<TargetConditionals.h>")) {
          content = content.replace(
            "#import <Metal/Metal.h>",
            "#import <Metal/Metal.h>\n#include <TargetConditionals.h>"
          );
        }
        if (!content.includes("<stdlib.h>")) {
          content = content.replace(
            "#include <stdio.h>",
            "#include <stdio.h>\n#include <stdlib.h>"
          );
        }
      }

      const snippet = [
        "#if TARGET_OS_OSX",
        `${target.indent}if (@available(macOS 13.3, *)) {`,
        `${target.indent}    if ([${target.devVar} respondsToSelector:@selector(setShouldMaximizeConcurrentCompilation:)]) {`,
        `${target.indent}        const char *mc = getenv("DM_MTL_MAX_CONCURRENT_COMPILE");`,
        `${target.indent}        ${target.devVar}.shouldMaximizeConcurrentCompilation = (!mc || !*mc || atoi(mc) != 0);`,
        `${target.indent}    }`,
        `${target.indent}}`,
        "#endif",
      ].join("\n");

      content = content.replace(target.anchor, `${target.anchor}\n${snippet}`);
      fs.writeFileSync(fullPath, content, "utf8");
      patchedFiles.push(target.relPath);
    } catch {
      // Non-fatal: keep upstream file untouched if read/write fails
    }
  }

  return { patchedFiles };
}

/**
 * Ensures `dm/host/dm.h` has sufficient buffer size for Unreal Engine console
 * variable names (e.g. `r.DynamicRes.MinScreenPercentage`, 32 chars + NUL) and
 * count (ue_cvar.py registers 9+ CVars). Prevents fatal `dmhost` aborts during
 * `UE shader decode` on UE5 games like Orbitals even after clean upstream syncs.
 */
export function ensureUeCvarBufferPatch(nxnativeDir: string): {
  patched: boolean;
} {
  if (!nxnativeDir) return { patched: false };
  const dmHeaderPath = path.join(nxnativeDir, "dm", "host", "dm.h");
  if (!fs.existsSync(dmHeaderPath)) return { patched: false };

  try {
    const content = fs.readFileSync(dmHeaderPath, "utf8");
    const cvarDeclRe =
      /(struct\s*\{\s*char\s+name\[)(\d+)(\];\s*uint64_t\s+off;\s*\}\s*ue_cvar\[)(\d+)(\];)/;
    const match = content.match(cvarDeclRe);
    if (!match) return { patched: false };

    const nameSize = Number.parseInt(match[2], 10);
    const arraySize = Number.parseInt(match[4], 10);
    if (nameSize >= 64 && arraySize >= 32) {
      return { patched: false };
    }

    const nextNameSize = Math.max(nameSize, 64);
    const nextArraySize = Math.max(arraySize, 32);
    const updated = content.replace(
      cvarDeclRe,
      `$1${nextNameSize}$3${nextArraySize}$5`
    );
    if (updated === content) return { patched: false };

    fs.writeFileSync(dmHeaderPath, updated, "utf8");
    return { patched: true };
  } catch {
    return { patched: false };
  }
}
