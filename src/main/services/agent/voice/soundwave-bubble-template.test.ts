import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSoundwaveBubbleHtml } from "./soundwave-bubble-template.js";

describe("buildSoundwaveBubbleHtml", () => {
  it("renders stacked scrollable notification speech bubbles with mark-all-read and per-item delete", () => {
    const html = buildSoundwaveBubbleHtml({
      accentColor: "#16b195",
      facingRight: false,
      scale: 1,
      notificationsOpen: true,
      notifications: [
        {
          id: "n1",
          title: "Download concluído",
          description: "Hades II pronto para jogar",
          isRead: false,
          createdAt: new Date().toISOString(),
        },
        {
          id: "n2",
          title: "Atualização",
          description: "Nova versão disponível",
          isRead: true,
          createdAt: new Date().toISOString(),
        },
      ],
      toasts: [],
    });

    assert.match(html, /sw-scroll-stack/);
    assert.match(html, /mark-all-read/);
    assert.match(html, /delete-notif/);
    assert.match(html, /Download concluído/);
    assert.match(html, /sw-speech-bubble--tail/);
  });

  it("renders ephemeral toast speech bubbles with fade-out animation", () => {
    const html = buildSoundwaveBubbleHtml({
      accentColor: "#16b195",
      facingRight: true,
      scale: 1,
      notificationsOpen: false,
      notifications: [],
      toasts: [
        {
          id: "t1",
          title: "Configuração salva",
          description: "Blood Wine atualizado",
          variant: "success",
          createdAt: Date.now(),
          durationMs: 4000,
          fadeMs: 1100,
        },
      ],
    });

    assert.match(html, /sw-toast-bubble/);
    assert.match(html, /sw-toast-fade/);
    assert.match(html, /Configuração salva/);
  });
});
