import { useCallback, useEffect, useState } from "react";
import { ArrowsClockwiseIcon, CheckIcon, PencilSimpleIcon, PlusIcon, QrCodeIcon, SignOutIcon, UserIcon, XIcon } from "@phosphor-icons/react";
import type { CloudStreamQualityProfile, CloudStreamServerRegion, GeForceNowSettings, SteamLoginSessionStatus, StoreAccountsState } from "@types";
import { QUALITY_OPTIONS, REGION_OPTIONS } from "@renderer/pages/settings/settings-xbox-options";
import steamLogoUrl from "../../../assets/integrations/steam.svg?url";
import { Button, DropdownSelect, HorizontalFocusGroup, Typography, VerticalFocusGroup } from "../../../components";
import { useBigPictureToast, useLibrary } from "../../../hooks";
import { SettingsSection } from "../settings-section";
import { STORE_DEFS, extractAccounts } from "./store-integrations-section-part-1";
import type { StoreKey } from "./store-integrations-section-part-1";

export function StoreIntegrationsSection() {
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const { library } = useLibrary();
  const [accounts, setAccounts] = useState<StoreAccountsState | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [renamingTarget, setRenamingTarget] = useState<{
    store: "geforce_now" | "xbox" | "luna";
    accountId: string;
  } | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  // Steam QR Code & Credentials modal state
  const [steamModalMode, setSteamModalMode] = useState<
    "qr" | "credentials" | null
  >(null);
  const [steamAuthState, setSteamAuthState] =
    useState<SteamLoginSessionStatus | null>(null);
  const [steamUser, setSteamUser] = useState("");
  const [steamPass, setSteamPass] = useState("");
  const [steamGuardCode, setSteamGuardCode] = useState("");
  const [steamSubmitting, setSteamSubmitting] = useState(false);
  const [xboxQuality, setXboxQuality] =
    useState<CloudStreamQualityProfile>("1080p60");
  const [xboxRegion, setXboxRegion] =
    useState<CloudStreamServerRegion>("auto");
  const [gfnSettings, setGfnSettings] = useState<GeForceNowSettings>({
    unlockHighFpsResolution: true,
    autoMuteOnBlur: false,
    inactivityNotification: true,
    autoRefocusOnInactivity: true,
    macosAwdlAntiLag: true,
    serverRegion: "auto",
  });
  const [gfnAwdlStatus, setGfnAwdlStatus] = useState<{
    supported: boolean;
    active: boolean;
    passwordlessReady: boolean;
    interfaceUp: boolean | null;
    sudoersSnippet: string;
  } | null>(null);

  useEffect(() => {
    window.electron
      ?.storesGetStreamQuality?.()
      .then((q) => {
        if (q) setXboxQuality(q);
      })
      .catch(() => {});
    window.electron
      ?.storesGetStreamRegion?.()
      .then((r) => {
        if (r) setXboxRegion(r);
      })
      .catch(() => {});
    window.electron
      ?.storesGetGeForceNowSettings?.()
      .then((s) => {
        if (s) setGfnSettings(s);
      })
      .catch(() => {});
    window.electron
      ?.storesGetGeForceNowAwdlStatus?.()
      .then((st) => {
        if (st) setGfnAwdlStatus(st);
      })
      .catch(() => {});
  }, []);

  const toggleGfnSetting = useCallback(
    async (key: keyof GeForceNowSettings, label: string) => {
      const current = gfnSettings[key];
      if (typeof current !== "boolean") return;
      try {
        const updated = await window.electron?.storesUpdateGeForceNowSettings?.(
          { [key]: !current }
        );
        if (updated) {
          setGfnSettings(updated);
          showSuccessToast(
            `${label}: ${!current ? "Ativado" : "Desativado"}`
          );
        }
      } catch {
        showErrorToast("Erro ao atualizar configuração do GeForce NOW");
      }
    },
    [gfnSettings, showErrorToast, showSuccessToast]
  );

  const loadAccounts = useCallback(async () => {
    try {
      const res = await window.electron?.storesGetAccounts?.();
      if (res) setAccounts(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
    const unsubAccounts = window.electron?.onStoreAccountsUpdated?.(() => {
      void loadAccounts();
    });
    const unsubSteam = window.electron?.onSteamAuthState?.((state) => {
      setSteamAuthState(state);
      if (state.status === "authenticated") {
        setSteamModalMode(null);
        setSteamUser("");
        setSteamPass("");
        setSteamGuardCode("");
        showSuccessToast("Conta Steam conectada com sucesso!");
        void loadAccounts();
      }
    });
    return () => {
      unsubAccounts?.();
      unsubSteam?.();
    };
  }, [loadAccounts, showSuccessToast]);

  const handleOpenSteamQr = useCallback(async () => {
    setSteamModalMode("qr");
    setSteamAuthState(null);
    try {
      const res = await window.electron.storesStartSteamQrLogin();
      setSteamAuthState(res);
    } catch {
      showErrorToast("Não foi possível gerar o QR Code da Steam");
    }
  }, [showErrorToast]);

  const handleCloseSteamModal = useCallback(async () => {
    await window.electron.storesCancelSteamLogin().catch(() => {});
    setSteamModalMode(null);
    setSteamAuthState(null);
    setSteamGuardCode("");
  }, []);

  const handleSteamCredentialsSubmit = useCallback(async () => {
    if (!steamUser.trim() || !steamPass) return;
    setSteamSubmitting(true);
    try {
      const res = await window.electron.storesStartSteamCredentialsLogin({
        username: steamUser.trim(),
        password: steamPass,
      });
      setSteamAuthState(res);
    } catch {
      showErrorToast("Erro ao iniciar login na Steam");
    } finally {
      setSteamSubmitting(false);
    }
  }, [showErrorToast, steamPass, steamUser]);

  const handleSteamGuardSubmit = useCallback(async () => {
    if (!steamGuardCode.trim()) return;
    setSteamSubmitting(true);
    try {
      const res = await window.electron.storesSubmitSteamGuardCode(
        steamGuardCode.trim()
      );
      if (!res.ok && res.error) {
        showErrorToast(res.error);
      }
      setSteamGuardCode("");
    } catch {
      showErrorToast("Código Steam Guard inválido");
    } finally {
      setSteamSubmitting(false);
    }
  }, [showErrorToast, steamGuardCode]);

  const handleDisconnect = useCallback(
    async (store: StoreKey, accountId: string) => {
      setBusyKey(`${store}-rm-${accountId}`);
      try {
        await window.electron?.storesDisconnectAccount?.(store, accountId);
        await loadAccounts();
        showSuccessToast(`Conta ${store.toUpperCase()} desconectada`);
      } catch {
        showErrorToast("Erro ao desconectar conta");
      } finally {
        setBusyKey(null);
      }
    },
    [loadAccounts, showErrorToast, showSuccessToast]
  );

  const handleSaveRename = useCallback(async () => {
    if (!renamingTarget) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      showErrorToast("Digite um nome de usuário válido");
      return;
    }
    const { store, accountId } = renamingTarget;
    setBusyKey(`${store}-rn-${accountId}`);
    try {
      const res = await window.electron?.storesRenameAccount?.(
        store,
        accountId,
        trimmed
      );
      if (res?.ok) {
        setRenamingTarget(null);
        setRenameDraft("");
        await loadAccounts();
        showSuccessToast(`Conta renomeada para "${trimmed}"`);
      } else {
        showErrorToast("Não foi possível renomear a conta");
      }
    } catch {
      showErrorToast("Erro ao renomear conta");
    } finally {
      setBusyKey(null);
    }
  }, [loadAccounts, renameDraft, renamingTarget, showErrorToast, showSuccessToast]);

  return (
    <VerticalFocusGroup regionId="settings-store-integrations">
      <SettingsSection
        title="Lojas & Cloud Gaming (Suporte Multi-Conta)"
        description=""
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {STORE_DEFS.map((store, storeIndex) => {
            const list = extractAccounts(accounts, store.key);
            const syncedCount = library.filter(
              (g) => g.shop === store.key
            ).length;
            return (
              <div
                key={store.key}
                style={{
                  padding: 16,
                  borderRadius: 12,
                  background: "var(--surface)",
                  border: "1px solid var(--secondary-border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                      flex: "1 1 260px",
                    }}
                  >
                    <div
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: 12,
                        background: store.accentBg,
                        border: "1px solid rgba(255,255,255,0.1)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        padding: 8,
                      }}
                    >
                      <img
                        src={store.logoUrl}
                        alt={store.title}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "contain",
                        }}
                      />
                    </div>
                    <div>
                      <Typography variant="h5">
                        {store.title} ({list.length}{" "}
                        {list.length === 1 ? "conta" : "contas"} • {syncedCount}{" "}
                        {syncedCount === 1
                          ? "jogo sincronizado"
                          : "jogos sincronizados"}
                        )
                      </Typography>
                    </div>
                  </div>

                  <HorizontalFocusGroup
                    regionId={`settings-store-${store.key}-actions`}
                    navigationOrder={storeIndex * 20}
                  >
                    <Button
                      focusId={`settings-store-${store.key}-add`}
                      focusNavigationOrder={0}
                      variant="primary"
                      size="small"
                      loading={busyKey === `${store.key}-add`}
                      icon={
                        store.key === "steam" ? (
                          <QrCodeIcon size={15} />
                        ) : (
                          <PlusIcon size={14} />
                        )
                      }
                      onClick={async () => {
                        if (store.key === "steam") {
                          await handleOpenSteamQr();
                          return;
                        }
                        setBusyKey(`${store.key}-add`);
                        try {
                          showSuccessToast(
                            `Abrindo login de ${store.title}...`
                          );
                          const result = await store.startLogin();
                          if (result && typeof result === "object" && "ok" in result && result.ok === false) {
                            const message = "error" in result && typeof result.error === "string"
                              ? result.error
                              : `Falha ao iniciar login ${store.title}`;
                            showErrorToast(message);
                            return;
                          }
                          await loadAccounts();
                        } catch {
                          showErrorToast(
                            `Falha ao iniciar login ${store.title}`
                          );
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                    >
                      {list.length > 0 ? "Adicionar Conta" : "Conectar"}
                    </Button>
                    {list.length > 0 ? (
                      <Button
                        focusId={`settings-store-${store.key}-sync`}
                        focusNavigationOrder={1}
                        variant="secondary"
                        size="small"
                        loading={busyKey === `${store.key}-sync`}
                        icon={<ArrowsClockwiseIcon size={14} />}
                        onClick={async () => {
                          setBusyKey(`${store.key}-sync`);
                          try {
                            await store.syncLibrary();
                            showSuccessToast(
                              `Biblioteca ${store.title} sincronizada`
                            );
                          } catch {
                            showErrorToast(
                              `Erro ao sincronizar ${store.title}`
                            );
                          } finally {
                            setBusyKey(null);
                          }
                        }}
                      >
                        Sincronizar
                      </Button>
                    ) : null}
                  </HorizontalFocusGroup>
                </div>

                {list.length > 0 ? (
                  <div
                    style={{ display: "flex", flexDirection: "column", gap: 6 }}
                  >
                    {list.map((acc, accIdx) => {
                      const accId =
                        acc.accountId || acc.displayName || "default";
                      const isCloudStore =
                        store.key === "geforce_now" ||
                        store.key === "xbox" ||
                        store.key === "luna";
                      const isRenaming =
                        renamingTarget?.store === store.key &&
                        renamingTarget?.accountId === accId;
                      return (
                        <div
                          key={accId}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            flexWrap: "wrap",
                            padding: "8px 12px",
                            borderRadius: 8,
                            background: "var(--secondary)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              flex: "1 1 200px",
                            }}
                          >
                            {acc.avatarUrl ? (
                              <img
                                src={acc.avatarUrl}
                                alt={acc.displayName || accId}
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: "50%",
                                  objectFit: "cover",
                                }}
                              />
                            ) : null}
                            {isRenaming ? (
                              <input
                                type="text"
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    void handleSaveRename();
                                  } else if (e.key === "Escape") {
                                    setRenamingTarget(null);
                                    setRenameDraft("");
                                  }
                                }}
                                autoFocus
                                placeholder="Nome de usuário da conta"
                                style={{
                                  flex: 1,
                                  minWidth: 160,
                                  padding: "6px 10px",
                                  borderRadius: 6,
                                  border: "1px solid var(--bp-highlight, #76b900)",
                                  background: "var(--surface)",
                                  color: "inherit",
                                  fontSize: 14,
                                }}
                              />
                            ) : (
                              <Typography>{acc.displayName || accId}</Typography>
                            )}
                          </div>
                          <HorizontalFocusGroup
                            regionId={`settings-store-${store.key}-acc-${accIdx}`}
                            navigationOrder={storeIndex * 20 + 2 + accIdx}
                          >
                            {isRenaming ? (
                              <>
                                <Button
                                  focusId={`settings-store-${store.key}-save-${accId}`}
                                  focusNavigationOrder={0}
                                  variant="primary"
                                  size="small"
                                  loading={busyKey === `${store.key}-rn-${accId}`}
                                  icon={<CheckIcon size={14} />}
                                  onClick={() => void handleSaveRename()}
                                >
                                  Salvar
                                </Button>
                                <Button
                                  focusId={`settings-store-${store.key}-cancel-${accId}`}
                                  focusNavigationOrder={1}
                                  variant="secondary"
                                  size="small"
                                  icon={<XIcon size={14} />}
                                  onClick={() => {
                                    setRenamingTarget(null);
                                    setRenameDraft("");
                                  }}
                                >
                                  Cancelar
                                </Button>
                              </>
                            ) : (
                              <>
                                {isCloudStore ? (
                                  <Button
                                    focusId={`settings-store-${store.key}-rename-${accId}`}
                                    focusNavigationOrder={0}
                                    variant="secondary"
                                    size="small"
                                    icon={<PencilSimpleIcon size={14} />}
                                    onClick={() => {
                                      setRenamingTarget({
                                        store: store.key as
                                          | "geforce_now"
                                          | "xbox"
                                          | "luna",
                                        accountId: accId,
                                      });
                                      setRenameDraft(acc.displayName || accId);
                                    }}
                                  >
                                    Renomear
                                  </Button>
                                ) : null}
                                <Button
                                  focusId={`settings-store-${store.key}-disc-${accId}`}
                                  focusNavigationOrder={isCloudStore ? 1 : 0}
                                  variant="danger"
                                  size="small"
                                  loading={busyKey === `${store.key}-rm-${accId}`}
                                  icon={<SignOutIcon size={14} />}
                                  onClick={() =>
                                    void handleDisconnect(store.key, accId)
                                  }
                                >
                                  Desconectar
                                </Button>
                              </>
                            )}
                          </HorizontalFocusGroup>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {store.key === "geforce_now" ? (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                      paddingTop: 10,
                      borderTop: "1px solid var(--secondary-border)",
                    }}
                  >
                    <Typography color="secondary">
                      Otimizações GeForce NOW (Embedded no Cerberus.app)
                    </Typography>
                    <HorizontalFocusGroup
                      regionId="settings-gfn-optimizations"
                      navigationOrder={storeIndex * 20 + 15}
                      asChild
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 8,
                        }}
                      >
                      <Button
                        focusId="settings-gfn-unlock-fps"
                        variant={
                          gfnSettings.unlockHighFpsResolution
                            ? "primary"
                            : "secondary"
                        }
                        size="small"
                        onClick={() =>
                          void toggleGfnSetting(
                            "unlockHighFpsResolution",
                            "120 FPS / 2K / 4K"
                          )
                        }
                      >
                        120 FPS / 2K / 4K:{" "}
                        {gfnSettings.unlockHighFpsResolution ? "ON" : "OFF"}
                      </Button>
                      <Button
                        focusId="settings-gfn-automute"
                        variant={
                          gfnSettings.autoMuteOnBlur ? "primary" : "secondary"
                        }
                        size="small"
                        onClick={() =>
                          void toggleGfnSetting(
                            "autoMuteOnBlur",
                            "Auto-Mute sem foco"
                          )
                        }
                      >
                        Auto-Mute sem foco:{" "}
                        {gfnSettings.autoMuteOnBlur ? "ON" : "OFF"}
                      </Button>
                      <Button
                        focusId="settings-gfn-inactivity"
                        variant={
                          gfnSettings.inactivityNotification
                            ? "primary"
                            : "secondary"
                        }
                        size="small"
                        onClick={() =>
                          void toggleGfnSetting(
                            "inactivityNotification",
                            "Alerta Inatividade 60s"
                          )
                        }
                      >
                        Alerta 60s:{" "}
                        {gfnSettings.inactivityNotification ? "ON" : "OFF"}
                      </Button>
                      <Button
                        focusId="settings-gfn-refocus"
                        variant={
                          gfnSettings.autoRefocusOnInactivity
                            ? "primary"
                            : "secondary"
                        }
                        size="small"
                        onClick={() =>
                          void toggleGfnSetting(
                            "autoRefocusOnInactivity",
                            "Auto-Refocus"
                          )
                        }
                      >
                        Auto-Refocus:{" "}
                        {gfnSettings.autoRefocusOnInactivity ? "ON" : "OFF"}
                      </Button>
                      {gfnAwdlStatus?.supported ? (
                        <Button
                          focusId="settings-gfn-awdl"
                          variant={
                            gfnSettings.macosAwdlAntiLag
                              ? "primary"
                              : "secondary"
                          }
                          size="small"
                          onClick={() =>
                            void toggleGfnSetting(
                              "macosAwdlAntiLag",
                              "macOS Anti-Lag AWDL0"
                            )
                          }
                        >
                          macOS Anti-Lag AWDL0:{" "}
                          {gfnSettings.macosAwdlAntiLag ? "ON" : "OFF"}
                        </Button>
                      ) : null}
                      {gfnAwdlStatus?.supported &&
                      !gfnAwdlStatus.passwordlessReady ? (
                        <Button
                          focusId="settings-gfn-copy-sudoers"
                          variant="secondary"
                          size="small"
                          onClick={() => {
                            void navigator.clipboard
                              .writeText(gfnAwdlStatus.sudoersSnippet)
                              .then(() =>
                                showSuccessToast(
                                  "Regra sudoers copiada! Cole via `sudo visudo` no Terminal."
                                )
                              );
                          }}
                        >
                          Copiar regra visudo (AWDL0)
                        </Button>
                      ) : null}
                      </div>
                    </HorizontalFocusGroup>
                  </div>
                ) : null}

                {store.key === "xbox" ? (
                  <HorizontalFocusGroup
                    regionId="settings-xbox-cloud-prefs"
                    navigationOrder={storeIndex * 20 + 15}
                    asChild
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 12,
                        paddingTop: 10,
                        borderTop: "1px solid var(--secondary-border)",
                      }}
                    >
                      <div style={{ flex: "1 1 220px" }}>
                        <Typography color="secondary">
                          Qualidade do Stream (Xbox Cloud)
                        </Typography>
                        <DropdownSelect
                          focusId="settings-store-xbox-quality"
                          focusNavigationOverrides={{
                            right: { type: "item", itemId: "settings-store-xbox-region" },
                          }}
                          ariaLabel="Qualidade do Stream Xbox Cloud"
                          value={xboxQuality}
                          options={QUALITY_OPTIONS.map((o) => ({
                            value: o.value,
                            label: o.label,
                          }))}
                          onValueChange={(val) => {
                            const next = val as CloudStreamQualityProfile;
                            setXboxQuality(next);
                            void window.electron
                              ?.storesSetStreamQuality?.(next)
                              .then(() =>
                                showSuccessToast("Qualidade do Xbox Cloud atualizada")
                              );
                          }}
                        />
                      </div>
                      <div style={{ flex: "1 1 220px" }}>
                        <Typography color="secondary">
                          Região do Servidor (Xbox Cloud)
                        </Typography>
                        <DropdownSelect
                          focusId="settings-store-xbox-region"
                          focusNavigationOverrides={{
                            left: { type: "item", itemId: "settings-store-xbox-quality" },
                          }}
                          ariaLabel="Região do Servidor Xbox Cloud"
                          value={xboxRegion}
                          options={REGION_OPTIONS.map((o) => ({
                            value: o.value,
                            label: o.label,
                          }))}
                          onValueChange={(val) => {
                            const next = val as CloudStreamServerRegion;
                            setXboxRegion(next);
                            void window.electron
                              ?.storesSetStreamRegion?.(next)
                              .then(() =>
                                showSuccessToast("Região do Xbox Cloud atualizada")
                              );
                          }}
                        />
                      </div>
                    </div>
                  </HorizontalFocusGroup>
                ) : null}
              </div>
            );
          })}
        </div>
      </SettingsSection>

      {steamModalMode !== null ? (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(0, 0, 0, 0.72)",
            backdropFilter: "blur(10px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 460,
              background: "#16181f",
              border: "1px solid rgba(255,255,255,0.14)",
              borderRadius: 16,
              padding: 24,
              display: "flex",
              flexDirection: "column",
              gap: 16,
              boxShadow: "0 24px 60px rgba(0,0,0,0.7)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <img
                  src={steamLogoUrl}
                  alt="Steam"
                  style={{ width: 28, height: 28, objectFit: "contain" }}
                />
                <Typography variant="h4">Conectar Conta Steam</Typography>
              </div>
              <button
                type="button"
                onClick={() => void handleCloseSteamModal()}
                style={{
                  background: "rgba(255,255,255,0.08)",
                  border: "none",
                  borderRadius: 8,
                  color: "#fff",
                  width: 32,
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <XIcon size={18} />
              </button>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <Button
                variant={steamModalMode === "qr" ? "primary" : "secondary"}
                size="small"
                icon={<QrCodeIcon size={15} />}
                onClick={() => void handleOpenSteamQr()}
              >
                QR Code
              </Button>
              <Button
                variant={
                  steamModalMode === "credentials" ? "primary" : "secondary"
                }
                size="small"
                icon={<UserIcon size={15} />}
                onClick={() => setSteamModalMode("credentials")}
              >
                Usuário e Senha
              </Button>
            </div>

            {steamModalMode === "qr" ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 12,
                  padding: "8px 0",
                }}
              >
                <Typography color="secondary">
                  Escaneie com o aplicativo Steam Mobile no seu celular:
                </Typography>
                {steamAuthState?.qrDataUrl ? (
                  <div
                    style={{
                      background: "#ffffff",
                      padding: 12,
                      borderRadius: 14,
                    }}
                  >
                    <img
                      src={steamAuthState.qrDataUrl}
                      alt="Steam QR Code"
                      style={{ width: 220, height: 220, display: "block" }}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      width: 244,
                      height: 244,
                      borderRadius: 14,
                      background: "rgba(255,255,255,0.06)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "rgba(255,255,255,0.65)",
                    }}
                  >
                    Gerando QR Code...
                  </div>
                )}
                {steamAuthState?.error ? (
                  <Typography style={{ color: "#f87171" }}>
                    {steamAuthState.error}
                  </Typography>
                ) : null}
                <Button
                  variant="secondary"
                  size="small"
                  icon={<ArrowsClockwiseIcon size={14} />}
                  onClick={() => void handleOpenSteamQr()}
                >
                  Gerar Novo QR Code
                </Button>
              </div>
            ) : (
              <div
                style={{ display: "flex", flexDirection: "column", gap: 10 }}
              >
                <input
                  type="text"
                  placeholder="Nome de usuário Steam"
                  value={steamUser}
                  onChange={(e) => setSteamUser(e.target.value)}
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: "1px solid rgba(255,255,255,0.14)",
                    background: "rgba(255,255,255,0.06)",
                    color: "#fff",
                    fontSize: 14,
                  }}
                />
                <input
                  type="password"
                  placeholder="Senha"
                  value={steamPass}
                  onChange={(e) => setSteamPass(e.target.value)}
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: "1px solid rgba(255,255,255,0.14)",
                    background: "rgba(255,255,255,0.06)",
                    color: "#fff",
                    fontSize: 14,
                  }}
                />
                <Button
                  variant="primary"
                  size="small"
                  loading={steamSubmitting}
                  onClick={() => void handleSteamCredentialsSubmit()}
                >
                  Entrar na Steam
                </Button>

                {steamAuthState?.status === "needs-guard" ? (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      marginTop: 8,
                      paddingTop: 12,
                      borderTop: "1px solid rgba(255,255,255,0.1)",
                    }}
                  >
                    <Typography>
                      Digite o código do Steam Guard:
                    </Typography>
                    <input
                      type="text"
                      placeholder="Código Steam Guard"
                      value={steamGuardCode}
                      onChange={(e) => setSteamGuardCode(e.target.value)}
                      style={{
                        padding: "10px 14px",
                        borderRadius: 10,
                        border: "1px solid rgba(255,255,255,0.14)",
                        background: "rgba(255,255,255,0.06)",
                        color: "#fff",
                        fontSize: 14,
                      }}
                    />
                    <Button
                      variant="primary"
                      size="small"
                      loading={steamSubmitting}
                      onClick={() => void handleSteamGuardSubmit()}
                    >
                      Confirmar Código
                    </Button>
                  </div>
                ) : null}

                {steamAuthState?.error ? (
                  <Typography style={{ color: "#f87171" }}>
                    {steamAuthState.error}
                  </Typography>
                ) : null}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </VerticalFocusGroup>
  );
}
