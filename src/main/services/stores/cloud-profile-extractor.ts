export type CloudStoreProvider = "geforce_now" | "xbox" | "luna";

const GENERIC_NAMES: Record<CloudStoreProvider, ReadonlySet<string>> = {
  geforce_now: new Set(["nvidia geforce now", "geforce now", "gfn user"]),
  xbox: new Set(["xbox user", "xbox cloud", "xbox cloud gaming", "xbox gamer"]),
  luna: new Set([
    "amazon luna gamer",
    "amazon luna",
    "amazon prime gaming",
    "luna gamer",
  ]),
};

const LOGIN_PROMPT_PATTERN =
  /^(sign[\s-]?in|log[\s-]?in|entrar|fazer login|iniciar sesi[oó]n|connect|conectar|account|profile|perfil|menu)$/i;

const NAME_PREFIX_PATTERNS = [
  /^account\s+manager\s+for\s+/i,
  /^gerenciador\s+de\s+conta\s+para\s+/i,
  /^profile\s+(?:for|of)\s+/i,
  /^perfil\s+de\s+/i,
  /^(?:hello|hi|welcome|ol[aá]|bem-vindo),?\s+/i,
];

export function isGenericCloudAccountName(
  provider: CloudStoreProvider,
  name?: string | null
): boolean {
  const normalized = (name ?? "").trim().toLowerCase();
  if (!normalized) return true;
  return GENERIC_NAMES[provider].has(normalized);
}

