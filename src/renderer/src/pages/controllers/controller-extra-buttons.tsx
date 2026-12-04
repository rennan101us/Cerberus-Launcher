import { useState } from "react";
import { Plus, Trash2, Zap } from "lucide-react";
import type { ControllerExtraButton, ControllerProfile, SwitchButton } from "@types";
import { Button, Modal, SelectField, TextField } from "@renderer/components";

interface ControllerExtraButtonsProps {
  activeProfile: ControllerProfile;
  pressedElements: Set<string>;
  onPersist: (profile: ControllerProfile) => void;
}

const SWITCH_BUTTON_OPTIONS: Array<{ key: SwitchButton; value: SwitchButton; label: string }> = [
  { key: "A", value: "A", label: "A (Direita)" },
  { key: "B", value: "B", label: "B (Baixo)" },
  { key: "X", value: "X", label: "X (Cima)" },
  { key: "Y", value: "Y", label: "Y (Esquerda)" },
  { key: "L", value: "L", label: "L" },
  { key: "R", value: "R", label: "R" },
  { key: "ZL", value: "ZL", label: "ZL" },
  { key: "ZR", value: "ZR", label: "ZR" },
  { key: "L3", value: "L3", label: "L3 (Analógico Esq)" },
  { key: "R3", value: "R3", label: "R3 (Analógico Dir)" },
  { key: "Up", value: "Up", label: "D-Pad Cima" },
  { key: "Down", value: "Down", label: "D-Pad Baixo" },
  { key: "Left", value: "Left", label: "D-Pad Esquerda" },
  { key: "Right", value: "Right", label: "D-Pad Direita" },
  { key: "Plus", value: "Plus", label: "+ (Start)" },
  { key: "Minus", value: "Minus", label: "- (Select)" },
];

