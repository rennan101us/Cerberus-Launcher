import type { RetroArchConfig } from "@types";

export interface RetroArchEmulationDetailProps {
  config: RetroArchConfig;
  onBack: () => void;
  onChange: (nextConfig: RetroArchConfig) => void;
}
