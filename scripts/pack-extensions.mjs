import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import {
  encryptExtensionBundle,
} from "../src/main/services/extensions/extension-crypto.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const EXTENSIONS_SRC_DIR = path.join(ROOT_DIR, "extensions-src");
const OUTPUT_DIR = path.join(ROOT_DIR, "resources", "extensions");

const EXTENSIONS = [
  {
    manifest: {
      id: "community-releases-feed",
      name: "Community Releases Feed",
      version: "1.0.0",
      type: "feed",
      description: "Encrypted community releases feed provider",
      author: "Cerberus Ecosystem",
    },
    entryPoint: path.join(EXTENSIONS_SRC_DIR, "community-releases-feed", "index.cjs"),
  },
  {
    manifest: {
      id: "community-trending-feed",
      name: "Community Trending Feed",
      version: "1.0.0",
      type: "feed",
      description: "Encrypted community trending games feed provider",
      author: "Cerberus Ecosystem",
    },
    entryPoint: path.join(EXTENSIONS_SRC_DIR, "community-trending-feed", "index.cjs"),
  },
  {
    manifest: {
      id: "community-catalog-provider",
      name: "Community Catalog Provider",
      version: "1.0.0",
      type: "scraper",
      description: "Encrypted community catalog search and metadata provider",
      author: "Cerberus Ecosystem",
    },
    entryPoint: path.join(EXTENSIONS_SRC_DIR, "community-catalog-provider", "index.cjs"),
  },
  {
    manifest: {
      id: "reset-rw",
      name: "Red Wine Environment Maintenance",
      version: "1.0.0",
      type: "action",
      description: "Encrypted Red Wine environment maintenance routine",
      author: "Cerberus Ecosystem",
    },
    entryPoint: path.join(EXTENSIONS_SRC_DIR, "reset-rw", "index.cjs"),
  },
  {
    manifest: {
      id: "exclusive-repacks-scraper",
      name: "Exclusive Repacks PC-Port Scraper",
      version: "1.0.0",
      type: "scraper",
      description:
        "Encrypted Exclusive Repacks PC-Port index and post scraper",
      author: "Cerberus Ecosystem",
    },
    entryPoint: path.join(
      EXTENSIONS_SRC_DIR,
      "exclusive-repacks-scraper",
      "index.cjs"
    ),
  },
];

async function packAllExtensions() {
  console.log(`📦 [Cerberus Vault] Bundling and encrypting extensions...`);

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  for (const ext of EXTENSIONS) {
    if (!fs.existsSync(ext.entryPoint)) {
      console.warn(`⚠️  Entry point not found: ${ext.entryPoint}`);
      continue;
    }

    try {
      const buildResult = await esbuild.build({
        entryPoints: [ext.entryPoint],
        bundle: true,
        platform: "node",
        format: "cjs",
        target: "node20",
        minify: true,
        write: false,
      });

      const bundledCode = buildResult.outputFiles[0].text;
      const encryptedBuffer = encryptExtensionBundle({
        manifest: ext.manifest,
        code: bundledCode,
      });

      const outFile = path.join(OUTPUT_DIR, `${ext.manifest.id}.cext`);
      fs.writeFileSync(outFile, encryptedBuffer);

      console.log(
        `   ✔ Encrypted ${ext.manifest.id}.cext (${encryptedBuffer.length} bytes, version ${ext.manifest.version})`
      );
    } catch (err) {
      console.error(`❌ Failed to pack extension ${ext.manifest.id}:`, err);
      process.exit(1);
    }
  }

  console.log(`🎉 [Cerberus Vault] All extensions packaged into resources/extensions/*.cext`);
}

packAllExtensions().catch((err) => {
  console.error("Fatal packaging error:", err);
  process.exit(1);
});
