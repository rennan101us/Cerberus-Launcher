export interface McpServerConfig {
  id: string;
  name: string;
  enabled: boolean;
  url: string;
  bearerToken?: string;
}

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number;
  result?: any;
  error?: { code: number; message: string };
}

/**
 * Cliente MCP Leve (JSON-RPC 2.0 sobre HTTP, sem SDK pesado),
 * projetado para alimentar diretamente `cerberus.mcp.<server>.<tool>(args)`
 * dentro do Local Code Mode (padrão @cloudflare/codemode/mcp).
 */
export class McpLiteClient {
  private static servers: McpServerConfig[] = [];
  private static rpcSeq = 1;

  public static setServers(servers: McpServerConfig[]): void {
    this.servers = servers.map((s) => ({ ...s }));
  }

  public static getServers(): McpServerConfig[] {
    return this.servers.map((s) => ({ ...s }));
  }

  private static async rpcCall(
    server: McpServerConfig,
    method: string,
    params?: Record<string, unknown>
  ): Promise<any> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (server.bearerToken) {
      headers.Authorization = `Bearer ${server.bearerToken}`;
    }

    const res = await fetch(server.url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: this.rpcSeq++,
        method,
        params: params || {},
      }),
    });

    if (!res.ok) {
      throw new Error(`MCP server "${server.name}" respondeu HTTP ${res.status}`);
    }

    const data = (await res.json()) as JsonRpcResponse;
    if (data.error) {
      throw new Error(`MCP "${server.name}" erro ${data.error.code}: ${data.error.message}`);
    }
    return data.result;
  }

  public static async listTools(
    server: McpServerConfig
  ): Promise<McpToolDefinition[]> {
    const result = await this.rpcCall(server, "tools/list");
    const tools = Array.isArray(result?.tools) ? result.tools : [];
    return tools.map((t: any) => ({
      name: String(t.name),
      description: typeof t.description === "string" ? t.description : undefined,
      inputSchema: t.inputSchema,
    }));
  }

  public static async callTool(
    server: McpServerConfig,
    toolName: string,
    args?: Record<string, unknown>
  ): Promise<unknown> {
    return this.rpcCall(server, "tools/call", {
      name: toolName,
      arguments: args || {},
    });
  }

  /**
   * Constrói o namespace `cerberus.mcp` para injeção no Local Code Mode,
   * permitindo chamar qualquer tool de servidores MCP ativos via JS tipado.
   */
  public static async buildCodeModeNamespace(): Promise<
    Record<string, Record<string, (args?: Record<string, unknown>) => Promise<unknown>>>
  > {
    const namespace: Record<
      string,
      Record<string, (args?: Record<string, unknown>) => Promise<unknown>>
    > = {};

    for (const server of this.servers) {
      if (!server.enabled || !server.url) continue;
      try {
        const tools = await this.listTools(server);
        const safeKey = server.id.replace(/[^a-zA-Z0-9_]/g, "_");
        const serverMethods: Record<
          string,
          (args?: Record<string, unknown>) => Promise<unknown>
        > = {};

        for (const tool of tools) {
          const safeTool = tool.name.replace(/[^a-zA-Z0-9_]/g, "_");
          serverMethods[safeTool] = async (args?: Record<string, unknown>) =>
            this.callTool(server, tool.name, args);
        }
        namespace[safeKey] = Object.freeze(serverMethods);
      } catch {
        // Servidor MCP offline não deve travar o restante da Cerberus
      }
    }

    return namespace;
  }
}
