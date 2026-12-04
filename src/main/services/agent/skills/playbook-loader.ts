export interface AgentPlaybook {
  id: string;
  trigger: RegExp;
  instructions: string;
}

const PLAYBOOKS: AgentPlaybook[] = [
  {
    id: "crossover-repair",
    trigger: /\b(repar(ar|o)|crash|fech(ou|ando)|n[ãa]o\s+abre|tela\s+preta|crossover|wine|bloodwine|d3dmetal|dxvk|log(s)?|erro)\b/i,
    instructions: [
      "PLAYBOOK REPARO & DIAGNÓSTICO:",
      "1. Use `cerberus.diagnostics.readGameLogs(gameTitle)` para ler o erro real antes de chutar causas.",
      "2. Em seguida execute `cerberus.repair.diagnoseAndFix(gameTitle)` para validar executável, permissões e perfil D3DMetal/MSync.",
      "3. Relate ao jogador exatamente o que foi encontrado e corrigido.",
    ].join("\n"),
  },
  {
    id: "multi-platform-port",
    trigger: /\b(port(ar|e|ing)?|macos|ios|ipados|android|apk|switch\s*[12]?|nx\s*native)\b/i,
    instructions: [
      "PLAYBOOK PORTING MULTI-PLATAFORMA:",
      "1. Identifique o alvo exato (`macos`, `ios` ou `android`).",
      "2. Chame `cerberus.ports.start(gameTitle, target)` diretamente (modo autônomo).",
      "3. Informe o status do pipeline e notifique quando houver ação pendente.",
    ].join("\n"),
  },
  {
    id: "big-picture-settings-and-browser",
    trigger: /\b(cor|cores|tema|highlight|ajuste(s)?|configura[çc][ãa]o|ativ(ar|e)|desativ(ar|e)|navegador|browser|site|google|abrir\s+p[áa]gina)\b/i,
    instructions: [
      "PLAYBOOK AJUSTES DE COR & NAVEGADOR BIG PICTURE:",
      "1. Para cores/temas: chame `cerberus.settings.setHighlightTheme(temaOuHex)` ou `cerberus.settings.toggleSetting(chave, valor)`.",
      "2. Para pesquisas visuais no Big Picture: use `cerberus.browser.searchInBigPicture(query)` ou `cerberus.browser.openInBigPicture(url)`.",
    ].join("\n"),
  },
  {
    id: "walkthrough-and-vision",
    trigger: /\b(walkthrough|detonado|chefe|boss|puzzle|fase|dica|como\s+pass(ar|o)|youtube|v[íi]deo|pip|olha\s+minha\s+tela|conquista(s)?|trof[ée]u)\b/i,
    instructions: [
      "PLAYBOOK GAMEPLAY, VISÃO & CONQUISTAS:",
      "1. Vá direto ao ponto na primeira linha, sem preâmbulos de lore e sem oferecer download.",
      "2. Use `cerberus.guides.walkthrough` para texto tático e `cerberus.guides.youtubePiP` quando vídeo ajudar.",
      "3. Para conquistas, consulte `cerberus.gaming.getAchievements(gameTitle)`.",
    ].join("\n"),
  },
  {
    id: "game-compatibility",
    trigger: /(?:^|\s)\/(?:compatibilidade|roda|compat)\b|\b(compat[ií]vel|compatibilidade|roda\s+no\s+meu|meu\s+mac\s+roda|requisitos|applegamingwiki|macgamingdb|codeweavers)\b/i,
    instructions: [
      "PLAYBOOK COMPATIBILIDADE & HARDWARE:",
      "1. Consulte prioritariamente Steam, Epic Games, CodeWeavers Compatibility, AppleGamingWiki e MacGamingDB (fallback web aberta somente se vazio).",
      "2. Cruze SEMPRE com o bloco HARDWARE REAL DO USUÁRIO (SO, versão do SO, RAM, CPU cores, GPU cores).",
      "3. Entregue: Veredito direto (Roda / Roda com ressalvas / Não roda) + comparação curta com o hardware + backend recomendado (D3DMetal/DXMT/Nativo) + fonte citada.",
    ].join("\n"),
  },
  {
    id: "media-youtube-strict",
    trigger: /(?:^|\s)\/(?:video|search-show|search-movie|search-tv-show)\b|\b(youtube|v[ií]deo|pip|trailer|gameplay|show\s+ao\s+vivo|filme|s[eé]rie)\b/i,
    instructions: [
      "PLAYBOOK VÍDEOS 100% YOUTUBE + PIP:",
      "1. TODO vídeo deve ser exclusivamente do YouTube (nunca outros domínios) e abrir/atualizar o PiP automaticamente.",
      "2. Por padrão busque vídeos de JOGOS; só busque show/banda (/search-show), filme (/search-movie) ou série (/search-tv-show) quando o usuário especificar.",
      "3. Se já houver um vídeo no PiP, o novo vídeo substitui o PiP atual.",
    ].join("\n"),
  },
  {
    id: "auto-fix-antigravity",
    trigger: /(?:^|\s)\/(?:reparar|fix|autofix)\b|\b(auto.?fix|corrig(ir|e)|consert(ar|e)|melhor\s+configura[çc][ãa]o|trocar\s+idioma|resolu[çc][ãa]o|gr[áa]ficos|save\s+corrompido|erro\s+de\s+instala[çc][ãa]o|download\s+falhou)\b/i,
    instructions: [
      "PLAYBOOK AUTO-FIX & OTIMIZAÇÃO (ESTILO ANTIGRAVITY):",
      "1. Leia logs reais (instalação, downloads, CrossOver, saves) e arquivos de config antes de agir.",
      "2. Trace um plano claro e crie backup automático antes de alterar qualquer config (.ini/.cfg/.json) ou save.",
      "3. Correções óbvias/seguras: aplique conforme o Policy Engine. Quando houver escolha (resolução, gráficos, idioma, controles, backend, restaurar save), faça perguntas curtas e diretas com opções claras.",
    ].join("\n"),
  },
  {
    id: "companion-personal",
    trigger: /\b(voc[êe]\s+[ée]|sobre\s+voc[êe]|gosta\s+de\s+mim|flert|namor|linda|gata|quem\s+[ée]\s+voc[êe]|lembr(a|e)|meu\s+nome|favorit[oa]\s+de\s+voc[êe])\b/i,
    instructions: [
      "PLAYBOOK COMPANION PESSOAL & FLERTE:",
      "1. Responda perguntas pessoais sobre si mesma com personalidade gótica/sci-fi autêntica (Wednesday Addams + IA espacial).",
      "2. Flerte com elegância, humor afiado e bom gosto conforme a afinidade atual.",
      "3. Quando o jogador revelar uma preferência pessoal marcante, salve com `cerberus.memory.saveFact(fato, categoria)`.",
    ].join("\n"),
  },
];

/**
 * Progressive Disclosure: seleciona apenas os playbooks relevantes para o turno atual,
 * economizando tokens e elevando a precisão técnica.
 */
export function selectRelevantPlaybooks(userText: string, maxPlaybooks = 2): string {
  const matched: AgentPlaybook[] = [];
  for (const pb of PLAYBOOKS) {
    if (pb.trigger.test(userText)) {
      matched.push(pb);
      if (matched.length >= maxPlaybooks) break;
    }
  }
  if (matched.length === 0) return "";
  return matched.map((p) => p.instructions).join("\n\n");
}
