import React from "react";

export interface CerberusSlashCommandItem {
  command: string;
  aliases?: string[];
  argHint?: string;
  category: "Catálogo" | "Jogos" | "Sistema" | "Guias" | "Chat";
  description: string;
  requiresArg: boolean;
  localAction?: "clear" | "toggle-layout";
}

export const CERBERUS_SLASH_COMMANDS: CerberusSlashCommandItem[] = [
  {
    command: "/cancelar",
    aliases: ["/cancel", "/stop"],
    category: "Sistema",
    description: "Cancela uma ação pendente da Cerberus",
    requiresArg: false,
  },
  {
    command: "/preparar",
    aliases: ["/prepare"],
    argHint: "<jogo>",
    category: "Jogos",
    description: "Deixa um jogo pronto pra jogar no Mac",
    requiresArg: true,
  },
  {
    command: "/download",
    aliases: ["/baixar"],
    argHint: "<jogo>",
    category: "Catálogo",
    description: "Verifica as fontes disponíveis para o jogo no catálogo Cerberus e inicia download e instalação",
    requiresArg: true,
  },
  {
    command: "/fontes",
    aliases: ["/sources"],
    argHint: "<jogo>",
    category: "Catálogo",
    description: "Lista todas as fontes e repacks disponíveis na página do jogo no catálogo Cerberus",
    requiresArg: true,
  },
  {
    command: "/instalar",
    aliases: ["/install"],
    argHint: "[jogo]",
    category: "Jogos",
    description: "Localiza o pacote/instalador baixado (.exe, .dmg, .pkg, .nsp) e inicia a instalação",
    requiresArg: false,
  },
  {
    command: "/jogar",
    aliases: ["/launch", "/abrir"],
    argHint: "<jogo>",
    category: "Jogos",
    description: "Abre e inicia um jogo instalado na sua biblioteca",
    requiresArg: true,
  },
  {
    command: "/fechar",
    aliases: ["/close"],
    argHint: "<jogo>",
    category: "Jogos",
    description: "Encerra imediatamente o processo de um jogo em execução",
    requiresArg: true,
  },
  {
    command: "/guia",
    aliases: ["/walkthrough", "/detonado"],
    argHint: "<jogo ou chefe>",
    category: "Guias",
    description: "Busca passo a passo tático (IGN, Polygon) e vídeo de walkthrough em PiP",
    requiresArg: true,
  },
  {
    command: "/compatibilidade",
    aliases: ["/roda", "/compat"],
    argHint: "<jogo>",
    category: "Guias",
    description: "Verifica se o jogo roda na sua máquina (Steam, Epic, CodeWeavers, AppleGamingWiki, MacGamingDB + seu hardware)",
    requiresArg: true,
  },
  {
    command: "/reparar",
    aliases: ["/fix", "/autofix"],
    argHint: "[jogo ou erro]",
    category: "Sistema",
    description: "Auto-Fix estilo Antigravity: lê logs, traça plano com backup e corrige erros, saves, controles ou gráficos",
    requiresArg: false,
  },
  {
    command: "/video",
    aliases: ["/youtube", "/pip"],
    argHint: "<jogo ou gameplay>",
    category: "Guias",
    description: "Busca vídeo de jogo no YouTube e abre ou atualiza diretamente no PiP",
    requiresArg: true,
  },
  {
    command: "/search-show",
    aliases: ["/show"],
    argHint: "<banda ou show>",
    category: "Guias",
    description: "Busca show ou apresentação musical no YouTube e abre/atualiza no PiP",
    requiresArg: true,
  },
  {
    command: "/search-movie",
    aliases: ["/movie", "/filme"],
    argHint: "<filme>",
    category: "Guias",
    description: "Busca trailer ou cena de filme no YouTube e abre/atualiza no PiP",
    requiresArg: true,
  },
  {
    command: "/search-tv-show",
    aliases: ["/tv-show", "/serie"],
    argHint: "<série>",
    category: "Guias",
    description: "Busca trailer, cena ou recap de série no YouTube e abre/atualiza no PiP",
    requiresArg: true,
  },
  {
    command: "/crossover",
    aliases: ["/wine"],
    argHint: "[jogo]",
    category: "Sistema",
    description: "Otimiza garrafa CrossOver/BloodWine (D3DMetal, DXVK, MSync) para Apple Silicon",
    requiresArg: false,
  },
  {
    command: "/switch",
    aliases: ["/nx"],
    argHint: "<jogo>",
    category: "Sistema",
    description: "Configura perfil de emulação ou porte nativo para Nintendo Switch 1 e 2",
    requiresArg: true,
  },
  {
    command: "/controles",
    aliases: ["/gamepad"],
    category: "Sistema",
    description: "Configura mapeamento e calibração de controle (Gamepad/Joystick) ou Teclado",
    requiresArg: false,
  },
  {
    command: "/downloads",
    aliases: ["/fila"],
    category: "Catálogo",
    description: "Abre o gerenciador de Downloads e mostra o progresso da fila ativa",
    requiresArg: false,
  },
  {
    command: "/biblioteca",
    aliases: ["/library"],
    category: "Jogos",
    description: "Mostra inventário completo da biblioteca, títulos instalados e horas jogadas",
    requiresArg: false,
  },
  {
    command: "/favoritos",
    aliases: ["/favorites"],
    category: "Jogos",
    description: "Lista seus jogos favoritados e estatísticas",
    requiresArg: false,
  },
  {
    command: "/destaques",
    aliases: ["/home", "/noticias"],
    category: "Catálogo",
    description: "Exibe os jogos em alta e destaques da Tela de Início do Cerberus",
    requiresArg: false,
  },
  {
    command: "/flutuante",
    aliases: ["/layout"],
    category: "Chat",
    description: "Alterna o layout entre janela padrão e chat flutuante transparente sempre no topo",
    requiresArg: false,
    localAction: "toggle-layout",
  },
  {
    command: "/limpar",
    aliases: ["/clear"],
    category: "Chat",
    description: "Limpa o histórico de mensagens da conversa atual com a Cerberus",
    requiresArg: false,
    localAction: "clear",
  },
];

