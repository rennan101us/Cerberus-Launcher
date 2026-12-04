import assert from "node:assert";
import { test } from "node:test";
import { EdgeTtsService, CERBERUS_VOICE_PRESET } from "./edge-tts-service.js";
import { generateSecMsGecV2 } from "./edge-token.js";

test("EdgeToken: gera token Sec-MS-GEC v2 no formato <16-hex>-<64-hex>", () => {
  const token = generateSecMsGecV2(1700000000);
  assert.strictEqual(
    token,
    "2CD23A2CA0B2595A-F3C846C370E05F9CC83ACC5F995C5F5D87A4D0F14CE8936A0F902E64099E38A2"
  );
});

test("EdgeTtsService: limpa markdown e links mantendo texto limpo", () => {
  const raw =
    "Você pode ver a [Biblioteca Cerberus](cerberus://library) agora!\n* Jogo 1\n* Jogo 2\nMais em https://cerberus.gg";
  const cleaned = EdgeTtsService.cleanTextForSpeech(raw);

  assert.ok(!cleaned.includes("cerberus://library"));
  assert.ok(!cleaned.includes("https://cerberus.gg"));
  assert.ok(cleaned.includes("Biblioteca Cerberus") || cleaned.includes("Biblioteca Cérberos"));
  assert.ok(cleaned.includes("Jogo 1"));
  assert.ok(cleaned.includes("Jogo 2"));
});

test("EdgeTtsService: configura exclusivamente a Vivienne como 'Cerberus Voice'", () => {
  assert.strictEqual(CERBERUS_VOICE_PRESET.label, "Cerberus Voice");
  assert.strictEqual(CERBERUS_VOICE_PRESET.voice, "fr-FR-VivienneMultilingualNeural");

  const cfg = EdgeTtsService.getVoiceConfig("pt-BR");
  assert.strictEqual(cfg.name, "Cerberus Voice");
  assert.strictEqual(cfg.voice, "fr-FR-VivienneMultilingualNeural");
});

test("EdgeTtsService: sintetiza frase com jogos em inglês na Cerberus Voice (Vivienne MP3)", async () => {
  const sampleText =
    "Oi! Eu sou a Cerberus! Tô super pronta pra rodar Elden Ring, God of War e Cyberpunk 2077 no seu Mac!";
  const audioUri = await EdgeTtsService.synthesizeSpeech(sampleText, {
    language: "pt-BR",
  });
  assert.ok(
    audioUri.startsWith("data:audio/mp3;base64,"),
    "Deve retornar MP3 neural real da Vivienne (Cerberus Voice)"
  );
  assert.ok(audioUri.length > 5000);
});
