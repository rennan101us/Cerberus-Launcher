import type { EmulatorConfig } from "@types";

export interface EmulationDetailProps {
  config: EmulatorConfig;
  systemLabel: string;
  onBack: () => void;
  onChange: (nextConfig: EmulatorConfig) => void;
}
