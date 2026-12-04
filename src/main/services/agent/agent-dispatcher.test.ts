import assert from "node:assert";
import { test } from "node:test";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { CerberusAgentDispatcher } from "./agent-dispatcher.js";
import { CerberusBrainSnapshotService } from "./brain/cerberus-brain-snapshot.js";
import { SecondBrainManager } from "./brain/second-brain-manager.js";
import { placeAgentReply } from "../../../renderer/src/pages/chat-window/place-agent-reply.js";
import { CerberusLauncherActions } from "./tools/cerberus-launcher-actions.js";

test("CerberusAgentDispatcher: inicializa com configurações padrão e atualiza", () => {
  const dispatcher = new CerberusAgentDispatcher({
    language: "pt-BR",
    googleApiKeys: ["test-google-key"],
  });

  const config = dispatcher.getConfig();
  assert.strictEqual(config.language, "pt-BR");
  assert.strictEqual(config.googleApiKeys.length, 1);
  assert.strictEqual(config.googleApiKeys[0], "test-google-key");

  dispatcher.updateConfig({ language: "en-GB" });
  assert.strictEqual(dispatcher.getConfig().language, "en-GB");
});

test("CerberusAgentDispatcher: preserva gamepadHotkey e voicePersona ao inicializar a partir do banco", () => {
  const dispatcher = new CerberusAgentDispatcher({
    language: "pt-BR",
    gamepadHotkey: "Gamepad:Button10",
    voicePersona: "thalita_natural",
    globalHotkeyEnabled: true,
    hotkeySequence: "CommandOrControl+Alt+C",
  });

  const config = dispatcher.getConfig();
  assert.strictEqual(config.gamepadHotkey, "Gamepad:Button10");
  assert.strictEqual(config.voicePersona, "thalita_natural");
});

test("CerberusAgentDispatcher: detecta automaticamente perguntas sobre Switch 2, GTA 6 e Zelda Remake para busca na web", () => {
  assert.strictEqual(
    CerberusAgentDispatcher.shouldPerformLiveWebSearch("me fale sobre o nintendo switch 2"),
    true
  );
  assert.strictEqual(
    CerberusAgentDispatcher.shouldPerformLiveWebSearch("Zelda ocarina of time remake existe?"),
    true
  );
  assert.strictEqual(
    CerberusAgentDispatcher.shouldPerformLiveWebSearch("GTA 6 já foi lançado"),
    true
  );
  assert.strictEqual(CerberusAgentDispatcher.shouldPerformLiveWebSearch("oi"), false);
  assert.strictEqual(CerberusAgentDispatcher.shouldPerformLiveWebSearch("obrigado!"), false);
});

test("CerberusAgentDispatcher: mantém memória contextual do jogo/console entre perguntas de follow-up", () => {
  const dispatcher = new CerberusAgentDispatcher({ language: "pt-BR" });
  const firstTopic = dispatcher.resolveContextualEntity("Como está o Nintendo Switch 2?");
  assert.match(firstTopic, /Nintendo Switch 2/i);

  const followUpTopic = dispatcher.resolveContextualEntity("E quanto ele custa no Brasil?");
  assert.match(followUpTopic, /Nintendo Switch 2/i);
});

