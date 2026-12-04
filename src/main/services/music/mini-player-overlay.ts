import { app, BrowserWindow, screen } from "electron";
import type {
  MusicLyricsResult,
  MusicPlayerState,
  MusicSettings,
  MusicTrack,
  MusicUserLibrary,
} from "../../../types/ipc/music.ipc.types";
import { getAlbumDetails, getArtistDetails } from "./artist-catalogue-service";
import { fetchTrackLyrics } from "./lyrics-service";
import { loadCerberusMiniAvatars } from "./mini-player-cerberus-assets";
import {
  computeMiniPlayerPlacement,
  type MiniPlayerPlacement,
} from "./mini-player-geometry";
import { overlayGamepadIcon } from "./overlay-gamepad-icon";
import { musicStore } from "./music-store";
import { ytMusicEngine } from "./ytmusic-engine";

const MINI_W = 560;
const MINI_H = 360;

function clampToWorkArea(win: BrowserWindow): MiniPlayerPlacement {
  if (win.isDestroyed()) {
    return {
      x: 0,
      y: 0,
      openDown: false,
      cerberusSide: "left",
      panelAlign: "right",
      snappedEdge: { left: false, right: false, top: false, bottom: false },
    };
  }
  const bounds = win.getBounds();
  const display = screen.getDisplayMatching(bounds);
  const placement = computeMiniPlayerPlacement(bounds, display.workArea, MINI_W, MINI_H);
  if (placement.x !== bounds.x || placement.y !== bounds.y) {
    win.setPosition(placement.x, placement.y);
  }
  return placement;
}

