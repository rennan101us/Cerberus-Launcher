import { randomUUID } from "node:crypto";
import type { CerberusAgentMessage, CerberusSendMessagePayload } from "@types";
import { CerberusAgentDispatcherLayer5 } from "./agent-dispatcher-parts/agent-dispatcher-layer-5";
export * from "./agent-dispatcher-parts/agent-dispatcher-shared";

export class CerberusAgentDispatcher extends CerberusAgentDispatcherLayer5 {
  public async sendMessage(payload: CerberusSendMessagePayload): Promise<CerberusAgentMessage> {
    const requestId = typeof payload.requestId === "string" && payload.requestId.length <= 64
      ? payload.requestId : randomUUID();
    const controller = new AbortController();
    this.stopRequest(requestId);
    this.requests.set(requestId, controller);
    try {
      return await this.processMessage(payload, requestId, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
      return { id: randomUUID(), role: "assistant", content: "", timestamp: Date.now() };
    } finally {
      if (this.requests.get(requestId) === controller) this.requests.delete(requestId);
    }
  }
}
