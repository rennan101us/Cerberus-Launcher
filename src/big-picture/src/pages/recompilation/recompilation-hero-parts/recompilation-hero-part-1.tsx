import type { LibraryGame, RecompilationDetails, RecompilationReleaseAsset } from "@types";
import { type RecompilationInstall } from "../use-recompilation-install";
import type { RecompilationRom } from "../use-recompilation-rom";

export interface RecompilationHeroProps {
  objectId: string;
  details: RecompilationDetails;
  game: LibraryGame | null;
  installAsset: RecompilationReleaseAsset | null;
  areReleasesLoaded: boolean;
  install: RecompilationInstall;
  rom: RecompilationRom;
  hasCloudSave: boolean;
  onOpenInstall: () => void;
  onOpenUpdate: () => void;
  onDownloadRom: () => void;
}
