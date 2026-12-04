import type { MemcardScanProgress } from "@types";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, HorizontalFocusGroup, Modal, VerticalFocusGroup } from "../../../../components";
import { useNavigation } from "../../../../hooks";
import { SCAN_MODAL_CANCEL_BUTTON_ID, scanApiFor, SCAN_MODAL_REGION_ID, SCAN_MODAL_ACTIONS_REGION_ID, SCAN_MODAL_CONTINUE_BUTTON_ID } from "./memory-cards-section-part-1";
import type { MemoryCardScanModalProps, MemoryCardScanSummary } from "./memory-cards-section-part-1";

export function MemoryCardScanModal({
  visible,
  system,
  input,
  onComplete,
  onClose,
}: Readonly<MemoryCardScanModalProps>) {
  const { t } = useTranslation("settings");
  const { setFocus } = useNavigation();
  const [phase, setPhase] = useState<
    "scanning" | "matching" | "done" | "error"
  >("scanning");
  const [processed, setProcessed] = useState(0);
  const [total, setTotal] = useState(0);
  const [currentLabel, setCurrentLabel] = useState<string | null>(null);
  const [matched, setMatched] = useState(0);
  const [summary, setSummary] = useState<MemoryCardScanSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const requestIdRef = useRef<string | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!visible) return;

    const frameId = globalThis.window.requestAnimationFrame(() => {
      setFocus(SCAN_MODAL_CANCEL_BUTTON_ID);
    });

    return () => {
      globalThis.window.cancelAnimationFrame(frameId);
    };
  }, [setFocus, visible]);

  useEffect(() => {
    if (!visible) return undefined;

    setPhase("scanning");
    setProcessed(0);
    setTotal(0);
    setCurrentLabel(null);
    setMatched(0);
    setSummary(null);
    setErrorMessage(null);

    const api = scanApiFor(system);
    let cancelled = false;

    void (async () => {
      const { requestId } = await api.scan(input);
      if (cancelled) {
        await api.cancel(requestId);
        return;
      }

      requestIdRef.current = requestId;
      unsubscribeRef.current = api.onProgress(
        requestId,
        (payload: MemcardScanProgress) => {
          if (payload.type === "scan_progress") {
            setPhase("scanning");
            setProcessed(payload.processed);
            setTotal(payload.total);
            setCurrentLabel(payload.currentCard);
            return;
          }

          if (payload.type === "match_progress") {
            setPhase("matching");
            setProcessed(payload.processed);
            setTotal(payload.total);
            setCurrentLabel(payload.currentSave);
            setMatched(payload.matched);
            return;
          }

          unsubscribeRef.current?.();
          unsubscribeRef.current = null;

          if (payload.type === "done") {
            setPhase("done");
            setSummary({
              cardCount: payload.cardCount,
              saveCount: payload.saveCount,
              matched: payload.matched,
              unmatched: payload.unmatched,
            });
            return;
          }

          if (payload.type === "error") {
            setPhase("error");
            setErrorMessage(payload.message);
          }
        }
      );
    })();

    return () => {
      cancelled = true;
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;

      if (requestIdRef.current) {
        void api.cancel(requestIdRef.current);
      }
      requestIdRef.current = null;
    };
  }, [input, system, visible]);

  const percent =
    total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;
  const isComplete = phase === "done";
  const isError = phase === "error";
  const isPending = !isComplete && !isError;

  return (
    <Modal
      visible={visible}
      title={t("memory_cards_section_title")}
      description={t("memcard_scan_intro")}
      onClose={onClose}
      closeOnBackdrop={!isPending}
      closeOnEscape={!isPending}
      busy={isPending}
      className="emulation-settings__scan-modal-shell"
    >
      <VerticalFocusGroup
        regionId={SCAN_MODAL_REGION_ID}
        className="emulation-settings__scan-modal"
      >
        <div className="emulation-settings__scan-modal-copy">
          <p className="emulation-settings__scan-phase">
            {isError
              ? t("memcard_scan_failed")
              : isComplete
                ? t("memcard_scan_complete")
                : phase === "scanning"
                  ? t("memcard_scanning")
                  : t("memcard_matching")}
          </p>

          {!isError ? (
            <>
              <div className="emulation-settings__progress">
                <div
                  className="emulation-settings__progress-fill"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="emulation-settings__scan-meta">
                {t("setup_scan_count", {
                  processed,
                  total: Math.max(total, processed),
                })}
              </p>
              {currentLabel ? (
                <p className="emulation-settings__scan-current">
                  {currentLabel}
                </p>
              ) : null}
            </>
          ) : (
            <p className="emulation-settings__scan-error">
              {errorMessage ?? t("memcard_scan_failed")}
            </p>
          )}

          <div className="emulation-settings__scan-stats">
            <div className="emulation-settings__scan-stat">
              <span className="emulation-settings__scan-stat-label">
                {t("memcard_stat_matched")}
              </span>
              <strong>
                {isComplete ? (summary?.matched ?? matched) : matched}
              </strong>
            </div>
            <div className="emulation-settings__scan-stat">
              <span className="emulation-settings__scan-stat-label">
                {t("memcard_stat_saves")}
              </span>
              <strong>{summary?.saveCount ?? processed}</strong>
            </div>
          </div>
        </div>

        <HorizontalFocusGroup
          regionId={SCAN_MODAL_ACTIONS_REGION_ID}
          className="emulation-settings__modal-actions"
        >
          <Button
            focusId={SCAN_MODAL_CANCEL_BUTTON_ID}
            variant="secondary"
            onClick={onClose}
          >
            {isPending ? t("setup_cancel_scan") : "Close"}
          </Button>
          <Button
            focusId={SCAN_MODAL_CONTINUE_BUTTON_ID}
            disabled={!isComplete}
            onClick={() => {
              if (summary) onComplete(summary);
            }}
          >
            {t("setup_continue")}
          </Button>
        </HorizontalFocusGroup>
      </VerticalFocusGroup>
    </Modal>
  );
}
