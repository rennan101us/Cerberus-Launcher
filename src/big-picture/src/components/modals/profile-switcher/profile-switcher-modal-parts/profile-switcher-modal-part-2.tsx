import { useCallback, useEffect, useState } from "react";
import { CheckCircleIcon, PencilSimpleIcon, PlusIcon, TrashIcon, UserIcon } from "@phosphor-icons/react";
import type { CreateLocalProfileInput, LocalProfile, LocalProfilesState, StoreAccountsState } from "@types";
import { FocusItem, HorizontalFocusGroup, Modal, VerticalFocusGroup } from "../../../common";
import { useBigPictureToastStore } from "../../../../stores";
import { ProfileEditorForm } from "../profile-editor-form";
import "../profile-switcher-modal.scss";
import { MAX_PROFILES } from "./profile-switcher-modal-part-1";
import type { BigPictureProfileSwitcherModalProps } from "./profile-switcher-modal-part-1";

export function BigPictureProfileSwitcherModal({
  visible,
  onClose,
}: Readonly<BigPictureProfileSwitcherModalProps>) {
  const showToast = useBigPictureToastStore((state) => state.showToast);
  const [profilesState, setProfilesState] =
    useState<LocalProfilesState | null>(null);
  const [storeAccounts, setStoreAccounts] =
    useState<StoreAccountsState | null>(null);
  const [mode, setMode] = useState<"grid" | "create" | "edit">("grid");
  const [editingProfile, setEditingProfile] = useState<LocalProfile | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [state, accounts] = await Promise.all([
        window.electron?.localProfilesGetState?.(),
        window.electron?.storesGetAccounts?.(),
      ]);
      if (state) setProfilesState(state);
      if (accounts) setStoreAccounts(accounts);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    setMode("grid");
    setEditingProfile(null);
    void loadData();
  }, [visible, loadData]);

  const profiles = profilesState?.profiles ?? [];
  const activeProfileId = profilesState?.activeProfileId ?? null;
  const canAddMore = profiles.length < MAX_PROFILES;

  const resolveCardAvatar = (profile: LocalProfile): string | null => {
    if (profile.avatarUrl) return profile.avatarUrl;
    return null;
  };

  const handleSelectProfile = async (profile: LocalProfile) => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await window.electron?.localProfilesSwitch?.(profile.id);
      if (next) setProfilesState(next);
      showToast({
        title: `Perfil ativo: ${profile.name}`,
        type: "success",
      });
      onClose();
    } catch (err) {
      showToast({
        title: "Erro ao trocar de perfil",
        message: err instanceof Error ? err.message : String(err),
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEditor = async (payload: CreateLocalProfileInput) => {
    setBusy(true);
    try {
      const next =
        mode === "edit" && editingProfile
          ? await window.electron?.localProfilesUpdate?.(
              editingProfile.id,
              payload
            )
          : await window.electron?.localProfilesCreate?.(payload);
      if (next) setProfilesState(next);
      setMode("grid");
      setEditingProfile(null);
      showToast({
        title: mode === "edit" ? "Perfil atualizado" : "Perfil criado",
        type: "success",
      });
    } catch (err) {
      showToast({
        title: "Não foi possível salvar o perfil",
        message: err instanceof Error ? err.message : String(err),
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProfile = async (profile: LocalProfile) => {
    if (busy || profiles.length <= 1) return;
    setBusy(true);
    try {
      const next = await window.electron?.localProfilesDelete?.(profile.id);
      if (next) setProfilesState(next);
      showToast({
        title: `Perfil "${profile.name}" removido`,
        type: "success",
      });
    } catch (err) {
      showToast({
        title: "Erro ao remover perfil",
        message: err instanceof Error ? err.message : String(err),
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const modalTitle =
    mode === "create"
      ? "Novo perfil"
      : mode === "edit"
        ? `Editar perfil: ${editingProfile?.name ?? ""}`
        : "Perfis";

  return (
    <Modal
      visible={visible}
      onClose={onClose}
      onBack={mode !== "grid" ? () => setMode("grid") : undefined}
      title={modalTitle}
      description={
        mode === "grid"
          ? `Escolha quem está jogando ou crie até ${MAX_PROFILES} perfis independentes (${profiles.length}/${MAX_PROFILES}).`
          : undefined
      }
      className="bp-profile-switcher-modal"
      rootRegionId="bp-profile-switcher-modal-region"
    >
      {mode === "grid" ? (
        !profilesState ? (
          <div className="bp-profile-switcher__loading">
            Carregando perfis...
          </div>
        ) : (
          <HorizontalFocusGroup
            regionId="bp-profile-switcher-modal-region"
            className="bp-profile-switcher__grid"
          >
            {profiles.map((profile, index) => {
              const isActive = profile.id === activeProfileId;
              const photo = resolveCardAvatar(profile);
              return (
                <VerticalFocusGroup
                  key={profile.id}
                  regionId={`bp-profile-col-${profile.id}`}
                  navigationOrder={index}
                  className="bp-profile-switcher__card-wrap"
                  data-active={isActive || undefined}
                >
                  <FocusItem
                    id={`bp-profile-card-${profile.id}`}
                    navigationOrder={0}
                    asChild
                    stealFocusOnAppear={isActive || (index === 0 && !activeProfileId)}
                    actions={{
                      primary: () => void handleSelectProfile(profile),
                      secondary: () => {
                        setEditingProfile(profile);
                        setMode("edit");
                      },
                    }}
                  >
                    <button
                      type="button"
                      className="bp-profile-switcher__card"
                      onClick={() => void handleSelectProfile(profile)}
                      disabled={busy}
                    >
                      <div
                        className="bp-profile-switcher__avatar"
                        style={{ backgroundColor: profile.avatarColor }}
                      >
                        {photo ? (
                          <img
                            src={photo}
                            alt={profile.name}
                            draggable={false}
                          />
                        ) : (
                          <UserIcon size={64} weight="regular" />
                        )}
                        {isActive ? (
                          <span
                            className="bp-profile-switcher__active-badge"
                            title="Perfil ativo"
                          >
                            <CheckCircleIcon size={18} weight="fill" />
                          </span>
                        ) : null}
                      </div>
                      <strong className="bp-profile-switcher__name">
                        {profile.name}
                      </strong>
                    </button>
                  </FocusItem>

                  <HorizontalFocusGroup
                    regionId={`bp-profile-actions-${profile.id}`}
                    navigationOrder={1}
                    className="bp-profile-switcher__card-actions"
                  >
                    <FocusItem
                      id={`bp-profile-edit-${profile.id}`}
                      navigationOrder={0}
                      asChild
                      actions={{
                        primary: () => {
                          setEditingProfile(profile);
                          setMode("edit");
                        },
                      }}
                    >
                      <button
                        type="button"
                        className="bp-profile-switcher__icon-btn"
                        title="Editar perfil"
                        aria-label={`Editar perfil ${profile.name}`}
                        onClick={() => {
                          setEditingProfile(profile);
                          setMode("edit");
                        }}
                        disabled={busy}
                      >
                        <PencilSimpleIcon size={14} />
                        <span>Editar</span>
                      </button>
                    </FocusItem>
                    {profiles.length > 1 ? (
                      <FocusItem
                        id={`bp-profile-delete-${profile.id}`}
                        navigationOrder={1}
                        asChild
                        actions={{
                          primary: () => void handleDeleteProfile(profile),
                        }}
                      >
                        <button
                          type="button"
                          className="bp-profile-switcher__icon-btn bp-profile-switcher__icon-btn--danger"
                          title="Excluir perfil"
                          aria-label={`Excluir perfil ${profile.name}`}
                          onClick={() => void handleDeleteProfile(profile)}
                          disabled={busy}
                        >
                          <TrashIcon size={14} />
                        </button>
                      </FocusItem>
                    ) : null}
                  </HorizontalFocusGroup>
                </VerticalFocusGroup>
              );
            })}

            {canAddMore ? (
              <VerticalFocusGroup
                regionId="bp-profile-col-add"
                navigationOrder={profiles.length}
                className="bp-profile-switcher__card-wrap"
              >
                <FocusItem
                  id="bp-profile-card-add"
                  navigationOrder={0}
                  asChild
                  actions={{
                    primary: () => {
                      setEditingProfile(null);
                      setMode("create");
                    },
                  }}
                >
                  <button
                    type="button"
                    className="bp-profile-switcher__card bp-profile-switcher__card--add"
                    onClick={() => {
                      setEditingProfile(null);
                      setMode("create");
                    }}
                    disabled={busy}
                  >
                    <div className="bp-profile-switcher__avatar bp-profile-switcher__avatar--add">
                      <PlusIcon size={44} weight="bold" />
                    </div>
                    <strong className="bp-profile-switcher__name">
                      Adicionar perfil
                    </strong>
                  </button>
                </FocusItem>
                <div
                  className="bp-profile-switcher__card-actions bp-profile-switcher__card-actions--spacer"
                  aria-hidden="true"
                />
              </VerticalFocusGroup>
            ) : null}
          </HorizontalFocusGroup>
        )
      ) : (
        <ProfileEditorForm
          initialProfile={mode === "edit" ? editingProfile : null}
          storeAccounts={storeAccounts}
          busy={busy}
          onCancel={() => setMode("grid")}
          onSave={handleSaveEditor}
        />
      )}
    </Modal>
  );
}
