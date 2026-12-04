import assert from "node:assert";
import { test } from "node:test";
import { BilingualSpeechFormatter } from "./bilingual-speech-formatter.js";

test("BilingualSpeechFormatter: limpa markdown, links, rodapés de fontes e normaliza siglas", () => {
  const raw =
    "## Guia de Performance\n" +
    "Rode [Cyberpunk 2077](https://store.steampowered.com) a **60 FPS** no `macOS` usando *CrossOver*!\n" +
    "- Passo 1: Ativar D3DMetal\n" +
    "- Passo 2: Usar msync\n\n" +
    "🔍 *Fontes no Google:* [Guia Mac](https://google.com)";

  const clean = BilingualSpeechFormatter.cleanForSpeech(raw, "pt-BR");

  assert.ok(!clean.includes("##"), "Não deve conter cabeçalhos markdown");
  assert.ok(!clean.includes("https://"), "Não deve conter URLs brutas");
  assert.ok(!clean.includes("Fontes no Google"), "Não deve ler rodapé de fontes");
  assert.ok(!clean.includes("**"), "Não deve conter asteriscos de negrito");
  assert.ok(!clean.includes("`"), "Não deve conter crases de código");
  assert.ok(clean.includes("quadros por segundo"), "Deve expandir FPS");
  assert.ok(clean.includes("dois mil e setenta e sete"), "Deve expandir 2077");
  assert.ok(clean.includes("Sáiber-pânk"), "Deve adaptar pronúncia em inglês de Cyberpunk");
  assert.ok(clean.includes("Cróss-Ôver"), "Deve adaptar pronúncia em inglês de CrossOver");
});

test("BilingualSpeechFormatter: adapta fonética de palavras em inglês para a Cerberus Voice (Vivienne)", () => {
  const text = "Eu recomendo jogar Elden Ring e God of War na Steam com Ray Tracing.";
  const ssml = BilingualSpeechFormatter.formatBilingualSsml(
    text,
    "fr-FR-VivienneMultilingualNeural",
    "pt-BR",
    "+5Hz",
    "+5%"
  );

  assert.ok(ssml.includes('<speak version="1.0"'), "Deve abrir tag speak");
  assert.ok(ssml.includes('name="fr-FR-VivienneMultilingualNeural"'), "Deve configurar a voz Vivienne");
  assert.ok(!ssml.includes("<lang "), "Não deve conter tag <lang> que quebra o WebSocket do Edge");
  assert.ok(ssml.includes("Élden Ríng"), "Deve adaptar fonética de Elden Ring");
  assert.ok(ssml.includes("Gód óv Uór"), "Deve adaptar fonética de God of War");
  assert.ok(ssml.includes("Stím"), "Deve adaptar fonética de Steam");
});

test("BilingualSpeechFormatter: splitIntoChunks preserva 100% de textos longos sem cortar após 3 frases", () => {
  const text =
    "Frase número um. Frase número dois. Frase número três. " +
    "Frase número quatro. Frase número cinco. Frase número seis.";
  const chunks = BilingualSpeechFormatter.splitIntoChunks(text, 1600);
  const joined = chunks.join(" ");

  assert.ok(joined.includes("Frase número um"), "Deve incluir início");
  assert.ok(joined.includes("Frase número quatro"), "Não deve cortar após a 3ª frase");
  assert.ok(joined.includes("Frase número seis"), "Deve incluir até a última frase");
});

test("BilingualSpeechFormatter: pronuncia Cerberus como Cérberos e download como dáun-lôude", () => {
  const raw = "Olá, eu sou a Cerberus! Iniciando o download na fila de downloads.";
  const clean = BilingualSpeechFormatter.cleanForSpeech(raw, "pt-BR");

  assert.ok(clean.includes("Cérberos"), "Deve pronunciar Cerberus como Cérberos");
  assert.ok(clean.includes("dáun-lôude"), "Deve pronunciar download como dáun-lôude (e não downloado)");
  assert.ok(clean.includes("dáun-lôudes"), "Deve pronunciar downloads no plural como dáun-lôudes");
});

test("BilingualSpeechFormatter: remove emojis e emoticons para não vocalizar símbolos", () => {
  const raw = "Que vitória incrível! 🎮⚔️💀 Fale comigo depois :) ou me chame :D ;) <3";
  const clean = BilingualSpeechFormatter.cleanForSpeech(raw, "pt-BR");

  assert.ok(!clean.includes(":)"), "Não deve conter :)");
  assert.ok(!clean.includes(":D"), "Não deve conter :D");
  assert.ok(!clean.includes(";)"), "Não deve conter ;)");
  assert.ok(!clean.includes("<3"), "Não deve conter <3");
  assert.ok(!clean.includes("🎮"), "Não deve conter emoji de videogame");
  assert.ok(!clean.includes("⚔️"), "Não deve conter emoji de espada");
  assert.ok(!clean.includes("💀"), "Não deve conter emoji de caveira");
  assert.ok(clean.includes("Que vitória incrível!"), "Deve manter o texto intacto");
});

test("BilingualSpeechFormatter: adapta fonética de classes, raças, cidades e personagens em inglês", () => {
  const raw =
    "O Jarl de Whiterun convocou o Knight e o Rogue para enfrentar Malenia em Leyndell, " +
    "enquanto Geralt e Arthur Morgan exploram Midgar com a raça Tiefling.";
  const clean = BilingualSpeechFormatter.cleanForSpeech(raw, "pt-BR");

  assert.ok(clean.includes("Iárl"), "Jarl -> Iárl");
  assert.ok(clean.includes("Uáiteran"), "Whiterun -> Uáiteran");
  assert.ok(clean.includes("Náit"), "Knight -> Náit");
  assert.ok(clean.includes("Rôugu"), "Rogue -> Rôugu");
  assert.ok(clean.includes("Malênia"), "Malenia -> Malênia");
  assert.ok(clean.includes("Lêindol"), "Leyndell -> Lêindol");
  assert.ok(clean.includes("Gué-ralt"), "Geralt -> Gué-ralt");
  assert.ok(clean.includes("Ártur Mórgan"), "Arthur Morgan -> Ártur Mórgan");
  assert.ok(clean.includes("Míd-gar"), "Midgar -> Míd-gar");
  assert.ok(clean.includes("Tífling"), "Tiefling -> Tífling");
});
