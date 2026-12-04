import type { CloudStreamQualityProfile, CloudStreamServerRegion, GameShop } from "@types";

export interface ActiveCloudStreamingSession {
  gameKey: string;
  shop: GameShop;
  objectId: string;
  title: string;
  startedAt: number;
  quality: CloudStreamQualityProfile;
  region: CloudStreamServerRegion;
  tabId: string;
}

export const QUALITY_RESOLUTIONS: Record<CloudStreamQualityProfile, { width: number; height: number; fps: number }> = {
  "720p60": { width: 1280, height: 720, fps: 60 },
  "960p60": { width: 1706, height: 960, fps: 60 },
  "1080p30": { width: 1920, height: 1080, fps: 30 },
  "1080p60": { width: 1920, height: 1080, fps: 60 },
};
