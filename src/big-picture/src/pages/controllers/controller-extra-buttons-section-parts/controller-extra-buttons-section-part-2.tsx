import { useEffect, useState } from "react";
import { LightningIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import type { ControllerExtraButton, ControllerProfile, SwitchButton } from "@types";
import { Button, DropdownSelect, HorizontalFocusGroup, Input, Modal, Typography, VerticalFocusGroup } from "../../../components";
import { useNavigationScreenActions } from "../../../hooks";
import { useGamepadRemapCaptureStore } from "../../../stores/gamepad-remap-capture.store";
import { ACTION_TYPE_OPTIONS, SWITCH_BUTTON_OPTIONS } from "./controller-extra-buttons-section-part-1";
import type { ControllerExtraButtonsSectionProps } from "./controller-extra-buttons-section-part-1";

export function ControllerExtraButtonsSection({
  activeProfile,
  pressedElements,
  onPersist,
}: Readonly<ControllerExtraButtonsSectionProps>) {
  const [showModal, setShowModal] = useState(false);
  const [label, setLabel] = useState("");
  const [actionType, setActionType] = useState<"copy" | "macro">("copy");
  const [targetButton, setTargetButton] = useState<SwitchButton>("A");
  const [macroBtn1, setMacroBtn1] = useState<SwitchButton>("L3");
  const [macroBtn2, setMacroBtn2] = useState<SwitchButton>("R3");
  const [detectedElement, setDetectedElement] = useState("");
  const [listening, setListening] = useState(false);

  const extraList = activeProfile.extraButtons ?? [];

  useNavigationScreenActions(
    listening
      ? {
          press: {
            a: () => true,
            b: () => {
              setListening(false);
              return true;
            },
            x: () => true,
            y: () => true,
            select: () => true,
            start: () => true,
          },
        }
      : {}
  );

  useEffect(() => {
    useGamepadRemapCaptureStore.getState().setCapturing(listening);
    return () => {
      if (listening) {
        useGamepadRemapCaptureStore.getState().setCapturing(false);
      }
    };
  }, [listening]);

  useEffect(() => {
    if (!listening || pressedElements.size === 0) return;
    const elem = Array.from(pressedElements)[0];
    if (elem) {
      setDetectedElement(elem);
      setListening(false);
    }
  }, [listening, pressedElements]);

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

    onPersist(nextProfile, `Atalho "${newExtra.label}" adicionado!`);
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
    onPersist(
      {
        ...activeProfile,
        extraButtons: nextList,
        gamepadBindings: nextBindings,
      },
      target ? `Atalho "${target.label}" removido` : undefined
    );
  };

  return (
    <div className="bp-ctrl__card">
      <div className="bp-ctrl__section-head">
        <div>
          <div className="bp-ctrl__title-inline">
            <LightningIcon size={18} />
            <Typography variant="h5">
              Botões Extras & Atalhos / Macros (Elite / 8BitDo)
            </Typography>
          </div>
          <Typography color="secondary">
            Configure paddles traseiros ou botões extras como cópias de botões
            ou macros combinadas (ex: L3 + R3).
          </Typography>
        </div>
        <Button
          focusId="bp-ctrl-extra-add"
          variant="secondary"
          size="small"
          icon={<PlusIcon size={15} />}
          onClick={() => setShowModal(true)}
        >
          Adicionar Botão / Macro
        </Button>
      </div>

      {extraList.length === 0 ? (
        <Typography color="secondary">
          Nenhum botão extra configurado para este perfil.
        </Typography>
      ) : (
        <div className="bp-ctrl__extra-list">
          {extraList.map((item) => (
            <div key={item.id} className="bp-ctrl__extra-row">
              <div className="bp-ctrl__extra-info">
                <span className="bp-ctrl__binding-target">{item.label}</span>
                <span className="bp-ctrl__binding-value">
                  {item.actionType === "macro"
                    ? `Macro: ${item.macroButtons?.join(" + ")}`
                    : `Cópia: ${item.targetButton}`}
                </span>
              </div>
              <Button
                focusId={`bp-ctrl-extra-del-${item.id}`}
                variant="danger"
                size="small"
                icon={<TrashIcon size={14} />}
                onClick={() => handleDelete(item.id)}
              >
                Remover
              </Button>
            </div>
          ))}
        </div>
      )}

      <Modal
        visible={showModal}
        title="Adicionar Botão Extra ou Macro"
        initialFocusId="bp-ctrl-extra-name"
        rootRegionId="bp-ctrl-extra-modal"
        onClose={() => {
          setListening(false);
          setShowModal(false);
        }}
        closeOnB={!listening}
      >
        <VerticalFocusGroup regionId="bp-ctrl-extra-modal" asChild>
          <div className="bp-ctrl__modal-form">
            <Input
              focusId="bp-ctrl-extra-name"
              label="Nome do Atalho (ex: Paddle M1, Macro L3+R3)"
              placeholder="Paddle M1"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />

            <div className="bp-ctrl__advanced-block">
              <Typography variant="label">
                Gatilho Físico (Pressione o botão extra no controle)
              </Typography>
              <Button
                focusId="bp-ctrl-extra-detect"
                focusNavigationOrder={1}
                variant={listening ? "primary" : "secondary"}
                size="small"
                onClick={() => {
                  setDetectedElement("");
                  setListening((prev) => !prev);
                }}
              >
                {listening
                  ? "Aguardando botão no controle... (B cancela)"
                  : detectedElement
                    ? `Detectado: ${detectedElement}`
                    : "Detectar Botão Físico"}
              </Button>
            </div>

            <DropdownSelect
              focusId="bp-ctrl-extra-type"
              label="Tipo de Ação"
              value={actionType}
              options={ACTION_TYPE_OPTIONS}
              onValueChange={(v) => setActionType(v as "copy" | "macro")}
            />

            {actionType === "copy" ? (
              <DropdownSelect
                focusId="bp-ctrl-extra-target"
                label="Botão a ser duplicado"
                value={targetButton}
                options={SWITCH_BUTTON_OPTIONS}
                onValueChange={(v) => setTargetButton(v as SwitchButton)}
              />
            ) : (
              <HorizontalFocusGroup
                regionId="bp-ctrl-extra-macro-btns"
                navigationOrder={3}
                asChild
              >
                <div className="bp-ctrl__two-col">
                  <DropdownSelect
                    focusId="bp-ctrl-extra-macro-1"
                    label="Primeiro Botão"
                    value={macroBtn1}
                    options={SWITCH_BUTTON_OPTIONS}
                    onValueChange={(v) => setMacroBtn1(v as SwitchButton)}
                  />
                  <DropdownSelect
                    focusId="bp-ctrl-extra-macro-2"
                    label="Segundo Botão"
                    value={macroBtn2}
                    options={SWITCH_BUTTON_OPTIONS}
                    onValueChange={(v) => setMacroBtn2(v as SwitchButton)}
                  />
                </div>
              </HorizontalFocusGroup>
            )}

            <HorizontalFocusGroup regionId="bp-ctrl-extra-modal-actions" asChild>
              <div className="bp-ctrl__modal-actions">
                <Button
                  focusId="bp-ctrl-extra-cancel"
                  variant="secondary"
                  size="small"
                  onClick={() => {
                    setListening(false);
                    setShowModal(false);
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  focusId="bp-ctrl-extra-save"
                  variant="primary"
                  size="small"
                  onClick={handleSave}
                >
                  Salvar Atalho
                </Button>
              </div>
            </HorizontalFocusGroup>
          </div>
        </VerticalFocusGroup>
      </Modal>
    </div>
  );
}
