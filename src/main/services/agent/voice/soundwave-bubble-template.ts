export interface SoundwaveNotificationItem {
  id: string;
  title: string;
  description?: string | null;
  url?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface SoundwaveToastBubble {
  id: string;
  title: string;
  description?: string;
  variant: "success" | "error" | "warning" | "info";
  createdAt: number;
  durationMs: number;
  fadeMs: number;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "agora";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

function variantBorderColor(variant: SoundwaveToastBubble["variant"], accent: string): string {
  if (variant === "error") return "#ef4444";
  if (variant === "warning") return "#f59e0b";
  if (variant === "success") return "#10b981";
  return accent;
}

export function buildSoundwaveBubbleHtml(options: {
  accentColor: string;
  facingRight: boolean;
  scale: number;
  notificationsOpen: boolean;
  notifications: SoundwaveNotificationItem[];
  toasts: SoundwaveToastBubble[];
}): string {
  const {
    accentColor,
    facingRight,
    scale,
    notificationsOpen,
    notifications,
    toasts,
  } = options;
  const safeAccent = accentColor || "#16b195";
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const tailSide = facingRight ? "left" : "right";
  const alignItems = facingRight ? "flex-start" : "flex-end";
  const s = Math.max(0.8, Math.min(1.45, scale));

  const renderToastBubbles = () => {
    const now = Date.now();
    return toasts
      .map((toast, idx) => {
        const elapsed = Math.max(0, now - toast.createdAt);
        const remaining = Math.max(200, toast.durationMs - elapsed);
        const fadeDelay = Math.max(0, remaining - toast.fadeMs);
        const borderHex = variantBorderColor(toast.variant, safeAccent);
        const isBottomTail = !notificationsOpen && idx === toasts.length - 1;
        return `
          <div
            class="sw-speech-bubble sw-toast-bubble ${isBottomTail ? "sw-speech-bubble--tail" : ""}"
            style="--bubble-border:${borderHex};--fade-delay:${fadeDelay}ms;--fade-dur:${toast.fadeMs}ms;"
            data-toast-id="${escapeHtml(toast.id)}"
            onclick="window.__swSend({type:'dismiss-toast',id:'${escapeHtml(toast.id)}'})"
          >
            <span class="sw-dot" style="background:${borderHex}"></span>
            <div class="sw-bubble-body">
              <div class="sw-bubble-title">${escapeHtml(toast.title)}</div>
              ${toast.description ? `<div class="sw-bubble-desc">${escapeHtml(toast.description)}</div>` : ""}
            </div>
          </div>`;
      })
      .join("");
  };

  const renderNotificationsSection = () => {
    if (!notificationsOpen) return "";
    const itemsHtml =
      notifications.length === 0
        ? `<div class="sw-speech-bubble sw-speech-bubble--tail sw-empty">
             <div class="sw-bubble-title">Nenhuma notificação</div>
             <div class="sw-bubble-desc">Quando algo novo acontecer, eu te aviso aqui!</div>
           </div>`
        : notifications
            .map((notif, idx) => {
              const isBottomTail = idx === notifications.length - 1;
              const unreadCls = notif.isRead ? "sw-notif--read" : "sw-notif--unread";
              const safeId = escapeHtml(notif.id);
              const safeUrl = notif.url ? escapeHtml(notif.url) : "";
              return `
                <div
                  class="sw-speech-bubble sw-notif-bubble ${unreadCls} ${isBottomTail ? "sw-speech-bubble--tail" : ""}"
                  onclick="window.__swSend({type:'open-notif',id:'${safeId}',url:'${safeUrl}'})"
                >
                  ${!notif.isRead ? `<span class="sw-unread-dot"></span>` : ""}
                  <div class="sw-bubble-body">
                    <div class="sw-bubble-meta">
                      <span class="sw-bubble-title">${escapeHtml(notif.title)}</span>
                      <span class="sw-bubble-time">${formatRelativeTime(notif.createdAt)}</span>
                    </div>
                    ${notif.description ? `<div class="sw-bubble-desc">${escapeHtml(notif.description)}</div>` : ""}
                  </div>
                  <button
                    class="sw-del-btn"
                    title="Apagar notificação"
                    onclick="event.stopPropagation();window.__swSend({type:'delete-notif',id:'${safeId}'})"
                  >✕</button>
                </div>`;
            })
            .join("");

    return `
      <div class="sw-notif-toolbar">
        <span class="sw-toolbar-title">Cerberus • Notificações${unreadCount > 0 ? ` (${unreadCount})` : ""}</span>
        <div class="sw-toolbar-actions">
          ${
            unreadCount > 0
              ? `<button class="sw-tool-btn" onclick="window.__swSend({type:'mark-all-read'})">Marcar lidas</button>`
              : ""
          }
          <button class="sw-tool-btn sw-tool-btn--icon" title="Fechar" onclick="window.__swSend({type:'close-notifs'})">✕</button>
        </div>
      </div>
      <div class="sw-scroll-stack" id="notifStack">${itemsHtml}</div>`;
  };

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
  html, body {
    width: 100%; height: 100%; overflow: hidden;
    background: transparent !important;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #fff;
  }
  .sw-root {
    width: 100%; min-height: 100%;
    display: flex; flex-direction: column;
    justify-content: flex-end; align-items: ${alignItems};
    gap: 8px; padding: 10px 10px 18px;
  }
  .sw-notif-toolbar {
    width: 100%; display: flex; align-items: center; justify-content: space-between;
    gap: 8px; padding: 6px 10px; border-radius: 12px;
    background: rgba(16, 16, 22, 0.94);
    border: 1px solid color-mix(in srgb, ${safeAccent} 36%, rgba(255,255,255,0.14));
    box-shadow: 0 8px 20px rgba(0,0,0,0.45);
    backdrop-filter: blur(14px);
    flex-shrink: 0;
  }
  .sw-toolbar-title { font-size: ${(11.5 * s).toFixed(1)}px; font-weight: 700; color: rgba(255,255,255,0.92); }
  .sw-toolbar-actions { display: flex; align-items: center; gap: 6px; }
  .sw-tool-btn {
    border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.08);
    color: #fff; font-size: ${(10.5 * s).toFixed(1)}px; font-weight: 600;
    padding: 3px 8px; border-radius: 8px; cursor: pointer;
    transition: background 0.15s ease;
  }
  .sw-tool-btn:hover { background: color-mix(in srgb, ${safeAccent} 32%, rgba(255,255,255,0.14)); }
  .sw-tool-btn--icon { padding: 3px 7px; }
  .sw-scroll-stack {
    width: 100%; max-height: 100%; overflow-y: auto; overflow-x: hidden;
    display: flex; flex-direction: column; gap: 8px;
    padding: 2px 2px 10px;
    scrollbar-width: thin;
    scrollbar-color: rgba(255,255,255,0.28) transparent;
  }
  .sw-scroll-stack::-webkit-scrollbar { width: 5px; }
  .sw-scroll-stack::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,0.28); border-radius: 999px;
  }
  .sw-toast-stack {
    width: 100%; display: flex; flex-direction: column; gap: 7px;
    align-items: ${alignItems}; flex-shrink: 0;
  }
  .sw-speech-bubble {
    position: relative; width: 100%;
    display: flex; align-items: flex-start; gap: 8px;
    padding: ${Math.round(9 * s)}px ${Math.round(12 * s)}px;
    border-radius: 14px;
    border-bottom-${tailSide}-radius: 5px;
    background: rgba(16, 17, 24, 0.95);
    border: 1px solid color-mix(in srgb, var(--bubble-border, ${safeAccent}) 42%, rgba(255,255,255,0.14));
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.52);
    backdrop-filter: blur(14px);
    cursor: pointer;
    animation: sw-bubble-pop 0.2s ease-out;
  }
  .sw-speech-bubble--tail::after {
    content: "";
    position: absolute;
    bottom: -7px;
    ${tailSide}: 20px;
    width: 12px; height: 12px;
    background: rgba(16, 17, 24, 0.95);
    border-right: 1px solid color-mix(in srgb, var(--bubble-border, ${safeAccent}) 42%, rgba(255,255,255,0.14));
    border-bottom: 1px solid color-mix(in srgb, var(--bubble-border, ${safeAccent}) 42%, rgba(255,255,255,0.14));
    transform: rotate(45deg);
    pointer-events: none;
  }
  .sw-notif--read { opacity: 0.72; }
  .sw-notif--unread {
    --bubble-border: ${safeAccent};
    background: rgba(20, 22, 32, 0.97);
  }
  .sw-toast-bubble {
    animation: sw-bubble-pop 0.2s ease-out, sw-toast-fade var(--fade-dur, 1100ms) ease-out var(--fade-delay, 2200ms) forwards;
  }
  .sw-dot, .sw-unread-dot {
    width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; margin-top: 4px;
  }
  .sw-unread-dot { background: #ef4444; box-shadow: 0 0 8px rgba(239, 68, 68, 0.75); }
  .sw-bubble-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .sw-bubble-meta { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
  .sw-bubble-title {
    font-size: ${(12.2 * s).toFixed(1)}px; font-weight: 700; line-height: 1.25; color: #fff;
    word-break: break-word;
  }
  .sw-bubble-time { font-size: ${(10 * s).toFixed(1)}px; color: rgba(255,255,255,0.48); flex-shrink: 0; }
  .sw-bubble-desc {
    font-size: ${(11.2 * s).toFixed(1)}px; line-height: 1.32; color: rgba(255,255,255,0.78);
    word-break: break-word;
  }
  .sw-del-btn {
    width: 22px; height: 22px; border-radius: 6px; border: none;
    background: transparent; color: rgba(255,255,255,0.5);
    font-size: 12px; cursor: pointer; flex-shrink: 0;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .sw-del-btn:hover { background: rgba(239, 68, 68, 0.22); color: #fca5a5; }
  .sw-empty { flex-direction: column; cursor: default; }
  @keyframes sw-bubble-pop {
    from { opacity: 0; transform: translateY(8px) scale(0.96); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes sw-toast-fade {
    from { opacity: 1; transform: translateY(0) scale(1); }
    to { opacity: 0; transform: translateY(-6px) scale(0.97); }
  }
</style>
</head>
<body>
  <div class="sw-root" id="swRoot">
    ${toasts.length > 0 ? `<div class="sw-toast-stack">${renderToastBubbles()}</div>` : ""}
    ${renderNotificationsSection()}
  </div>
  <script>
    window.__swSend = function(payload) {
      document.title = "__SW_BUBBLE_ACT__:" + Date.now() + ":" + JSON.stringify(payload);
    };
    (function() {
      function reportHeight() {
        var root = document.getElementById("swRoot");
        if (!root) return;
        var h = Math.ceil(root.scrollHeight + 8);
        if (h > 40) {
          document.title = "__SW_BUBBLE_RESIZE__:" + Date.now() + ":" + h;
        }
      }
      requestAnimationFrame(function() {
        requestAnimationFrame(reportHeight);
      });
    })();
  </script>
</body>
</html>`;
}
