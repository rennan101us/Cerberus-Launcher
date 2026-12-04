import { useEffect, useState } from "react";
import type { LocalProfile, StoreAccountsState } from "@types";
import { useUserPreferences } from "./use-user-preferences.hook";

export function useUserAvatar(_fallbackProfileImageUrl?: string | null) {
  const userPreferences = useUserPreferences();
  const [storeAccounts, setStoreAccounts] = useState<StoreAccountsState | null>(
    null
  );
  const [systemUsername, setSystemUsername] = useState<string>("");
  const [activeProfile, setActiveProfile] = useState<LocalProfile | null>(null);

  useEffect(() => {
    window.electron
      ?.getSystemUsername?.()
      .then((name) => {
        if (name) setSystemUsername(name);
      })
      .catch(() => {});

    const loadAccounts = () => {
      window.electron
        ?.storesGetAccounts?.()
        .then((accs) => {
          if (accs) setStoreAccounts(accs);
        })
        .catch(() => {});
    };

    const loadActiveProfile = () => {
      window.electron
        ?.localProfilesGetState?.()
        .then((state) => {
          const current =
            state?.profiles.find((p) => p.id === state.activeProfileId) ??
            state?.profiles[0] ??
            null;
          setActiveProfile(current);
        })
        .catch(() => {});
    };

    loadAccounts();
    loadActiveProfile();

    const unsubAccounts = window.electron?.onStoreAccountsUpdated?.(() => {
      loadAccounts();
    });
    const unsubProfile = window.electron?.onLocalProfileChanged?.((profile) => {
      setActiveProfile(profile);
    });

    return () => {
      unsubAccounts?.();
      unsubProfile?.();
    };
  }, []);

  const avatarUrl = activeProfile?.avatarUrl ?? null;

  const effectivePlayerName =
    activeProfile?.name?.trim() ||
    userPreferences?.playerName?.trim() ||
    systemUsername ||
    "Jogador";

  return {
    avatarUrl,
    effectivePlayerName,
    storeAccounts,
    activeProfile,
  };
}
