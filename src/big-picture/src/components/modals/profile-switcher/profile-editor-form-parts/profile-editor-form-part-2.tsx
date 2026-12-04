import { useRef, useState } from "react";
import { CheckIcon, ImageIcon, TrashIcon } from "@phosphor-icons/react";
import type { LocalProfileStoreLinks } from "@types";
import { DropdownSelect, FocusItem, GridFocusGroup, HorizontalFocusGroup, VerticalFocusGroup } from "../../../common";
import { AVATAR_COLORS, getAccountOptions } from "./profile-editor-form-part-1";
import type { ProfileEditorFormProps } from "./profile-editor-form-part-1";

export function ProfileEditorForm({
  initialProfile,
  storeAccounts,
  busy,
  onCancel,
  onSave,
}: Readonly<ProfileEditorFormProps>) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialProfile?.name ?? "");
  const [avatarColor, setAvatarColor] = useState(
    initialProfile?.avatarColor ?? AVATAR_COLORS[0]
  );
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    initialProfile?.avatarUrl ?? null
  );
  const [shareGames, setShareGames] = useState(
    initialProfile?.shareGamesByDefault ?? true
  );
  const [storeLinks, setStoreLinks] = useState<LocalProfileStoreLinks>(
    initialProfile?.primaryStoreAccounts ?? {}
  );

  const steamOpts = getAccountOptions(
    storeAccounts?.steamAccounts,
    storeAccounts?.steam
  );
  const epicOpts = getAccountOptions(
    storeAccounts?.epicAccounts,
    storeAccounts?.epic
  );
  const gogOpts = getAccountOptions(
    storeAccounts?.gogAccounts,
    storeAccounts?.gog
  );
  const xboxOpts = getAccountOptions(
    storeAccounts?.xboxAccounts,
    storeAccounts?.xbox
  );
  const lunaOpts = getAccountOptions(
    storeAccounts?.lunaAccounts,
    storeAccounts?.luna
  );

  const handlePickPhoto = async () => {
    try {
      const result = await window.electron?.showOpenDialog?.({
        properties: ["openFile"],
        filters: [
          {
            name: "Imagens",
            extensions: ["png", "jpg", "jpeg", "webp", "gif"],
          },
        ],
      });
      const filePath = result?.filePaths?.[0];
      if (filePath) {
        setAvatarUrl(`local://${encodeURI(filePath)}`);
      }
    } catch {
      // ignore cancelled dialog
    }
  };

  const submitForm = async () => {
    if (busy) return;
    await onSave({
      name: name.trim() || "Jogador",
      avatarColor,
      avatarUrl,
      shareGamesByDefault: shareGames,
      primaryStoreAccounts: storeLinks,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitForm();
  };

  const renderStoreSelect = (
    label: string,
    key: keyof LocalProfileStoreLinks,
    options: Array<{ id: string; label: string }>
  ) => (
    <div className="bp-profile-editor__store-field" key={key}>
      <DropdownSelect
        label={label}
        focusId={`bp-profile-editor-store-${key}`}
        value={storeLinks[key] ?? ""}
        disabled={options.length === 0}
        options={[
          {
            value: "",
            label: options.length === 0 ? "Nenhuma conta conectada" : "Padrão",
          },
          ...options.map((opt) => ({
            value: opt.id,
            label: opt.label,
          })),
        ]}
        onValueChange={(value) =>
          setStoreLinks((prev) => ({
            ...prev,
            [key]: value || undefined,
          }))
        }
      />
    </div>
  );

  return (
    <VerticalFocusGroup regionId="bp-profile-switcher-modal-region" asChild>
      <form className="bp-profile-editor" onSubmit={handleSubmit}>
        <div className="bp-profile-editor__top">
          <div
            className="bp-profile-editor__preview"
            style={{ backgroundColor: avatarColor }}
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt="" draggable={false} />
            ) : (
              <span>{(name.trim() || "J").charAt(0).toUpperCase()}</span>
            )}
          </div>

          <div className="bp-profile-editor__fields">
            <label className="bp-profile-editor__label">
              <span>Nome do perfil</span>
              <FocusItem
                id="bp-profile-editor-name"
                stealFocusOnAppear
                asChild
                actions={{
                  primary: () => nameInputRef.current?.focus(),
                }}
              >
                <input
                  ref={nameInputRef}
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Rennan, Jogador 2..."
                  maxLength={32}
                />
              </FocusItem>
            </label>

            <HorizontalFocusGroup
              regionId="bp-profile-editor-photo-actions"
              className="bp-profile-editor__photo-actions"
            >
              <FocusItem
                id="bp-profile-editor-pick-photo"
                asChild
                actions={{ primary: () => void handlePickPhoto() }}
              >
                <button
                  type="button"
                  className="bp-profile-editor__btn bp-profile-editor__btn--ghost"
                  onClick={() => void handlePickPhoto()}
                >
                  <ImageIcon size={16} />
                  Escolher foto
                </button>
              </FocusItem>
              {storeAccounts?.steam?.avatarUrl ? (
                <FocusItem
                  id="bp-profile-editor-steam-photo"
                  asChild
                  actions={{
                    primary: () =>
                      setAvatarUrl(storeAccounts.steam?.avatarUrl ?? null),
                  }}
                >
                  <button
                    type="button"
                    className="bp-profile-editor__btn bp-profile-editor__btn--ghost"
                    onClick={() =>
                      setAvatarUrl(storeAccounts.steam?.avatarUrl ?? null)
                    }
                  >
                    Usar foto Steam
                  </button>
                </FocusItem>
              ) : null}
              {avatarUrl ? (
                <FocusItem
                  id="bp-profile-editor-remove-photo"
                  asChild
                  actions={{ primary: () => setAvatarUrl(null) }}
                >
                  <button
                    type="button"
                    className="bp-profile-editor__btn bp-profile-editor__btn--danger"
                    onClick={() => setAvatarUrl(null)}
                  >
                    <TrashIcon size={14} />
                    Remover foto
                  </button>
                </FocusItem>
              ) : null}
            </HorizontalFocusGroup>

            <HorizontalFocusGroup
              regionId="bp-profile-editor-colors"
              className="bp-profile-editor__colors"
            >
              {AVATAR_COLORS.map((color, idx) => (
                <FocusItem
                  key={color}
                  id={`bp-profile-editor-color-${idx}`}
                  asChild
                  actions={{ primary: () => setAvatarColor(color) }}
                >
                  <button
                    type="button"
                    className="bp-profile-editor__color-swatch"
                    style={{ backgroundColor: color }}
                    data-selected={avatarColor === color || undefined}
                    onClick={() => setAvatarColor(color)}
                    aria-label={`Cor ${color}`}
                  >
                    {avatarColor === color ? (
                      <CheckIcon size={14} weight="bold" />
                    ) : null}
                  </button>
                </FocusItem>
              ))}
            </HorizontalFocusGroup>
          </div>
        </div>

        <FocusItem
          id="bp-profile-editor-share-games"
          asChild
          actions={{ primary: () => setShareGames((prev) => !prev) }}
        >
          <label className="bp-profile-editor__checkbox" tabIndex={0}>
            <input
              type="checkbox"
              checked={shareGames}
              onChange={(e) => setShareGames(e.target.checked)}
            />
            <span>
              Compartilhar jogos com outros perfis (mantendo favoritos, tempo de
              jogo e conquistas separados)
            </span>
          </label>
        </FocusItem>

        <div className="bp-profile-editor__stores">
          <h4>Contas principais deste perfil (Conquistas e Amigos)</h4>
          <GridFocusGroup
            regionId="bp-profile-editor-stores-grid"
            className="bp-profile-editor__stores-grid"
          >
            {renderStoreSelect("Steam", "steam", steamOpts)}
            {renderStoreSelect("Epic Games", "epic", epicOpts)}
            {renderStoreSelect("GOG", "gog", gogOpts)}
            {renderStoreSelect("Xbox Cloud", "xbox", xboxOpts)}
            {renderStoreSelect("Amazon Luna", "luna", lunaOpts)}
          </GridFocusGroup>
        </div>

        <HorizontalFocusGroup
          regionId="bp-profile-editor-footer"
          className="bp-profile-editor__footer"
        >
          <FocusItem
            id="bp-profile-editor-cancel"
            asChild
            actions={{ primary: onCancel }}
          >
            <button
              type="button"
              className="bp-profile-editor__btn bp-profile-editor__btn--ghost"
              onClick={onCancel}
              disabled={busy}
            >
              Voltar
            </button>
          </FocusItem>
          <FocusItem
            id="bp-profile-editor-submit"
            asChild
            actions={{ primary: () => void submitForm() }}
          >
            <button
              type="submit"
              className="bp-profile-editor__btn bp-profile-editor__btn--primary"
              disabled={busy}
            >
              {busy
                ? "Salvando..."
                : initialProfile
                  ? "Salvar"
                  : "Criar perfil"}
            </button>
          </FocusItem>
        </HorizontalFocusGroup>
      </form>
    </VerticalFocusGroup>
  );
}
