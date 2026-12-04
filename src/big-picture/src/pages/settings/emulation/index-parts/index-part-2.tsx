import type { EmulatorConfigMap, RetroArchConfig } from "@types";
import cn from "classnames";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { RETROARCH_EMULATOR_ICON } from "@renderer/pages/settings/emulation/emulator-icons";
import { RETROARCH_LABEL, RETROARCH_CORES_TAGLINE } from "@renderer/pages/settings/emulation/retroarch-meta";
import { getItemFocusTarget } from "../../../../helpers";
import type { FocusOverrides } from "../../../../services";
import { GridFocusGroup } from "../../../../components";
import { useNavigation } from "../../../../hooks";
import { EMULATION_DETAIL_BACK_BUTTON_ID, EMULATION_DETAIL_EXECUTABLE_BUTTON_ID, EMULATION_OVERVIEW_CARD_FOCUS_IDS, EMULATION_OVERVIEW_REGION_ID, SETTINGS_HEADER_RETURN_TARGET, SETTINGS_SIDEBAR_RETURN_TARGET } from "../../settings-navigation";
import { EMULATION_SYSTEM_ART, EMULATION_SYSTEM_LABELS, EMULATION_SYSTEMS, KNOWN_BINARY_LABELS } from "../shared";
import { EmulationDetail } from "../detail";
import { RetroArchEmulationDetail } from "../retroarch-detail";
import { isRetroArchEmulationDeepLink, getEmulatorDetailDeepLinkSystem } from "../navigation";
import { SettingsSection } from "../../settings-section";
import "../styles.scss";
import { ConsoleCard } from "./index-part-1";
import type { SettingsSectionProps, EmulationView, EmulationCardKey } from "./index-part-1";

