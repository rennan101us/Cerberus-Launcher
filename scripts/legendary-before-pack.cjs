const { execFileSync } = require("node:child_process");
const { mkdirSync } = require("node:fs");
const path = require("node:path");
const { Arch } = require("builder-util");
const { prepareLegendary } = require("./prepare-legendary.cjs");
const {
  buildEpicPrerequisiteRunner,
} = require("./build-epic-prerequisite-runner.cjs");

async function beforePack(context) {
  if (context.electronPlatformName === "darwin") {
    const root = context.packager.projectDir;
    const arch = Arch[context.arch];
    const target = arch === "x64" ? "x86_64" : arch;
    const cache = path.join(root, "node_modules/.cache/cerberus");
    mkdirSync(cache, { recursive: true });
    execFileSync("xcrun", ["swiftc", "-target", `${target}-apple-macos11.3`,
      path.join(root, "scripts/macos/mini-player-controller.swift"),
      "-o", path.join(cache, `mini-player-controller-${arch}`)], { stdio: "inherit" });
  }
  if (context.electronPlatformName === "linux")
    await buildEpicPrerequisiteRunner({
      projectDir: context.packager.projectDir,
    });
  await prepareLegendary({
    projectDir: context.packager.projectDir,
    platform: context.electronPlatformName,
    arch: Arch[context.arch],
  });
}

module.exports = beforePack;
