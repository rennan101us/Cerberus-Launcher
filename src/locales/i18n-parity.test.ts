import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

function extractLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...extractLeafKeys(v as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys;
}

describe("i18n Base Parity (EN <-> pt-BR)", () => {
  it("en and pt-BR must have 100% identical leaf key parity", () => {
    const localesPath = path.resolve(process.cwd(), "src/locales");
    const en = JSON.parse(
      fs.readFileSync(path.join(localesPath, "en/translation.json"), "utf8")
    );
    const ptBR = JSON.parse(
      fs.readFileSync(path.join(localesPath, "pt-BR/translation.json"), "utf8")
    );

    const enKeys = new Set(extractLeafKeys(en));
    const ptBRKeys = new Set(extractLeafKeys(ptBR));

    const missingInPtBR = [...enKeys].filter((k) => !ptBRKeys.has(k));
    const missingInEn = [...ptBRKeys].filter((k) => !enKeys.has(k));

    assert.deepEqual(
      missingInPtBR,
      [],
      `Keys present in EN but missing in pt-BR: ${missingInPtBR.join(", ")}`
    );
    assert.deepEqual(
      missingInEn,
      [],
      `Keys present in pt-BR but missing in EN: ${missingInEn.join(", ")}`
    );
  });
});
