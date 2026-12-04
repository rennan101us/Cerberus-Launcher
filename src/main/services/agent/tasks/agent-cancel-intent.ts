export function parseAgentCancellation(text: string): string | null {
  const command = text.trim().replace(/[.!?]+$/, "");
  const match = /^(?:\/(?:cancelar|cancel|stop)|cancel[ae]|cancelar|pare|parar|stop|cancel)(?:\s+(.*))?$/i.exec(command);
  if (!match) return null;
  return (match[1] ?? "").replace(/^(?:isso|isto|it)$/i, "").replace(/^(?:(?:o|a|essa?|esse|esta|este)\s+)?(?:download|instalação|ação|tarefa|pedido|pesquisa)(?:\s+(?:de|do|da))?(?:\s+|$)/i, "").trim();
}
