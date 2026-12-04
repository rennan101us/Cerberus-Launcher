import { overlayGamepadIcon } from "../../../music/overlay-gamepad-icon";
import { SoundwaveWindowServiceLayer1 } from "./soundwave-window-service-layer-1";

export class SoundwaveWindowServiceLayer2 extends SoundwaveWindowServiceLayer1 {
  public static buildHtml(accentColor: string): string {
    const safeAccent = accentColor || "#16b195";
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<style>
  :root {
    --accent: ${safeAccent};
  }
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    user-select: none;
  }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent !important;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    -webkit-app-region: no-drag;
  }
  .sw-container {
    position: fixed;
    inset: 2px 4px 2px 4px;
    background: transparent !important;
    border: none !important;
    box-shadow: none !important;
    display: flex;
    align-items: flex-end;
    justify-content: flex-start;
    padding: 2px 2px 0;
    gap: 6px;
    -webkit-app-region: no-drag;
    cursor: grab;
    touch-action: none;
  }
  .sw-container.sw-dragging {
    cursor: grabbing;
  }
  .sw-avatar-wrap {
    position: relative;
    height: 100%;
    aspect-ratio: 1440 / 1924;
    flex-shrink: 0;
    border: none !important;
    box-shadow: none !important;
    overflow: visible;
    background: transparent !important;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    -webkit-app-region: no-drag;
    cursor: pointer;
  }
  .sw-avatar-clip {
    width: 100%;
    height: 100%;
    overflow: visible;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .sw-notif-badge {
    position: absolute;
    top: 0px;
    right: -4px;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    border-radius: 999px;
    background: #ef4444;
    color: #ffffff;
    font-size: 10px;
    font-weight: 800;
    line-height: 17px;
    text-align: center;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.55), 0 0 0 1.5px rgba(16, 16, 22, 0.92);
    display: none;
    pointer-events: none;
    z-index: 4;
  }
  .sw-avatar {
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center bottom;
    display: none;
    transition: transform 0.18s ease;
    pointer-events: none;
  }
  .sw-fx-layer {
    position: absolute;
    inset: -12px -10px 0 -10px;
    pointer-events: none;
    overflow: visible;
    z-index: 6;
  }
  .sw-heart {
    position: absolute;
    pointer-events: none;
    animation: sw-heart-float 1.15s ease-out forwards;
    filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.45));
  }
  .sw-hit-spark {
    position: absolute;
    width: 24px;
    height: 24px;
    margin-left: -12px;
    margin-top: -12px;
    pointer-events: none;
    animation: sw-hit-pop 0.42s ease-out forwards;
    filter: drop-shadow(0 0 6px rgba(255, 215, 102, 0.85));
  }
  @keyframes sw-heart-float {
    0% { opacity: 0; transform: translate(0, 4px) scale(0.55) rotate(var(--rot, 0deg)); }
    20% { opacity: 1; transform: translate(calc(var(--dx, 0px) * 0.25), -6px) scale(1.05) rotate(var(--rot, 0deg)); }
    100% { opacity: 0; transform: translate(var(--dx, 0px), -34px) scale(0.85) rotate(var(--rot, 0deg)); }
  }
  @keyframes sw-hit-pop {
    0% { opacity: 1; transform: scale(0.35) rotate(-18deg); }
    45% { opacity: 1; transform: scale(1.25) rotate(12deg); }
    100% { opacity: 0; transform: scale(1.55) rotate(28deg); }
  }
  .sw-wave-stage {
    height: 44%;
    display: flex;
    align-items: flex-end;
    justify-content: flex-start;
    gap: clamp(2px, 1.5vw, 3.5px);
    padding-bottom: 1px;
    overflow: visible;
  }
  .sw-bar {
    width: clamp(2px, 2.2vw, 4.5px);
    height: 3px;
    border-radius: 999px;
    background: var(--accent);
    box-shadow: 0 0 6px color-mix(in srgb, var(--accent) 65%, transparent);
    transition: height 0.06s ease-out, opacity 0.12s ease;
    will-change: height, opacity;
  }
  .sw-game{position:absolute;top:2px;left:2px;z-index:8;width:clamp(22px,14vw,30px);height:clamp(22px,14vw,30px);border:1px solid rgba(255,255,255,.18);border-radius:999px;background:rgba(16,18,26,.78);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.5);transition:transform .14s ease,background .14s ease,border-color .14s ease,box-shadow .14s ease}
  .sw-game svg{width:15px;height:15px;vertical-align:middle;pointer-events:none}
  .sw-game:hover{background:rgba(28,32,46,.92);border-color:var(--accent,#c084fc)}
  .sw-game:focus,.sw-game:focus-visible{outline:2px solid var(--accent,#c084fc);outline-offset:1px;background:rgba(28,32,46,.96);border-color:#fff;box-shadow:0 0 0 4px color-mix(in srgb, var(--accent, #c084fc) 45%, transparent);transform:scale(1.1)}
</style>
</head>
<body>
  <div class="sw-container" id="pill" title="Arraste as ondas para mover • Clique na Cerberus para notificações • Botão direito para opções">
    <div class="sw-avatar-wrap" id="avatarBtn" title="Notificações da Cerberus">
      <div class="sw-avatar-clip">
        <img class="sw-avatar" id="avatar" alt="" />
      </div>
      <div class="sw-fx-layer" id="fxLayer"></div>
      <span class="sw-notif-badge" id="notifBadge">0</span>
    </div>
    <div class="sw-wave-stage" id="waveStage">
      <div class="sw-bar"></div>
      <div class="sw-bar"></div>
      <div class="sw-bar"></div>
      <div class="sw-bar"></div>
      <div class="sw-bar"></div>
      <div class="sw-bar"></div>
      <div class="sw-bar"></div>
      <div class="sw-bar"></div>
      <div class="sw-bar"></div>
    </div>
    <button id="swGame" class="sw-game" type="button" aria-label="Alternar entre jogo e Cerberus" title="Alternar entre jogo e Cerberus">${overlayGamepadIcon}</button>
  </div>
  <script>
    let mode = "listening";
    let level = 0;
    let tick = 0;
    window.__avatarLoaded = false;
    const gameButton = document.getElementById("swGame");
    const triggerGameToggle = () => { document.title = "__SW_TOGGLE_GAME__:" + Date.now(); };
    gameButton.addEventListener("click", triggerGameToggle);
    gameButton.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        triggerGameToggle();
      }
    });
    window.addEventListener("focus", () => { gameButton.focus(); });
    const pillEl = document.getElementById("pill");
    const stageEl = document.getElementById("waveStage");
    const avatarEl = document.getElementById("avatar");
    const avatarBtnEl = document.getElementById("avatarBtn");
    const notifBadgeEl = document.getElementById("notifBadge");
    const fxLayerEl = document.getElementById("fxLayer");
    let pointerDown = false;
    let activePointerId = null;
    let isDragging = false;
    let startedOnAvatar = false;
    let startScreenX = 0;
    let startScreenY = 0;
    let unreadCount = 0;
    let hasUnseenAttention = false;
    let happyUntil = 0;
    let poutUntil = 0;
    let headpatUntil = 0;
    let toastAttentionUntil = 0;
    let lastShownAvatarKey = "";
    let audioPack = { pluck: "", headpat: [], pout: [], toast: [] };
    let swSettings = { animationsEnabled: true, mouseAudioEnabled: true, toastVoiceEnabled: true };
    let lastHeadpatVoiceAt = 0;
    let lastToastVoiceAt = 0;
    let lastPoutVoiceAt = 0;

    function playAudioUri(uri, volume) {
      if (!uri) return;
      try {
        const a = new Audio(uri);
        a.volume = typeof volume === "number" ? volume : 0.72;
        void a.play().catch(function() {});
      } catch {}
    }

    function playRandomFrom(list, volume) {
      if (!Array.isArray(list) || list.length === 0) return;
      const pick = list[Math.floor(Math.random() * list.length)];
      playAudioUri(pick, volume);
    }

    window.__setAudioPack = function(pack) {
      if (pack) audioPack = pack;
    };

    window.__setSoundwaveSettings = function(next) {
      if (!next || typeof next !== "object") return;
      if (typeof next.animationsEnabled === "boolean") swSettings.animationsEnabled = next.animationsEnabled;
      if (typeof next.mouseAudioEnabled === "boolean") swSettings.mouseAudioEnabled = next.mouseAudioEnabled;
      if (typeof next.toastVoiceEnabled === "boolean") swSettings.toastVoiceEnabled = next.toastVoiceEnabled;
    };

    window.__onSoundwaveToast = function(durationMs) {
      const now = Date.now();
      const dur = Math.max(2500, Number(durationMs) || 4500);
      toastAttentionUntil = Math.max(toastAttentionUntil, now + dur);
      syncExpressionAvatar(false);
      setTimeout(function() {
        syncExpressionAvatar(false);
      }, dur + 150);
      if (swSettings.toastVoiceEnabled && now - lastToastVoiceAt > 900) {
        lastToastVoiceAt = now;
        playRandomFrom(audioPack.toast, 0.75);
      }
    };

    function spawnHeart(xPct, yPct) {
      if (!fxLayerEl || !swSettings.animationsEnabled) return;
      const colors = ["var(--accent)", "#f43f5e", "#fb7185"];
      const color = colors[Math.floor(Math.random() * colors.length)];
      const size = 11 + Math.floor(Math.random() * 6);
      const dx = Math.round((Math.random() - 0.5) * 26);
      const rot = Math.round((Math.random() - 0.5) * 28);
      const el = document.createElement("span");
      el.className = "sw-heart";
      el.style.left = xPct.toFixed(1) + "%";
      el.style.top = yPct.toFixed(1) + "%";
      el.style.setProperty("--dx", dx + "px");
      el.style.setProperty("--rot", rot + "deg");
      el.innerHTML = '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="' + color + '"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';
      fxLayerEl.appendChild(el);
      setTimeout(function() { el.remove(); }, 1200);
    }

    function spawnHitSpark(xPct, yPct) {
      if (!fxLayerEl || !swSettings.animationsEnabled) return;
      const el = document.createElement("span");
      el.className = "sw-hit-spark";
      el.style.left = xPct.toFixed(1) + "%";
      el.style.top = yPct.toFixed(1) + "%";
      el.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none"><path d="M12 2L14.2 8.6L21 9.2L15.8 13.5L17.4 20.2L12 16.5L6.6 20.2L8.2 13.5L3 9.2L9.8 8.6L12 2Z" fill="#fde047" stroke="#f97316" stroke-width="1.4"/></svg>';
      fxLayerEl.appendChild(el);
      setTimeout(function() { el.remove(); }, 460);
    }

    function triggerPout() {
      const now = Date.now();
      if (swSettings.animationsEnabled) {
        poutUntil = now + 6000;
        headpatUntil = 0;
        syncExpressionAvatar(false);
        setTimeout(function() {
          syncExpressionAvatar(false);
        }, 6150);
      }
      if (swSettings.mouseAudioEnabled && now - lastPoutVoiceAt > 1800) {
        lastPoutVoiceAt = now;
        playRandomFrom(audioPack.pout, 0.8);
      }
    }

    let inHeadZone = false;
    let lastHeadPt = null;
    let rubAccum = 0;
    let lastHeartSpawnAt = 0;
    let recentHits = [];
    let fastRubSamples = [];

    if (avatarBtnEl) {
      avatarBtnEl.addEventListener("pointermove", function(e) {
        if (pointerDown || isDragging) return;
        const rect = avatarBtnEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const relX = (e.clientX - rect.left) / rect.width;
        const relY = (e.clientY - rect.top) / rect.height;
        const insideHead = relX >= 0.06 && relX <= 0.94 && relY >= 0 && relY <= 0.54;
        const now = Date.now();

        if (!insideHead) {
          inHeadZone = false;
          lastHeadPt = null;
          return;
        }

        const xPct = Math.max(12, Math.min(88, relX * 100));
        const yPct = Math.max(8, Math.min(58, relY * 100));

        if (!inHeadZone) {
          inHeadZone = true;
          lastHeadPt = { x: e.clientX, y: e.clientY };
          spawnHitSpark(xPct, yPct);
          if (swSettings.mouseAudioEnabled) {
            playAudioUri(audioPack.pluck, 0.65);
          }

          recentHits = recentHits.filter(function(ts) { return now - ts < 3200; });
          recentHits.push(now);
          if (recentHits.length >= 5) {
            recentHits = [];
            fastRubSamples = [];
            triggerPout();
            return;
          }

          if (now >= poutUntil) {
            if (swSettings.animationsEnabled) {
              headpatUntil = now + 1100;
              syncExpressionAvatar(false);
              setTimeout(function() { syncExpressionAvatar(false); }, 1180);
            }
            if (swSettings.mouseAudioEnabled && now - lastHeadpatVoiceAt > 1700) {
              lastHeadpatVoiceAt = now;
              playRandomFrom(audioPack.headpat, 0.72);
            }
          }
          return;
        }

        if (lastHeadPt) {
          const dist = Math.hypot(e.clientX - lastHeadPt.x, e.clientY - lastHeadPt.y);
          lastHeadPt = { x: e.clientX, y: e.clientY };
          if (dist > 0.5) {
            rubAccum += dist;
            fastRubSamples = fastRubSamples.filter(function(s) { return now - s.ts < 1200; });
            fastRubSamples.push({ ts: now, d: dist });
            const recentDist = fastRubSamples.reduce(function(acc, s) { return acc + s.d; }, 0);
            if (recentDist > 380) {
              fastRubSamples = [];
              recentHits = [];
              triggerPout();
              return;
            }
            if (now >= poutUntil && swSettings.animationsEnabled) {
              headpatUntil = now + 900;
              syncExpressionAvatar(false);
              if (rubAccum >= 26 && now - lastHeartSpawnAt > 210) {
                rubAccum = 0;
                lastHeartSpawnAt = now;
                spawnHeart(xPct, yPct);
              }
            }
          }
        }
      });

      avatarBtnEl.addEventListener("pointerleave", function() {
        inHeadZone = false;
        lastHeadPt = null;
      });
    }

    function resolveAvatarKey() {
      const now = Date.now();
      if (mode === "speaking") return "speaking";
      if (now < poutUntil) return "pout";
      if (now < headpatUntil) return "headpat";
      if ((unreadCount > 0 && hasUnseenAttention) || now < toastAttentionUntil) return "attention";
      if (now < happyUntil) return "happy";
      return "idle";
    }

    function syncExpressionAvatar(force) {
      if (!avatarEl || !avatars) return;
      const key = resolveAvatarKey();
      if (!force && key === lastShownAvatarKey) return;
      const uri = avatars[key] || avatars.idle || avatars.thinking;
      if (uri) {
        lastShownAvatarKey = key;
        avatarEl.src = uri;
        avatarEl.style.display = "block";
        window.__avatarLoaded = true;
      }
    }

    setInterval(function() {
      if (mode !== "speaking" && !(unreadCount > 0 && hasUnseenAttention)) {
        happyUntil = Date.now() + 5000;
        syncExpressionAvatar(false);
        setTimeout(function() {
          syncExpressionAvatar(false);
        }, 5150);
      }
    }, 25000);

    if (pillEl) {
      pillEl.addEventListener("pointerdown", function(e) {
        if (e.button !== 0 || gameButton.contains(e.target)) return;
        pointerDown = true;
        activePointerId = e.pointerId;
        isDragging = false;
        startedOnAvatar = Boolean(avatarBtnEl && avatarBtnEl.contains(e.target));
        startScreenX = e.screenX;
        startScreenY = e.screenY;
        try {
          pillEl.setPointerCapture(e.pointerId);
        } catch {}
      });

      pillEl.addEventListener("pointermove", function(e) {
        if (!pointerDown || e.pointerId !== activePointerId) return;
        const dx = e.screenX - startScreenX;
        const dy = e.screenY - startScreenY;
        if (!isDragging && Math.hypot(dx, dy) >= 4) {
          isDragging = true;
          pillEl.classList.add("sw-dragging");
          document.title = "__SW_DRAG_START__:" + Date.now();
        }
      });

      function finishPointerInteraction(e) {
        if (!pointerDown) return;
        if (e && activePointerId !== null && e.pointerId !== activePointerId) return;
        pointerDown = false;
        try {
          if (activePointerId !== null && pillEl.hasPointerCapture(activePointerId)) {
            pillEl.releasePointerCapture(activePointerId);
          }
        } catch {}
        activePointerId = null;

        if (isDragging) {
          isDragging = false;
          pillEl.classList.remove("sw-dragging");
          document.title = "__SW_DRAG_END__:" + Date.now();
        } else if (startedOnAvatar) {
          hasUnseenAttention = false;
          happyUntil = Date.now() + 3200;
          syncExpressionAvatar(false);
          setTimeout(function() {
            syncExpressionAvatar(false);
          }, 3350);
          document.title = "__SW_TOGGLE_NOTIFS__:" + Date.now();
        }
        startedOnAvatar = false;
      }

      pillEl.addEventListener("pointerup", finishPointerInteraction);
      pillEl.addEventListener("pointercancel", finishPointerInteraction);
      pillEl.addEventListener("lostpointercapture", function() {
        if (isDragging) {
          isDragging = false;
          pointerDown = false;
          activePointerId = null;
          pillEl.classList.remove("sw-dragging");
          document.title = "__SW_DRAG_END__:" + Date.now();
        } else {
          pointerDown = false;
          activePointerId = null;
        }
      });
    }

    window.__setUnreadCount = function(count) {
      if (!notifBadgeEl) return;
      const n = Number(count) || 0;
      if (n > unreadCount) {
        hasUnseenAttention = true;
      } else if (n === 0) {
        hasUnseenAttention = false;
      }
      unreadCount = n;
      if (n <= 0) {
        notifBadgeEl.style.display = "none";
        notifBadgeEl.textContent = "0";
      } else {
        notifBadgeEl.style.display = "block";
        notifBadgeEl.textContent = n > 99 ? "99+" : String(n);
      }
      syncExpressionAvatar(false);
    };
    const bars = Array.from(document.querySelectorAll(".sw-bar"));
    const weights = [0.38, 0.62, 0.82, 0.95, 1.0, 0.92, 0.78, 0.58, 0.36];
    let lastFacingRight = null;

    function applyFacingLayout(faceRight) {
      if (avatarEl) {
        avatarEl.style.transform = faceRight ? "scaleX(-1)" : "scaleX(1)";
      }
      if (pillEl) {
        pillEl.style.flexDirection = faceRight ? "row" : "row-reverse";
      }
    }

    function syncAvatarFacingDirection() {
      if (!avatarEl) return;
      const availLeft = (window.screen && typeof window.screen.availLeft === "number") ? window.screen.availLeft : 0;
      const screenW = (window.screen && (window.screen.availWidth || window.screen.width)) || 1920;
      const winX = typeof window.screenX === "number" ? window.screenX : (window.screenLeft || 0);
      const winW = window.outerWidth || window.innerWidth || 148;
      const winCenterX = winX - availLeft + winW / 2;
      const shouldFaceRight = winCenterX < screenW / 2;
      if (shouldFaceRight !== lastFacingRight) {
        lastFacingRight = shouldFaceRight;
        applyFacingLayout(shouldFaceRight);
      }
    }

    window.__setAvatarFacing = function(faceRight) {
      if (!avatarEl) return;
      lastFacingRight = Boolean(faceRight);
      applyFacingLayout(lastFacingRight);
    };

    let avatars = {};
    window.__setAvatars = function(map) {
      if (!map) return;
      avatars = map;
      syncExpressionAvatar(true);
    };

    window.__setAvatar = function(uri) {
      const img = document.getElementById("avatar");
      if (img && uri) {
        img.onload = function() {
          img.style.display = "block";
          window.__avatarLoaded = true;
          syncAvatarFacingDirection();
        };
        img.src = uri;
        img.style.display = "block";
        window.__avatarLoaded = true;
        syncAvatarFacingDirection();
      }
    };

    window.__updateSoundwave = function(payload) {
      if (payload.avatars) {
        window.__setAvatars(payload.avatars);
      }
      if (payload.mode) {
        const prevMode = mode;
        mode = payload.mode;
        if (mode !== prevMode) {
          syncExpressionAvatar(false);
        }
      }
      if (typeof payload.level === "number") level = Math.max(0, Math.min(1, payload.level));
      if (payload.accentColor) {
        document.documentElement.style.setProperty("--accent", payload.accentColor);
      }
      if (
        payload.avatarUri &&
        !window.__avatarLoaded &&
        !(avatars && (avatars[resolveAvatarKey()] || avatars.idle))
      ) {
        window.__setAvatar(payload.avatarUri);
      }
    };

    function animate() {
      tick += 0.11;
      syncAvatarFacingDirection();
      const maxH = Math.max(10, (stageEl && stageEl.clientHeight) ? stageEl.clientHeight : 19);
      const minH = Math.max(2.5, maxH * 0.16);

      for (let i = 0; i < bars.length; i++) {
        const bar = bars[i];
        let h = minH;
        let op = 0.88;

        if (mode === "idle") {
          const idleBreath = minH + (Math.sin(tick * 0.75 + i * 0.5) + 1) * 0.5 * (maxH * 0.14);
          h = Math.max(minH, Math.min(maxH, idleBreath));
          op = 0.55;
        } else if (mode === "listening") {
          const idleBreath = minH + Math.sin(tick * 0.9 + i * 0.55) * (maxH * 0.08);
          const activeSpike = level * (maxH - minH) * weights[i] * (0.75 + 0.25 * Math.sin(tick * 2.4 + i));
          h = Math.max(minH, Math.min(maxH, idleBreath + activeSpike));
          op = level > 0.04 ? 1 : 0.68;
        } else if (mode === "thinking") {
          const wave = (Math.sin(tick * 1.8 - i * 0.65) + 1) * 0.5;
          h = minH + wave * (maxH - minH) * 0.65;
          op = 0.58 + wave * 0.42;
        } else if (mode === "speaking") {
          const carrier = Math.abs(Math.sin(tick * 2.6 + i * 0.85));
          const harmonic = Math.abs(Math.cos(tick * 1.7 - i * 1.1));
          const energy = level > 0.02 ? level : 0.82;
          h = Math.max(
            minH,
            Math.min(maxH, minH + (carrier * 0.65 + harmonic * 0.35) * (maxH - minH) * weights[i] * energy)
          );
          op = 1;
        }

        bar.style.height = h.toFixed(1) + "px";
        bar.style.opacity = op.toFixed(2);
      }
      requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
  </script>
</body>
</html>`;
  }
}
