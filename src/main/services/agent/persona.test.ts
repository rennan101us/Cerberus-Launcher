import assert from "node:assert";
import { test } from "node:test";
import { buildSystemPrompt } from "./persona.js";

test("Persona: constrói prompt com trava de idioma pt-BR por padrão", () => {
  const prompt = buildSystemPrompt("pt-BR");

  assert.ok(prompt.includes("TRAVA DE IDIOMA ATIVA: Português do Brasil"));
  assert.ok(prompt.toUpperCase().includes("WEDNESDAY ADDAMS"));
  assert.ok(prompt.includes("Edgar Allan Poe"));
  assert.ok(prompt.includes("Cthulhu"));
});

test("Persona: constrói prompt com trava de idioma en-GB", () => {
  const prompt = buildSystemPrompt("en-GB", "Elden Ring", "Notas do chefe");

  assert.ok(prompt.includes("CURRENT LANGUAGE LOCK: British English"));
  assert.ok(prompt.includes("Elden Ring"));
  assert.ok(prompt.includes("Notas do chefe"));
});

test("Persona: proíbe emojis e exige respostas diretas sem downloads desnecessários", () => {
  const prompt = buildSystemPrompt("pt-BR");

  assert.ok(prompt.includes("PROIBIÇÃO ABSOLUTA DE EMOJIS E EMOTICONS"));
  assert.ok(prompt.includes("RESPOSTAS DIRETAS & SEM ENROLAÇÃO"));
  assert.ok(prompt.includes("PROIBIÇÃO DE OFERECER DOWNLOADS EM DICAS DE JOGO"));
});
