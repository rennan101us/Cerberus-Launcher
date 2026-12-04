import type { GameArtworkSelection, ShopAssets } from "@types";
import { PencilIcon } from "@primer/octicons-react";
import { Loader2, Trash } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getGameCatalogueIdentity } from "@shared";
import { BumperBadge, FileExplorerModal, FocusItem, Input, Tabs, type TabsItem, VerticalFocusGroup } from "../../../../common";
import { resolveImageSource } from "../../../../../helpers";
import { NavigationService } from "../../../../../services";
import { SettingsSection } from "../../../../../pages/settings/settings-section";
import { GameArtworkPicker } from "../artwork-picker";
import "../customization-tab.scss";
import { getAssetPreviewState, GAME_CUSTOMIZATION_SETTINGS_PRIMARY_CONTROL_ID, GAME_CUSTOMIZATION_SETTINGS_ASSET_PREVIEW_ID, ASSET_FRAME_SIZES, PREVIEW_MEDIA_TIMEOUT_MS, getFallbackPreviewState, AssetPreviewMedia } from "./customization-tab-part-1";
import type { GameCustomizationSettingsProps, AssetTab, AssetPreviewState } from "./customization-tab-part-1";

export function GameCustomizationSettingsTab({
  game,
  gameTitle,
  updatingGameTitle,
  assetPickerFilters,
  onChangeGameTitle,
  onBlurGameTitle,
  onProcessAssetPath,
  onClearAsset,
  onArtworkChanged,
}: Readonly<GameCustomizationSettingsProps>) {
  const { t } = useTranslation("big_picture");
  const [selectedAssetTab, setSelectedAssetTab] = useState<AssetTab>("icon");
  const [hasAssetTabsInteracted, setHasAssetTabsInteracted] = useState(false);
  const [composedAssets, setComposedAssets] = useState<ShopAssets | null>(null);
  const [artworkSelection, setArtworkSelection] =
    useState<GameArtworkSelection | null>(null);
  const [assetPreviewState, setAssetPreviewState] = useState<AssetPreviewState>(
    () => getAssetPreviewState(game, null, null)
  );
  const [artworkSelectionVersion, setArtworkSelectionVersion] = useState(0);
  const [pendingAssetTab, setPendingAssetTab] = useState<AssetTab | null>(null);
  const [assetPickerOpen, setAssetPickerOpen] = useState(false);
  const isCustomGame = game.shop === "custom";
  const catalogueGame = getGameCatalogueIdentity(game);
  const artworkRequestRef = useRef(0);
  const refreshArtworkState = useCallback(async () => {
    const requestId = ++artworkRequestRef.current;
    if (game.shop === "custom") {
      setComposedAssets(null);
      setArtworkSelection(null);
      return;
    }

    const [assets, selection] = await Promise.all([
      globalThis.window.electron.getGameAssets(
        catalogueGame.objectId,
        catalogueGame.shop,
        { artworkIdentity: { shop: game.shop, objectId: game.objectId } }
      ),
      globalThis.window.electron.getGameArtworkSelection(
        game.shop,
        game.objectId
      ),
    ]);
    if (requestId !== artworkRequestRef.current) return;
    setComposedAssets(assets);
    setArtworkSelection(selection);
  }, [catalogueGame.objectId, catalogueGame.shop, game.objectId, game.shop]);
  const assetTabItems = useMemo(() => {
    const items: Array<TabsItem<AssetTab>> = [
      {
        value: "icon",
        label: t("edit_game_modal_icon"),
      },
      {
        value: "logo",
        label: t("edit_game_modal_logo"),
      },
      {
        value: "hero",
        label: t("edit_game_modal_hero"),
      },
    ];

    items.push({
      value: "grid",
      label: t("edit_game_modal_grid"),
    });

    return items;
  }, [t]);

  const handleAssetTabChange = useCallback((value: AssetTab) => {
    setSelectedAssetTab(value);
    setHasAssetTabsInteracted(true);

    const navigation = NavigationService.getInstance();

    if (
      navigation.getCurrentFocusId() ===
      GAME_CUSTOMIZATION_SETTINGS_PRIMARY_CONTROL_ID
    ) {
      return;
    }

    navigation.requestFocusWhenAvailable(
      GAME_CUSTOMIZATION_SETTINGS_ASSET_PREVIEW_ID
    );
  }, []);
  const assetFrameSize = ASSET_FRAME_SIZES[selectedAssetTab];
  const hasCustomAsset = assetPreviewState[selectedAssetTab].hasCustom;
  const hasArtworkSelection =
    assetPreviewState[selectedAssetTab].hasArtworkSelection;
  const assetImageSource = assetPreviewState[selectedAssetTab].src;
  const previewMediaKey = `${selectedAssetTab}:${assetImageSource}`;
  const [settledPreviewMediaKey, setSettledPreviewMediaKey] = useState<
    string | null
  >(null);
  const previewMediaRef = useRef<HTMLImageElement | HTMLVideoElement | null>(
    null
  );
  const isPreviewMediaLoaded =
    !assetImageSource || settledPreviewMediaKey === previewMediaKey;

  useEffect(() => {
    if (settledPreviewMediaKey === previewMediaKey) return;

    if (!assetImageSource) {
      setSettledPreviewMediaKey(previewMediaKey);
      return;
    }

    setSettledPreviewMediaKey(null);

    const media = previewMediaRef.current;
    const isReady =
      media instanceof HTMLVideoElement
        ? media.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
        : Boolean(media?.complete && media.naturalWidth > 0);

    if (isReady) {
      setSettledPreviewMediaKey(previewMediaKey);
      return;
    }

    const timeoutId = globalThis.setTimeout(() => {
      setSettledPreviewMediaKey(previewMediaKey);
    }, PREVIEW_MEDIA_TIMEOUT_MS);

    return () => globalThis.clearTimeout(timeoutId);
  }, [assetImageSource, previewMediaKey, settledPreviewMediaKey]);

  const handleAssetPicked = useCallback(
    (path: string) => {
      setAssetPickerOpen(false);
      setPendingAssetTab(selectedAssetTab);

      void onProcessAssetPath(path, selectedAssetTab)
        .then((copiedAssetUrl) => {
          if (!copiedAssetUrl) return;

          setArtworkSelection((currentSelection) => {
            if (!currentSelection?.selected[selectedAssetTab]) {
              return currentSelection;
            }

            const selected = { ...currentSelection.selected };
            delete selected[selectedAssetTab];

            return {
              ...currentSelection,
              selected,
            };
          });
          setAssetPreviewState((currentState) => ({
            ...currentState,
            [selectedAssetTab]: {
              src: resolveImageSource(copiedAssetUrl),
              hasCustom: true,
              hasArtworkSelection: false,
            },
          }));
          setArtworkSelectionVersion((version) => version + 1);
        })
        .finally(() => {
          setPendingAssetTab(null);
        });
    },
    [onProcessAssetPath, selectedAssetTab]
  );

  const handleAssetPickerClose = useCallback(() => {
    setAssetPickerOpen(false);
    setPendingAssetTab(null);
  }, []);

  const handleAssetPreviewAction = useCallback(() => {
    if (pendingAssetTab) return;

    if (hasCustomAsset) {
      setPendingAssetTab(selectedAssetTab);
      setAssetPreviewState((currentState) => ({
        ...currentState,
        [selectedAssetTab]: getFallbackPreviewState(
          game,
          selectedAssetTab,
          hasArtworkSelection ? null : composedAssets
        ),
      }));

      void onClearAsset(selectedAssetTab, hasArtworkSelection)
        .then(async (wasCleared) => {
          if (!wasCleared) {
            setAssetPreviewState(
              getAssetPreviewState(game, composedAssets, artworkSelection)
            );
            return;
          }

          if (hasArtworkSelection) {
            await refreshArtworkState();
          }

          setArtworkSelectionVersion((version) => version + 1);
        })
        .finally(() => {
          setPendingAssetTab((currentTab) =>
            currentTab === selectedAssetTab ? null : currentTab
          );
        });
      return;
    }

    setAssetPickerOpen(true);
  }, [
    composedAssets,
    game,
    hasArtworkSelection,
    hasCustomAsset,
    onClearAsset,
    pendingAssetTab,
    artworkSelection,
    refreshArtworkState,
    selectedAssetTab,
  ]);

  useEffect(() => {
    setComposedAssets(null);
    setArtworkSelection(null);
    refreshArtworkState().catch(() => {});
    return () => {
      artworkRequestRef.current += 1;
    };
  }, [refreshArtworkState]);

  useEffect(() => {
    setAssetPreviewState(
      getAssetPreviewState(game, composedAssets, artworkSelection)
    );
  }, [game, composedAssets, artworkSelection]);

  useEffect(() => {
    setPendingAssetTab(null);
  }, [game]);

  return (
    <>
      <VerticalFocusGroup className="game-customization-settings-tab">
        <SettingsSection
          className="game-customization-settings-tab__section"
          title={t("edit_game_modal_section_title")}
          description={t("edit_game_modal_section_title_description")}
        >
          <div className="game-customization-settings-tab__section-content">
            <Input
              focusId={GAME_CUSTOMIZATION_SETTINGS_PRIMARY_CONTROL_ID}
              placeholder={t("edit_game_modal_enter_title")}
              value={gameTitle}
              disabled={updatingGameTitle}
              onChange={onChangeGameTitle}
              onBlur={() => {
                void onBlurGameTitle();
              }}
            />
          </div>
        </SettingsSection>

        <SettingsSection
          className="game-customization-settings-tab__section game-customization-settings-tab__section--assets"
          title={t("edit_game_modal_assets")}
          description={t("edit_game_modal_section_assets_description")}
        >
          <div
            className={`game-customization-settings-tab__section-content game-customization-settings-tab__section-content--assets${
              isCustomGame
                ? ""
                : " game-customization-settings-tab__section-content--with-picker"
            }`}
          >
            <div className="game-customization-settings-tab__asset-tabs-row">
              <BumperBadge label="LB" />

              <Tabs
                items={assetTabItems}
                value={selectedAssetTab}
                defaultValue="icon"
                onValueChange={handleAssetTabChange}
                itemsFocusable={false}
                manageFocusRegion={false}
                animateSegmentedIndicator={hasAssetTabsInteracted}
                variant="segmented"
                ariaLabel={t("edit_game_modal_assets")}
                className="game-customization-settings-tab__asset-tabs"
              />

              <BumperBadge label="RB" />
            </div>

            <div className="game-customization-settings-tab__asset-preview">
              <FocusItem
                id={GAME_CUSTOMIZATION_SETTINGS_ASSET_PREVIEW_ID}
                asChild
                actions={{
                  primary: handleAssetPreviewAction,
                }}
              >
                <button
                  type="button"
                  className="game-customization-settings-tab__asset-preview-frame"
                  onClick={handleAssetPreviewAction}
                  style={{
                    width: assetFrameSize.width,
                    height: assetFrameSize.height,
                  }}
                  aria-label={
                    hasCustomAsset
                      ? t("edit_game_modal_remove_asset")
                      : t("edit_game_modal_assets")
                  }
                >
                  <AssetPreviewMedia
                    source={assetImageSource}
                    mediaKey={previewMediaKey}
                    title={gameTitle}
                    isLoaded={isPreviewMediaLoaded}
                    mediaRef={previewMediaRef}
                    onSettled={() => setSettledPreviewMediaKey(previewMediaKey)}
                  />

                  {assetImageSource && !isPreviewMediaLoaded ? (
                    <span
                      className="game-customization-settings-tab__asset-preview-spinner"
                      aria-hidden="true"
                    >
                      <Loader2 size={28} />
                    </span>
                  ) : null}

                  <span
                    className={`game-customization-settings-tab__asset-preview-overlay${
                      hasCustomAsset
                        ? " game-customization-settings-tab__asset-preview-overlay--danger"
                        : ""
                    }`}
                    aria-hidden="true"
                  >
                    <span
                      className={`game-customization-settings-tab__asset-preview-overlay-icon${
                        hasCustomAsset
                          ? " game-customization-settings-tab__asset-preview-overlay-icon--danger"
                          : ""
                      }`}
                    >
                      {hasCustomAsset ? (
                        <Trash size={20} />
                      ) : (
                        <PencilIcon size={22} />
                      )}
                    </span>
                  </span>
                </button>
              </FocusItem>
            </div>

            {!isCustomGame ? (
              <GameArtworkPicker
                key={`${game.shop}:${game.objectId}:${selectedAssetTab}`}
                game={game}
                assetType={selectedAssetTab}
                selectionVersion={artworkSelectionVersion}
                onChanged={async () => {
                  await refreshArtworkState();
                  void Promise.resolve(onArtworkChanged()).catch(() => {});
                }}
              />
            ) : null}
          </div>
        </SettingsSection>
      </VerticalFocusGroup>

      <FileExplorerModal
        visible={assetPickerOpen}
        onClose={handleAssetPickerClose}
        onSelect={handleAssetPicked}
        title={t("edit_game_modal_assets")}
        filters={assetPickerFilters}
      />
    </>
  );
}
