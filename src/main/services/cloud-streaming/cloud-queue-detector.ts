export const QUEUE_MESSAGE_PREFIX = "__CERBERUS_QUEUE_MSG__:";

export interface QueueDetectionResult {
  type: "queue-update" | "stream-ready";
  queuePosition?: number | null;
  estimatedWaitMinutes?: number | null;
  rawStatusText?: string;
  isReady?: boolean;
}

export function parseQueueConsoleMessage(message: string): QueueDetectionResult | null {
  if (!message.startsWith(QUEUE_MESSAGE_PREFIX)) return null;
  try {
    const raw = message.slice(QUEUE_MESSAGE_PREFIX.length);
    const parsed = JSON.parse(raw);
    return parsed as QueueDetectionResult;
  } catch {
    return null;
  }
}

export function generateQueueDetectorScript(): string {
  return `
    (function() {
      if (window.__cerberus_queue_detector_injected) return;
      window.__cerberus_queue_detector_injected = true;

      const PREFIX = "${QUEUE_MESSAGE_PREFIX}";
      function send(payload) {
        try {
          console.log(PREFIX + JSON.stringify(payload));
        } catch (_) {}
      }

      // Hook fetch for background session/provisioning payloads
      try {
        const originalFetch = window.fetch;
        window.fetch = async function(...args) {
          const res = await originalFetch.apply(this, args);
          try {
            const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
            if (url.includes('/titles/') || url.includes('/sessions/') || url.includes('gssv') || url.includes('queue')) {
              const clone = res.clone();
              clone.json().then(data => {
                if (data && typeof data === 'object') {
                  const pos = data.queuePosition ?? data.positionInQueue ?? data.position ?? null;
                  const waitSec = data.estimatedWaitTimeInSeconds ?? data.estimatedWaitTime ?? data.waitTime ?? null;
                  const state = String(data.state || data.status || '');
                  if (pos != null || waitSec != null || /queue|wait/i.test(state)) {
                    send({
                      type: 'queue-update',
                      queuePosition: typeof pos === 'number' ? pos : null,
                      estimatedWaitMinutes: waitSec ? Math.ceil(Number(waitSec) / 60) : null,
                      rawStatusText: state || undefined,
                    });
                  }
                }
              }).catch(() => {});
            }
          } catch (_) {}
          return res;
        };
      } catch (_) {}

      // Polling do DOM para detectar fila visual e início de vídeo
      function inspectDOM() {
        // Se já houver vídeo reproduzindo, o jogo começou!
        const videos = document.querySelectorAll('video');
        for (const v of videos) {
          if (v && v.readyState >= 2 && !v.paused && v.videoWidth > 0) {
            send({ type: 'stream-ready', isReady: true });
            return;
          }
        }

        const bodyText = document.body ? document.body.innerText || '' : '';
        const isQueue = /fila|aguarde sua vez|esperando|espera estimado|waiting in line|in queue|wait time|queue/i.test(bodyText);

        if (isQueue) {
          let pos = null;
          let minutes = null;

          // 1. Extração de posição (#X ou "X pessoas na sua frente" ou "posição X")
          const posMatch = bodyText.match(/(?:fila|posição|lugar|position|ahead of you|na sua frente|sua vez)[^0-9]{0,20}([0-9]+)/i) ||
                           bodyText.match(/#([0-9]+)/);
          if (posMatch && posMatch[1]) {
            pos = parseInt(posMatch[1], 10);
          }

          // 2. Extração de tempo estimado ("X minutos", "X min", "X minutes")
          const timeMatch = bodyText.match(/([0-9]+)\s*(?:minutos|minuto|minutes|minute|min\b)/i);
          if (timeMatch && timeMatch[1]) {
            minutes = parseInt(timeMatch[1], 10);
          }

          let rawStatusText = 'Aguardando na fila...';
          if (pos != null && minutes != null) {
            rawStatusText = 'Lugar #' + pos + ' (' + (pos > 1 ? (pos - 1) + ' na frente' : 'Próximo') + ') • ~' + minutes + ' min';
          } else if (pos != null) {
            rawStatusText = 'Lugar #' + pos + (pos > 1 ? ' (' + (pos - 1) + ' na sua frente)' : ' • Você é o próximo!');
          } else if (minutes != null) {
            rawStatusText = 'Tempo de espera estimado: ~' + minutes + ' min';
          }

          send({
            type: 'queue-update',
            queuePosition: pos,
            estimatedWaitMinutes: minutes,
            rawStatusText: rawStatusText,
          });
        }
      }

      setInterval(inspectDOM, 2500);
      setTimeout(inspectDOM, 1000);
    })();
  `;
}