test("CerberusBrainSnapshotService: gera arquivos .md de RAG com favoritos, horas jogadas e downloads", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-rag-test-"));
  SecondBrainManager.setBrainDirForTests(tmpDir);

  CerberusBrainSnapshotService.setMockProviders({
    gamesSublevel: {
      iterator: () => ({
        all: async () => [
          [
            "steam:1245620",
            {
              title: "Elden Ring",
              shop: "steam",
              favorite: true,
              isPinned: true,
              playTimeInMilliseconds: 36_000_000, // 10.0h
              executablePath: "/Games/EldenRing/eldenring.exe",
            },
          ],
          [
            "custom:zelda-oot",
            {
              title: "Zelda: Ocarina of Time",
              shop: "custom",
              favorite: true,
              playTimeInMilliseconds: 18_000_000, // 5.0h
            },
          ],
        ],
      }),
    },
    downloadsSublevel: {
      iterator: () => ({
        all: async () => [
          [
            "custom:cyberpunk",
            {
              status: "active",
              progress: 0.65,
              folderName: "Cyberpunk 2077",
              downloadPath: "/Downloads",
            },
          ],
        ],
      }),
    },
  });

  await CerberusBrainSnapshotService.syncAllSnapshots(true);

  const favContext = await SecondBrainManager.getRelevantLiveSnapshots(
    "quais jogos eu favoritei e quantas horas de jogo eu tenho?"
  );
  assert.ok(favContext.includes("Elden Ring"));
  assert.ok(favContext.includes("15.0 horas"));
  assert.ok(favContext.includes("10.0h"));

  const dlContext = await SecondBrainManager.getRelevantLiveSnapshots("ver meus downloads");
  assert.ok(dlContext.includes("Cyberpunk 2077"));
  assert.ok(dlContext.includes("65%"));

  CerberusBrainSnapshotService.setMockProviders(undefined);
  await fs.rm(tmpDir, { recursive: true, force: true });
});

test("CerberusLauncherActions: abre a aba de ferramentas Wine", async () => {
  assert.strictEqual(
    CerberusLauncherActions.detectTargetTab("buscar na aba ferramentas wine"),
    "crossover-tools"
  );
  assert.strictEqual(
    CerberusLauncherActions.detectTargetTab("jogos de nintendo switch 2"),
    "switch2"
  );

  const wineSearch = await CerberusLauncherActions.searchAcrossAllCatalogueTabs(
    "Steam",
    "crossover-tools"
  );
  assert.ok(wineSearch.cards.length > 0);
  assert.strictEqual(wineSearch.cards[0].data.actionName, "install_crossover_tool");

});

test("pedir Among Us sem fontes verificadas não inventa versões, links ou tamanhos", async (t) => {
  const lookup = t.mock.method(CerberusLauncherActions, "findDownloadSourcesForGame", async () => ({
    game: { title: "Among Us", shop: "steam" as const, objectId: "945360" }, candidates: [],
  }));
  const dispatcher = new CerberusAgentDispatcher();
  const first = await dispatcher.sendMessage({ message: "baixe e instale o jogo among us pra mim" });
  assert.equal(lookup.mock.calls.length, 1);
  assert.match(first.content, /não encontrei uma fonte/i);
  assert.doesNotMatch(first.content, /DODI|4\.1 GB|Switch 2/);
  assert.equal(first.actionCards?.[0].data.actionName, "open_catalogue_game");
  const followUp = await dispatcher.sendMessage({ message: "baixe o segundo" });
  assert.match(followUp.content, /opção não está mais disponível/i);
  assert.equal(followUp.actionCards, undefined);
});

test("seleção em texto e cartões usam apenas a fonte consultada e a confirmação real da fila", async (t) => {
  const makeSource = (id: string) => ({
    id, uri: "magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    gameTitle: "Fixture", releaseTitle: "Fixture", sourceName: id,
    fileSize: null, shop: "steam" as const, objectId: "fixture", downloader: 1, extract: true,
  });
  const second = makeSource("second");
  t.mock.method(CerberusLauncherActions, "findDownloadSourcesForGame", async () => ({
    candidates: [makeSource("first"), second],
  }));
  const start = t.mock.method(CerberusLauncherActions, "startDownloadFromSource", async () => ({
    state: "failed" as const,
  }));
  const dispatcher = new CerberusAgentDispatcher();
  const options = await dispatcher.sendMessage({ message: "baixe e instale o jogo Fixture" });
  assert.deepEqual(options.actionCards?.[1].data.actionPayload, { sourceId: "second" });
  assert.equal((await dispatcher.chooseDownloadSource("made-up")).ok, false);
  const failed = await dispatcher.sendMessage({ message: "baixe o segundo" });
  assert.match(failed.content, /não consegui confirmar/i);
  assert.equal(failed.actionCards, undefined);
  assert.deepEqual(start.mock.calls[0].arguments[0], second);
  start.mock.mockImplementation(async () => ({ state: "queued" as const }));
  const queued = await dispatcher.chooseDownloadSource("second");
  assert.equal(queued.ok, true);
  assert.match(queued.message, /entrou na fila/i);
  assert.doesNotMatch(queued.message, /instalação automática/i);
  assert.equal((await dispatcher.chooseDownloadSource("second")).ok, false);
  assert.equal(start.mock.calls.length, 2);
});

