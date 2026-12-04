import React from "react";
import ReactDOM from "react-dom/client";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { Provider } from "react-redux";
import LanguageDetector from "i18next-browser-languagedetector";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";

import "@fontsource/noto-sans/400.css";
import "@fontsource/noto-sans/500.css";
import "@fontsource/noto-sans/700.css";

import "react-loading-skeleton/dist/skeleton.css";
import "react-tooltip/dist/react-tooltip.css";

import { CollectionContextMenuProvider } from "@renderer/context";
import { GameOptionsModalProvider } from "@renderer/context/game-options-modal/game-options-modal.context";

import { applyHighlightTheme } from "./helpers/highlight-theme";
import "./app.scss";

import { store } from "./store";

import resources from "@locales";

import { logger } from "./logger";
import { addCookieInterceptor } from "./cookies";
import { clearStateFromPreviousSession } from "./session-state";
import { ErrorBoundary } from "./components/error-boundary/error-boundary";
import { levelDBService } from "./services/leveldb.service";
import BigPictureApp from "../../big-picture/src/app";
import BigPictureCatalogue from "../../big-picture/src/pages/catalogue/catalogue";
import BigPictureComponentLab from "../../big-picture/src/pages/component-lab/component-lab";
import BigPictureDownloads from "../../big-picture/src/pages/downloads/downloads";
import BigPictureFriends from "../../big-picture/src/pages/friends/friends";
import BigPictureAchievements from "../../big-picture/src/pages/achievements";
import BigPictureControllers from "../../big-picture/src/pages/controllers";
import BigPictureLogs from "../../big-picture/src/pages/logs";
import BigPictureHome from "../../big-picture/src/pages/home/home";
import BigPictureSettings from "../../big-picture/src/pages/settings/settings";
import BigPictureLibrary from "../../big-picture/src/pages/library/page";
import BigPictureMusic from "../../big-picture/src/pages/music/music-page";
import BigPictureGame from "../../big-picture/src/pages/game/game";
import BigPictureRecompilation from "../../big-picture/src/pages/recompilation/recompilation-page";
import GameLauncher from "../../big-picture/src/pages/game-launcher/game-launcher";
import BigPictureGameAchievements from "../../big-picture/src/pages/game-achievements/game-achievements";

console.log = logger.log;

globalThis.addEventListener("unhandledrejection", (event) => {
  logger.error("Unhandled promise rejection", event.reason);
});

globalThis.addEventListener("error", (event) => {
  logger.error("Uncaught error", event.error ?? event.message);
});

let isStaging = false;
try {
  isStaging = await globalThis.electron.isStaging();
} catch (error) {
  logger.warn("Failed to query isStaging during renderer bootstrap, defaulting to false", error);
}
addCookieInterceptor(isStaging);

await clearStateFromPreviousSession();

const syncDocumentLanguage = (language: string) => {
  document.documentElement.lang = language;
  document.documentElement.dir = i18n.dir(language);
};

await i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
  });

const userPreferences = (await levelDBService.get(
  "userPreferences",
  null,
  "json"
)) as {
  language?: string;
  highlightTheme?: import("@types").LauncherHighlightThemeId;
  customHighlightColor?: string;
} | null;

applyHighlightTheme(
  userPreferences?.highlightTheme,
  userPreferences?.customHighlightColor
);

if (userPreferences?.language) {
  await i18n.changeLanguage(userPreferences.language);
} else {
  globalThis.electron.updateUserPreferences({ language: i18n.language });
}

syncDocumentLanguage(i18n.language);
i18n.on("languageChanged", syncDocumentLanguage);

// Every BrowserWindow runs its own renderer with its own i18n instance, so a
// language change must be applied per-window. Subscribe here (the shared entry
// for all routes) so detached windows — friends, game-launcher, etc. — react
// too, not just the routes mounted under <App />.
globalThis.electron.onUserPreferencesUpdated((preferences) => {
  applyHighlightTheme(
    preferences?.highlightTheme,
    preferences?.customHighlightColor
  );
  window.dispatchEvent(new CustomEvent("cerberus:highlight-theme-updated"));
  if (preferences?.language && preferences.language !== i18n.language) {
    i18n.changeLanguage(preferences.language).catch((error) => {
      console.error("Failed to change language", error);
    });
  }
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Provider store={store}>
      <ErrorBoundary>
        <HashRouter>
          <CollectionContextMenuProvider>
            <GameOptionsModalProvider>
              <Routes>
                <Route
                  path="/"
                  element={<Navigate to="/big-picture" replace />}
                />

                <Route path="/game-launcher" element={<GameLauncher />} />

                <Route path="/big-picture" element={<BigPictureApp />}>
                  <Route index element={<BigPictureHome />} />
                  <Route path="catalogue" element={<BigPictureCatalogue />} />
                  <Route
                    path="component-lab"
                    element={<BigPictureComponentLab />}
                  />
                  <Route path="downloads" element={<BigPictureDownloads />} />
                  <Route path="friends" element={<BigPictureFriends />} />
                  <Route path="achievements" element={<BigPictureAchievements />} />
                  <Route path="controllers" element={<BigPictureControllers />} />
                  <Route path="logs" element={<BigPictureLogs />} />
                  <Route path="settings" element={<BigPictureSettings />} />
                  <Route path="library" element={<BigPictureLibrary />} />
                  <Route path="music" element={<BigPictureMusic />} />
                  <Route
                    path="game/:shop/:objectId"
                    element={<BigPictureGame />}
                  />
                  <Route
                    path="game/:shop/:objectId/achievements"
                    element={<BigPictureGameAchievements />}
                  />
                  <Route
                    path="recompilation/:objectId/:slug"
                    element={<BigPictureRecompilation />}
                  />
                </Route>

                <Route
                  path="*"
                  element={<Navigate to="/big-picture" replace />}
                />
              </Routes>
            </GameOptionsModalProvider>
          </CollectionContextMenuProvider>
        </HashRouter>
      </ErrorBoundary>
    </Provider>
  </React.StrictMode>
);
