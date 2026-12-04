import type { CreateLocalProfileInput, LocalProfile, StoreAccountsState } from "@types";

export const AVATAR_COLORS = [
  "#e50914",
  "#7c5cff",
  "#00a8e8",
  "#10b981",
  "#f59e0b",
  "#ec4899",
];

export interface ProfileEditorFormProps {
  initialProfile: LocalProfile | null;
  storeAccounts: StoreAccountsState | null;
  busy: boolean;
  onCancel: () => void;
  onSave: (payload: CreateLocalProfileInput) => Promise<void>;
}

export function getAccountOptions(
  list: unknown[] | undefined,
  single: unknown
): Array<{ id: string; label: string }> {
  const raw =
    Array.isArray(list) && list.length > 0 ? list : single ? [single] : [];
  return raw
    .map((acc) => {
      const rec = acc as Record<string, unknown>;
      const id = String(
        rec.accountId ||
          rec.steamId64 ||
          rec.userId ||
          rec.gamertag ||
          rec.displayName ||
          ""
      );
      const label = String(
        rec.displayName || rec.personaName || rec.gamertag || rec.username || id
      );
      return { id, label };
    })
    .filter((item) => Boolean(item.id));
}
