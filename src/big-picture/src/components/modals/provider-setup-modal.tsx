import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Button,
  FocusItem,
  HorizontalFocusGroup,
  Modal,
  VerticalFocusGroup,
} from "../common";
import {
  DISCORD_INVITE_URL,
  DiscordIcon,
} from "../../layout/header/discord-community-modal";
import { useBigPictureToast } from "../../hooks";

type ProviderCategory = "home" | "catalogue" | "downloads" | "music";

function resolveCategory(pathname: string): ProviderCategory | null {
  if (pathname === "/" || pathname === "/home") return "home";
  if (pathname.startsWith("/catalogue")) return "catalogue";
  if (pathname.startsWith("/downloads")) return "downloads";
  if (pathname.startsWith("/music")) return "music";
  return null;
}

const IMPORT_BUTTON_ID = "provider-setup-import-button";
const DISCORD_BUTTON_ID = "provider-setup-discord-button";
const DISCORD_LINK_ID = "provider-setup-discord-link";
const SKIP_BUTTON_ID = "provider-setup-skip-button";

interface ProviderSetupModalProps {
  splashVisible: boolean;
}

export function ProviderSetupModal({
  splashVisible,
}: Readonly<ProviderSetupModalProps>) {
  const { t } = useTranslation("big_picture");
  const { pathname } = useLocation();
  const { showSuccessToast, showErrorToast } = useBigPictureToast();

  const [hasProvider, setHasProvider] = useState<boolean | null>(null);
  const [dismissedCategories, setDismissedCategories] = useState<
    Record<string, boolean>
  >({});
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const category = resolveCategory(pathname);

  const refreshStatus = useCallback(async () => {
    try {
      const api = globalThis.window.electron;
      if (!api?.getExternalProviderStatus) {
        setHasProvider(true);
        return;
      }
      const status = await api.getExternalProviderStatus();
      setHasProvider(Boolean(status?.hasProvider));
    } catch {
      setHasProvider(false);
    }
  }, []);

  useEffect(() => {
    if (splashVisible) return;
    void refreshStatus();
  }, [splashVisible, pathname, refreshStatus]);

  const visible =
    !splashVisible &&
    category !== null &&
    hasProvider === false &&
    !dismissedCategories[category];

  const handleSkip = useCallback(() => {
    if (!category) return;
    setDismissedCategories((prev) => ({ ...prev, [category]: true }));
  }, [category]);

  const runImport = useCallback(
    async (filePaths?: string[]) => {
      if (isImporting) return;
      setIsImporting(true);
      try {
        const res =
          await globalThis.window.electron.importExternalProviderFiles(
            filePaths
          );
        if (res.canceled) return;

        if (
          res.status?.hasProvider ||
          res.importedProviders.length > 0 ||
          res.importedSourcesCount > 0
        ) {
          setHasProvider(Boolean(res.status?.hasProvider));
          showSuccessToast(
            t("provider_setup_import_success", {
              defaultValue:
                "Provider imported and activated. No restart needed.",
            })
          );
          if (res.status?.hasProvider && category) {
            setDismissedCategories((prev) => ({ ...prev, [category]: true }));
          }
        } else {
          showErrorToast(
            t("provider_setup_import_invalid", {
              defaultValue:
                "No valid .cjs provider or .json manifest found in the selected files.",
            })
          );
        }
      } catch (err) {
        showErrorToast(
          err instanceof Error
            ? err.message
            : t("provider_setup_import_error", {
                defaultValue: "Failed to import provider file.",
              })
        );
      } finally {
        setIsImporting(false);
      }
    },
    [category, isImporting, showErrorToast, showSuccessToast, t]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      const files = Array.from(e.dataTransfer?.files ?? []);
      const paths = files
        .map((file) => {
          const withPath = file as File & { path?: string };
          return typeof withPath.path === "string" ? withPath.path : "";
        })
        .filter((p) => p.endsWith(".cjs") || p.endsWith(".json"));

      if (paths.length > 0) {
        void runImport(paths);
      } else {
        void runImport();
      }
    },
    [runImport]
  );

  const handleOpenDiscord = useCallback(() => {
    void globalThis.window.electron.openExternal(DISCORD_INVITE_URL);
  }, []);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      onClose={handleSkip}
      className="provider-setup-modal"
      title={t("provider_setup_title", {
        defaultValue: "Add a Provider to Unlock This Section",
      })}
      description={t("provider_setup_description", {
        defaultValue:
          "To use Home feeds, Catalogue, Downloads, and Music sources, import a provider (.cjs) or manifest (.json) file. You can skip this for now and configure it later in Settings.",
      })}
      initialFocusId={IMPORT_BUTTON_ID}
      closeOnB
      closeOnEscape
      closeOnBackdrop
    >
      <style>{`
        .provider-setup-modal__dropzone {
          border: 2px dashed rgba(255, 255, 255, 0.28);
          border-radius: 12px;
          padding: 20px 18px;
          text-align: center;
          background: rgba(255, 255, 255, 0.04);
          transition: border-color 140ms ease, background-color 140ms ease;
          cursor: pointer;
        }
        .provider-setup-modal__dropzone--dragging,
        .provider-setup-modal__dropzone:hover {
          border-color: var(--bp-highlight, #5865f2);
          background: rgba(88, 101, 242, 0.12);
        }
        .provider-setup-modal__dropzone-title {
          font-size: 15px;
          font-weight: 600;
          margin: 0 0 6px 0;
        }
        .provider-setup-modal__dropzone-hint {
          font-size: 13px;
          opacity: 0.78;
          margin: 0;
        }
        .provider-setup-modal__support {
          display: flex;
          flex-direction: column;
          gap: 6px;
          padding: 12px 14px;
          border-radius: 10px;
          background: rgba(88, 101, 242, 0.1);
          border: 1px solid rgba(88, 101, 242, 0.3);
          font-size: 13px;
          line-height: 1.45;
        }
        .provider-setup-modal__link {
          align-self: flex-start;
          background: transparent;
          border: 2px solid transparent;
          border-radius: 8px;
          color: var(--bp-highlight, #8ea1ff);
          cursor: pointer;
          font-size: 13px;
          font-weight: 600;
          padding: 3px 8px;
          margin-left: -8px;
          text-decoration: underline;
          word-break: break-all;
        }
        .provider-setup-modal__link:hover,
        .provider-setup-modal__link[data-focused="true"],
        .provider-setup-modal__link[data-focus-visible="true"],
        .provider-setup-modal__link:focus-visible {
          border-color: var(--bp-highlight, #5865f2);
          background: rgba(88, 101, 242, 0.16);
          outline: none;
        }
      `}</style>

      <VerticalFocusGroup
        id="provider-setup-modal-content"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          paddingTop: "6px",
        }}
      >
        <div
          className={`provider-setup-modal__dropzone${isDragging ? " provider-setup-modal__dropzone--dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
          }}
          onDrop={handleDrop}
          onClick={() => void runImport()}
          role="button"
          tabIndex={-1}
        >
          <p className="provider-setup-modal__dropzone-title">
            {t("provider_setup_dropzone_title", {
              defaultValue: "Drag & drop .cjs / .json files here",
            })}
          </p>
          <p className="provider-setup-modal__dropzone-hint">
            {t("provider_setup_dropzone_hint", {
              defaultValue:
                "or click to choose provider (.cjs) and manifest (.json) files from your device",
            })}
          </p>
        </div>

        <div className="provider-setup-modal__support">
          <span>
            {t("provider_setup_support_text", {
              defaultValue:
                "Need help? You can find more information with our Support team on Discord:",
            })}
          </span>
          <FocusItem
            id={DISCORD_LINK_ID}
            actions={{ primary: handleOpenDiscord }}
            asChild
          >
            <button
              type="button"
              className="provider-setup-modal__link"
              onClick={handleOpenDiscord}
            >
              {DISCORD_INVITE_URL}
            </button>
          </FocusItem>
        </div>

        <HorizontalFocusGroup
          id="provider-setup-modal-actions"
          style={{
            display: "flex",
            gap: "10px",
            justifyContent: "flex-end",
            flexWrap: "wrap",
            marginTop: "4px",
          }}
        >
          <Button
            focusId={IMPORT_BUTTON_ID}
            variant="primary"
            disabled={isImporting}
            onClick={() => void runImport()}
          >
            {isImporting
              ? t("provider_setup_importing", {
                  defaultValue: "Importing...",
                })
              : t("provider_setup_choose_files", {
                  defaultValue: "Choose Files (.cjs / .json)",
                })}
          </Button>
          <Button
            focusId={DISCORD_BUTTON_ID}
            variant="secondary"
            onClick={handleOpenDiscord}
          >
            <span
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <DiscordIcon size={16} />
              {t("provider_setup_discord_button", {
                defaultValue: "Discord Support",
              })}
            </span>
          </Button>
          <Button
            focusId={SKIP_BUTTON_ID}
            variant="secondary"
            onClick={handleSkip}
          >
            {t("provider_setup_skip", {
              defaultValue: "Skip for now",
            })}
          </Button>
        </HorizontalFocusGroup>
      </VerticalFocusGroup>
    </Modal>
  );
}