test("LlmProviderCaller.testApiKey: rejeita chave vazia de imediato", async () => {
  const { LlmProviderCaller } = await import("./llm-provider-caller.js");
  const res = await LlmProviderCaller.testApiKey("google", "");
  assert.strictEqual(res.ok, false);
  assert.ok(res.message.includes("não pode estar vazia"));
});

test("CerberusAgentDispatcher: retorna mensagem de fallback quando não há provedores configurados", async () => {
  const dispatcher = new CerberusAgentDispatcher({
    language: "pt-BR",
    googleApiKeys: [],
    groqApiKeys: [],
    nvidiaApiKeys: [],
  });

  const res = await dispatcher.sendMessage({ message: "oi" });
  assert.strictEqual(res.role, "assistant");
  assert.ok(res.content.includes("Minhas conexões residem na penumbra"));
});

test("WakeWord multi-pronúncia: reconhece cérberos, cerberos, kerberos, cérberus, kerberus, kérberus e ignora falas sem wake word", async () => {
  const { extractCommandAfterCerberusWakeWord } = await import(
    "../../../shared/cerberus-wake-word.js"
  );

  const pronunciations = [
    "cérberos",
    "cerberos",
    "kerberos",
    "cérberus",
    "kerberus",
    "kérberus",
    "cerberus",
    "kérberos",
  ];

  for (const word of pronunciations) {
    const match = extractCommandAfterCerberusWakeWord(
      `estava jogando aqui, ${word}, baixe o jogo Cuphead`
    );
    assert.strictEqual(match.matched, true, `Deveria reconhecer a pronúncia "${word}"`);
    assert.strictEqual(match.commandText, "baixe o jogo Cuphead");
  }

  const noWake = extractCommandAfterCerberusWakeWord("passe a bola para a esquerda agora");
  assert.strictEqual(noWake.matched, false);
  assert.strictEqual(noWake.commandText, "");
});

test("Filtro Anti-Soundtrack e Economia de Tokens com Chat Fechado", async () => {
  assert.strictEqual(
    CerberusLauncherActions.isNonBaseGameContent("Cuphead - Official Soundtrack"),
    true
  );
  assert.strictEqual(
    CerberusLauncherActions.isNonBaseGameContent("Hollow Knight Original Soundtrack (OST)"),
    true
  );
  assert.strictEqual(CerberusLauncherActions.isNonBaseGameContent("Cuphead"), false);
  assert.strictEqual(
    CerberusLauncherActions.stripNonBaseGameSuffix("Cuphead - Official Soundtrack"),
    "Cuphead"
  );

  // Pedidos de download e comandos slash usam o catálogo interno do cerberus.app sem busca externa
  assert.strictEqual(
    CerberusAgentDispatcher.shouldPerformLiveWebSearch("/download Cuphead"),
    false
  );
  assert.strictEqual(
    CerberusAgentDispatcher.shouldPerformLiveWebSearch("quero baixar o jogo Cuphead"),
    false
  );

  const dispatcher = new CerberusAgentDispatcher({
    language: "pt-BR",
    googleApiKeys: [],
    groqApiKeys: [],
    nvidiaApiKeys: [],
  });

  // Quando o chat está fechado em modo voz, não retorna actionCards visuais para o chat
  const closedChatVoiceRes = await dispatcher.sendMessage({
    message: "/download Cuphead",
    isVoice: true,
    chatWindowClosed: true,
  });
  assert.strictEqual(closedChatVoiceRes.actionCards, undefined);
});