export function ControllerExtraButtons({
  activeProfile,
  pressedElements,
  onPersist,
}: Readonly<ControllerExtraButtonsProps>) {
  const [showModal, setShowModal] = useState(false);
  const [label, setLabel] = useState("");
  const [actionType, setActionType] = useState<"copy" | "macro">("copy");
  const [targetButton, setTargetButton] = useState<SwitchButton>("A");
  const [macroBtn1, setMacroBtn1] = useState<SwitchButton>("L3");
  const [macroBtn2, setMacroBtn2] = useState<SwitchButton>("R3");
  const [detectedElement, setDetectedElement] = useState<string>("");
  const [listening, setListening] = useState(false);

  const extraList = activeProfile.extraButtons || [];

  const handleStartListening = () => {
    setListening(true);
    setDetectedElement("");
  };

  // If listening and a button is pressed
  if (listening && pressedElements.size > 0) {
    const elem = Array.from(pressedElements)[0];
    setDetectedElement(elem);
    setListening(false);
  }

  const handleSave = () => {
    const finalPhysical = detectedElement || `extra_${Date.now()}`;
    const newExtra: ControllerExtraButton = {
      id: `btn_${Date.now()}`,
      label: label.trim() || `Botão Extra ${extraList.length + 1}`,
      physicalElement: finalPhysical,
      actionType,
      targetButton: actionType === "copy" ? targetButton : undefined,
      macroButtons: actionType === "macro" ? [macroBtn1, macroBtn2] : undefined,
    };

    const nextProfile: ControllerProfile = {
      ...activeProfile,
      extraButtons: [...extraList, newExtra],
      gamepadBindings: {
        ...activeProfile.gamepadBindings,
        ...(actionType === "copy" && targetButton
          ? { [finalPhysical]: targetButton }
          : {}),
      },
    };

    onPersist(nextProfile);
    setShowModal(false);
    setLabel("");
    setDetectedElement("");
    setListening(false);
  };

  const handleDelete = (id: string) => {
    const target = extraList.find((e) => e.id === id);
    const nextList = extraList.filter((e) => e.id !== id);
    const nextBindings = { ...activeProfile.gamepadBindings };
    if (target?.physicalElement) {
      delete nextBindings[target.physicalElement];
    }
    onPersist({
      ...activeProfile,
      extraButtons: nextList,
      gamepadBindings: nextBindings,
    });
  };

  return (
    <div className="controllers-page__card" style={{ marginTop: 16 }}>
      <div className="controllers-page__card-header">
        <div>
          <h3>
            <Zap size={16} /> Botões Extras & Atalhos / Macros (8BitDo / Elite)
          </h3>
          <small>
            Configure botões adicionais (traseiros, paddles) para agirem como cópias de botões existentes ou macros combinadas (ex: L3 + R3).
          </small>
        </div>
        <Button theme="outline" onClick={() => setShowModal(true)}>
          <Plus size={14} /> Adicionar Botão / Macro
        </Button>
      </div>

      {extraList.length === 0 ? (
        <div style={{ padding: "16px 0", color: "#888", fontSize: 13 }}>
          Nenhum botão extra configurado para este perfil.
        </div>
      ) : (
        <div className="controllers-page__bindings-grid" style={{ marginTop: 12 }}>
          {extraList.map((item) => (
            <div
              key={item.id}
              className="controllers-page__binding-pill"
              style={{ justifyContent: "space-between" }}
            >
              <div>
                <span className="controllers-page__binding-target" style={{ fontWeight: 600 }}>
                  {item.label}
                </span>
                <span className="controllers-page__binding-value" style={{ marginLeft: 8 }}>
                  {item.actionType === "macro"
                    ? `Macro: ${item.macroButtons?.join(" + ")}`
                    : `Cópia: ${item.targetButton}`}
                </span>
              </div>
              <button
                type="button"
                style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer" }}
                onClick={() => handleDelete(item.id)}
                title="Remover atalho"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <Modal
          visible={showModal}
          title="Adicionar Botão Extra ou Macro"
          onClose={() => setShowModal(false)}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "8px 0" }}>
            <TextField
              label="Nome do Atalho (ex: Traseiro M1, Macro L3+R3)"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />

            <div>
              <span style={{ fontSize: 13, color: "#aaa", marginBottom: 6, display: "block" }}>
                Gatilho Físico (Pressione o botão extra no seu controle):
              </span>
              <Button
                theme={listening ? "primary" : "outline"}
                onClick={handleStartListening}
              >
                {listening
                  ? "Pressione o botão no controle..."
                  : detectedElement
                    ? `Detectado: ${detectedElement}`
                    : "Detectar Botão Físico"}
              </Button>
            </div>

            <SelectField
              label="Tipo de Ação"
              theme="dark"
              value={actionType}
              onChange={(e) => setActionType(e.target.value as "copy" | "macro")}
              options={[
                { key: "copy", value: "copy", label: "Cópia de Botão Único (ex: A, B, ZL...)" },
                { key: "macro", value: "macro", label: "Macro Combinada (Pressiona 2 botões juntos)" },
              ]}
            />

            {actionType === "copy" ? (
              <SelectField
                label="Botão a ser duplicado"
                theme="dark"
                value={targetButton}
                onChange={(e) => setTargetButton(e.target.value as SwitchButton)}
                options={SWITCH_BUTTON_OPTIONS}
              />
            ) : (
              <div style={{ display: "flex", gap: 12 }}>
                <SelectField
                  label="Primeiro Botão"
                  theme="dark"
                  value={macroBtn1}
                  onChange={(e) => setMacroBtn1(e.target.value as SwitchButton)}
                  options={SWITCH_BUTTON_OPTIONS}
                />
                <SelectField
                  label="Segundo Botão"
                  theme="dark"
                  value={macroBtn2}
                  onChange={(e) => setMacroBtn2(e.target.value as SwitchButton)}
                  options={SWITCH_BUTTON_OPTIONS}
                />
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
              <Button theme="outline" onClick={() => setShowModal(false)}>
                Cancelar
              </Button>
              <Button theme="primary" onClick={handleSave}>
                Salvar Atalho
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
