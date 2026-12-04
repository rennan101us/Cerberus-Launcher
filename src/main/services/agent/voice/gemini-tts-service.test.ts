import assert from "node:assert";
import { test } from "node:test";
import { GeminiTtsService } from "./gemini-tts-service.js";

test("GeminiTtsService: mapeia personas para vozes neurais de estúdio do Google", () => {
  assert.strictEqual(GeminiTtsService.getGeminiVoice("jovem_adulta"), "Aoede");
  assert.strictEqual(GeminiTtsService.getGeminiVoice("adolescente"), "Leda");
  assert.strictEqual(GeminiTtsService.getGeminiVoice("madura"), "Kore");
});

test("GeminiTtsService: pcmToWav gera cabeçalho RIFF/WAVE válido de 44 bytes", () => {
  const dummyPcm = Buffer.alloc(48000); // 1 segundo de silêncio a 24kHz 16-bit mono
  const wav = GeminiTtsService.pcmToWav(dummyPcm, 24000, 1, 16);

  assert.strictEqual(wav.length, 44 + 48000);
  assert.strictEqual(wav.subarray(0, 4).toString(), "RIFF");
  assert.strictEqual(wav.subarray(8, 12).toString(), "WAVE");
  assert.strictEqual(wav.subarray(12, 16).toString(), "fmt ");
  assert.strictEqual(wav.readUInt16LE(20), 1); // PCM format
  assert.strictEqual(wav.readUInt16LE(22), 1); // 1 canal (mono)
  assert.strictEqual(wav.readUInt32LE(24), 24000); // 24000 Hz sample rate
  assert.strictEqual(wav.subarray(36, 40).toString(), "data");
  assert.strictEqual(wav.readUInt32LE(40), 48000); // Tamanho dos dados de áudio
});

test("GeminiTtsService: retorna vazio com segurança quando a chave da API for inválida ou não responder", async () => {
  const result = await GeminiTtsService.synthesizeSpeech("Teste de fala", "dummy-invalid-key");
  assert.strictEqual(result, "");
});
