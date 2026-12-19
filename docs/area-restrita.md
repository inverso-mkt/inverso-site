# Área restrita da Inverso (/admin/)

Medição própria, sem cookies, no mesmo Worker do site, com banco D1.

- `worker/medicao.js`: rotas `/api/t` (coleta) e `/api/admin/*` (login, estatísticas, mapa de calor).
- `js/medicao.js`: coleta no navegador, aviso de privacidade e "Gerenciar cookies".
- `admin/index.html`: painel (resumo, conversão, mapa de calor).
- Sempre contados: visitas, cliques em `[data-wa]` (WhatsApp, por botão), `[data-ev]` e envio do formulário. Só com aceite: cliques, cursor e rolagem.
- Com `?preview=1` nada é medido (é a miniatura usada pelo mapa de calor).

## Configuração na Cloudflare
1. Banco D1 `inverso-site`: o primeiro deploy cria sozinho (binding `DB`). As tabelas são criadas na primeira chamada.
2. Segredo `ADMIN_PASSWORD` em Worker > Configurações > Variáveis e segredos. Trocar a senha invalida as sessões abertas.

## Teste local
`npm i wrangler`, um `.dev.vars` com `ADMIN_PASSWORD=teste` e `npx wrangler dev --local`.
