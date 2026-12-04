import type { CerberusGamingPlatform } from "@types";
import { AndroidOfficialIcon, IosIpadOsIcon, MacOSLogoIcon, WindowsLogoIcon } from "../../platform-icons/official-platform-icons";

export interface FirstRunOnboardingModalProps {
  visible: boolean;
  onClose: () => void;
  initialStep?: 1 | 2;
}

export interface PlatformOption {
  id: CerberusGamingPlatform;
  title: string;
  subtitle: string;
  depsSummary: string;
  icon: React.ReactNode;
}

export const PLATFORM_OPTIONS: PlatformOption[] = [
  {
    id: "windows",
    title: "Jogos Windows (Blood Wine + Cerberus Bottle)",
    subtitle: "Jogos PC, Repacks, Steam & Epic Games no macOS",
    depsSummary:
      "Blood Wine Engine + Cerberus Bottle (Default) com Steam, Epic Games, Visual C++ Redistributable e DirectX",
    icon: <WindowsLogoIcon size={20} />,
  },
  {
    id: "switch_mac",
    title: "Nintendo Switch 1 & 2 no macOS",
    subtitle: "Portes nativos Apple Silicon (.app)",
    depsSummary:
      "Homebrew, Git, Python 3 + módulos, .NET SDK, zstd, spirv-cross, glslang, Xcode CLT, XcodeGen e nxnative",
    icon: <MacOSLogoIcon size={20} />,
  },
  {
    id: "switch_ios",
    title: "Nintendo Switch no iOS / iPadOS",
    subtitle:
      "Envia apenas 1 único App Bundle com todos os jogos portados para iPhone e iPad",
    depsSummary:
      "Instala um único App Bundle (NX Hub) contendo todos os seus jogos portados + dependências Apple/Core e libimobiledevice (afcclient) para envio via USB/Xcode",
    icon: <IosIpadOsIcon size={20} />,
  },
  {
    id: "switch_android",
    title: "Nintendo Switch no Android",
    subtitle: "Compilação ARM64 / Vulkan (.apk) via nx2android",
    depsSummary:
      "Android Platform-Tools (adb), Android NDK (r27c) e repositório nx2android",
    icon: <AndroidOfficialIcon size={20} />,
  },
];

export type TaskState = "pending" | "running" | "done" | "error";
