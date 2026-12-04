import { useCallback, useEffect, useState } from "react";
import { ArrowsClockwiseIcon, FolderOpenIcon, GitBranchIcon, KeyIcon, PlusIcon, TrashIcon, WrenchIcon } from "@phosphor-icons/react";
import type { NxDependencyStatus, NxProdKeysInfo, NxReposStatus, NxResolvedPaths, NxStorageStats } from "@types";
import { Button, Checkbox, Chip, HorizontalFocusGroup, Typography, VerticalFocusGroup } from "../../../components";
import { useBigPictureToast, useUserPreferences } from "../../../hooks";
import { SettingsSection } from "../settings-section";
import { nxSnapshotCache, NXNATIVE_PRIMARY_FOCUS_ID, formatBytes } from "./nxnative-part-1";

export function NxNativeBigPictureSettingsSection({
  className,
}: Readonly<{ className?: string }>) {
  const userPreferences = useUserPreferences();
  const { showSuccessToast, showErrorToast } = useBigPictureToast();

  const [paths, setPaths] = useState<NxResolvedPaths | null>(
    () => nxSnapshotCache.paths
  );
  const [repos, setRepos] = useState<NxReposStatus | null>(
    () => nxSnapshotCache.repos
  );
  const [prodKeys, setProdKeys] = useState<NxProdKeysInfo | null>(
    () => nxSnapshotCache.prodKeys
  );
  const [deps, setDeps] = useState<NxDependencyStatus[]>(
    () => nxSnapshotCache.deps
  );
  const [storage, setStorage] = useState<NxStorageStats | null>(
    () => nxSnapshotCache.storage
  );
  const [busyDepId, setBusyDepId] = useState<string | null>(null);
  const [installerLine, setInstallerLine] = useState("");
  const [busy, setBusy] = useState(false);

  const switch1Folders = userPreferences?.switch1RomFolders ?? [];
  const switch2Folders = userPreferences?.switch2RomFolders ?? [];

  const loadAll = useCallback(async (fetchRemote = false) => {
    void window.electron
      ?.nxGetResolvedPaths?.()
      .then((p) => {
        if (p) {
          nxSnapshotCache.paths = p;
          setPaths(p);
        }
      })
      .catch(() => {});

    void window.electron
      ?.nxDetectProdKeys?.()
      .then((k) => {
        if (k) {
          nxSnapshotCache.prodKeys = k;
          setProdKeys(k);
        }
      })
      .catch(() => {});

    void window.electron
      ?.nxGetRepoStatus?.(fetchRemote)
      .then((r) => {
        if (r) {
          nxSnapshotCache.repos = r;
          setRepos(r);
        }
      })
      .catch(() => {});

    void window.electron
      ?.nxCheckPrerequisites?.()
      .then((d) => {
        if (Array.isArray(d)) {
          nxSnapshotCache.deps = d;
          setDeps(d);
        }
      })
      .catch(() => {});

    void window.electron
      ?.nxGetStorageStats?.()
      .then((s) => {
        if (s) {
          nxSnapshotCache.storage = s;
          setStorage(s);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadAll(false);
    // Check upstream behind count in background so the UI renders immediately and then shows ahead/behind status
    void window.electron
      ?.nxGetRepoStatus?.(true)
      .then((r) => {
        if (r) {
          nxSnapshotCache.repos = r;
          setRepos(r);
        }
      })
      .catch(() => {});
    const unsub = window.electron?.onNxInstallerProgress?.((ev) => {
      if (ev.phase === "output" && ev.line) {
        setInstallerLine(ev.line);
      } else if (ev.phase === "complete") {
        setBusyDepId(null);
        setInstallerLine("");
        void loadAll(false);
      }
    });
    return () => {
      unsub?.();
    };
  }, [loadAll]);

  const pickDirectory = useCallback(async (defaultPath?: string) => {
    const res = await window.electron?.showOpenDialog?.({
      defaultPath,
      properties: ["openDirectory", "createDirectory"],
    });
    return res?.filePaths?.[0] ?? null;
  }, []);

  const handleAddRomFolder = useCallback(
    async (gen: "switch1" | "switch2") => {
      const picked = await pickDirectory();
      if (!picked) return;
      const current = gen === "switch1" ? switch1Folders : switch2Folders;
      if (current.includes(picked)) return;
      const key =
        gen === "switch1" ? "switch1RomFolders" : "switch2RomFolders";
      await window.electron?.updateUserPreferences?.({
        [key]: [...current, picked],
      });
      await window.electron?.nxScanLibraryAndRoms?.();
      showSuccessToast(`Pasta ${gen.toUpperCase()} adicionada e escaneada`);
    },
    [pickDirectory, showSuccessToast, switch1Folders, switch2Folders]
  );

  const handleRemoveRomFolder = useCallback(
    async (gen: "switch1" | "switch2", folder: string) => {
      const current = gen === "switch1" ? switch1Folders : switch2Folders;
      const key =
        gen === "switch1" ? "switch1RomFolders" : "switch2RomFolders";
      await window.electron?.updateUserPreferences?.({
        [key]: current.filter((f) => f !== folder),
      });
      await window.electron?.nxScanLibraryAndRoms?.();
      showSuccessToast("Pasta removida");
    },
    [showSuccessToast, switch1Folders, switch2Folders]
  );

  const handleChangeDir = useCallback(
    async (
      prefKey:
        | "nxPortedOutputFolder"
        | "nxAppSupportFolder"
        | "nxStagingFolder"
        | "nx2androidHomeFolder"
        | "nxnativeRepoPath",
      currentPath?: string
    ) => {
      const picked = await pickDirectory(currentPath);
      if (!picked) return;
      if (prefKey === "nxAppSupportFolder" && currentPath) {
        await window.electron?.nxMigrateAppSupportFolder?.(currentPath, picked);
      }
      await window.electron?.updateUserPreferences?.({ [prefKey]: picked });
      if (prefKey === "nxPortedOutputFolder") {
        await window.electron?.nxScanLibraryAndRoms?.().catch(() => {});
      }
      await loadAll(false);
      showSuccessToast("Diretório atualizado");
    },
    [loadAll, pickDirectory, showSuccessToast]
  );

  const handleResetDir = useCallback(
    async (
      prefKey:
        | "nxPortedOutputFolder"
        | "nxAppSupportFolder"
        | "nxStagingFolder"
        | "nx2androidHomeFolder"
    ) => {
      await window.electron?.updateUserPreferences?.({ [prefKey]: null });
      await loadAll(false);
      showSuccessToast("Diretório restaurado para o padrão");
    },
    [loadAll, showSuccessToast]
  );

  const missingDepsCount = deps.filter((d) => !d.isAvailable).length;

  return (
    <VerticalFocusGroup
      regionId="settings-nxnative-section"
      className={className}
    >
      <SettingsSection
        title="Chaves de Descriptografia (prod.keys)"
        description="Necessárias para leitura de ROMs e porting nativo de jogos Nintendo Switch 1 & 2."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Typography color="secondary">
            Status:{" "}
            <strong style={{ color: "var(--primary)" }}>
              {prodKeys?.isValid
                ? `${prodKeys.path} (${prodKeys.firmwareSummary || "Válida"})`
                : "Não configurado"}
            </strong>
          </Typography>
          <HorizontalFocusGroup regionId="settings-nxnative-keys-actions">
            <Button
              focusId={NXNATIVE_PRIMARY_FOCUS_ID}
              variant="primary"
              size="small"
              icon={<KeyIcon size={16} />}
              onClick={() => void loadAll(false)}
            >
              Auto-detectar prod.keys
            </Button>
            <Button
              focusId="settings-nxnative-select-keys"
              variant="secondary"
              size="small"
              icon={<FolderOpenIcon size={16} />}
              onClick={async () => {
                const res = await window.electron?.nxSelectProdKeysDialog?.();
                if (res?.isValid) {
                  setProdKeys(res);
                  showSuccessToast("prod.keys configurado");
                }
              }}
            >
              Selecionar Arquivo
            </Button>
          </HorizontalFocusGroup>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Pastas de ROMs (Switch 1 & Switch 2)"
        description="Defina onde estão suas ROMs (.nsp, .xci) para detecção automática na biblioteca."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {(["switch1", "switch2"] as const).map((gen) => {
            const list = gen === "switch1" ? switch1Folders : switch2Folders;
            return (
              <div
                key={gen}
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: "var(--surface)",
                  border: "1px solid var(--secondary-border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <Typography variant="h5">
                    {gen === "switch1" ? "ROMs Nintendo Switch 1" : "ROMs Nintendo Switch 2"}
                  </Typography>
                  <Button
                    focusId={`settings-nx-add-${gen}`}
                    variant="secondary"
                    size="small"
                    icon={<PlusIcon size={14} />}
                    onClick={() => void handleAddRomFolder(gen)}
                  >
                    Adicionar Pasta
                  </Button>
                </div>
                {list.length === 0 ? (
                  <Typography color="secondary">Nenhuma pasta configurada.</Typography>
                ) : (
                  list.map((folder, idx) => (
                    <div
                      key={folder}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "6px 10px",
                        borderRadius: 6,
                        background: "var(--secondary)",
                      }}
                    >
                      <Typography>{folder}</Typography>
                      <Button
                        focusId={`settings-nx-rm-${gen}-${idx}`}
                        variant="danger"
                        size="small"
                        icon={<TrashIcon size={14} />}
                        onClick={() => void handleRemoveRomFolder(gen, folder)}
                      >
                        Remover
                      </Button>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      </SettingsSection>

      <SettingsSection
        title="Diretórios de Saída, Saves, Workspace & NX2A_HOME"
        description="Configure as pastas de jogos portados, saves/applications, workspace temporário e cache/NDK do nx2android."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {(
            [
              {
                label: "Output de Jogos Portados",
                prefKey: "nxPortedOutputFolder" as const,
                value: paths?.outputDir,
              },
              {
                label: "Pasta de Saves & Applications",
                prefKey: "nxAppSupportFolder" as const,
                value: paths?.appSupportDir,
              },
              {
                label: "Workspace Temporário (Staging)",
                prefKey: "nxStagingFolder" as const,
                value: paths?.stagingDir,
              },
              {
                label: "NX2A_HOME (Toolchains, NDK & Repo nxandroid)",
                prefKey: "nx2androidHomeFolder" as const,
                value: paths?.nx2androidHomeDir,
              },
            ] as const
          ).map((row) => (
            <div
              key={row.prefKey}
              style={{
                padding: 12,
                borderRadius: 10,
                background: "var(--surface)",
                border: "1px solid var(--secondary-border)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <Typography variant="h6">{row.label}</Typography>
              <Typography color="secondary">{row.value || "Padrão do sistema"}</Typography>
              <HorizontalFocusGroup
                regionId={`settings-nx-dir-${row.prefKey}`}
              >
                <Button
                  focusId={`settings-nx-change-${row.prefKey}`}
                  variant="secondary"
                  size="small"
                  icon={<FolderOpenIcon size={14} />}
                  onClick={() => void handleChangeDir(row.prefKey, row.value)}
                >
                  Alterar Pasta
                </Button>
                {row.value ? (
                  <Button
                    focusId={`settings-nx-reveal-${row.prefKey}`}
                    variant="secondary"
                    size="small"
                    onClick={() => void window.electron?.nxRevealInFinder?.(row.value!)}
                  >
                    Abrir no Finder
                  </Button>
                ) : null}
                <Button
                  focusId={`settings-nx-reset-${row.prefKey}`}
                  variant="secondary"
                  size="small"
                  onClick={() => void handleResetDir(row.prefKey)}
                >
                  Padrão
                </Button>
              </HorizontalFocusGroup>
            </div>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection
        title="Backends & Sincronização Upstream GitHub (nxnative / nx2android)"
        description="Gerencie os repositórios locais de compilação e sincronize atualizações diretamente do GitHub."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: "var(--surface)",
              border: "1px solid var(--secondary-border)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <Typography variant="h6">
              nxnative —{" "}
              {repos?.nxnative?.isValid
                ? `Commit ${repos.nxnative.localCommit?.slice(0, 7) || "OK"}${
                    (repos.nxnative.upstreamBehindCount ?? 0) > 0
                      ? ` (${repos.nxnative.upstreamBehindCount} ${
                          repos.nxnative.upstreamBehindCount === 1
                            ? "commit atrasado"
                            : "commits atrasados"
                        })`
                      : " (Atualizado)"
                  }`
                : "Não clonado"}
            </Typography>
            <Typography color="secondary">{repos?.nxnative?.path || paths?.nxnativePath || "Sem pasta"}</Typography>
            <HorizontalFocusGroup regionId="settings-nx-repo-nxnative">
              <Button
                focusId="settings-nx-repo-nxnative-dir"
                variant="secondary"
                size="small"
                icon={<FolderOpenIcon size={14} />}
                onClick={() => void handleChangeDir("nxnativeRepoPath", repos?.nxnative?.path)}
              >
                Alterar Pasta
              </Button>
              <Button
                focusId="settings-nx-repo-nxnative-sync"
                variant="primary"
                size="small"
                loading={busy}
                icon={<GitBranchIcon size={14} />}
                onClick={async () => {
                  setBusy(true);
                  try {
                    if (!repos?.nxnative?.isValid) {
                      const cloned = await window.electron?.nxCloneRepo?.();
                      if (cloned?.path) {
                        await window.electron?.updateUserPreferences?.({
                          nxnativeRepoPath: cloned.path,
                        });
                      }
                    } else {
                      await window.electron?.nxSyncUpstreamNxnative?.();
                    }
                    await window.electron?.nxRefreshCompatibleGames?.();
                    await loadAll(true);
                    showSuccessToast("nxnative sincronizado com upstream");
                  } catch {
                    showErrorToast("Erro ao sincronizar nxnative");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {repos?.nxnative?.isValid ? "Sincronizar Upstream" : "Clonar nxnative"}
              </Button>
            </HorizontalFocusGroup>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: "var(--surface)",
              border: "1px solid var(--secondary-border)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <Typography variant="h6">
              nx2android —{" "}
              {repos?.nx2android?.isValid
                ? `Commit ${repos.nx2android.localCommit?.slice(0, 7) || "OK"}${
                    (repos.nx2android.upstreamBehindCount ?? 0) > 0
                      ? ` (${repos.nx2android.upstreamBehindCount} ${
                          repos.nx2android.upstreamBehindCount === 1
                            ? "commit atrasado"
                            : "commits atrasados"
                        })`
                      : " (Atualizado)"
                  }`
                : "Não instalado"}
            </Typography>
            <Typography color="secondary">{repos?.nx2android?.path || paths?.nx2androidPath || "Sem pasta"}</Typography>
            <HorizontalFocusGroup regionId="settings-nx-repo-nx2android">
              <Button
                focusId="settings-nx-repo-nx2android-sync"
                variant="primary"
                size="small"
                loading={busy}
                disabled={!repos?.nx2android?.isValid || busy}
                icon={<ArrowsClockwiseIcon size={14} />}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await window.electron?.nxSyncUpstreamNx2Android?.();
                    await window.electron?.nxRefreshCompatibleGames?.();
                    await loadAll(true);
                    showSuccessToast("nx2android sincronizado com upstream");
                  } catch {
                    showErrorToast("Erro ao sincronizar nx2android");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Sincronizar Upstream nx2android
              </Button>
            </HorizontalFocusGroup>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        title={`Dependências do Sistema (${deps.length - missingDepsCount}/${deps.length} instaladas)`}
        description="Veja o tamanho de cada dependência e instale, repare ou desinstale individualmente."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {missingDepsCount > 0 ? (
            <HorizontalFocusGroup regionId="settings-nx-deps-install-all">
              <Button
                focusId="settings-nx-install-all-missing"
                variant="primary"
                size="small"
                loading={busyDepId === "__all__"}
                icon={<WrenchIcon size={16} />}
                onClick={async () => {
                  setBusyDepId("__all__");
                  await window.electron?.nxInstallMissingDependencies?.();
                  await loadAll(false);
                  setBusyDepId(null);
                }}
              >
                Instalar Ausentes ({missingDepsCount})
              </Button>
            </HorizontalFocusGroup>
          ) : null}

          {installerLine ? (
            <Typography color="secondary">{installerLine}</Typography>
          ) : null}

          {deps.map((dep) => (
            <div
              key={dep.id}
              style={{
                padding: 12,
                borderRadius: 10,
                background: "var(--surface)",
                border: "1px solid var(--secondary-border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Typography variant="h6">{dep.name}</Typography>
                  <Chip label={dep.category.toUpperCase()} />
                  {dep.downloadSizeBadge ? (
                    <Chip label={dep.downloadSizeBadge} />
                  ) : null}
                  <Chip label={dep.isAvailable ? "Instalada" : "Ausente"} />
                </div>
                {dep.details ? (
                  <Typography color="secondary">{dep.details}</Typography>
                ) : null}
              </div>

              <HorizontalFocusGroup regionId={`settings-nx-dep-${dep.id}`}>
                {!dep.isAvailable ? (
                  <Button
                    focusId={`settings-nx-dep-install-${dep.id}`}
                    variant="primary"
                    size="small"
                    loading={busyDepId === dep.id}
                    onClick={async () => {
                      setBusyDepId(dep.id);
                      await window.electron?.nxInstallDependency?.(dep.id);
                      await loadAll(false);
                      setBusyDepId(null);
                    }}
                  >
                    Instalar
                  </Button>
                ) : (
                  <>
                    <Button
                      focusId={`settings-nx-dep-repair-${dep.id}`}
                      variant="secondary"
                      size="small"
                      loading={busyDepId === dep.id}
                      onClick={async () => {
                        setBusyDepId(dep.id);
                        await window.electron?.nxRepairDependency?.(dep.id);
                        await loadAll(false);
                        setBusyDepId(null);
                      }}
                    >
                      Reparar
                    </Button>
                    {!dep.isProtected ? (
                      <Button
                        focusId={`settings-nx-dep-uninstall-${dep.id}`}
                        variant="danger"
                        size="small"
                        loading={busyDepId === dep.id}
                        onClick={async () => {
                          setBusyDepId(dep.id);
                          await window.electron?.nxUninstallDependency?.(dep.id);
                          await loadAll(false);
                          setBusyDepId(null);
                        }}
                      >
                        Desinstalar
                      </Button>
                    ) : null}
                  </>
                )}
              </HorizontalFocusGroup>
            </div>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection
        title="Cache de Arte (Capas & Banners), Compilação & iCloud"
        description="Gerencie o espaço ocupado por capas/banners, builds temporários e sincronização iCloud."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Checkbox
            focusId="settings-nxnative-icloud-sync"
            block
            label={`Sincronização global com iCloud Drive (${formatBytes(storage?.iCloudBytes)})`}
            secondaryText="Faz backup automático dos saves de jogos Switch 1 & 2."
            checked={Boolean(storage?.iCloudSyncEnabled)}
            onChange={async (checked) => {
              await window.electron?.nxSetGlobalICloudSync?.(checked);
              await loadAll(false);
              showSuccessToast(
                checked ? "iCloud Sync ativado" : "iCloud Sync desativado"
              );
            }}
          />

          <HorizontalFocusGroup regionId="settings-nx-storage-actions">
            <Button
              focusId="settings-nx-clean-artwork"
              variant="secondary"
              size="small"
              icon={<TrashIcon size={14} />}
              onClick={async () => {
                await window.electron?.nxCleanArtworkCache?.();
                await loadAll(false);
                showSuccessToast("Cache de arte (capas & banners) limpo");
              }}
            >
              Limpar Cache de Arte ({formatBytes(storage?.artworkCacheBytes)})
            </Button>
            <Button
              focusId="settings-nx-clean-build"
              variant="danger"
              size="small"
              icon={<TrashIcon size={14} />}
              onClick={async () => {
                await window.electron?.nxCleanBuildCache?.();
                await loadAll(false);
                showSuccessToast("Cache de compilação limpo");
              }}
            >
              Limpar Cache de Builds ({formatBytes(storage?.buildCacheBytes)})
            </Button>
          </HorizontalFocusGroup>
        </div>
      </SettingsSection>
    </VerticalFocusGroup>
  );
}
