/**
 * Lightweight, sandbox-safe preload for internal browser tabs & cloud streaming views.
 *
 * 1. Disables WebAuthn / Passkey prompts (PublicKeyCredential) so Microsoft Cloud Gaming
 *    and similar sites immediately fall back to password / email OTP instead of hanging
 *    forever on macOS Electron (which does not wire ASAuthorizationController).
 * 2. Hides Electron automation/webdriver hints to avoid false-positive bot blocks.
 */

try {
  Object.defineProperty(navigator, "webdriver", {
    get: () => false,
    configurable: true,
  });
} catch {
  // ignore
}

try {
  if (typeof window !== "undefined" && "PublicKeyCredential" in window) {
    const PK = window.PublicKeyCredential as unknown as Record<string, unknown>;
    if (PK) {
      PK.isUserVerifyingPlatformAuthenticatorAvailable = () =>
        Promise.resolve(false);
      PK.isConditionalMediationAvailable = () => Promise.resolve(false);
    }
  }
} catch {
  // ignore
}

try {
  if (
    typeof navigator !== "undefined" &&
    navigator.credentials &&
    typeof navigator.credentials.get === "function"
  ) {
    const origGet = navigator.credentials.get.bind(navigator.credentials);
    navigator.credentials.get = ((options?: CredentialRequestOptions) => {
      if (options && "publicKey" in options && options.publicKey) {
        return Promise.reject(
          new DOMException(
            "Passkeys are disabled in Cerberus embedded browser",
            "NotAllowedError"
          )
        );
      }
      return origGet(options);
    }) as typeof navigator.credentials.get;
  }

  if (
    typeof navigator !== "undefined" &&
    navigator.credentials &&
    typeof navigator.credentials.create === "function"
  ) {
    const origCreate = navigator.credentials.create.bind(navigator.credentials);
    navigator.credentials.create = ((options?: CredentialCreationOptions) => {
      if (options && "publicKey" in options && options.publicKey) {
        return Promise.reject(
          new DOMException(
            "Passkeys are disabled in Cerberus embedded browser",
            "NotAllowedError"
          )
        );
      }
      return origCreate(options);
    }) as typeof navigator.credentials.create;
  }
} catch {
  // ignore
}
