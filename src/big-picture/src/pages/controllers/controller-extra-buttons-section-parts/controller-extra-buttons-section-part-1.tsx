import type { ControllerProfile, SwitchButton } from "@types";

export const SWITCH_BUTTON_OPTIONS: Array<{ value: SwitchButton; label: string }> = [
  { value: "A", label: "A (Direita)" },
  { value: "B", label: "B (Baixo)" },
  { value: "X", label: "X (Cima)" },
  { value: "Y", label: "Y (Esquerda)" },
  { value: "L", label: "L (LB)" },
  { value: "R", label: "R (RB)" },
  { value: "ZL", label: "ZL (LT)" },
  { value: "ZR", label: "ZR (RT)" },
  { value: "L3", label: "L3 (Analógico Esq)" },
  { value: "R3", label: "R3 (Analógico Dir)" },
  { value: "Up", label: "D-Pad Cima" },
  { value: "Down", label: "D-Pad Baixo" },
  { value: "Left", label: "D-Pad Esquerda" },
  { value: "Right", label: "D-Pad Direita" },
  { value: "Plus", label: "+ (Start)" },
  { value: "Minus", label: "- (Select)" },
  { value: "Capture", label: "Share / Compartilhar (Capture)" },
  { value: "Home", label: "Home / Guide" },
];

export const ACTION_TYPE_OPTIONS = [
  { value: "copy", label: "Cópia de Botão Único (ex: A, B, ZL...)" },
  { value: "macro", label: "Macro Combinada (Pressiona 2 botões juntos)" },
];

export interface ControllerExtraButtonsSectionProps {
  activeProfile: ControllerProfile;
  pressedElements: Set<string>;
  onPersist: (updated: ControllerProfile, toastMsg?: string) => void;
}