function buildMiniPlayerHtml(): string {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/><style>
  *{box-sizing:border-box;margin:0;padding:0;user-select:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
  html,body{width:100%;height:100%;background:transparent;overflow:hidden;color:#fff}
  .root{width:100%;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;padding:8px;gap:8px;transition:transform .24s cubic-bezier(.4,0,.2,1),opacity .24s ease}
  .root.open-down{flex-direction:column-reverse;justify-content:flex-end}
  .root.align-left .panel{align-self:flex-start;width:86%}
  .root.align-right .panel{align-self:flex-end;width:86%}
  .root.is-docking{transform:translateY(48px) scale(.76);opacity:0}
  .panel{width:100%;max-height:220px;overflow-y:auto;border-radius:14px;padding:12px;backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.14);display:none;-webkit-app-region:no-drag}
  .panel.is-open{display:block}
  .lyrics{text-align:center;display:none;flex-direction:column;gap:5px}
  .lyrics.is-open{display:flex}
  .lyrics p{font-size:13px;color:rgba(255,255,255,.45)}
  .lyrics p.is-active{color:#fff;font-size:15px;font-weight:700}
  .notif-panel{display:none;flex-direction:column;gap:8px}
  .notif-panel.is-open{display:flex}
  .notif-head{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700;color:#fff}
  .notif-head button{border:none;background:rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:3px 8px;font-size:11px;cursor:pointer}
  .notif-list{display:flex;flex-direction:column;gap:6px;max-height:155px;overflow-y:auto}
  .notif-item{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:rgba(255,255,255,.07);font-size:12px;line-height:1.35}
  .notif-item button{border:none;background:transparent;color:rgba(255,255,255,.65);cursor:pointer;font-size:13px;padding:0 4px}
  .notif-item button:hover{color:#fff}
  .sw-badge{position:absolute;top:-4px;right:-4px;min-width:16px;height:16px;border-radius:999px;background:#ef4444;color:#fff;font-size:10px;font-weight:700;display:none;align-items:center;justify-content:center;padding:0 4px}
  .sw-badge.has-items{display:inline-flex}
  .picker-header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
  .picker-back{padding:4px 10px;border-radius:8px;border:none;background:rgba(255,255,255,.14);color:#fff;font-size:11px;cursor:pointer;font-weight:600}
  .picker-tabs{display:flex;gap:6px;margin-bottom:8px}
  .picker-tabs button{padding:4px 10px;border-radius:8px;border:none;background:rgba(255,255,255,.1);color:#fff;font-size:11px;cursor:pointer}
  .picker-tabs button.is-active{background:#fff;color:#111;font-weight:700}
  .picker-list{display:flex;flex-direction:column;gap:4px}
  .picker-item{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:8px;background:rgba(255,255,255,.06);border:none;color:#fff;text-align:left;cursor:pointer;font-size:12px}
  .picker-item:hover{background:rgba(255,255,255,.16)}
  .bar-wrap{position:relative;width:100%}
  .cerberus-dock{position:absolute;bottom:48px;left:12px;display:flex;align-items:flex-end;gap:8px;pointer-events:none;z-index:12;transition:all .2s ease}
  .root.cerberus-right .cerberus-dock{left:auto;right:12px;flex-direction:row-reverse}
  .root.open-down .cerberus-dock{bottom:auto;top:48px;align-items:flex-start}
  .cerberus-avatar-btn{position:relative;width:62px;height:78px;border:none;background:transparent;padding:0;cursor:pointer;pointer-events:auto;-webkit-app-region:no-drag;display:flex;align-items:flex-end;justify-content:center;overflow:visible}
  .cerberus-avatar-btn img{width:100%;height:100%;object-fit:contain;object-position:center bottom;filter:drop-shadow(0 4px 10px rgba(0,0,0,.45));transition:transform .16s ease}
  .cerberus-avatar-btn:hover img{transform:scale(1.06)}
  .root.cerberus-left .cerberus-avatar-btn img{transform:scaleX(-1)}
  .root.cerberus-left .cerberus-avatar-btn:hover img{transform:scaleX(-1) scale(1.06)}
  .root.cerberus-right .cerberus-avatar-btn img{transform:scaleX(1)}
  .root.cerberus-right .cerberus-avatar-btn:hover img{transform:scaleX(1) scale(1.06)}
  .cerberus-fx{position:absolute;inset:-10px -8px 0 -8px;pointer-events:none;overflow:visible;z-index:5}
  .cerberus-heart{position:absolute;font-size:13px;color:#fb7185;animation:heartFloat 1s ease-out forwards;pointer-events:none}
  @keyframes heartFloat{0%{opacity:0;transform:translateY(4px) scale(.6)}25%{opacity:1;transform:translateY(-6px) scale(1.05)}100%{opacity:0;transform:translateY(-28px) scale(.85)}}
  .sw-wave-stage{display:flex;align-items:flex-end;gap:3px;height:28px;padding-bottom:4px;pointer-events:none}
  .root.open-down .sw-wave-stage{align-items:flex-start;padding-top:4px;padding-bottom:0}
  .sw-bar{width:3.5px;height:4px;border-radius:999px;background:var(--hl,#c084fc);box-shadow:0 0 6px var(--hl,#c084fc);transition:height .09s ease-out,opacity .15s ease;opacity:.85}
  .bar{position:relative;overflow:hidden;width:100%;display:flex;align-items:center;gap:8px;padding:7px 12px 10px;border-radius:999px;background:rgba(16,18,26,.82);backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.16);-webkit-app-region:drag;--hl:#c084fc}
  .prog-track{position:absolute;left:18px;right:18px;bottom:2px;height:3px;border-radius:999px;background:rgba(255,255,255,.14);cursor:pointer;-webkit-app-region:no-drag;overflow:hidden}
  .prog-fill{height:100%;width:0%;border-radius:999px;background:var(--hl);transition:width .35s linear}
  .track-btn{flex:1;min-width:115px;display:flex;align-items:center;gap:8px;background:transparent;border:none;color:#fff;text-align:left;cursor:pointer;-webkit-app-region:no-drag;padding:2px 4px;border-radius:10px}
  .track-btn:hover{background:rgba(255,255,255,.08)}
  .track-btn img{width:34px;height:34px;border-radius:8px;object-fit:cover;flex-shrink:0}
  .meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
  .meta strong,.meta span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .meta strong{font-size:13px;font-weight:600}.meta span{font-size:11px;color:rgba(255,255,255,.68)}
  .ctrls{display:flex;align-items:center;gap:4px;-webkit-app-region:no-drag;flex-shrink:0}
  .btn{width:28px;height:28px;border-radius:50%;border:none;background:rgba(255,255,255,.09);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;-webkit-app-region:no-drag;position:relative}
  .btn svg{width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
  .btn:hover{background:rgba(255,255,255,.2)}
  .btn.is-on{background:var(--hl);color:#0b0c10}
  .btn.is-primary{background:var(--hl);color:#0b0c10}
  button:focus,input:focus,.lyrics:focus{outline:2px solid var(--hl,#c084fc);outline-offset:-2px}
  .btn.is-on:focus,.btn.is-primary:focus{outline-color:#fff}
  .vpop{position:absolute;bottom:52px;left:0;transform:translateX(-50%);padding:10px 8px;border-radius:12px;background:rgba(16,18,26,.92);backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.16);display:none;flex-direction:column;align-items:center;gap:6px;-webkit-app-region:no-drag;z-index:20}
  .root.open-down .vpop{bottom:auto;top:52px}
  .vpop.is-open{display:flex}
  .vpop span{font-size:10px;color:rgba(255,255,255,.75);font-weight:600}
  .vslider{writing-mode:vertical-lr;direction:rtl;width:18px;height:96px;accent-color:var(--hl);cursor:pointer}
  </style></head><body>
  <div id="root" class="root">
    <div id="lyricsPanel" class="panel lyrics" tabindex="-1" aria-label="Letra da música"></div>
    <div id="notifPanel" class="panel notif-panel">
      <div class="notif-head"><span>Notificações da Cerberus</span><button id="notifClear" type="button">Limpar</button></div>
      <div id="notifList" class="notif-list"></div>
    </div>
    <div id="pickerPanel" class="panel">
      <div id="pickerTabs" class="picker-tabs"><button data-tab="playlists" class="is-active">Playlists</button><button data-tab="albums">Álbuns</button><button data-tab="artists">Artistas</button></div>
      <div id="pickerDrillHead" class="picker-header" style="display:none"><button id="pickerBack" class="picker-back" type="button">← Voltar</button><strong id="pickerDrillTitle" style="font-size:12px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></strong></div>
      <div id="pickerList" class="picker-list"></div>
    </div>
    <div class="bar-wrap">
      <div id="cerberusDock" class="cerberus-dock">
        <button id="swOrb" class="cerberus-avatar-btn" type="button" title="Cerberus — clique para notificações, passe o mouse para interagir">
          <img id="cerberusAvatar" alt="Cerberus" />
          <div id="cerberusFx" class="cerberus-fx"></div>
          <span id="swBadge" class="sw-badge">0</span>
        </button>
        <div id="waveStage" class="sw-wave-stage">
          <div class="sw-bar"></div><div class="sw-bar"></div><div class="sw-bar"></div>
          <div class="sw-bar"></div><div class="sw-bar"></div><div class="sw-bar"></div>
          <div class="sw-bar"></div><div class="sw-bar"></div><div class="sw-bar"></div>
        </div>
      </div>
      <div id="volPop" class="vpop"><span id="volVal">75%</span><input id="volSlider" class="vslider" type="range" min="0" max="100" value="75"/></div>
      <div id="opPop" class="vpop"><span id="opVal">48%</span><input id="opSlider" class="vslider" type="range" min="10" max="95" value="48"/></div>
      <div class="bar" id="miniBar" title="Arraste para mover">
        <button id="bTrack" class="track-btn" type="button" title="Abrir notificações da Cerberus">
          <img id="barImg"/><div class="meta"><strong id="barTitle">Cerberus Music</strong><span id="barArtist"></span></div>
        </button>
        <div class="ctrls">
          <button class="btn" id="bPrev" title="Anterior"><svg viewBox="0 0 24 24"><polygon points="19 20 9 12 19 4 19 20" fill="currentColor"/><line x1="5" y1="19" x2="5" y2="5"/></svg></button>
          <button class="btn is-primary" id="bPlay" title="Play/Pause"><svg id="playIcon" viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4" fill="currentColor"/></svg></button>
          <button class="btn" id="bNext" title="Próxima"><svg viewBox="0 0 24 24"><polygon points="5 4 15 12 5 20 5 4" fill="currentColor"/><line x1="19" y1="5" x2="19" y2="19"/></svg></button>
          <button class="btn" id="bShuf" title="Shuffle"><svg viewBox="0 0 24 24"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg></button>
          <button class="btn" id="bAuto" title="Prosseguir para próxima"><svg viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg></button>
          <button class="btn" id="bVol" title="Volume"><svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg></button>
          <button class="btn" id="bOp" title="Opacidade dos fundos"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" opacity="0.35"/></svg></button>
          <button class="btn" id="bLyr" title="Lyrics sincronizadas"><svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></button>
          <button class="btn" id="bGame" title="Alternar entre jogo e Cerberus" aria-label="Alternar entre jogo e Cerberus">${overlayGamepadIcon}</button>
          <button class="btn" id="bPick" title="Playlists, Álbuns e Artistas"><svg viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg></button>
        </div>
        <div id="progTrack" class="prog-track" title="Clique para avançar/voltar"><div id="progFill" class="prog-fill"></div></div>
      </div>
    </div>
  </div>
  <script>
    let drawer = "none", vpop = "none", bgAlpha = 0.68, opacityMode = "both", lastDur = 0, pickerTab = "playlists", lastLib = { playlists: [], albums: [], artists: [] }, drillData = null, notifs = [];
    const emit = (cmd) => console.debug("__MINI_CMD__:" + cmd);
    const applyAlpha = () => {
      const bg = "rgba(12,14,22," + bgAlpha.toFixed(2) + ")";
      document.getElementById("lyricsPanel").style.background = bg;
      document.getElementById("notifPanel").style.background = bg;
      document.getElementById("pickerPanel").style.background = bg;
      const bar = document.getElementById("miniBar");
      if (bar) {
        bar.style.background = opacityMode === "both" ? bg : "rgba(16,18,26,0.86)";
      }
      document.getElementById("opVal").textContent = Math.round(bgAlpha * 100) + "%";
    };
    const renderNotifs = () => {
      const list = document.getElementById("notifList");
      const badge = document.getElementById("swBadge");
      badge.textContent = String(notifs.length);
      badge.classList.toggle("has-items", notifs.length > 0);
      list.innerHTML = "";
      if (notifs.length === 0) {
        list.innerHTML = "<span style='font-size:11px;opacity:.6'>Nenhuma notificação no momento.</span>";
        return;
      }
      notifs.forEach((n) => {
        const row = document.createElement("div");
        row.className = "notif-item";
        const span = document.createElement("span");
        span.textContent = n.text;
        const del = document.createElement("button");
        del.type = "button";
        del.textContent = "×";
        del.onclick = () => { notifs = notifs.filter((x) => x.id !== n.id); renderNotifs(); emit("notif:dismiss:" + encodeURIComponent(n.id)); };
        row.appendChild(span);
        row.appendChild(del);
        list.appendChild(row);
      });
    };
    window.__setMiniNotifications = (items) => {
      notifs = Array.isArray(items) ? items : [];
      renderNotifs();
    };
    window.__setMiniDrill = (data) => {
      drillData = data;
      renderPicker();
    };
    let avatars = { neutral: "", happy: "", headpat: "", attention: "" }, isHovering = false, headpatUntil = 0, lastMoveX = 0, petScore = 0, isMusicPlaying = false;
    const syncCerberusMood = () => {
      const img = document.getElementById("cerberusAvatar");
      if (!img) return;
      const now = Date.now();
      let src = avatars.neutral;
      if (now < headpatUntil && avatars.headpat) src = avatars.headpat;
      else if (isHovering && avatars.happy) src = avatars.happy;
      else if (notifs.length > 0 && avatars.attention) src = avatars.attention;
      if (src && img.src !== src) img.src = src;
    };
    const spawnHeart = (x) => {
      const fx = document.getElementById("cerberusFx");
      if (!fx) return;
      const h = document.createElement("span");
      h.className = "cerberus-heart";
      h.textContent = "♥";
      h.style.left = Math.max(8, Math.min(48, x)) + "px";
      h.style.top = "14px";
      fx.appendChild(h);
      setTimeout(() => h.remove(), 1050);
    };
    window.__setMiniAvatars = (map) => {
      if (map) { avatars = map; syncCerberusMood(); }
    };
    const avatarBtn = document.getElementById("swOrb");
    if (avatarBtn) {
      avatarBtn.addEventListener("mouseenter", () => { isHovering = true; syncCerberusMood(); });
      avatarBtn.addEventListener("mouseleave", () => { isHovering = false; petScore = 0; syncCerberusMood(); });
      avatarBtn.addEventListener("mousemove", (e) => {
        const dx = Math.abs(e.clientX - lastMoveX);
        lastMoveX = e.clientX;
        if (dx > 2) {
          petScore += dx;
          if (petScore > 42) {
            petScore = 0;
            headpatUntil = Date.now() + 1400;
            spawnHeart(e.offsetX || 26);
            syncCerberusMood();
            setTimeout(syncCerberusMood, 1450);
          }
        }
      });
    }
    const waveBars = Array.from(document.querySelectorAll("#waveStage .sw-bar"));
    let waveTick = 0;
    setInterval(() => {
      waveTick += 0.24;
      waveBars.forEach((bar, i) => {
        const h = isMusicPlaying
          ? 6 + Math.abs(Math.sin(waveTick + i * 0.72)) * 18 + Math.abs(Math.cos(waveTick * 1.4 - i)) * 4
          : 4 + Math.abs(Math.sin(waveTick * 0.35 + i * 0.5)) * 4;
        bar.style.height = h.toFixed(1) + "px";
        bar.style.opacity = isMusicPlaying ? "0.95" : "0.45";
      });
    }, 85);
    window.__applyMiniSettings = (s) => {
      if (!s) return;
      opacityMode = s.miniPlayerOpacityMode === "panels-only" ? "panels-only" : "both";
      if (s.highlightColor) {
        const bar = document.getElementById("miniBar");
        if (bar) bar.style.setProperty("--hl", s.highlightColor);
        const dock = document.getElementById("cerberusDock");
        if (dock) dock.style.setProperty("--hl", s.highlightColor);
      }
      applyAlpha();
    };
    const alignPopoverToBtn = (popId, btnId) => {
      const pop = document.getElementById(popId);
      const btn = document.getElementById(btnId);
      const wrap = document.querySelector(".bar-wrap");
      if (!pop || !btn || !wrap) return;
      const btnRect = btn.getBoundingClientRect();
      const wrapRect = wrap.getBoundingClientRect();
      const centerX = btnRect.left - wrapRect.left + btnRect.width / 2;
      pop.style.left = Math.round(centerX) + "px";
    };
    const setPop = (next) => {
      vpop = vpop === next ? "none" : next;
      if (vpop === "vol") alignPopoverToBtn("volPop", "bVol");
      if (vpop === "op") alignPopoverToBtn("opPop", "bOp");
      document.getElementById("volPop").classList.toggle("is-open", vpop === "vol");
      document.getElementById("opPop").classList.toggle("is-open", vpop === "op");
      document.getElementById("bVol").classList.toggle("is-on", vpop === "vol");
      document.getElementById("bOp").classList.toggle("is-on", vpop === "op");
    };
    const setDrawer = (next) => {
      drawer = drawer === next ? "none" : next;
      document.getElementById("lyricsPanel").classList.toggle("is-open", drawer === "lyrics");
      document.getElementById("notifPanel").classList.toggle("is-open", drawer === "notif");
      document.getElementById("pickerPanel").classList.toggle("is-open", drawer === "picker");
      document.getElementById("bLyr").classList.toggle("is-on", drawer === "lyrics");
      document.getElementById("bPick").classList.toggle("is-on", drawer === "picker");
      if (drawer === "picker") renderPicker();
      if (drawer === "notif") renderNotifs();
    };
    const renderPicker = () => {
      const list = document.getElementById("pickerList");
      const tabsEl = document.getElementById("pickerTabs");
      const drillHead = document.getElementById("pickerDrillHead");
      list.innerHTML = "";
      if (drillData && Array.isArray(drillData.tracks)) {
        tabsEl.style.display = "none";
        drillHead.style.display = "flex";
        document.getElementById("pickerDrillTitle").textContent = drillData.title || "";
        if (drillData.tracks.length === 0) {
          list.innerHTML = "<span style='font-size:11px;opacity:.6'>Carregando faixas...</span>";
          return;
        }
        drillData.tracks.forEach((tr, idx) => {
          const b = document.createElement("button");
          b.className = "picker-item";
          b.textContent = (idx + 1) + ". " + (tr.title || "Faixa") + (tr.artist ? " — " + tr.artist : "");
          b.onclick = () => { emit("playtrack:" + idx); setDrawer("none"); };
          list.appendChild(b);
        });
        return;
      }
      tabsEl.style.display = "flex";
      drillHead.style.display = "none";
      const items = lastLib[pickerTab] || [];
      if (items.length === 0) { list.innerHTML = "<span style='font-size:11px;opacity:.6'>Vazio</span>"; return; }
      items.forEach((it) => {
        const b = document.createElement("button");
        b.className = "picker-item";
        b.textContent = it.title || it.name || "Item";
        b.onclick = () => {
          drillData = { title: it.title || it.name || "Carregando...", tracks: [] };
          renderPicker();
          emit("open:" + pickerTab + ":" + encodeURIComponent(it.id || it.name));
        };
        list.appendChild(b);
      });
    };
    document.getElementById("pickerBack").onclick = () => { drillData = null; renderPicker(); };
    document.getElementById("notifClear").onclick = () => { notifs = []; renderNotifs(); emit("notif:clear"); };
    document.getElementById("swOrb").onclick = () => setDrawer("notif");
    document.querySelectorAll(".picker-tabs button").forEach((b) => {
      b.onclick = () => {
        pickerTab = b.dataset.tab;
        document.querySelectorAll(".picker-tabs button").forEach((x) => x.classList.toggle("is-active", x === b));
        renderPicker();
      };
    });
    document.getElementById("progTrack").onclick = (e) => {
      if (!lastDur || lastDur <= 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      emit("seek:" + Math.round(ratio * lastDur));
    };
    document.getElementById("bGame").onclick = () => emit("game:toggle");
    document.getElementById("bTrack").onclick = () => setDrawer("notif");
    document.getElementById("bPrev").onclick = () => emit("previous");
    document.getElementById("bPlay").onclick = () => emit("toggle");
    document.getElementById("bNext").onclick = () => emit("next");
    document.getElementById("bShuf").onclick = () => emit("shuffle");
    document.getElementById("bAuto").onclick = () => emit("autonext");
    document.getElementById("bVol").onclick = () => setPop("vol");
    document.getElementById("bOp").onclick = () => setPop("op");
    document.getElementById("volSlider").oninput = (e) => {
      const v = Number(e.target.value);
      document.getElementById("volVal").textContent = v + "%";
      emit("vol:" + v);
    };
    document.getElementById("opSlider").oninput = (e) => {
      bgAlpha = Number(e.target.value) / 100;
      applyAlpha();
    };
    document.getElementById("bLyr").onclick = () => setDrawer("lyrics");
    document.getElementById("bPick").onclick = () => setDrawer("picker");
    applyAlpha();
    let panelTrigger = null;
    const activePanel = () => document.querySelector(".vpop.is-open, .panel.is-open");
    const controls = (scope) => Array.from(scope.querySelectorAll("button:not(:disabled), input[type=range]"))
      .filter((control) => control.getClientRects().length && getComputedStyle(control).visibility === "visible");
    window.__miniController = (key) => {
      let panel = activePanel();
      const active = document.activeElement;
      if (key === "Focus") {
        (panel ? controls(panel)[0] || panel : document.getElementById("bPlay")).focus();
        return true;
      }
      if (key === "Escape") {
        if (!panel) return false;
        if (vpop !== "none") setPop(vpop);
        else if (drawer === "picker" && drillData) {
          document.getElementById("pickerBack").click();
          controls(panel)[0]?.focus();
          return true;
        } else setDrawer(drawer);
        panelTrigger?.focus();
        return true;
      }
      if (key === "Return") {
        if (active instanceof HTMLInputElement) return window.__miniController("Escape");
        if (!(active instanceof HTMLButtonElement)) return false;
        if (!panel) panelTrigger = active;
        const index = panel ? controls(panel).indexOf(active) : 0;
        active.click();
        panel = activePanel();
        if (panel && !panel.contains(document.activeElement)) {
          const items = controls(panel);
          (items[Math.min(Math.max(0, index), items.length - 1)] || panel).focus();
        } else if (!panel && !active.isConnected) panelTrigger?.focus();
        return true;
      }
      if (active instanceof HTMLInputElement && panel?.contains(active)) {
        const increase = key === "Right" || key === "Up";
        if (increase) active.stepUp();
        else active.stepDown();
        active.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
      if (panel?.id === "lyricsPanel") {
        panel.scrollBy(0, key === "Up" || key === "Left" ? -40 : 40);
        return true;
      }
      if (!panel && key === "Up" && active.id !== "swOrb") {
        panelTrigger = active;
        document.getElementById("swOrb").focus();
        return true;
      }
      if (!panel && key === "Down" && active.id === "swOrb") {
        (panelTrigger || document.getElementById("bPlay")).focus();
        return true;
      }
      const items = controls(panel || document.querySelector(".bar-wrap"));
      const index = items.indexOf(active);
      const step = key === "Left" || key === "Up" ? -1 : 1;
      items[index < 0 ? 0 : (index + step + items.length) % items.length]?.focus();
      return true;
    };
    (() => {
      let heldDir = 0;
      let heldSince = 0;
      let lastTick = 0;
      const pollSliderHold = (now) => {
        const panel = activePanel();
        const active = document.activeElement;
        if (active instanceof HTMLInputElement && active.type === "range" && panel?.contains(active)) {
          let dir = 0;
          const pads = navigator.getGamepads ? navigator.getGamepads() : [];
          for (const pad of pads) {
            if (!pad || !pad.connected) continue;
            const up = Boolean(pad.buttons?.[12]?.pressed) || (pad.axes?.[1] ?? 0) < -0.45;
            const down = Boolean(pad.buttons?.[13]?.pressed) || (pad.axes?.[1] ?? 0) > 0.45;
            const left = Boolean(pad.buttons?.[14]?.pressed) || (pad.axes?.[0] ?? 0) < -0.45;
            const right = Boolean(pad.buttons?.[15]?.pressed) || (pad.axes?.[0] ?? 0) > 0.45;
            if ((up || right) && !(down || left)) { dir = 1; break; }
            if ((down || left) && !(up || right)) { dir = -1; break; }
          }
          if (dir !== 0) {
            if (dir !== heldDir) {
              heldDir = dir;
              heldSince = now;
              lastTick = now;
            } else if (now - heldSince >= 240 && now - lastTick >= 55) {
              lastTick = now;
              if (dir > 0) active.stepUp();
              else active.stepDown();
              active.dispatchEvent(new Event("input", { bubbles: true }));
            }
          } else {
            heldDir = 0;
          }
        } else {
          heldDir = 0;
        }
        requestAnimationFrame(pollSliderHold);
      };
      requestAnimationFrame(pollSliderHold);
    })();
    window.__setMiniPlacement = (p) => {
      const root = document.getElementById("root");
      if (!root || !p) return;
      root.classList.toggle("open-down", Boolean(p.openDown));
      root.classList.toggle("cerberus-left", p.cerberusSide === "left");
      root.classList.toggle("cerberus-right", p.cerberusSide === "right");
      root.classList.toggle("align-left", p.panelAlign === "left");
      root.classList.toggle("align-right", p.panelAlign === "right");
    };
    window.__setMiniDirection = (openDown) => {
      document.getElementById("root").classList.toggle("open-down", Boolean(openDown));
    };
    window.__setMiniDocking = (docking) => {
      document.getElementById("root").classList.toggle("is-docking", Boolean(docking));
    };
    window.__updateMiniPlayer = (st, lyr, lib) => {
      if (lib) lastLib = lib;
      const t = st && st.track;
      if (!t) return;
      document.getElementById("barImg").src = t.artworkUrl || "";
      document.getElementById("barTitle").textContent = t.title || "";
      document.getElementById("barArtist").textContent = t.artist || "";
      document.getElementById("volSlider").value = String(st.volume ?? 75);
      document.getElementById("volVal").textContent = (st.volume ?? 75) + "%";
      isMusicPlaying = Boolean(st.isPlaying);
      syncCerberusMood();
      document.getElementById("playIcon").innerHTML = st.isPlaying
        ? '<rect x="6" y="4" width="4" height="16" fill="currentColor"/><rect x="14" y="4" width="4" height="16" fill="currentColor"/>'
        : '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor"/>';
      document.getElementById("bShuf").classList.toggle("is-on", Boolean(st.shuffle));
      document.getElementById("bAuto").classList.toggle("is-on", st.autoNext !== false);
      lastDur = Number(st.durationSec) || 0;
      const pct = lastDur > 0 ? Math.max(0, Math.min(100, ((Number(st.currentTimeSec) || 0) / lastDur) * 100)) : 0;
      const pf = document.getElementById("progFill");
      if (pf) pf.style.width = pct.toFixed(1) + "%";
      const lp = document.getElementById("lyricsPanel");
      if (lyr && lyr.lines && lyr.lines.length > 0) {
        let idx = 0;
        for (let i = 0; i < lyr.lines.length; i++) {
          if ((st.currentTimeSec || 0) >= lyr.lines[i].timeSec) idx = i;
        }
        const slice = lyr.lines.slice(Math.max(0, idx - 1), idx + 3);
        lp.innerHTML = slice.map((l, j) => "<p class='" + ((Math.max(0, idx - 1) + j) === idx ? "is-active" : "") + "'>" + l.text.replace(/</g, "&lt;") + "</p>").join("");
      } else {
        lp.innerHTML = "<p>Letra sincronizada indisponível</p>";
      }
    };
  </script></body></html>`;
}

class MiniPlayerOverlayService {
  private win: BrowserWindow | null = null;
  private allowVisible = false;
  private lastTrackId = "";
  private cachedLyrics: MusicLyricsResult | null = null;
  private cachedLib: MusicUserLibrary | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private activeDrillTracks: MusicTrack[] = [];
  private notifications: Array<{ id: string; text: string }> = [];

  public async syncNotifications(): Promise<void> {
    try {
      const { LocalNotificationManager } = await import(
        "../notifications/local-notifications"
      );
      const all = await LocalNotificationManager.getNotifications();
      this.notifications = all.slice(0, 30).map((n) => ({
        id: n.id,
        text: n.description ? `${n.title}: ${n.description}` : n.title,
      }));
      if (this.win && !this.win.isDestroyed()) {
        void this.win.webContents
          .executeJavaScript(
            `window.__setMiniNotifications && window.__setMiniNotifications(${JSON.stringify(this.notifications)});`
          )
          .catch(() => {});
      }
    } catch {
      // ignore notification sync errors
    }
  }

  public pushNotification(text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.notifications.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
    });
    this.notifications = this.notifications.slice(0, 30);
    if (this.win && !this.win.isDestroyed()) {
      void this.win.webContents
        .executeJavaScript(
          `window.__setMiniNotifications && window.__setMiniNotifications(${JSON.stringify(this.notifications)});`
        )
        .catch(() => {});
    }
  }

  private syncStandaloneSoundwave(miniVisible: boolean): void {
    void import("../agent/voice/soundwave-window-service")
      .then(({ SoundwaveWindowService }) => {
        SoundwaveWindowService.setSuppressedByMiniPlayer(miniVisible);
      })
      .catch(() => {});
  }

  public hasControllerFocus(): boolean {
    return Boolean(this.win && !this.win.isDestroyed() && this.win.isFocused());
  }

  public async focusForController(): Promise<boolean> {
    if (!ytMusicEngine.getState().track) return false;
    await this.setVisible(true, true);
    return Boolean(this.win && !this.win.isDestroyed() && this.win.isVisible());
  }

  public async handleControllerKey(key: string): Promise<boolean> {
    const win = this.win;
    if (!win || win.isDestroyed()) return false;
    return win.webContents
      .executeJavaScript(`window.__miniController?.(${JSON.stringify(key)}) === true`)
      .catch(() => false);
  }

  public async setVisible(visible: boolean, focus = false): Promise<void> {
    this.allowVisible = visible;
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    const state = ytMusicEngine.getState();
    if (!visible || !state.track) {
      this.syncStandaloneSoundwave(false);
      if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
        // Animate shrinking + sliding toward the Music page player before hiding
        void this.win.webContents
          .executeJavaScript("window.__setMiniDocking && window.__setMiniDocking(true);")
          .catch(() => {});
        const targetWin = this.win;
        this.hideTimer = setTimeout(() => {
          if (!this.allowVisible && !targetWin.isDestroyed()) {
            targetWin.hide();
          }
        }, 240);
      }
      return;
    }
    await this.ensureWindow();
    if (this.win && !this.win.isDestroyed()) {
      const placement = clampToWorkArea(this.win);
      void this.win.webContents
        .executeJavaScript(
          `window.__setMiniDocking && window.__setMiniDocking(false); window.__setMiniPlacement && window.__setMiniPlacement(${JSON.stringify(placement)});`
        )
        .catch(() => {});
      this.syncStandaloneSoundwave(true);
      if (focus) {
        app.focus({ steal: true });
        this.win.show();
        this.win.focus();
        void this.handleControllerKey("Focus");
        void this.pushState(state).catch(() => {});
      } else {
        this.win.showInactive();
        await this.pushState(state);
      }
    }
  }

  public async syncState(state: MusicPlayerState): Promise<void> {
    if (!this.allowVisible || !state.track) {
      this.syncStandaloneSoundwave(false);
      if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
        this.win.hide();
      }
      return;
    }
    await this.ensureWindow();
    if (this.win && !this.win.isDestroyed()) {
      if (!this.win.isVisible()) {
        const placement = clampToWorkArea(this.win);
        void this.win.webContents
          .executeJavaScript(
            `window.__setMiniDocking && window.__setMiniDocking(false); window.__setMiniPlacement && window.__setMiniPlacement(${JSON.stringify(placement)});`
          )
          .catch(() => {});
        this.syncStandaloneSoundwave(true);
        this.win.showInactive();
      }
      await this.pushState(state);
    }
  }

  private async ensureWindow(): Promise<void> {
    if (this.win && !this.win.isDestroyed()) return;
    const wa = screen.getPrimaryDisplay().workArea;
    const savedPos = await musicStore.getMiniPlayerPosition().catch(() => null);
    const x = savedPos
      ? savedPos.x
      : Math.round(wa.x + (wa.width - MINI_W) / 2);
    const y = savedPos
      ? savedPos.y
      : Math.round(wa.y + wa.height - MINI_H - 44);

    const win = new BrowserWindow({
      width: MINI_W,
      height: MINI_H,
      x,
      y,
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      hasShadow: false,
      focusable: true,
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    });

    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    let savePosTimer: ReturnType<typeof setTimeout> | null = null;
    const syncPlacement = () => {
      if (win.isDestroyed()) return;
      const placement = clampToWorkArea(win);
      void win.webContents
        .executeJavaScript(
          `window.__setMiniPlacement && window.__setMiniPlacement(${JSON.stringify(placement)});`
        )
        .catch(() => {});
    };
    win.on("moved", () => {
      syncPlacement();
      if (savePosTimer) clearTimeout(savePosTimer);
      savePosTimer = setTimeout(() => {
        if (!win.isDestroyed()) {
          const b = win.getBounds();
          void musicStore.setMiniPlayerPosition({ x: b.x, y: b.y }).catch(() => {});
        }
      }, 250);
    });
    const onDisplayChange = () => syncPlacement();
    screen.on("display-metrics-changed", onDisplayChange);
    screen.on("display-removed", onDisplayChange);
    win.on("closed", () => {
      screen.removeListener("display-metrics-changed", onDisplayChange);
      screen.removeListener("display-removed", onDisplayChange);
      this.syncStandaloneSoundwave(false);
      this.win = null;
    });

    win.webContents.on("console-message", (_e, _lvl, msg) => {
      if (typeof msg === "string" && msg.startsWith("__MINI_CMD__:")) {
        void this.handleCommand(msg.slice("__MINI_CMD__:".length));
      }
    });

    await win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(buildMiniPlayerHtml())}`
    );
    this.win = win;
    const avatars = await loadCerberusMiniAvatars().catch(() => null);
    if (avatars && !win.isDestroyed()) {
      void win.webContents
        .executeJavaScript(
          `window.__setMiniAvatars && window.__setMiniAvatars(${JSON.stringify(avatars)});`
        )
        .catch(() => {});
    }
    void this.syncNotifications();
  }

  private async handleCommand(cmd: string): Promise<void> {
    const st = ytMusicEngine.getState();
    if (cmd === "game:toggle") {
      const { toggleGameForeground } = await import("./mini-player-controller");
      await toggleGameForeground();
    } else if (cmd === "toggle" || cmd === "next" || cmd === "previous") {
      await ytMusicEngine.control(cmd);
    } else if (cmd === "shuffle") {
      await ytMusicEngine.setShuffle(!st.shuffle);
    } else if (cmd === "autonext") {
      await ytMusicEngine.setAutoNext(st.autoNext === false);
    } else if (cmd.startsWith("vol:")) {
      const v = Number(cmd.slice(4));
      if (Number.isFinite(v)) await ytMusicEngine.setVolume(v);
    } else if (cmd.startsWith("seek:")) {
      const s = Number(cmd.slice(5));
      if (Number.isFinite(s)) await ytMusicEngine.seek(s);
    } else if (cmd.startsWith("notif:dismiss:")) {
      const id = decodeURIComponent(cmd.slice("notif:dismiss:".length));
      this.notifications = this.notifications.filter((n) => n.id !== id);
      void import("../notifications/local-notifications")
        .then(({ LocalNotificationManager }) =>
          LocalNotificationManager.deleteNotification(id)
        )
        .catch(() => {});
    } else if (cmd === "notif:clear") {
      this.notifications = [];
      void import("../notifications/local-notifications")
        .then(({ LocalNotificationManager }) =>
          LocalNotificationManager.clearAll()
        )
        .catch(() => {});
    } else if (cmd.startsWith("playtrack:")) {
      const idx = Number(cmd.slice("playtrack:".length));
      const picked = this.activeDrillTracks[idx];
      if (picked) {
        await ytMusicEngine.playTrack(picked, this.activeDrillTracks);
      }
    } else if (cmd.startsWith("open:")) {
      const [, kind, rawId] = cmd.split(":");
      const id = decodeURIComponent(rawId || "");
      const lib = await musicStore.getUserLibrary();
      let title = id;
      let tracks: MusicTrack[] = [];
      if (kind === "playlists") {
        const pl = lib.playlists.find((p) => p.id === id);
        title = pl?.title || "Playlist";
        tracks = pl?.tracks ?? [];
      } else if (kind === "albums") {
        const alb = lib.albums.find((a) => a.id === id);
        title = alb?.title || "Álbum";
        if (alb?.tracks && alb.tracks.length > 0) {
          tracks = alb.tracks;
        } else if (alb) {
          const full = await getAlbumDetails(alb.title, alb.artist, undefined, alb.id).catch(() => null);
          tracks = full?.tracks ?? [];
        }
      } else if (kind === "artists") {
        const art = lib.artists.find((a) => a.id === id || a.name === id);
        title = art?.name || id;
        const full = await getArtistDetails(title, art?.id).catch(() => null);
        tracks = full?.topTracks ?? (await ytMusicEngine.searchTracks(title, 12));
      }
      this.activeDrillTracks = tracks;
      if (this.win && !this.win.isDestroyed()) {
        void this.win.webContents
          .executeJavaScript(
            `window.__setMiniDrill && window.__setMiniDrill(${JSON.stringify({ title, tracks })});`
          )
          .catch(() => {});
      }
    } else if (cmd.startsWith("play:")) {
      const [, kind, rawId] = cmd.split(":");
      const id = decodeURIComponent(rawId || "");
      const lib = await musicStore.getUserLibrary();
      if (kind === "playlists") {
        const pl = lib.playlists.find((p) => p.id === id);
        if (pl?.tracks?.[0]) await ytMusicEngine.playTrack(pl.tracks[0], pl.tracks);
      } else if (kind === "albums") {
        const alb = lib.albums.find((a) => a.id === id);
        if (alb?.tracks?.[0]) await ytMusicEngine.playTrack(alb.tracks[0], alb.tracks);
      } else if (kind === "artists") {
        const tracks = await ytMusicEngine.searchTracks(id, 10);
        if (tracks[0]) await ytMusicEngine.playTrack(tracks[0], tracks);
      }
    }
  }

  public async refreshSettings(settings?: MusicSettings): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    const s = settings ?? (await musicStore.getSettings().catch(() => null));
    if (!s) return;
    void this.win.webContents
      .executeJavaScript(
        `window.__applyMiniSettings && window.__applyMiniSettings(${JSON.stringify(s)});`
      )
      .catch(() => {});
  }

  private async pushState(state: MusicPlayerState): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    void this.refreshSettings();
    if (state.track && state.track.id !== this.lastTrackId) {
      this.lastTrackId = state.track.id;
      this.cachedLyrics = null;
      const trackId = state.track.id;
      const lyrics = await fetchTrackLyrics(state.track, () =>
        ytMusicEngine.getNativeLyricsFallback(state.track!.id)
      ).catch(() => null);
      if (this.lastTrackId !== trackId) return;
      this.cachedLyrics = lyrics;
      this.cachedLib = await musicStore.getUserLibrary().catch(() => null);
    }
    const payload = `${JSON.stringify(state)}, ${JSON.stringify(this.cachedLyrics)}, ${JSON.stringify(this.cachedLib)}`;
    void this.win.webContents
      .executeJavaScript(`window.__updateMiniPlayer && window.__updateMiniPlayer(${payload});`)
      .catch(() => {});
  }
}

export const miniPlayerOverlay = new MiniPlayerOverlayService();
