import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFile } from "node:fs/promises";

import { createInstance } from "i18next";

import { registerBigPictureI18nResources } from "./locales/register-resources.js";

describe("Big Picture i18n resources", () => {
  it("resolves similar-game copy from the namespace root", async () => {
    const languages = ["en", "es", "fr", "pt-BR", "ru"] as const;
    const locales = Object.fromEntries(
      await Promise.all(
        languages.map(async (language) => {
          const locale = JSON.parse(
            await readFile(
              new URL(
                `./locales/${language}/translation.json`,
                import.meta.url
              ),
              "utf8"
            )
          ) as { format: Record<string, string>; exact: Record<string, string> };

          return [language, locale];
        })
      )
    );
    const i18next = createInstance();

    await i18next.init({
      fallbackLng: "en",
      lng: "en",
      resources: {},
    });

    registerBigPictureI18nResources(
      i18next,
      Object.fromEntries(languages.map((language) => [language, locales[language].format])),
      Object.fromEntries(languages.map((language) => [language, locales[language].exact]))
    );

    const translations = {
      en: ["More like this", "No similar games found"],
      es: ["Juegos similares", "No se encontraron juegos similares"],
      fr: ["Jeux similaires", "Aucun jeu similaire trouvé"],
      "pt-BR": ["Ver similares", "Nenhum jogo similar encontrado"],
      ru: ["Похожие игры", "Похожие игры не найдены"],
    } as const;

    for (const [language, [heading, emptyState]] of Object.entries(
      translations
    )) {
      await i18next.changeLanguage(language);

      assert.equal(i18next.t("similar_games", { ns: "big_picture" }), heading);
      assert.equal(
        i18next.t("no_similar_games", { ns: "big_picture" }),
        emptyState
      );
    }

    await i18next.changeLanguage("pt-BR");
    assert.equal(i18next.t("Library", { ns: "big_picture" }), "Biblioteca");
    assert.equal(i18next.t("Popular on Hydra", { ns: "big_picture" }), "Popular na Cerberus");
    await i18next.changeLanguage("en");
    assert.equal(i18next.t("Library", { ns: "big_picture" }), "Library");
    assert.equal(i18next.t("Popular on Hydra", { ns: "big_picture" }), "Popular on Cerberus");
  });
});
