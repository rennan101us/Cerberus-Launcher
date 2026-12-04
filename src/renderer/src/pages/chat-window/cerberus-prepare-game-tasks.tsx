import { useEffect, useState } from "react";
import type {
  CerberusLanguage, PrepareGameState, PrepareGameTaskAction, PrepareGameTaskView,
} from "@types";

const labels = {
  awaiting_choice: ["Escolha o jogo", "Choose the game"],
  awaiting_confirmation: ["Escolha uma fonte para baixar e preparar este jogo", "Choose a source to download and prepare this game"],
  enqueueing: ["Entrando na fila", "Joining the queue"],
  downloading: ["Na fila ou baixando", "Queued or downloading"],
  waiting_for_game_exit: ["Preparação aguardando o fim da partida ou outra extração", "Preparation waiting for the game or another extraction to finish"],
  preparing: ["Extraindo o pacote", "Extracting the package"],
  verifying: ["Verificando o jogo", "Verifying the game"],
  ready: ["Pronto pra jogar", "Ready to play"],
  needs_action: ["Ação necessária", "Action required"],
  failed: ["A preparação falhou", "Preparation failed"],
  cancelled: ["Cancelado", "Cancelled"],
} satisfies Record<PrepareGameState, [string, string]>;

const reasons = {
  no_match: ["Nenhum jogo compatível encontrado no catálogo", "No compatible game found in the catalogue"],
  source_changed: ["A fonte mudou ou a confirmação expirou. Busque as opções novamente.", "The source changed or the confirmation expired. Find the options again."],
  library: ["O jogo está na biblioteca. Abra a página dele para ver como iniciar.", "This game is in your library. Open its page for launch options."],
  manual: ["A preparação automática não pôde concluir. Confira o pacote ou a biblioteca.", "Automatic preparation could not finish. Check the package or the library."],
  download: ["O download falhou. Confira a fila e a conexão.", "The download failed. Check the queue and connection."],
  extraction: ["A extração do pacote falhou.", "Package extraction failed."],
  interrupted: ["A preparação foi interrompida. Confira os downloads antes de tentar novamente.", "Preparation was interrupted. Check downloads before retrying."],
} satisfies Record<NonNullable<PrepareGameTaskView["reason"]>, [string, string]>;

type TaskCommand = PrepareGameTaskAction extends infer Action
  ? Action extends { taskId: string } ? Omit<Action, "taskId"> : never
  : never;

function PrepareGameCard({ task, english, update, progress }: {
  task: PrepareGameTaskView;
  english: boolean;
  progress?: number;
  update: (task: PrepareGameTaskView) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const language = Number(english);
  const act = async (command: TaskCommand) => {
    setBusy(true);
    setStatus("");
    try {
      update(await window.electron.actOnPrepareGameTask({ ...command, taskId: task.id }));
      if (command.type === "play") {
        setStatus(english ? "Launch requested." : "Abertura solicitada.");
      }
    } catch {
      setStatus(english ? "The action could not be completed." : "Não foi possível concluir a ação.");
    } finally {
      setBusy(false);
    }
  };
  const button = (command: TaskCommand, text: string, key: string = command.type) => (
    <button key={key} type="button" className="cerberus-chat__toolbar-btn" disabled={busy}
      onClick={() => void act(command)}>{text}</button>
  );
  const approvalId = task.approvalId;
  const state = task.state;

  return (
    <section className="cerberus-chat__prepare-task" aria-label={task.title}>
      <strong>{task.title}</strong>
      <div role="status">{labels[state][language]}{task.reason ? ` · ${reasons[task.reason][language]}` : ""}</div>
      {state === "downloading" && progress !== undefined &&
        <progress max={100} value={progress} aria-label={labels.downloading[language]} />}
      {status && <div role="status">{status}</div>}
      <div className="cerberus-chat__prepare-task-actions">
        {state === "awaiting_choice" && task.choices?.map((option) =>
          button({ type: "select", gameId: option.id },
            [option.title, option.detail].filter(Boolean).join(" · "), option.id))}
        {state === "awaiting_confirmation" && approvalId && task.sources?.map((source) =>
          button({ type: "confirm", sourceId: source.id, approvalId },
            [english ? "Confirm" : "Confirmar", source.label, source.size].filter(Boolean).join(" · "), source.id))}
        {state === "ready" && button({ type: "play" }, english ? "Play" : "Jogar")}
        {state === "waiting_for_game_exit" && task.ownsDownload &&
          button({ type: "continue" }, english ? "Continue now" : "Continuar agora")}
        {["awaiting_choice", "awaiting_confirmation", "downloading", "waiting_for_game_exit"].includes(state) &&
          button({ type: "cancel" }, english ? "Cancel" : "Cancelar")}
        {task.reason === "library" && button({ type: "library" }, english ? "Open in library" : "Abrir na biblioteca")}
        {task.reason !== "library" && ["failed", "needs_action", "cancelled"].includes(state) &&
          button({ type: "retry" }, english ? "Try again" : "Tentar novamente")}
        {task.reason !== "library" && ["enqueueing", "downloading", "waiting_for_game_exit", "preparing", "failed", "needs_action"].includes(state) &&
          button({ type: "downloads" }, english ? "View downloads" : "Ver downloads")}
      </div>
    </section>
  );
}

export function CerberusPrepareGameTask({ initialTask, language, onReplacement }: {
  initialTask: PrepareGameTaskView;
  language?: CerberusLanguage;
  onReplacement: (task: PrepareGameTaskView) => void;
}) {
  const [task, setTask] = useState(initialTask);
  const [progress, setProgress] = useState<number>();
  const taskId = task.id;

  useEffect(() => {
    let mounted = true;
    const merge = (next?: PrepareGameTaskView) => {
      if (!mounted || next?.id !== taskId) return;
      setTask((previous) => previous.id === next.id && previous.revision < next.revision ? next : previous);
    };
    const unsubscribe = window.electron.onPrepareGameTaskUpdated(merge);
    const removeProgress = window.electron.onDownloadProgress((event) => {
      if (event?.download?.agentPreparationId !== taskId) return;
      setProgress(Math.max(0, Math.min(100, Math.round(event.progress * 100))));
    });
    void window.electron.getPrepareGameTask(taskId).then(merge).catch(() => undefined);
    return () => {
      mounted = false;
      unsubscribe();
      removeProgress();
    };
  }, [taskId]);

  return <PrepareGameCard task={task} english={language === "en-GB"} progress={progress}
    update={(next) => {
      if (next.id !== taskId) {
        setProgress(undefined);
        setTask(next);
        onReplacement(next);
      } else {
        setTask((previous) => previous.revision <= next.revision ? next : previous);
      }
    }} />;
}
