export function parsePrepareGameIntent(text: string): string | null {
  const input = text.trim().replace(/^cerberus[,\s]+/i, "");
  const command = /^\/(?:preparar|prepare)(?:\s+(.*))?$/i.exec(input);
  if (command) return command[1]?.trim() ?? "";

  const request =
    /^(?:deix[ae](?: o jogo)? (.+?) pronto (?:pra|para) jogar(?: no (?:meu )?mac)?|(?:get|make) (.+?) ready to (?:play|run)(?: on (?:my )?mac)?)[.!?]*$/i.exec(input);
  return (request?.[1] ?? request?.[2])?.trim() ?? null;
}

export function normalizeGameTitle(value: string): string {
  return value.replace(/[™®©'’]/g, "").normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function matchGameTitles<T extends { title: string }>(
  candidates: T[],
  title: string
): T[] {
  const query = normalizeGameTitle(title);
  if (!query) return [];
  const exact = candidates.filter((candidate) => normalizeGameTitle(candidate.title) === query);
  return (exact.length ? exact : candidates.filter((candidate) =>
    normalizeGameTitle(candidate.title).includes(query)
  )).slice(0, 12);
}
