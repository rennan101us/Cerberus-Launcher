import { useEffect, useState } from "react";
import { INITIAL_MUSIC_PLAYER_STATE } from "./music-player-state";
import { GridFocusGroup } from "../../components/common/grid-focus-group";
import { NavigationLayer } from "../../components/common/navigation-layer";
import { useNavigationScreenActions } from "../../hooks/use-navigation-screen-actions.hook";
import { useBrowserOverlayGuard } from "../../stores/browser-overlay-guard.store";
import { useMusicPlayerOverlayStore } from "../../stores/music-player-overlay.store";
import { MusicBottomBar } from "./music-bottom-bar";
import { MusicButton } from "./music-button";
import "./music-player-overlay.scss";

const layerId = "bp-music-player-overlay";

export function MusicPlayerOverlay() {
  const open = useMusicPlayerOverlayStore((state) => state.open);
  return open ? <MusicPlayerControls /> : null;
}

function MusicPlayerControls() {
  const [player, setPlayer] = useState(INITIAL_MUSIC_PLAYER_STATE);
  const [queueOpen, setQueueOpen] = useState(false);

  useBrowserOverlayGuard(true, layerId);
  useEffect(() => {
    let active = true;
    let hasUpdate = false;
    const unsubscribe = window.electron.onMusicStateChanged((state) => {
      hasUpdate = true;
      setPlayer(state);
    });
    void window.electron
      .musicGetState()
      .then((state) => {
        if (active && !hasUpdate) setPlayer(state);
      })
      .catch(() => {});
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const close = useMusicPlayerOverlayStore((state) => state.close);
  useNavigationScreenActions({ press: { b: close } });

  return (
    <NavigationLayer
      layerId={layerId}
      rootRegionId={layerId}
      initialFocusId="bp-music-player-volume"
    >
      <GridFocusGroup regionId={layerId} className="bp-music-player-overlay">
        <section
          className="bp-music-player-overlay__panel"
          role="dialog"
          aria-label="Player de música"
          aria-modal="true"
        >
          <div className="bp-music-player-overlay__header">
            <strong>Player de música</strong>
            <MusicButton onClick={close}>Voltar · B</MusicButton>
          </div>
          <MusicBottomBar
            state={player}
            volumeFocusId="bp-music-player-volume"
            isFullscreen={false}
            onControl={(action) => void window.electron.musicControl(action)}
            onSeek={(time) => void window.electron.musicSeek(time)}
            onVolumeChange={(volume) =>
              void window.electron.musicSetVolume(volume)
            }
            onToggleShuffle={() =>
              void window.electron.musicSetShuffle(!player.shuffle)
            }
            onToggleAutoNext={() =>
              void window.electron.musicSetAutoNext(!player.autoNext)
            }
            isQueueOpen={queueOpen}
            onToggleQueue={() => setQueueOpen((value) => !value)}
            onCloseQueue={() => setQueueOpen(false)}
            onSelectQueueTrack={(track, queue) =>
              void window.electron.musicPlayTrack(track, queue)
            }
          />
        </section>
      </GridFocusGroup>
    </NavigationLayer>
  );
}