export function filterSlashCommands(inputValue: string): CerberusSlashCommandItem[] {
  if (!inputValue.startsWith("/")) return [];
  // Enquanto o usuário está digitando o primeiro token ("/" ou "/com...")
  const firstSpaceIdx = inputValue.indexOf(" ");
  if (firstSpaceIdx !== -1) return [];

  const query = inputValue.toLowerCase().trim();
  if (query === "/") return CERBERUS_SLASH_COMMANDS;

  return CERBERUS_SLASH_COMMANDS.filter(
    (item) =>
      item.command.toLowerCase().startsWith(query) ||
      item.command.toLowerCase().includes(query.slice(1)) ||
      (item.aliases && item.aliases.some((a) => a.toLowerCase().startsWith(query))) ||
      item.description.toLowerCase().includes(query.slice(1))
  );
}

interface CerberusSlashCommandsMenuProps {
  commands: CerberusSlashCommandItem[];
  selectedIndex: number;
  onSelect: (cmd: CerberusSlashCommandItem) => void;
  onHoverIndex: (index: number) => void;
}

export const CerberusSlashCommandsMenu: React.FC<CerberusSlashCommandsMenuProps> = ({
  commands,
  selectedIndex,
  onSelect,
  onHoverIndex,
}) => {
  if (commands.length === 0) return null;

  return (
    <div className="cerberus-slash-menu" role="listbox" aria-label="Comandos da Cerberus">
      <div className="cerberus-slash-menu__header">
        <span>Comandos &amp; Habilidades da Cerberus</span>
        <span className="cerberus-slash-menu__hint">↑↓ navegar • Enter selecionar • Esc fechar</span>
      </div>
      <div className="cerberus-slash-menu__list">
        {commands.map((item, idx) => {
          const isSelected = idx === selectedIndex;
          return (
            <button
              key={item.command}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`cerberus-slash-menu__item ${isSelected ? "cerberus-slash-menu__item--active" : ""}`}
              onMouseEnter={() => onHoverIndex(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(item);
              }}
            >
              <div className="cerberus-slash-menu__item-top">
                <span className="cerberus-slash-menu__cmd">
                  {item.command}
                  {item.argHint && <span className="cerberus-slash-menu__arg"> {item.argHint}</span>}
                </span>
                <span className="cerberus-slash-menu__badge">{item.category}</span>
              </div>
              <div className="cerberus-slash-menu__desc">{item.description}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
