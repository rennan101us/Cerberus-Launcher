import test from "node:test";
import assert from "node:assert/strict";
import type { MenuItemConstructorOptions } from "electron";
import { buildMacApplicationMenuTemplate } from "../application-menu-template.js";

test("buildMacApplicationMenuTemplate includes the six macOS application menus", () => {
  let updatesChecked = 0;
  let settingsOpened = 0;

  const template = buildMacApplicationMenuTemplate({
    appName: "Cerberus",
    onCheckForUpdates: () => {
      updatesChecked += 1;
    },
    onOpenSettings: () => {
      settingsOpened += 1;
    },
  });

  assert.deepEqual(
    template.map((item) => item.label),
    ["Cerberus", "Arquivo", "Editar", "Exibir", "Janela", "Ajuda"]
  );

  const appSubmenu = template[0].submenu as MenuItemConstructorOptions[];
  assert.ok(Array.isArray(appSubmenu));

  const aboutItem = appSubmenu.find((item) => item.role === "about");
  assert.equal(aboutItem?.label, "About Cerberus");

  const updateItem = appSubmenu.find(
    (item) => item.label === "Check for Updates..."
  );
  assert.ok(updateItem?.click);
  updateItem.click({} as never, undefined, {} as never);
  assert.equal(updatesChecked, 1);

  const settingsItem = appSubmenu.find((item) => item.label === "Preferences...");
  assert.equal(settingsItem?.accelerator, "CmdOrCtrl+,");
  assert.ok(settingsItem?.click);
  settingsItem.click({} as never, undefined, {} as never);
  assert.equal(settingsOpened, 1);

  const quitItem = appSubmenu.find((item) => item.role === "quit");
  assert.equal(quitItem?.label, "Quit Cerberus");
});
