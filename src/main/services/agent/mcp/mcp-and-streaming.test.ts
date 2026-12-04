import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { StreamingSentenceSplitter } from "../voice/streaming-sentence-splitter.js";
import { McpLiteClient } from "./mcp-lite-client.js";
import { LocalCodeModeExecutor } from "../sandbox/code-mode-executor.js";

describe("Phases 6 & 7: StreamingSentenceSplitter & McpLiteClient inside Code Mode", () => {
  it("emits complete sentences incrementally for low-latency Streaming TTS", () => {
    const splitter = new StreamingSentenceSplitter(12);
    assert.deepEqual(splitter.push("Olá, encontrei "), []);
    assert.deepEqual(splitter.push("Hades no catálogo! "), [
      "Olá, encontrei Hades no catálogo!",
    ]);
    assert.deepEqual(splitter.push("Já favoritei e mudei a cor"), []);
    assert.deepEqual(splitter.flush(), ["Já favoritei e mudei a cor"]);
  });

  it("wraps MCP JSON-RPC 2.0 tools inside cerberus.mcp.* for Code Mode execution", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: any, init?: any) => {
      const body = JSON.parse(init?.body || "{}");
      if (body.method === "tools/list") {
        return {
          ok: true,
          json: async () => ({
            jsonrpc: "2.0",
            id: body.id,
            result: { tools: [{ name: "get_status", description: "Status" }] },
          }),
        } as any;
      }
      if (body.method === "tools/call") {
        return {
          ok: true,
          json: async () => ({
            jsonrpc: "2.0",
            id: body.id,
            result: { ok: true, echo: body.params?.arguments?.room || "ok" },
          }),
        } as any;
      }
      return { ok: false, status: 404 } as any;
    }) as any;

    try {
      McpLiteClient.setServers([
        { id: "home", name: "Home", enabled: true, url: "http://localhost:9999/mcp" },
      ]);
      const mcpNs = await McpLiteClient.buildCodeModeNamespace();
      const exec = await LocalCodeModeExecutor.execute(
        'return await cerberus.mcp.home.get_status({ room: "setup" });',
        { mcp: mcpNs }
      );
      assert.equal(exec.ok, true);
      assert.deepEqual(exec.result, { ok: true, echo: "setup" });
    } finally {
      globalThis.fetch = originalFetch;
      McpLiteClient.setServers([]);
    }
  });
});
