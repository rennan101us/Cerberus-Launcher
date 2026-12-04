# Changelog

Todas as alterações relevantes do **Cerberus Launcher** serão documentadas neste arquivo.

## [0.1.0-beta.1] - 2026-11-26

### Adicionado
- Arquitetura **local-first** independente para **macOS Apple Silicon**, **Windows** e **Linux**.
- Serviço híbrido de catálogo (`cerberus-catalog-api.ts`) em 3 camadas: Cache Local, Cloudflare Worker Free (`workers/cerberus-catalog`) com Edge Cache e Fallback Direto com circuit breaker automático.
- Sincronização direta de fontes de download JSON (`direct-json-source-sync.ts`), preservando todas as fontes locais e compatibilidade com provedores e extensões configuradas pelo usuário.
- Exportação de diagnóstico de logs sanitizados (`exportDiagnosticLogs`).
- Suporte a CI/CD multiplataforma (macOS ARM64, Windows e Linux) e auto-update via GitHub Releases.

### Alterado
- Migração de deep links Steam OAuth de `hydralauncher://` para `cerberus://`.
- Atualização de User-Agents, metadados de empacotamento, `README.md`, `SECURITY.md` e `LICENSE` (mantendo atribuição MIT original).
- Remoção de dependências de runtime de `losbroxas.org` e fallback gracioso em endpoints legados.
