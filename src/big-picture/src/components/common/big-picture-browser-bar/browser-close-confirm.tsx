import { Button } from "../button";
import { HorizontalFocusGroup } from "../horizontal-focus-group";
import { VerticalFocusGroup } from "../vertical-focus-group";

export const BROWSER_REQUEST_CLOSE_TAB_EVENT = "bp-browser-request-close-tab";

export function requestCloseBrowserTab(tabId: string | null) {
  if (!tabId) return;
  globalThis.window.dispatchEvent(
    new CustomEvent(BROWSER_REQUEST_CLOSE_TAB_EVENT, { detail: { tabId } })
  );
}

interface BrowserCloseConfirmProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function BrowserCloseConfirm({
  onConfirm,
  onCancel,
}: Readonly<BrowserCloseConfirmProps>) {
  return (
    <VerticalFocusGroup
      regionId="bp-browser-close-confirm-region"
      className="bp-browser-overlay-card"
    >
      <h3>Fechar aba?</h3>
      <p>A aba atual será fechada. Se for a última, o navegador fecha.</p>
      <HorizontalFocusGroup
        regionId="bp-browser-close-confirm-actions"
        className="bp-browser-overlay-actions"
      >
        <Button
          focusId="bp-browser-overlay-primary"
          variant="primary"
          onClick={onConfirm}
        >
          Fechar aba
        </Button>
        <Button
          focusId="bp-browser-close-confirm-cancel"
          variant="secondary"
          onClick={onCancel}
        >
          Cancelar
        </Button>
      </HorizontalFocusGroup>
    </VerticalFocusGroup>
  );
}
