import assert from "node:assert/strict";
import { test } from "node:test";
import { hasCerberusVoiceSignal, resolveCerberusVoiceInput } from "./cerberus-voice-input.js";
import { createCerberusSpeechQueue, splitCerberusSpeech } from "../renderer/src/pages/chat-window/cerberus-speech-queue.js";

test("push-to-talk always forwards recorded audio and voice signal triggers at 2 frames", () => {
  assert.equal(hasCerberusVoiceSignal(1), false);
  assert.equal(hasCerberusVoiceSignal(2), true);
  assert.deepEqual(resolveCerberusVoiceInput({
    transcript: "",
    finalTranscript: "",
    requireWakeWord: false,
    hasVoiceSignal: false,
    hasLevelDetector: true,
    isPushToTalk: true,
  }), { text: "" });
  assert.deepEqual(resolveCerberusVoiceInput({
    transcript: "Sim",
    finalTranscript: "Sim",
    requireWakeWord: false,
    hasVoiceSignal: false,
    hasLevelDetector: true,
  }), { text: "Sim" });
});

test("detected voice signal reaches remote transcription even when browser speech returns empty", () => {
  const audio = {
    transcript: "", finalTranscript: "", requireWakeWord: false, hasVoiceSignal: true, hasLevelDetector: true,
  };
  assert.deepEqual(resolveCerberusVoiceInput({ ...audio, hasSpeechRecognizer: true }), { text: "" });
  assert.deepEqual(resolveCerberusVoiceInput({ ...audio, hasSpeechRecognizer: false }), { text: "" });
  assert.equal(resolveCerberusVoiceInput({ ...audio, hasVoiceSignal: false, hasSpeechRecognizer: true }), null);
});

test("continuous mode demands a final command addressed to Cerberus", () => {
  const input = (transcript: string, finalTranscript: string) => resolveCerberusVoiceInput({
    transcript, finalTranscript, requireWakeWord: true, hasVoiceSignal: true, hasLevelDetector: true,
  });
  assert.equal(input("", ""), null);
  assert.equal(input("O jogo está pronto.", "O jogo está pronto."), null);
  assert.deepEqual(input("Cerberus, cancela.", ""), { text: "cancela." });
  assert.deepEqual(input("Cerberus.", "Cerberus."), { text: "Oi Cerberus" });
  assert.deepEqual(input("Cerberus, cancela.", "Cerberus, cancela."), { text: "cancela." });
});

test("speech chunks preserve the entire reply", () => {
  const original = "O download chegou a 40%. " + "Ainda faltam dois minutos para concluir. ".repeat(40) + "Terminou.";
  const chunks = splitCerberusSpeech(original, "pt-BR");
  assert.ok(chunks.length > 2);
  assert.ok(chunks.every((chunk) => chunk.length <= 360));
  assert.equal(chunks.join(" "), original.trim());
});

test("splitCerberusSpeech does not break a sentence in half when there is no punctuation", () => {
  const sentence = "Para encontrar a espada lendária você precisa ir até a montanha mais alta do reino.";
  const chunks = splitCerberusSpeech(sentence, "pt-BR");
  assert.equal(chunks.length, 1, "Sentence without punctuation must remain a single chunk");
  assert.equal(chunks[0], sentence);
});

test("notifications play after a reply instead of interrupting it", async () => {
  const events: string[] = [];
  const queue = createCerberusSpeechQueue(() => events.push("idle"));
  let release: () => void = () => undefined;
  const reply = queue.enqueue(async () => {
    events.push("reply-start");
    await new Promise<void>((resolve) => { release = resolve; });
    events.push("reply-end");
  });
  const progress = queue.enqueue(async () => { events.push("progress"); });
  await Promise.resolve();
  assert.deepEqual(events, ["reply-start"]);
  release();
  await Promise.all([reply, progress]);
  assert.deepEqual(events, ["reply-start", "reply-end", "progress", "idle"]);
});

test("stopping speech cancels playback and drops queued statuses", async () => {
  const queue = createCerberusSpeechQueue(() => undefined);
  let stopped = false;
  let notified = false;
  const reply = queue.enqueue((signal) => new Promise<void>((resolve) => {
    signal.addEventListener("abort", () => {
      stopped = true;
      resolve();
    }, { once: true });
  }));
  const progress = queue.enqueue(async () => { notified = true; });
  await Promise.resolve();
  queue.stop();
  await Promise.all([reply, progress]);
  assert.equal(stopped, true);
  assert.equal(notified, false);
  assert.equal(queue.busy, false);
});
