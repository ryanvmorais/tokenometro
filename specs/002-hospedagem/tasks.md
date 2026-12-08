---
feature: Hospedagem (a pasta public/ no ar em tokenometro.ryanmorais.com.br, com cabeçalhos de segurança, a 404 certa e os vocabulários comprimidos)
status: em andamento
date: 2026-12-08
related:
  - 002-hospedagem/requirements.md
  - 002-hospedagem/design.md
origin: concepção
---

# 002 — Hospedagem — Tasks

O portão de qualidade de cada etapa é:

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
```

Cada teste novo é visto falhando uma vez antes do commit, com a sabotagem registrada no PR (como manda o `specs/README.md`). Nenhum teste fala com a rede nem com a Cloudflare (RNF-04).

## Etapa 1 — Configuração da hospedagem e descoberta

Bloqueada por: nenhuma.

Entrega: o repositório tem tudo o que a plataforma lê (`wrangler.json`, `_headers`, `robots.txt`, `sitemap.xml`) e as páginas têm o endereço absoluto; `wrangler deploy --dry-run` lê a configuração e a pasta sem erro.

- [x] `wrangler.json` e `test/hospedagem.test.js`: o projeto `tokenometro` do design, com a `compatibility_date` do dia. O teste confere `main` ausente, `./public`, `404-page`, `auto-trailing-slash`, `workers_dev` e `preview_urls` desligados, a rota `custom_domain` e a `observability` desligada, e que o `wrangler` não está no `package.json`. — RF-01, ADR-1, ADR-2, ADR-3
- [x] `public/_headers` e `test/cabecalhos.test.js`: o bloco `/*` do design. O teste confere cada cabeçalho do RF-03, a CSP igual à `<meta>` do `index.html` mais `frame-ancestors 'none'`, nenhuma `<meta>` de `public/*.html` mais frouxa que o cabeçalho, nenhum `unsafe-*`, HSTS sem `includeSubDomains` nem `preload`, nenhum `Cache-Control` e os limites de 100 regras e 2.000 caracteres por linha. — RF-03, RF-04, ADR-4, ADR-5
- [x] `public/index.html` e `public/licencas.html`: `<link rel="canonical">`, `og:url` e `og:image` absoluto, com o endereço da rota. — RF-10, ADR-10
- [x] `public/robots.txt` e `public/sitemap.xml`: os textos do design. — RF-10, ADR-10
- [x] `test/descoberta.test.js`: o endereço da rota nos `canonical`, no `og:url`, no `og:image`, no `robots.txt` e no `sitemap.xml`; o sitemap bem formado, com `/` e `/licencas`; a `404.html` sem `canonical`; o `og:image` apontando para um arquivo de `public/`. — RF-10, ADR-2
- [x] `test/paginas.test.js`: a verificação de recurso externo aceita só o `rel="canonical"` com o endereço da rota (um `canonical` com outro endereço continua reprovado), e a do `og:image` tira o caminho do endereço absoluto. — RF-10, ADR-10
- [x] `npx wrangler@<versão> deploy --dry-run` lê o `wrangler.json` e a pasta `public/` (com o `public/vendor/` copiado) sem erro; o número de arquivos vai no PR. — RF-01, ADR-1
- [x] Portão de qualidade.

## Etapa 2 — Conferência do que está no ar

Bloqueada por: Etapa 1.

Entrega: `pnpm hospedagem:conferir` roda as oito verificações do design contra um endereço, e a suíte prova cada uma com respostas montadas.

- [ ] `scripts/conferir-hospedagem.mjs`: `lerCabecalhosEsperados`, `compararCabecalhos` e `semBlocoDaZona`, com testes em `test/conferir-hospedagem.test.js` (o cabeçalho faltando, o valor diferente e o repetido; o bloco da zona tirado e o texto sem bloco intacto). — RF-09, ADR-7
- [ ] `scripts/conferir-hospedagem.mjs`: o `buscar` de verdade, por `node:https` e `node:http`, que devolve os bytes crus e os descomprimidos (brotli, gzip e zstd) e não segue redirecionamentos. — RF-06, ADR-7
- [ ] `scripts/conferir-hospedagem.mjs`: `conferirHospedagem`, com as verificações 1 a 8 do design. O conjunto de arquivos de cada tokenizador sai de `listarAlcancados` sobre `public/vendor/`, como no teste do catálogo. A margem de 110% fica numa constante. — RF-04, RF-05, RF-06, RF-08, RF-09, ADR-7, ADR-9
- [ ] `test/conferir-hospedagem.test.js`: um `buscar` montado a partir de `public/`, com compressão real, que dá todas as verificações verdes (o controle positivo), e uma variação por defeito, cada uma deixando vermelha só a sua verificação: script injetado no HTML, a 404 com status 200, um cabeçalho ausente na 404, o `.mjs` com tipo errado, o 307 da página de licenças ausente, um vocabulário sem compressão, outro acima de 110%, o 200 no lugar do 304, o `_headers` público, o `http://` servido com 200 e o `http://` "recusado" com o `https://` fora do ar. — RF-09, RF-12
- [ ] `scripts/conferir-hospedagem.mjs`: a saída em tabela, no `$GITHUB_STEP_SUMMARY` quando existe e no terminal quando não, e o código de saída 1 na falha; `package.json` ganha `hospedagem:conferir`. — RF-09
- [ ] Portão de qualidade.

## Etapa 3 — Workflow de deploy e Lighthouse de produção

Bloqueada por: Etapa 1, Etapa 2.

Entrega: o merge na `main` com o CI verde publica, confere e mede o endereço real; a suíte barra o workflow que alcance o segredo fora da `main`.

- [ ] `.github/workflows/deploy.yml`: os passos do design, com `WRANGLER_VERSION` e `LHCI_VERSION` na versão mais nova publicada há mais de 7 dias no dia (conferida em `npm view <pacote> time`), `npm_config_min_release_age: "7"`, o ambiente `producao` e a concorrência sem cancelamento. — RF-02, RF-07, RNF-06, ADR-6
- [ ] `.github/lighthouse/producao-mobile.json` e `producao-desktop.json`: o endereço da rota e as asserções do design. — RF-09, ADR-8
- [ ] `test/workflow-deploy.test.js`: `uses:` por SHA, `ubuntu-26.04`, `persist-credentials: false`, os gatilhos só `workflow_run` do `CI` na `main` e `workflow_dispatch`, a condição de sucesso, `push` e repositório, `contents: read`, os segredos só no passo do deploy, o `--prod`, as versões fixas e a carência. Um texto de workflow com `pull_request` reprova. — RF-02, RF-07, RF-12, RNF-06
- [ ] `test/descoberta.test.js`: o endereço dos limites do Lighthouse igual ao da rota. — RF-10, ADR-2
- [ ] `CLAUDE.md` e `docs/stack.md`: Workers Static Assets, o `wrangler.json`, o `_headers`, o deploy, a conferência, o Lighthouse de produção, o ambiente e os nomes dos segredos, e a revisão manual das versões do `npx`. — RF-11, RNF-03
- [ ] Portão de qualidade.

## Etapa 4 — No ar

Bloqueada por: Etapa 3 (mergeada na `main`, porque o `workflow_run` roda o arquivo da branch padrão).

Entrega: o site responde em `https://tokenometro.ryanmorais.com.br`, a conferência e o Lighthouse estão verdes, e os dois caminhos de volta foram exercitados.

- [ ] Primeiro deploy por `workflow_dispatch`, com o resumo da conferência e do Lighthouse lido; o que falhar só porque o domínio ou o certificado ainda subiam é conferido de novo com `pnpm hospedagem:conferir`. — RF-01, RF-09
- [ ] `specs/002-hospedagem/design.md`, "Notas de implementação": os bytes medidos de cada tokenizador em brotli e com o `Accept-Encoding` do Chrome, o tipo do `.mjs`, os cabeçalhos na 404 e as notas do Lighthouse. O que divergir do design (a borda sem compressão, o `.mjs` com outro tipo) é resolvido e registrado em "Desvios", ou volta ao portão do design se mudar um RF. — RF-03, RF-06, ADR-7, ADR-8
- [ ] A página aberta num navegador, com o painel de rede: só a própria origem, nenhum _beacon_, nenhum erro de CSP; os cinco tokenizadores contam. — RF-02, RF-08, ADR-9
- [ ] O `*.workers.dev` do projeto não serve o site. — RF-01
- [ ] Os dois caminhos de volta exercitados uma vez: o `wrangler rollback` e a reversão de um commit pela `main`, cada um conferido com `pnpm hospedagem:conferir`. — RF-07, ADR-11
- [ ] `README.md` e `README.en.md`: o endereço do site, sem data, e a linha do `v0.2` onde a tabela de marcos aparecer; `specs/README.md`: a 002 `concluído`. — RF-11
- [ ] Portão de qualidade.
