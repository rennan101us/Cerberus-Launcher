import type { BrowserWindow } from "electron";

export function injectStreamingOverlay(
  win: BrowserWindow,
  title: string,
  quality: string,
  region: string
): void {
  if (win.isDestroyed()) return;

  const overlayCode = `
    (function() {
      if (document.getElementById('cerberus-stream-overlay')) return;
      const bar = document.createElement('div');
      bar.id = 'cerberus-stream-overlay';
      bar.style.position = 'fixed';
      bar.style.top = '0';
      bar.style.left = '50%';
      bar.style.transform = 'translateX(-50%) translateY(-80%)';
      bar.style.background = 'rgba(15, 15, 20, 0.9)';
      bar.style.color = '#fff';
      bar.style.padding = '6px 16px';
      bar.style.borderRadius = '0 0 12px 12px';
      bar.style.fontSize = '12px';
      bar.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      bar.style.zIndex = '9999999';
      bar.style.display = 'flex';
      bar.style.alignItems = 'center';
      bar.style.gap = '12px';
      bar.style.boxShadow = '0 4px 16px rgba(0,0,0,0.6)';
      bar.style.transition = 'transform 0.25s ease';
      bar.style.backdropFilter = 'blur(10px)';
      bar.style.border = '1px solid rgba(255,255,255,0.15)';
      bar.style.borderTop = 'none';

      bar.addEventListener('mouseenter', () => bar.style.transform = 'translateX(-50%) translateY(0)');
      bar.addEventListener('mouseleave', () => bar.style.transform = 'translateX(-50%) translateY(-80%)');

      bar.innerHTML = \`
        <span style="font-weight: 600; color: #a855f7;">Cerberus Stream</span>
        <span style="opacity: 0.8;">\${${JSON.stringify(title)}}</span>
        <span style="background: rgba(168,85,247,0.25); border: 1px solid #a855f7; border-radius: 4px; padding: 2px 6px; font-size: 10px; font-weight: 700;">\${${JSON.stringify(quality)}}</span>
        <span style="background: rgba(59,130,246,0.25); border: 1px solid #3b82f6; border-radius: 4px; padding: 2px 6px; font-size: 10px; font-weight: 700; color: #93c5fd;">\${${JSON.stringify(region.toUpperCase())}}</span>
        <button id="cerberus-btn-fullscreen" tabindex="0" style="background: none; border: 1px solid rgba(255,255,255,0.25); border-radius: 6px; color: #fff; padding: 4px 10px; cursor: pointer; font-size: 11px;">Tela Cheia</button>
        <button id="cerberus-btn-reload" tabindex="0" style="background: none; border: 1px solid rgba(255,255,255,0.25); border-radius: 6px; color: #fff; padding: 4px 10px; cursor: pointer; font-size: 11px;">Recarregar</button>
        <button id="cerberus-btn-app" tabindex="0" style="background: none; border: 1px solid rgba(255,255,255,0.25); border-radius: 6px; color: #fff; padding: 4px 10px; cursor: pointer; font-size: 11px;">Cerberus</button>
      \`;
      document.body.appendChild(bar);

      const footer = document.createElement('div');
      footer.id = 'cerberus-stream-footer';
      footer.style.cssText = 'position:fixed;bottom:0;left:0;right:0;z-index:9999999;display:none;align-items:center;justify-content:center;gap:18px;padding:8px 18px;background:rgba(12,12,16,0.92);border-top:1px solid rgba(255,255,255,0.14);color:#fff;font-size:12px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;backdrop-filter:blur(10px);';
      footer.innerHTML = \`
        <span><b style="color:#a855f7;">PS / Xbox</b> Barra de ferramentas</span>
        <span><b style="color:#a855f7;">Share / Create</b> Ocultar rodapé</span>
        <span><b style="color:#a855f7;">D-Pad + A</b> Navegar barra</span>
      \`;
      document.body.appendChild(footer);

      const buttons = [
        document.getElementById('cerberus-btn-fullscreen'),
        document.getElementById('cerberus-btn-reload'),
        document.getElementById('cerberus-btn-app'),
      ].filter(Boolean);

      let toolbarOpen = false;
      let footerVisible = false;
      let focusedIdx = 0;

      const applyButtonFocus = () => {
        buttons.forEach((btn, idx) => {
          if (!btn) return;
          if (toolbarOpen && idx === focusedIdx) {
            btn.style.outline = '2px solid #a855f7';
            btn.style.background = 'rgba(168,85,247,0.28)';
            btn.focus();
          } else {
            btn.style.outline = 'none';
            btn.style.background = 'none';
          }
        });
      };

      const setToolbarOpen = (open) => {
        toolbarOpen = open;
        bar.style.transform = open
          ? 'translateX(-50%) translateY(0)'
          : 'translateX(-50%) translateY(-100%)';
        if (open) {
          focusedIdx = 0;
          applyButtonFocus();
        } else {
          applyButtonFocus();
        }
      };

      const syncFullscreenVisibility = () => {
        const isFs = Boolean(document.fullscreenElement);
        if (isFs) {
          if (!toolbarOpen) bar.style.transform = 'translateX(-50%) translateY(-100%)';
          footer.style.display = footerVisible ? 'flex' : 'none';
        } else {
          bar.style.transform = toolbarOpen
            ? 'translateX(-50%) translateY(0)'
            : 'translateX(-50%) translateY(-80%)';
          footer.style.display = footerVisible ? 'flex' : 'none';
        }
      };

      document.addEventListener('fullscreenchange', () => {
        if (document.fullscreenElement) {
          footerVisible = false;
          toolbarOpen = false;
        }
        syncFullscreenVisibility();
      });

      document.getElementById('cerberus-btn-fullscreen')?.addEventListener('click', () => {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen();
        else document.exitFullscreen();
      });
      document.getElementById('cerberus-btn-reload')?.addEventListener('click', () => {
        window.location.reload();
      });
      document.getElementById('cerberus-btn-app')?.addEventListener('click', () => {
        console.log('__CERBERUS_SHARE__');
      });

      const prev = { guide: false, share: false, left: false, right: false, a: false, b: false };
      const pollGamepad = () => {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const pad = Array.from(pads).find((p) => p && p.connected);
        if (pad && pad.buttons) {
          const isDown = (i) => Boolean(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5));
          const guide = isDown(16) || isDown(12);
          const share = isDown(15) || isDown(17);
          const left = isDown(14);
          const right = isDown(15) && !share ? true : false;
          const a = isDown(0);
          const b = isDown(1);

          if (guide && !prev.guide) {
            setToolbarOpen(!toolbarOpen);
          }
          if (share && !prev.share) {
            if (document.fullscreenElement) {
              footerVisible = !footerVisible;
              syncFullscreenVisibility();
            } else {
              console.log('__CERBERUS_SHARE__');
            }
          }
          if (toolbarOpen) {
            if (left && !prev.left) {
              focusedIdx = (focusedIdx - 1 + buttons.length) % buttons.length;
              applyButtonFocus();
            }
            if (right && !prev.right) {
              focusedIdx = (focusedIdx + 1) % buttons.length;
              applyButtonFocus();
            }
            if (a && !prev.a && buttons[focusedIdx]) {
              buttons[focusedIdx].click();
            }
            if (b && !prev.b) {
              setToolbarOpen(false);
            }
          }

          prev.guide = guide;
          prev.share = share;
          prev.left = left;
          prev.right = right;
          prev.a = a;
          prev.b = b;
        }
        requestAnimationFrame(pollGamepad);
      };
      requestAnimationFrame(pollGamepad);
    })();
  `;

  win.webContents.executeJavaScript(overlayCode).catch(() => undefined);
}
