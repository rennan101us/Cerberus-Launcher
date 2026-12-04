import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { StoreDownloadProgress } from "@types";
import {
  Button,
  HorizontalFocusGroup,
  Input,
  Modal,
  Typography,
  VerticalFocusGroup,
} from "../../common";

const STEAM_AUTH_INPUT_ID = "bp-steam-depot-auth-input";
const STEAM_AUTH_CANCEL_ID = "bp-steam-depot-auth-cancel";
const STEAM_AUTH_SUBMIT_ID = "bp-steam-depot-auth-submit";

export function BigPictureSteamDepotAuthModal() {
  const { t } = useTranslation("steam_depot_auth");
  const [promptState, setPromptState] = useState<StoreDownloadProgress | null>(
    null
  );
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return globalThis.window.electron?.onStoreDownloadProgress?.((progress) => {
      if (progress.provider !== "steam") return;
      if (progress.status === "needs-input") {
        setPromptState(progress);
      } else {
        setPromptState((curr) =>
          curr && curr.storeId === progress.storeId ? null : curr
        );
      }
    });
  }, []);

  if (!promptState) return null;

  const isPassword = promptState.prompt === "password";
  const hasQr = Boolean(promptState.qrDataUrl);

  const handleSubmit = async () => {
    if (!value.trim() || submitting) return;
    setSubmitting(true);
    try {
      await globalThis.window.electron.storesSubmitDownloadInput({
        provider: "steam",
        storeId: promptState.storeId,
        value: value.trim(),
      });
      setValue("");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    void globalThis.window.electron.storesCancelGameDownload({
      provider: "steam",
      storeId: promptState.storeId,
    });
    setPromptState(null);
    setValue("");
  };

  return (
    <Modal
      visible={true}
      title={t("title", { title: promptState.title })}
      onClose={handleCancel}
      initialFocusId={hasQr ? STEAM_AUTH_CANCEL_ID : STEAM_AUTH_INPUT_ID}
    >
      <VerticalFocusGroup regionId="bp-steam-depot-auth-content" asChild>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
            alignItems: hasQr ? "center" : "stretch",
            textAlign: hasQr ? "center" : "left",
          }}
        >
          {promptState.qrDataUrl ? (
            <img
              src={promptState.qrDataUrl}
              alt="Steam QR Code"
              style={{
                width: 220,
                height: 220,
                borderRadius: 12,
                background: "#fff",
                padding: 10,
              }}
            />
          ) : null}

          <Typography color="secondary">
            {promptState.message || t("instruction_mobile")}
          </Typography>

          {!hasQr ? (
            <Input
              focusId={STEAM_AUTH_INPUT_ID}
              type={isPassword ? "password" : "text"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={
                isPassword
                  ? t("placeholder_password")
                  : promptState.prompt === "username"
                    ? t("placeholder_username")
                    : t("placeholder_guard")
              }
            />
          ) : null}

          <HorizontalFocusGroup regionId="bp-steam-depot-auth-actions" asChild>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <Button
                focusId={STEAM_AUTH_CANCEL_ID}
                variant="secondary"
                onClick={handleCancel}
              >
                {t("cancel_download")}
              </Button>
              {!hasQr ? (
                <Button
                  focusId={STEAM_AUTH_SUBMIT_ID}
                  variant="primary"
                  loading={submitting}
                  disabled={!value.trim()}
                  onClick={() => void handleSubmit()}
                >
                  {t("submit")}
                </Button>
              ) : null}
            </div>
          </HorizontalFocusGroup>
        </div>
      </VerticalFocusGroup>
    </Modal>
  );
}