test("coloca cada cartão na mensagem que originou a tarefa, mesmo com respostas fora de ordem", () => {
  const old = { id: "old", role: "user" as const, timestamp: 1, content: "old request" };
  const recent = { id: "recent", role: "user" as const, timestamp: 2, content: "recent request" };
  const firstReply = { id: "first", role: "assistant" as const, timestamp: 6, content: "first answer" };
  const secondReply = { id: "second", role: "assistant" as const, timestamp: 4, content: "second answer" };
  const messages = placeAgentReply(placeAgentReply([old, recent], recent.id, secondReply), old.id, firstReply);
  assert.deepEqual(messages.map((message) => message.id), ["old", "first", "recent", "second"]);
  assert.deepEqual(placeAgentReply([], old.id, firstReply), []);
});

test("limpar a conversa invalida opções de download antigas", async (t) => {
  const start = t.mock.method(CerberusLauncherActions, "startDownloadFromSource");
  t.mock.method(CerberusLauncherActions, "findDownloadSourcesForGame", async () => ({
    candidates: [{ id: "old-option", gameTitle: "Fixture", sourceName: "Fixture", releaseTitle: "Fixture" }],
  }));
  const dispatcher = new CerberusAgentDispatcher();
  await dispatcher.sendMessage({ message: "baixe o jogo Fixture" });
  dispatcher.clearConversation();
  assert.equal((await dispatcher.chooseDownloadSource("old-option")).ok, false);
  assert.equal(start.mock.callCount(), 0);
});

test("stops an identified text request and discards a lookup that completes later", async (t) => {
  let start!: () => void;
  const started = new Promise<void>((resolve) => { start = resolve; });
  let receivedSignal: AbortSignal | undefined;
  t.mock.method(CerberusLauncherActions, "findDownloadSourcesForGame", async (
    _title: string, _tab: string, _extract: boolean, _identity: unknown, signal?: AbortSignal
  ) => {
    receivedSignal = signal;
    start();
    await new Promise<void>((resolve) => signal?.addEventListener("abort", () => resolve(), { once: true }));
    return { candidates: [] };
  });
  const dispatcher = new CerberusAgentDispatcher();
  const reply = dispatcher.sendMessage({ requestId: "pending-request", message: "baixe o jogo Fixture" });
  await started;
  assert.equal(dispatcher.stopRequest("other-request"), false);
  assert.equal(dispatcher.stopRequest("pending-request"), true);
  assert.equal(receivedSignal?.aborted, true);
  assert.equal((await reply).content, "");
  assert.equal(dispatcher.stopRequest("pending-request"), false);
});

test("cancels an in-flight request through a natural language command", async (t) => {
  let start!: () => void;
  const started = new Promise<void>((resolve) => { start = resolve; });
  t.mock.method(CerberusLauncherActions, "findDownloadSourcesForGame", async (
    _title: string, _tab: string, _extract: boolean, _identity: unknown, signal?: AbortSignal
  ) => {
    start();
    await new Promise<void>((resolve) => signal?.addEventListener("abort", () => resolve(), { once: true }));
    return { candidates: [] };
  });
  const dispatcher = new CerberusAgentDispatcher();
  const request = dispatcher.sendMessage({ requestId: "pending", message: "baixe o jogo Fixture" });
  await started;
  assert.match((await dispatcher.sendMessage({ message: "cancela isso" })).content, /ação cancelada/i);
  assert.equal((await request).content, "");
});
