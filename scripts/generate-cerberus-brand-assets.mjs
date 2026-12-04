import { execFile } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const assets = "src/renderer/src/assets";
const logo = await readFile(
  path.join(root, assets, "Cerberus_Neutral_Idle_Motion_With_Text.svg"),
  "utf8"
);
const stillStart = '<g id="idle-still" display="none">';
const stillEnd = '<g id="idle-motion">';
const start = logo.indexOf(stillStart);
const end = logo.indexOf(stillEnd);
if (start < 0 || end <= start) {
  throw new Error(
    "The Cerberus loading SVG does not contain the expected still pose"
  );
}
const pose = logo.slice(start, end).replace(stillStart, "<g>").trim();
const viewport = "-170 -40 1720 1720";
const svg = (content) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewport}" width="1024" height="1024">${content}</svg>\n`
  );
const panel = (background) =>
  `<rect x="-115" y="15" width="1610" height="1610" rx="345" fill="${background}"/>`;
const insetPose = `<g transform="translate(690 820) scale(.85) translate(-690 -820)">${pose}</g>`;
const appIconDark = svg(panel("#211a2b") + insetPose);
const appIconLight = svg(panel("#bda9d7") + insetPose);
const logoMark = svg(pose);
await writeFile(path.join(root, assets, "cerberus-brand-mark.svg"), logoMark);

const render = (image, size, target) =>
  sharp(image).resize(size, size).png().toFile(path.join(root, target));

await Promise.all([
  render(appIconDark, 1024, "build/icon.png"),
  render(appIconDark, 512, "build/icons/512x512.png"),
  render(appIconDark, 1024, "resources/icon.png"),
  render(appIconDark, 1024, "resources/icon-dark.png"),
  render(appIconLight, 1024, "resources/icon-light.png"),
  render(appIconDark, 1024, "resources/icon-default.png"),
  render(appIconDark, 64, "resources/tray-icon.png"),
  render(appIconLight, 64, "resources/tray-icon-dark.png"),
  render(appIconDark, 512, `${assets}/emulation/icons/cerberus-save-card.png`),
  render(
    svg(
      pose
        .replaceAll('fill="#000000"', 'fill="none"')
        .replaceAll("#FCFCFC", "#000000")
    ),
    44,
    "resources/tray-icon-template.png"
  ),
]);

if (process.platform === "darwin") {
  const staging = await mkdtemp(path.join(tmpdir(), "cerberus-icon-"));
  const iconset = path.join(staging, "Cerberus.iconset");
  try {
    await mkdir(iconset);
    for (const size of [16, 32, 128, 256, 512]) {
      await sharp(appIconDark)
        .resize(size, size)
        .png()
        .toFile(path.join(iconset, `icon_${size}x${size}.png`));
      const retina = size * 2;
      await sharp(appIconDark)
        .resize(retina, retina)
        .png()
        .toFile(path.join(iconset, `icon_${size}x${size}@2x.png`));
    }
    await promisify(execFile)("iconutil", [
      "-c",
      "icns",
      iconset,
      "-o",
      path.join(root, "build/icon.icns"),
    ]);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
