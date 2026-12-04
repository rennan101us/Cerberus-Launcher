import type { CerberusAgentMessage } from "@types";

export function placeAgentReply(
  messages: CerberusAgentMessage[],
  userId: string,
  reply: CerberusAgentMessage
): CerberusAgentMessage[] {
  const index = messages.findIndex((message) => message.role === "user" && message.id === userId);
  if (index < 0 || messages.some((message) => message.id === reply.id)) return messages;

  const request = messages[index];
  return [
    ...messages.slice(0, index),
    reply.userTranscript ? { ...request, content: reply.userTranscript } : request,
    reply,
    ...messages.slice(index + 1),
  ];
}
