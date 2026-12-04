import { MuteIcon, UnmuteIcon } from "@primer/octicons-react";
import type { CerberusAgentMessage, CerberusLanguage, PrepareGameTaskView } from "@types";
import { CerberusAiAvatar } from "@renderer/components/cerberus-ai-avatar";
import { CerberusActionCardItem } from "./cerberus-agent-action-card";
import { CerberusPrepareGameTask } from "./cerberus-prepare-game-tasks";
import { CerberusMarkdownRenderer } from "./cerberus-markdown-renderer";

export interface CerberusAgentMessageItemProps {
  message: CerberusAgentMessage;
  isPlayingAudio: boolean;
  agentLanguage?: CerberusLanguage;
  onTaskReplacement?: (task: PrepareGameTaskView) => void;
  onStopAudio: () => void;
  onPlayAudio?: (text: string, id: string) => void;
}

export function CerberusAgentMessageItem({
  message,
  isPlayingAudio,
  agentLanguage,
  onTaskReplacement,
  onStopAudio,
  onPlayAudio,
}: Readonly<CerberusAgentMessageItemProps>) {
  const isUser = message.role === "user";

  return (
    <div
      className={`cerberus-chat__row ${isUser ? "cerberus-chat__row--user" : "cerberus-chat__row--assistant"}`}
    >
      {!isUser && (
        <div className="cerberus-chat__avatar-slot">
          <CerberusAiAvatar
            size={36}
            animated
            dynamicScreenSide
            state={isPlayingAudio ? "speaking" : "idle"}
          />
        </div>
      )}
      <div className="cerberus-chat__bubble-wrap">
        <div
          className={`cerberus-chat__bubble ${isUser ? "cerberus-chat__bubble--user" : "cerberus-chat__bubble--assistant"}`}
        >
          {message.imageUrl && (
            <img
              src={message.imageUrl}
              alt="Anexo de gameplay"
              className="cerberus-chat__msg-image"
            />
          )}

          <CerberusMarkdownRenderer content={message.content} />

          {!isUser && message.content && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
              {isPlayingAudio ? (
                <button
                  type="button"
                  onClick={onStopAudio}
                  className="cerberus-chat__audio-indicator"
                  title="Pausar leitura por voz"
                >
                  <MuteIcon size={12} />
                  <span>Pausar Voz</span>
                </button>
              ) : (
                onPlayAudio && (
                  <button
                    type="button"
                    onClick={() => onPlayAudio(message.content, message.id)}
                    className="cerberus-chat__audio-indicator"
                    style={{ opacity: 0.78 }}
                    title="Ouvir mensagem completa com a voz da Cerberus"
                  >
                    <UnmuteIcon size={12} />
                    <span>Ouvir</span>
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {message.prepareTask && onTaskReplacement && (
          <CerberusPrepareGameTask initialTask={message.prepareTask} language={agentLanguage}
            onReplacement={onTaskReplacement} />
        )}

        {message.actionCards?.map((card, idx) => (
          <CerberusActionCardItem key={idx} card={card} />
        ))}
      </div>
    </div>
  );
}
