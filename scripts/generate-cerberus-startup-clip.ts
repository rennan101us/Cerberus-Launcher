import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import WebSocket from "ws";
import {
  generateSecMsGecV2,
  generateMuid,
  TRUSTED_CLIENT_TOKEN,
  SEC_MS_GEC_VERSION,
} from "../src/main/services/agent/voice/edge-token.ts";

const VOICE = "fr-FR-VivienneMultilingualNeural";
const PITCH = process.argv[2] || "+12Hz";
const RATE = process.argv[3] || "+10%";
const TEXT = process.argv[4] || "ケルベロス・ランチャー！";
const OUTPUT_PATH = path.resolve(
  "src/renderer/src/assets/audio/cerberus-startup-jp.mp3"
);

function buildJapaneseStartupSsml(): string {
  return [
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">`,
    `<voice name="${VOICE}">`,
    `<prosody pitch="${PITCH}" rate="${RATE}">`,
    TEXT,
    `</prosody>`,
    `</voice>`,
    `</speak>`,
  ].join("");
}

function synthesizeEdgeBuffer(ssmlPayload: string): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const token = generateSecMsGecV2();
    const connId = randomUUID().replace(/-/g, "");
    const muid = generateMuid();
    const wsUrl = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&ConnectionId=${connId}&Sec-MS-GEC=${encodeURIComponent(token)}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

    const requestId = randomUUID().replace(/-/g, "");
    const audioChunks: Buffer[] = [];
    let isDone = false;

    const ws = new WebSocket(wsUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
        "Accept-Encoding": "gzip, deflate, br, zstd",
        "Accept-Language": "ja-JP,ja;q=0.9,en-US;q=0.8",
        Pragma: "no-cache",
        "Cache-Control": "no-cache",
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
        Cookie: `muid=${muid};`,
        "Sec-MS-GEC": token,
        "Sec-MS-GEC-Version": SEC_MS_GEC_VERSION,
      },
    });

    const timer = setTimeout(() => {
      if (!isDone) {
        isDone = true;
        try {
          ws.close();
        } catch {}
        reject(new Error("Edge-TTS timeout"));
      }
    }, 15000);

    ws.on("open", () => {
      const configMessage =
        `X-Timestamp:${Date.now()}\r\n` +
        `Content-Type:application/json;charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: {
                  sentenceBoundaryEnabled: "false",
                  wordBoundaryEnabled: "false",
                },
                outputFormat: "audio-24khz-48kbitrate-mono-mp3",
              },
            },
          },
        });
      ws.send(configMessage);

      const ssmlMessage =
        `X-RequestId:${requestId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${Date.now()}\r\n` +
        `Path:ssml\r\n\r\n` +
        ssmlPayload;
      ws.send(ssmlMessage);
    });

    ws.on("message", (data: WebSocket.Data, isBinary: boolean) => {
      if (isBinary && Buffer.isBuffer(data)) {
        const separator = Buffer.from("Path:audio\r\n");
        const index = data.indexOf(separator);
        if (index !== -1) {
          audioChunks.push(data.subarray(index + separator.length));
        }
      } else {
        const textMsg = data.toString();
        if (textMsg.includes("Path:turn.end")) {
          if (!isDone) {
            isDone = true;
            clearTimeout(timer);
            try {
              ws.close();
            } catch {}
            resolve(Buffer.concat(audioChunks));
          }
        }
      }
    });

    ws.on("error", (err) => {
      if (!isDone) {
        isDone = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    ws.on("close", () => {
      if (!isDone) {
        isDone = true;
        clearTimeout(timer);
        if (audioChunks.length > 0) {
          resolve(Buffer.concat(audioChunks));
        } else {
          reject(new Error("WebSocket closed before receiving audio"));
        }
      }
    });
  });
}

async function main() {
  const ssml = buildJapaneseStartupSsml();
  console.log("Synthesizing:", { voice: VOICE, pitch: PITCH, rate: RATE, text: TEXT });
  const buffer = await synthesizeEdgeBuffer(ssml);
  if (!buffer.length) {
    throw new Error("Received empty audio buffer");
  }
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, buffer);
  console.log(`Saved ${buffer.length} bytes to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error("Failed to generate Cerberus startup clip:", err);
  process.exit(1);
});
