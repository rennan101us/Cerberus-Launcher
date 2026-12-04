import { BrowserTabManagerImplLayer3 } from "./browser-tab-manager-layer-3";

export class BrowserTabManagerImplLayer4 extends BrowserTabManagerImplLayer3 {
  public sendInputEvent(
    event:
      | { type: "mouseMove"; x: number; y: number }
      | {
          type: "mouseDown";
          x: number;
          y: number;
          button?: "left" | "right" | "middle";
          clickCount?: number;
        }
      | {
          type: "mouseUp";
          x: number;
          y: number;
          button?: "left" | "right" | "middle";
          clickCount?: number;
        }
      | {
          type: "mouseClick";
          x: number;
          y: number;
          button?: "left" | "right" | "middle";
          clickCount?: number;
        }
      | {
          type: "mouseWheel";
          x: number;
          y: number;
          deltaX: number;
          deltaY: number;
        }
      | { type: "keyDown"; keyCode: string; modifiers?: string[] }
      | { type: "zoom"; delta: number }
      | { type: "insertText"; text: string }
      | { type: "hideCursor" }
      | { type: "directionalMove"; direction: "up" | "down" | "left" | "right" }
      | { type: "directionalActivate" }
      | { type: "clearDirectionalFocus" }
  ): void {
    if (!this.activeTabId) return;
    const tab = this.tabs.get(this.activeTabId);
    if (!tab || tab.view.webContents.isDestroyed()) return;
    const wc = tab.view.webContents;

    if (event.type === "hideCursor") {
      void wc
        .executeJavaScript(
          `(function(){
            var el = document.getElementById("__cerberus_bp_cursor");
            if (el) el.style.opacity = "0";
          })();`,
          true
        )
        .catch(() => {});
      return;
    }

    if (event.type === "mouseMove") {
      const x = Math.round(event.x);
      const y = Math.round(event.y);
      const zoomFactor = wc.getZoomFactor() || 1;
      const cssX = Math.round(x / zoomFactor);
      const cssY = Math.round(y / zoomFactor);
      wc.sendInputEvent({
        type: "mouseMove",
        x,
        y,
      });
      const now = Date.now();
      if (this.mouseMoveInFlight || now - this.lastMouseMoveJsAt < 32) {
        return;
      }
      this.mouseMoveInFlight = true;
      this.lastMouseMoveJsAt = now;
      void wc
        .executeJavaScript(
          `(function(){
            var hideStyle = document.getElementById("__cerberus_hide_os_cursor");
            if (!hideStyle) {
              hideStyle = document.createElement("style");
              hideStyle.id = "__cerberus_hide_os_cursor";
              hideStyle.textContent = "*, *::before, *::after { cursor: none !important; }";
              document.head ? document.head.appendChild(hideStyle) : document.documentElement.appendChild(hideStyle);
            }
            var el = document.getElementById("__cerberus_bp_cursor");
            if (!el) {
              el = document.createElement("div");
              el.id = "__cerberus_bp_cursor";
              el.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;width:18px;height:18px;border-radius:50%;border:2px solid #fff;background:rgba(168,85,247,0.78);box-shadow:0 0 10px rgba(0,0,0,0.65);transform:translate(-50%,-50%) scale(1);transition:opacity 0.15s ease,transform 0.1s ease,background 0.1s ease;";
              document.documentElement.appendChild(el);
              window.addEventListener("mousemove", function(ev){
                if (ev.isTrusted && (Math.abs(ev.movementX) > 2 || Math.abs(ev.movementY) > 2)) {
                  el.style.opacity = "0";
                  var hs = document.getElementById("__cerberus_hide_os_cursor");
                  if (hs) hs.remove();
                }
              }, { passive: true });
            }
            var target = document.elementFromPoint(${cssX}, ${cssY});
            var clickable = false;
            if (target) {
              var interactive = target.closest('a,button,input,select,textarea,summary,label,[role="button"],[role="link"],[onclick],[tabindex]');
              if (interactive) {
                clickable = true;
              } else {
                try { clickable = window.getComputedStyle(target).cursor === "pointer"; } catch(e) {}
              }
            }
            el.style.opacity = "1";
            el.style.left = "${cssX}px";
            el.style.top = "${cssY}px";
            el.style.transform = clickable ? "translate(-50%,-50%) scale(1.25)" : "translate(-50%,-50%) scale(1)";
            el.style.background = clickable ? "rgba(192,132,252,0.92)" : "rgba(168,85,247,0.78)";
          })();`,
          true
        )
        .catch(() => {})
        .finally(() => {
          this.mouseMoveInFlight = false;
        });
      return;
    }

    if (event.type === "mouseDown") {
      const x = Math.round(event.x);
      const y = Math.round(event.y);
      const button = event.button ?? "left";
      wc.focus();
      wc.sendInputEvent({ type: "mouseMove", x, y });
      wc.sendInputEvent({
        type: "mouseDown",
        x,
        y,
        button,
        clickCount: event.clickCount ?? 1,
      });
      return;
    }

    if (event.type === "mouseUp") {
      const x = Math.round(event.x);
      const y = Math.round(event.y);
      const button = event.button ?? "left";
      wc.sendInputEvent({
        type: "mouseUp",
        x,
        y,
        button,
        clickCount: event.clickCount ?? 1,
      });
      return;
    }

    if (event.type === "mouseClick") {
      if (wc.isDestroyed() || wc.isCrashed()) return;
      const x = Math.round(event.x);
      const y = Math.round(event.y);
      const button = event.button ?? "left";
      const clickCount = event.clickCount ?? 1;
      const tabId = tab.id;
      const request = ++this.clickFocusRequest;

      // Synthetic right-click via sendInputEvent on macOS WebContentsView can crash
      // Chromium (especially on 404/error pages). Emit the custom context-menu IPC
      // directly after safely inspecting the element under the virtual cursor.
      if (button === "right") {
        void (async () => {
          let linkURL = "";
          let srcURL = "";
          let selectionText = "";
          let isEditable = false;
          try {
            if (!wc.isDestroyed() && !wc.isCrashed()) {
              const info = await wc.executeJavaScript(
                `(function(){
                  var el = document.elementFromPoint(${x}, ${y});
                  var a = el && el.closest ? el.closest("a[href]") : null;
                  var img = el && el.tagName === "IMG" ? el : null;
                  var sel = window.getSelection ? String(window.getSelection()) : "";
                  var tag = el ? el.tagName : "";
                  var editable = Boolean(el && (tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable));
                  return {
                    linkURL: a ? a.href : "",
                    srcURL: img ? img.src : "",
                    selectionText: sel,
                    isEditable: editable
                  };
                })()`,
                true
              );
              if (info && typeof info === "object") {
                linkURL = typeof info.linkURL === "string" ? info.linkURL : "";
                srcURL = typeof info.srcURL === "string" ? info.srcURL : "";
                selectionText =
                  typeof info.selectionText === "string"
                    ? info.selectionText
                    : "";
                isEditable = Boolean(info.isEditable);
              }
            }
          } catch {
            // Error/404 or cross-origin page: open context menu with default actions
          }
          if (
            !this.mainWindow ||
            this.mainWindow.isDestroyed() ||
            wc.isDestroyed()
          ) {
            return;
          }
          const pageURL = (() => {
            try {
              return wc.getURL();
            } catch {
              return "";
            }
          })();
          this.mainWindow.webContents.send("on-browser-context-menu", {
            tabId,
            x,
            y,
            linkURL,
            srcURL,
            selectionText,
            isEditable,
            pageURL,
            canGoBack: wc.navigationHistory.canGoBack(),
            canGoForward: wc.navigationHistory.canGoForward(),
          });
        })();
        return;
      }

      try {
        wc.focus();
        wc.sendInputEvent({ type: "mouseMove", x, y });
      } catch {
        return;
      }
      setTimeout(() => {
        if (
          wc.isDestroyed() ||
          wc.isCrashed() ||
          request !== this.clickFocusRequest
        ) {
          return;
        }
        try {
          wc.sendInputEvent({ type: "mouseDown", x, y, button, clickCount });
        } catch {
          return;
        }
        setTimeout(() => {
          if (wc.isDestroyed() || wc.isCrashed()) return;
          try {
            wc.sendInputEvent({ type: "mouseUp", x, y, button, clickCount });
          } catch {
            return;
          }
          if (button === "left") {
            setTimeout(() => {
              if (!wc.isDestroyed() && !wc.isCrashed()) {
                void this.notifyEditableFocusIfNeeded(tabId, wc);
              }
            }, 40);
          }
        }, 25);
      }, 16);
      return;
    }

    if (event.type === "directionalMove") {
      const dir = event.direction;
      void wc
        .executeJavaScript(
          `(function(){
            var cursor = document.getElementById("__cerberus_bp_cursor");
            if (cursor) cursor.style.opacity = "0";
            var ring = document.getElementById("__cerberus_bp_focus_ring");
            if (!ring) {
              ring = document.createElement("div");
              ring.id = "__cerberus_bp_focus_ring";
              ring.style.cssText = "position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #c084fc;border-radius:8px;box-shadow:0 0 0 2px rgba(0,0,0,0.65),0 0 14px rgba(192,132,252,0.75);transition:all 0.08s ease;";
              document.documentElement.appendChild(ring);
            }
            var selector = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),summary,[role="button"],[role="link"],[tabindex]:not([tabindex="-1"])';
            var all = Array.from(document.querySelectorAll(selector)).filter(function(el){
              var r = el.getBoundingClientRect();
              if (r.width < 4 || r.height < 4) return false;
              var st = window.getComputedStyle(el);
              return st.visibility !== "hidden" && st.display !== "none" && st.opacity !== "0";
            });
            if (all.length === 0) return;
            var current = window.__cerberusBpFocusedEl;
            if (!current || !document.contains(current)) {
              var visible = all.find(function(el){
                var r = el.getBoundingClientRect();
                return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
              }) || all[0];
              current = visible;
            } else {
              var cr = current.getBoundingClientRect();
              var cx = cr.left + cr.width / 2;
              var cy = cr.top + cr.height / 2;
              var best = null;
              var bestScore = Infinity;
              for (var i = 0; i < all.length; i++) {
                var cand = all[i];
                if (cand === current) continue;
                var r = cand.getBoundingClientRect();
                var x = r.left + r.width / 2;
                var y = r.top + r.height / 2;
                var dx = x - cx;
                var dy = y - cy;
                if ("${dir}" === "up" && dy >= -4) continue;
                if ("${dir}" === "down" && dy <= 4) continue;
                if ("${dir}" === "left" && dx >= -4) continue;
                if ("${dir}" === "right" && dx <= 4) continue;
                var primary = ("${dir}" === "up" || "${dir}" === "down") ? Math.abs(dy) : Math.abs(dx);
                var secondary = ("${dir}" === "up" || "${dir}" === "down") ? Math.abs(dx) : Math.abs(dy);
                var score = primary + secondary * 2.5;
                if (score < bestScore) { bestScore = score; best = cand; }
              }
              if (best) current = best;
            }
            window.__cerberusBpFocusedEl = current;
            try { current.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }); } catch(e) {}
            try { current.focus({ preventScroll: true }); } catch(e) {}
            var fr = current.getBoundingClientRect();
            ring.style.display = "block";
            ring.style.left = Math.max(0, fr.left - 3) + "px";
            ring.style.top = Math.max(0, fr.top - 3) + "px";
            ring.style.width = (fr.width + 6) + "px";
            ring.style.height = (fr.height + 6) + "px";
          })();`,
          true
        )
        .catch(() => {});
      return;
    }

    if (event.type === "directionalActivate") {
      const tabId = tab.id;
      wc.focus();
      void wc
        .executeJavaScript(
          `(function(){
            var el = window.__cerberusBpFocusedEl || document.activeElement;
            if (!el) return;
            try { el.focus(); } catch(e) {}
            try { el.click(); } catch(e) {}
          })();`,
          true
        )
        .then(() => {
          setTimeout(() => {
            void this.notifyEditableFocusIfNeeded(tabId, wc);
          }, 40);
        })
        .catch(() => {});
      return;
    }

    if (event.type === "clearDirectionalFocus") {
      void wc
        .executeJavaScript(
          `(function(){
            window.__cerberusBpFocusedEl = null;
            var ring = document.getElementById("__cerberus_bp_focus_ring");
            if (ring) ring.style.display = "none";
          })();`,
          true
        )
        .catch(() => {});
      return;
    }

    if (event.type === "mouseWheel") {
      wc.sendInputEvent({
        type: "mouseWheel",
        x: Math.round(event.x),
        y: Math.round(event.y),
        deltaX: Math.round(event.deltaX),
        deltaY: Math.round(event.deltaY),
        canScroll: true,
      });
      return;
    }

    if (event.type === "keyDown" && event.keyCode) {
      wc.sendInputEvent({ type: "keyDown", keyCode: event.keyCode });
      wc.sendInputEvent({ type: "keyUp", keyCode: event.keyCode });
      return;
    }

    if (event.type === "zoom") {
      const current = wc.getZoomLevel();
      const next = Math.max(-3, Math.min(4, current + event.delta));
      wc.setZoomLevel(next);
      return;
    }

    if (event.type === "insertText" && event.text) {
      wc.focus();
      void wc.insertText(event.text).catch(() => {});
      return;
    }

    if (
      (event as { type: string }).type === "setEditableValue" &&
      typeof (event as { text?: string }).text === "string"
    ) {
      const payload = event as unknown as { text: string; submit?: boolean };
      const encodedText = JSON.stringify(payload.text);
      wc.focus();
      void wc
        .executeJavaScript(
          `(function(){
            var el = document.activeElement || window.__cerberusBpFocusedEl;
            if (!el) return false;
            try { el.focus(); } catch(e) {}
            var tag = (el.tagName || "").toUpperCase();
            if (tag === "INPUT" || tag === "TEXTAREA") {
              var proto = tag === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
              var desc = Object.getOwnPropertyDescriptor(proto, "value");
              if (desc && desc.set) desc.set.call(el, ${encodedText});
              else el.value = ${encodedText};
              el.dispatchEvent(new Event("input", { bubbles: true }));
              el.dispatchEvent(new Event("change", { bubbles: true }));
              return true;
            }
            if (el.isContentEditable) {
              el.textContent = ${encodedText};
              el.dispatchEvent(new Event("input", { bubbles: true }));
              return true;
            }
            return false;
          })();`,
          true
        )
        .then((applied) => {
          if (!applied && payload.text) {
            void wc.insertText(payload.text).catch(() => {});
          }
        })
        .catch(() => {
          if (payload.text) void wc.insertText(payload.text).catch(() => {});
        });
      return;
    }

    if ((event as { type: string }).type === "setCursorHidden") {
      const hidden = Boolean((event as unknown as { hidden?: boolean }).hidden);
      const wcId = wc.id;
      const existingKey = this.cursorCssKeyByWcId.get(wcId);
      if (hidden && !existingKey) {
        void wc
          .insertCSS("*, *::before, *::after { cursor: none !important; }")
          .then((key) => {
            this.cursorCssKeyByWcId.set(wcId, key);
          })
          .catch(() => {});
      } else if (!hidden && existingKey) {
        this.cursorCssKeyByWcId.delete(wcId);
        void wc.removeInsertedCSS(existingKey).catch(() => {});
        void wc
          .executeJavaScript(
            `var hs = document.getElementById("__cerberus_hide_os_cursor"); if (hs) hs.remove();`,
            true
          )
          .catch(() => {});
      }
    }
  }
}
