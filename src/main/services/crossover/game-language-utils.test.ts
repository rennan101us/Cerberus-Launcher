import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseSupportedGameLanguages,
  resolveGameLanguageEnv,
} from "../../../shared/game-language-utils.ts";

describe("game-language-utils", () => {
  it("parses Steam supported_languages HTML into clean deduplicated list", () => {
    const raw =
      "English<strong>*</strong>, Portuguese - Brazil<strong>*</strong>, Spanish - Spain, Japanese<strong>*</strong><br><strong>*</strong>languages with full audio support";
    const list = parseSupportedGameLanguages(raw);
    assert.deepEqual(list, [
      "English",
      "Portuguese - Brazil",
      "Spanish - Spain",
      "Japanese",
    ]);
  });

  it("maps preferred game languages to POSIX locale and SteamAppLanguage", () => {
    assert.deepEqual(resolveGameLanguageEnv("Portuguese - Brazil"), {
      lang: "pt_BR.UTF-8",
      steamLanguage: "brazilian",
    });
    assert.deepEqual(resolveGameLanguageEnv("Japanese"), {
      lang: "ja_JP.UTF-8",
      steamLanguage: "japanese",
    });
    assert.equal(resolveGameLanguageEnv(""), null);
  });
});
