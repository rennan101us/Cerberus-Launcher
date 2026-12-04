import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AgentHarnessLoop } from "./agent-harness-loop.js";
import { selectModelTier, compactConversationHistory } from "./model-tier-router.js";
import { selectRelevantPlaybooks } from "../skills/playbook-loader.js";
import { CerberusDiagnosticsActions } from "../tools/cerberus-diagnostics-actions.js";

describe("Phase 3: AgentHarnessLoop (Auto-Recovery), Tiering, Playbooks & Logs", () => {
  it("auto-recovers when step 1 throws an error and succeeds on step 2", async () => {
    let attempts = 0;
    const mockApi = {
      downloads: {
        start: async (title: string) => {
          attempts++;
          if (attempts === 1) throw new Error("Fonte 1 indisponível (404)");
          return { ok: true, message: `Baixando ${title} pela Fonte 2` };
        },
      },
    };

    const observations: string[] = [];
    const res = await AgentHarnessLoop.run({
      initialLlmOutput:
        '```cerberus-code\nreturn await cerberus.downloads.start("Hades");\n```',
      cerberusApi: mockApi,
      continueWithObservation: async (obs, step) => {
        observations.push(obs);
        if (step === 1) {
          return '```cerberus-code\nreturn await cerberus.downloads.start("Hades");\n```';
        }
        return "Pronto! A primeira fonte falhou, mas já iniciei o download de Hades pela Fonte 2.";
      },
    });

    assert.equal(res.stepsExecuted, 2);
    assert.equal(res.executions[0].ok, false);
    assert.equal(res.executions[1].ok, true);
    assert.match(observations[0], /Auto-correção ativada/i);
    assert.match(res.finalText, /Fonte 2/);
  });

  it("routes simple voice/color requests to fast tier and diagnostics/vision to deep tier", () => {
    const fast = selectModelTier({ userText: "Oi Cerberus!", isVoice: true });
    assert.equal(fast.tier, "fast");

    const deepVision = selectModelTier({ userText: "O que faço aqui?", hasImage: true });
    assert.equal(deepVision.tier, "deep");

    const deepRepair = selectModelTier({ userText: "Repara o Elden Ring que deu crash nos logs" });
    assert.equal(deepRepair.tier, "deep");
  });

  it("compacts old conversation history while keeping recent turns intact", () => {
    const turns = Array.from({ length: 12 }, (_, i) => ({
      role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content: `Mensagem ${i + 1}`,
    }));
    const { summary, recent } = compactConversationHistory(turns, 6);
    assert.equal(recent.length, 6);
    assert.match(summary, /Resumo compactado/);
    assert.equal(recent[0].content, "Mensagem 7");
  });

  it("selects only relevant playbooks (progressive disclosure)", () => {
    const pb = selectRelevantPlaybooks("Meu jogo deu crash no CrossOver, lê os logs e repara");
    assert.match(pb, /PLAYBOOK REPARO/i);
    assert.doesNotMatch(pb, /PLAYBOOK PORTING/i);
  });

  it("reads recent game logs for active diagnostics", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-logs-"));
    await fs.writeFile(
      path.join(dir, "main.log"),
      "INFO startup ok\nERROR Elden Ring D3DMetal shader crash\nINFO done\n",
      "utf8"
    );
    CerberusDiagnosticsActions.setLogsDirForTests(dir);
    const res = await CerberusDiagnosticsActions.readGameLogs("Elden Ring", 20);
    assert.equal(res.ok, true);
    assert.match(res.logSnippet, /D3DMetal shader crash/);
    CerberusDiagnosticsActions.setLogsDirForTests(null);
  });
});
