# Cerberus Catalog Worker (Cloudflare Free Tier)

Proxy leve com Edge Cache para servir busca, metadados e assets do catálogo do Cerberus gratuitamente (até 100.000 requisições/dia no plano Free).

## Deploy Rápido

```bash
cd workers/cerberus-catalog
npm install
npx wrangler login
# Opcional: protege sua chave do SteamGridDB fora do app
npx wrangler secret put STEAMGRIDDB_API_KEY
npm run deploy
```

Após o deploy, configure a URL gerada no `.env` do Cerberus:

```env
MAIN_VITE_CERBERUS_CATALOG_URL=https://cerberus-catalog.<seu-subdominio>.workers.dev
```

Se a variável não estiver definida (ou se o Worker atingir a cota/ficar offline), o Cerberus faz fallback automático direto para as APIs públicas da Steam.

## Links Reutilizáveis de Fontes

Após o deploy do Worker, os seguintes links ficam disponíveis para colar em **Configurações → Fontes de Download** no Cerberus:

- **Exclusive Repacks (PC-Port)**: `https://cerberus-catalog.<seu-subdominio>.workers.dev/sources/exclusive-repacks.json`
- **Master Link (Fontes atuais + FitGirl + RuTracker + Exclusive Repacks)**: `https://cerberus-catalog.<seu-subdominio>.workers.dev/sources/master.json`