export function EmulationSettingsSection({
  className,
}: Readonly<SettingsSectionProps>) {
  const { t } = useTranslation("settings");
  const { search } = useLocation();
  const isRetroArchDeepLink = isRetroArchEmulationDeepLink(search);
  const deepLinkSystem = getEmulatorDetailDeepLinkSystem(search);
  const { setFocus } = useNavigation();
  const [configs, setConfigs] = useState<EmulatorConfigMap | null>(null);
  const [retroArchConfig, setRetroArchConfig] =
    useState<RetroArchConfig | null>(null);
  const [view, setView] = useState<EmulationView>(() =>
    isRetroArchDeepLink
      ? { kind: "retroarch" }
      : deepLinkSystem
        ? { kind: "detail", system: deepLinkSystem }
        : { kind: "grid" }
  );
  const [returnSystem, setReturnSystem] = useState<EmulationCardKey>("ps1");
  const isLoaded = configs !== null && retroArchConfig !== null;

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const initial = await globalThis.window.electron.getEmulatorConfigs();
      if (cancelled) return;

      const anyDetected = EMULATION_SYSTEMS.some(
        (system) => initial[system].detectedAt !== null
      );

      if (!anyDetected) {
        const detected = await globalThis.window.electron.detectEmulators();
        if (cancelled) return;
        setConfigs(detected);
        return;
      }

      setConfigs(initial);

      const staleSystems = EMULATION_SYSTEMS.filter(
        (system) =>
          initial[system].executablePath !== null &&
          initial[system].detectedVersion === null
      );

      if (staleSystems.length === 0) return;

      const refreshed = { ...initial };
      for (const system of staleSystems) {
        refreshed[system] =
          await globalThis.window.electron.detectEmulator(system);
        if (cancelled) return;
      }

      setConfigs(refreshed);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const initial = await globalThis.window.electron.getRetroArchConfig();
      if (cancelled) return;

      if (initial.detectedAt === null) {
        const detected = await globalThis.window.electron.detectRetroArch();
        if (cancelled) return;
        setRetroArchConfig(detected);
        return;
      }

      setRetroArchConfig(initial);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isRetroArchDeepLink) setView({ kind: "retroarch" });
    else if (deepLinkSystem)
      setView({ kind: "detail", system: deepLinkSystem });
  }, [isRetroArchDeepLink, deepLinkSystem]);

  useEffect(() => {
    if (!isLoaded) return;
    const frameId = globalThis.window.requestAnimationFrame(() => {
      if (view.kind === "detail" || view.kind === "retroarch") {
        setFocus(
          (view.kind === "retroarch" && isRetroArchDeepLink) ||
            (view.kind === "detail" && deepLinkSystem !== null)
            ? EMULATION_DETAIL_EXECUTABLE_BUTTON_ID
            : EMULATION_DETAIL_BACK_BUTTON_ID
        );
        return;
      }

      setFocus(EMULATION_OVERVIEW_CARD_FOCUS_IDS[returnSystem]);
    });

    return () => {
      globalThis.window.cancelAnimationFrame(frameId);
    };
  }, [
    isLoaded,
    isRetroArchDeepLink,
    deepLinkSystem,
    returnSystem,
    setFocus,
    view,
  ]);

  const detailConfig = useMemo(() => {
    if (!configs || view.kind !== "detail") return null;
    return configs[view.system];
  }, [configs, view]);

  const cardNavigationOverridesBySystem = useMemo<
    Record<EmulationCardKey, FocusOverrides>
  >(
    () => ({
      ps1: {
        left: SETTINGS_SIDEBAR_RETURN_TARGET,
        right: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.ps2),
      },
      ps2: {
        left: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.ps1),
        right: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.ps3),
      },
      ps3: {
        left: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.ps2),
        right: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.ps4),
      },
      ps4: {
        left: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.ps3),
        right: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.psp),
      },
      psp: {
        left: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.ps4),
        right: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.dolphin),
      },
      dolphin: {
        left: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.psp),
        right: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.retroarch),
      },
      retroarch: {
        left: getItemFocusTarget(EMULATION_OVERVIEW_CARD_FOCUS_IDS.dolphin),
        right: { type: "block" },
      },
    }),
    []
  );

  if (!configs || !retroArchConfig) {
    return (
      <div className={cn("settings-emulation", className)}>
        <div className="settings-emulation__loading">…</div>
      </div>
    );
  }

  if (view.kind === "detail" && detailConfig) {
    return (
      <EmulationDetail
        config={detailConfig}
        systemLabel={EMULATION_SYSTEM_LABELS[view.system]}
        onBack={() => {
          setReturnSystem(view.system);
          setView({ kind: "grid" });
        }}
        onChange={(nextConfig) =>
          setConfigs((current) =>
            current
              ? {
                  ...current,
                  [nextConfig.system]: nextConfig,
                }
              : current
          )
        }
      />
    );
  }

  if (view.kind === "retroarch") {
    return (
      <RetroArchEmulationDetail
        config={retroArchConfig}
        onBack={() => {
          setReturnSystem("retroarch");
          setView({ kind: "grid" });
        }}
        onChange={setRetroArchConfig}
      />
    );
  }

  return (
    <div className={cn("settings-emulation", className)}>
      <SettingsSection
        title={t("console_cores")}
        description={t("console_cores_description")}
      >
        <GridFocusGroup
          regionId={EMULATION_OVERVIEW_REGION_ID}
          navigationOverrides={{ up: SETTINGS_HEADER_RETURN_TARGET }}
          className="settings-emulation__cards"
        >
          {EMULATION_SYSTEMS.map((system) => (
            <ConsoleCard
              key={system}
              focusId={EMULATION_OVERVIEW_CARD_FOCUS_IDS[system]}
              art={EMULATION_SYSTEM_ART[system]}
              title={EMULATION_SYSTEM_LABELS[system]}
              emulatorName={KNOWN_BINARY_LABELS[configs[system].binary]}
              detectedVersion={configs[system].detectedVersion}
              executablePath={configs[system].executablePath}
              romFoldersCount={configs[system].romFolders.length}
              totalFiles={configs[system].totalFiles}
              lastScanAt={configs[system].lastScanAt}
              checkExecutable={() =>
                globalThis.window.electron.checkEmulatorExecutable(system)
              }
              navigationOverrides={cardNavigationOverridesBySystem[system]}
              onOpen={() => setView({ kind: "detail", system })}
            />
          ))}
          <ConsoleCard
            focusId={EMULATION_OVERVIEW_CARD_FOCUS_IDS.retroarch}
            art={RETROARCH_EMULATOR_ICON}
            title={RETROARCH_LABEL}
            emulatorName={RETROARCH_CORES_TAGLINE}
            detectedVersion={retroArchConfig.detectedVersion}
            executablePath={retroArchConfig.executablePath}
            romFoldersCount={retroArchConfig.romFolders.length}
            totalFiles={retroArchConfig.totalFiles}
            lastScanAt={retroArchConfig.lastScanAt}
            checkExecutable={() =>
              globalThis.window.electron.checkRetroArchExecutable()
            }
            navigationOverrides={cardNavigationOverridesBySystem.retroarch}
            onOpen={() => setView({ kind: "retroarch" })}
          />
        </GridFocusGroup>
      </SettingsSection>
    </div>
  );
}