export function sanitizeDetectedAccountName(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  let cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;

  for (const pattern of NAME_PREFIX_PATTERNS) {
    cleaned = cleaned.replace(pattern, "").trim();
  }

  // Strip trailing punctuation or parenthetical noise like "Rennan (Account)"
  cleaned = cleaned.replace(/\s*\((?:account|profile|perfil|conta)\)\s*$/i, "").trim();

  if (cleaned.length < 2 || cleaned.length > 80) return null;
  if (LOGIN_PROMPT_PATTERN.test(cleaned)) return null;
  if (/^https?:\/\//i.test(cleaned)) return null;

  return cleaned;
}

const SHARED_IN_PAGE_HELPERS = `
  const decodeJwtPayload = (token) => {
    try {
      if (typeof token !== 'string') return null;
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const json = atob(padded);
      return JSON.parse(json);
    } catch {
      return null;
    }
  };

  const pickString = (obj, keys) => {
    if (!obj || typeof obj !== 'object') return null;
    for (const k of keys) {
      const val = obj[k];
      if (typeof val === 'string' && val.trim().length >= 2 && val.trim().length <= 80) {
        return val.trim();
      }
    }
    return null;
  };

  const scanStorageForKeys = (storages, nameKeys, keyHintRegex) => {
    let foundName = null;
    let hasToken = false;
    for (const store of storages) {
      if (!store) continue;
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i) || '';
        const v = store.getItem(k) || '';
        if (!v) continue;
        if (keyHintRegex && keyHintRegex.test(k) && v.length > 20) {
          hasToken = true;
        }
        if (foundName) continue;
        if (v.startsWith('eyJ') && v.split('.').length === 3) {
          const payload = decodeJwtPayload(v);
          const candidate = pickString(payload, nameKeys);
          if (candidate) {
            foundName = candidate;
            hasToken = true;
            continue;
          }
        }
        if (v.startsWith('{') || v.startsWith('[')) {
          try {
            const parsed = JSON.parse(v);
            const queue = [parsed];
            let visited = 0;
            while (queue.length > 0 && visited < 25) {
              const cur = queue.shift();
              visited++;
              if (!cur || typeof cur !== 'object') continue;
              const direct = pickString(cur, nameKeys);
              if (direct) {
                foundName = direct;
                hasToken = true;
                break;
              }
              for (const key of Object.keys(cur)) {
                const val = cur[key];
                if (typeof val === 'string' && val.startsWith('eyJ') && val.split('.').length === 3) {
                  const payload = decodeJwtPayload(val);
                  const jwtCandidate = pickString(payload, nameKeys);
                  if (jwtCandidate) {
                    foundName = jwtCandidate;
                    hasToken = true;
                    break;
                  }
                } else if (val && typeof val === 'object' && queue.length < 25) {
                  queue.push(val);
                }
              }
              if (foundName) break;
            }
          } catch {
            // ignore malformed JSON
          }
        }
      }
    }
    return { foundName, hasToken };
  };
`;

export function buildGeForceNowProfileScript(): string {
  return `(() => {
    try {
      ${SHARED_IN_PAGE_HELPERS}
      const { foundName, hasToken } = scanStorageForKeys(
        [window.localStorage, window.sessionStorage],
        ['preferred_username', 'nickname', 'displayName', 'userName', 'username', 'name', 'email'],
        /(token|auth|user|oidc|gfn|starfleet|nvidia)/i
      );

      const avatarEl = document.querySelector(
        'img[class*="avatar"], img[alt*="profile" i], button[aria-label*="account" i] img, [data-testid*="avatar"] img, gfn-user-avatar img'
      );
      const nameEl = document.querySelector(
        '[class*="user-name"], [class*="username"], [data-testid*="username"], [aria-label*="profile" i] span, [class*="account-name"]'
      );
      const ariaBtn = document.querySelector(
        'button[aria-label*="account" i], button[aria-label*="profile" i], [data-testid*="profile-button"]'
      );
      const domName =
        nameEl?.textContent?.trim() ||
        ariaBtn?.getAttribute('aria-label')?.trim() ||
        ariaBtn?.getAttribute('title')?.trim() ||
        null;

      return {
        name: domName || foundName || null,
        avatar: avatarEl?.getAttribute('src') || null,
        hasToken,
      };
    } catch {
      return null;
    }
  })()`;
}

export function buildXboxProfileScript(): string {
  return `(() => {
    try {
      ${SHARED_IN_PAGE_HELPERS}
      const { foundName } = scanStorageForKeys(
        [window.localStorage, window.sessionStorage],
        ['gamertag', 'Gamertag', 'modernGamertag', 'unique_name', 'preferred_username', 'username', 'name'],
        /(msal|xbox|xsts|auth|token|user|profile)/i
      );

      const img = document.querySelector(
        'img[class*="gamerpic" i], img[class*="avatar" i], button[class*="profile" i] img, button[class*="me-control" i] img, button[aria-label*="Profile" i] img, button[aria-label*="Account manager" i] img, [data-testid="user-avatar"] img, img[alt*="Gamerpic" i]'
      );
      const gt = document.querySelector(
        '[class*="Gamertag"], [class*="gamertag"], button[aria-label*="Profile" i] span, [data-testid="gamertag"], [data-testid="me-control-gamertag"]'
      );
      const profileBtn = document.querySelector(
        'button[aria-label*="Account manager for" i], button[aria-label*="Gerenciador de conta para" i], button[aria-label*="Profile" i], button[class*="me-control" i]'
      );

      const domGamertag =
        gt?.textContent?.trim() ||
        profileBtn?.getAttribute('aria-label')?.trim() ||
        null;

      return {
        avatar: img ? img.src : null,
        gamertag: domGamertag || foundName || null,
      };
    } catch {
      return null;
    }
  })()`;
}

export function buildLunaProfileScript(): string {
  return `(() => {
    try {
      ${SHARED_IN_PAGE_HELPERS}
      const { foundName } = scanStorageForKeys(
        [window.localStorage, window.sessionStorage],
        ['displayName', 'customerName', 'profileName', 'userName', 'givenName', 'name', 'email'],
        /(luna|amazon|auth|token|user|profile|customer)/i
      );

      const img = document.querySelector(
        'img[class*="avatar" i], img[class*="profile" i], [data-testid="profile-avatar"] img, header img[alt*="profile" i]'
      );
      const nameEl = document.querySelector(
        '[class*="userName"], [class*="profile-name"], [data-testid="profile-name"], #nav-link-accountList-nav-line-1, [class*="account-name"]'
      );
      const profileBtn = document.querySelector(
        'button[aria-label*="profile" i], button[aria-label*="account" i], [data-testid*="profile-menu"]'
      );

      const domName =
        nameEl?.textContent?.trim() ||
        profileBtn?.getAttribute('aria-label')?.trim() ||
        null;

      return {
        avatar: img ? img.src : null,
        name: domName || foundName || null,
      };
    } catch {
      return null;
    }
  })()`;
}
