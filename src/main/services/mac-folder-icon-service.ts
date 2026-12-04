import { execFile } from "node:child_process";
import fs from "node:fs";
import { promisify } from "node:util";
import { logger } from "@main/services/logger";

const execFileAsync = promisify(execFile);

/**
 * Sets a custom icon on a macOS folder using Cocoa NSWorkspace.shared.setIcon.
 * This sets the folder's `Icon\r` and the `hasCustomIcon` attribute.
 */
export async function setMacFolderCoverIcon(
  folderPath: string,
  imagePath: string
): Promise<boolean> {
  if (process.platform !== "darwin") return false;
  if (!fs.existsSync(folderPath) || !fs.existsSync(imagePath)) return false;

  const swiftScript = `
import Cocoa
let args = CommandLine.arguments
if args.count >= 3 {
  let imgPath = args[1]
  let folderPath = args[2]
  if let img = NSImage(contentsOfFile: imgPath) {
    let ok = NSWorkspace.shared.setIcon(img, forFile: folderPath, options: [])
    exit(ok ? 0 : 1)
  }
}
exit(1)
`;

  try {
    await execFileAsync("swift", ["-e", swiftScript, imagePath, folderPath], {
      timeout: 10000,
    });
    return true;
  } catch (error) {
    logger.warn(`[FolderIcon] Failed to set custom folder icon for ${folderPath}:`, error);
    return false;
  }
}

/**
 * Resets a macOS folder to its standard system icon.
 */
export async function resetMacFolderIcon(folderPath: string): Promise<boolean> {
  if (process.platform !== "darwin" || !fs.existsSync(folderPath)) return false;

  const swiftScript = `
import Cocoa
let args = CommandLine.arguments
if args.count >= 2 {
  let folderPath = args[1]
  let ok = NSWorkspace.shared.setIcon(nil, forFile: folderPath, options: [])
  exit(ok ? 0 : 1)
}
exit(1)
`;

  try {
    await execFileAsync("swift", ["-e", swiftScript, folderPath], {
      timeout: 8000,
    });
    return true;
  } catch (error) {
    logger.warn(`[FolderIcon] Failed to reset folder icon for ${folderPath}:`, error);
    return false;
  }
}
