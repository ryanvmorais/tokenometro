# CLAUDE.md

Este arquivo orienta o Claude Code (claude.ai/code) ao trabalhar neste repositório.

## Visão geral do projeto

**Tokenômetro** é um site estático que mostra como os modelos de IA quebram um texto em tokens, em português e em inglês lado a lado, e quanto o português custa a mais. A tokenização roda no navegador do visitante: nenhum texto colado sai dele.

Stack: JavaScript puro (módulos ES, sem build), HTML e CSS, Node 26 e pnpm 12 para as ferramentas de desenvolvimento. As bibliotecas de tokenização (`gpt-tokenizer` para os encodings da OpenAI, `@huggingface/tokenizers` para os `tokenizer.json` dos modelos abertos) são copiadas de `node_modules` para `public/vendor/` e carregadas direto pelo navegador. Público, Apache-2.0. Não tem versão numerada: é uma página que se atualiza a cada merge na `main`.

Estado atual: as specs 001, 002 e 003 implementadas inteiras. A página principal tem os seis tokenizadores: o `o200k_base` e o `cl100k_base` da OpenAI e os modelos abertos Llama 4, Qwen4, Mistral Large 4 e Gemma 4, cujos vocabulários ficam versionados em `public/vocabularios/` (o do Llama 4 é o `tokenizer.model` da Meta, contado pelo `GptEncoding` do `gpt-tokenizer`). Seletor, exemplos, campos, tokens, contagens, faixa que apresenta o produto (título, dois links para a ferramenta e para a explicação, o imposto e as barras com a legenda de onde vêm os números), tabela dos carregados, limite e falha de carregamento. Logo abaixo da tabela, a seção do Claude, sempre à vista: a explicação em três itens e o quadro, com a contagem medida pela API da Anthropic nos seis exemplos, gravada em `public/js/medicao-claude.js` por `scripts/medir-claude.mjs`, e, no texto editado, a estimativa a partir do `o200k_base`, com a margem medida (±15%) à vista. A página de licenças (`public/licencas.html`), sem script, traz o texto completo de cada licença servida, que `test/paginas.test.js` compara com o arquivo de origem. A `public/404.html`, também sem script, carrega tudo a partir da raiz, porque a hospedagem a serve em qualquer endereço. Mais o favicon, o ícone de app e a imagem social (`public/social.png`). A hospedagem (spec 002) está no repositório: a pasta `public/` servida pela Cloudflare como Workers Static Assets (`wrangler.json`, `public/_headers`, `robots.txt`, `sitemap.xml`, `.well-known/security.txt`), publicada pelo `deploy.yml` e conferida no ar pelo `scripts/conferir-hospedagem.mjs`. A página está no ar em `https://tokenometro.ryanmorais.com.br`.

## Comandos comuns

```bash
# Instala as dependências
pnpm install

# Ativa o hook de pre-commit (uma vez por clone)
git config core.hooksPath .githooks

# Copia para public/vendor/ as bibliotecas que o navegador carrega (apaga e recria a pasta)
pnpm dependencias:copiar

# Baixa os vocabulários abertos da tabela do script e confere o SHA-256 (só o que falta ou mudou)
pnpm vocabularios:baixar

# Confere o site no ar contra public/ (precisa do public/vendor/ copiado; usa a rede)
pnpm hospedagem:conferir

# Mede os exemplos no Claude e grava public/js/medicao-claude.js (precisa da CLI `ant` logada:
# `ant auth login` antes, `ant auth logout` depois; usa a rede)
pnpm claude:medir

# Roda todos os testes
pnpm test

# Roda um arquivo de teste só
node --test test/copiar-dependencias.test.js

# Testes com cobertura
pnpm test:coverage
```

O portão de qualidade, na ordem do CI e do pre-commit:

```bash
# Confere a formatação (sem alterar arquivos)
pnpm format:check

# Lint
pnpm lint

# Checagem de tipos do JSDoc (nada é compilado)
pnpm typecheck

# Testes
pnpm test
```

```bash
# Corrige a formatação
pnpm format
```

## Arquitetura

Camadas: o que vai ao navegador é código do repositório, em `public/`, mais as bibliotecas de tokenização que `scripts/copiar-dependencias.mjs` copia de `node_modules` para `public/vendor/`, seguindo os imports relativos de cada entrada e levando a licença do pacote; nada é compilado. A lógica fica em módulos puros, sem DOM nem rede, para rodar igual no navegador e nos testes, e os testes (`node:test`) importam os mesmos arquivos que o navegador carrega. Detalhe da stack em [docs/stack.md](docs/stack.md); o porquê de cada decisão, nas specs de [specs/](specs/).

| Vai mexer em…                                       | Leia antes                                                                                                                             |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| uma biblioteca do navegador (`dependencies`)        | o cabeçalho e a lista `DEPENDENCIAS` de `scripts/copiar-dependencias.mjs`, o [NOTICE](NOTICE) e a seção dela em `public/licencas.html` |
| o que `public/**` pode fazer com texto              | a regra de `public/**` em `eslint.config.mjs` e `test/lint-dom.test.js`                                                                |
| o quadro do Claude ou um texto de exemplo           | o cabeçalho de `scripts/medir-claude.mjs` e os ADRs 6 a 9 de `specs/003-modelos-atuais/design.md`: exemplo mudado pede medir de novo   |
| um hook do Claude Code                              | `.claude/hooks/ferramentas.mjs` e `test/hooks.test.js`                                                                                 |
| o CI                                                | `.github/workflows/ci.yml` e a armadilha do nome do job em "Qualidade e automação", abaixo                                             |
| a hospedagem ou o deploy                            | o cabeçalho do `.github/workflows/deploy.yml`, os ADRs de `specs/002-hospedagem/design.md` e os testes que leem cada arquivo           |
| texto versionado (documentação, comentários, specs) | `test/impessoalidade.test.js`: o que ele recusa                                                                                        |
| uma spec                                            | [specs/README.md](specs/README.md): numeração, status, fases e como uma spec é testada                                                 |

> ⚠️ **Não regredir: o texto do visitante não sai do navegador.** Nenhuma requisição, log ou armazenamento leva o que foi colado na página: em `public/**`, inclusive nos workers, a regra de lint barra `localStorage`, `sessionStorage`, `indexedDB`, `caches`, `cookieStore` e `cookie` (`test/lint-dom.test.js`). Os vocabulários e as bibliotecas são servidos pelo próprio site; nenhum script, fonte ou imagem de terceiros.

> ⚠️ **Não regredir: o texto do visitante é dado, não marcação.** A página devolve na tela o texto colado, token por token, e ele pode conter `<script>`. Em `public/**`, texto vira nó só por `createElement` e `textContent`: a regra de lint barra `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `setHTMLUnsafe`, `createContextualFragment`, `srcdoc`, `document.write`, `eval` e `new Function` (`test/lint-dom.test.js`).

> ⚠️ **Não regredir: `public/vendor/` é gerado.** Ele sai de `pnpm dependencias:copiar` e não é versionado; o hook `proteger-gerados` bloqueia a edição manual (e a do `pnpm-lock.yaml`). Biblioteca nova para o navegador entra em `DEPENDENCIAS` de `scripts/copiar-dependencias.mjs`, com as entradas que a página importa, e precisa ser módulo ES com imports relativos: o script recusa o resto, e o teste com os pacotes de verdade importa a cópia de uma pasta isolada. Pacote com escopo fica sem o `@` (`vendor/huggingface/tokenizers/`), porque a Cloudflare responde 307 a caminho com `@`: aponte para ele por `pastaNoVendor`, nunca por `vendor/@...`.

> ⚠️ **Não regredir: `public/vocabularios/` tem o conteúdo idêntico ao publicado, com o hash da origem.** Os vocabulários e as licenças deles são de terceiros e versionados: o `.gitattributes` os tira da conversão de fim de linha, o Prettier e o teste de impessoalidade não os leem, e o `test/vocabularios.test.js` confere o SHA-256 de cada um contra a tabela de `scripts/baixar-vocabularios.mjs`. Os `tokenizer.json` ficam em JSON compacto (o do Mistral Large 4 e o do Gemma 4 não caberiam nos 25 MiB por arquivo da hospedagem), com dois hashes na tabela, o do publicado e o do compacto; o resto fica byte a byte. Trocar um vocabulário é mudar a tabela (commit e hashes) e rodar `pnpm vocabularios:baixar`, nunca editar o arquivo. A seção dele em `public/licencas.html` cita o commit e traz o texto da licença: o `test/paginas.test.js` reprova a página que não acompanhar.

## Convenções

- **Idioma do código, comentários, commits e specs: português** (projeto público e educativo). Strings visíveis, em português. Nomes técnicos universais (`token`, `encoding`, `BPE`) ficam como são.
- **Estilo dos arquivos:** siga o do restante do repositório: cabeçalho `@file` e JSDoc completo nas funções exportadas, `// @ts-check`, comentários que explicam o porquê, formatação pelo Prettier (`pnpm format`).
- **Textos de exemplo:** testes e documentação usam só textos escritos para o projeto; nunca texto pessoal, de cliente ou com direitos autorais de outra pessoa.
- **Interface:** mudança de interface passa antes pela spec da página, não começa pelo código.

## Qualidade e automação

- **CI** (`.github/workflows/ci.yml`): job `qualidade` (Prettier, ESLint, `tsc`, testes) e job `seguranca` (`pnpm audit --audit-level high`: só alta e crítica reprovam). Mais CodeQL e `dependency-review`. Toda `uses:` fixada por SHA, `runs-on: ubuntu-26.04`, todo `actions/checkout` com `persist-credentials: false`.
- **Ruleset `proteger-main`:** PR obrigatório, histórico linear, check `qualidade` exigido; o repositório só aceita squash. Nada de commit direto na `main`.

  > Cuidado: o check exigido é preso ao nome do job. Renomear o job `qualidade` do `ci.yml` trava todo PR até o ruleset ser atualizado.

- **Deploy** (`.github/workflows/deploy.yml`): roda depois do `CI` verde num push na `main` (`workflow_run`) ou à mão (`workflow_dispatch`), no ambiente `producao` do GitHub, restrito à `main`, com os segredos `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` só no passo que publica. Gera o `public/vendor/` (`pnpm install --frozen-lockfile --prod` e `pnpm dependencias:copiar`), publica com `wrangler deploy`, roda a conferência (`pnpm hospedagem:conferir`: cabeçalhos, 404, corpo byte a byte, compressão dos vocabulários, `http://`) e o Lighthouse de produção no celular e no desktop (`.github/lighthouse/`: reprovam o peso acima de 1,5 MB e a acessibilidade abaixo de 1). A falha deixa o run vermelho e não desfaz o deploy. `test/workflow-deploy.test.js` fixa os gatilhos, a condição do job, onde o segredo entra e as versões.

  > Cuidado: o `workflow_run` roda o arquivo da `main`. Mudança no `deploy.yml` só vale depois do merge, e o primeiro deploy é à mão.

  > Cuidado: o `wrangler` e o `@lhci/cli` vêm por `npx`, com a versão em `WRANGLER_VERSION` e `LHCI_VERSION` no `deploy.yml`. O Dependabot não os vê: a revisão é à mão, escolhendo a mais nova publicada há mais de 7 dias (`npm view <pacote> time`). Subir o `@lhci/cli` muda o Lighthouse embutido e pede conferir os limites.

- **Pre-commit** (`.githooks/pre-commit`): o mesmo portão do CI em modo verificação.
- **Hooks do Claude** em `.claude/` (scripts `.mjs` em `.claude/hooks/`, ligados por `.claude/settings.json`, com comando que parte de `$CLAUDE_PROJECT_DIR` para rodar com a sessão em qualquer pasta): `proteger-gerados` (PreToolUse, bloqueia a edição manual do `pnpm-lock.yaml` e de `public/vendor/`), `formatar` (PostToolUse, Prettier no arquivo editado) e `validar` (Stop, ESLint + `tsc` se há `.js`/`.mjs` alterado; testes ficam no pre-commit); `ferramentas.mjs` guarda os utilitários que os três usam. Os dois primeiros só agem em arquivo do projeto; o `test/hooks.test.js` confere isso e os comandos.

  > Cuidado: o teste do hook `formatar` cria `test/tmp-hook-*` dentro do projeto e apaga no fim. Se o teste for interrompido, a pasta sobra no `git status`: apague-a. Ela não pode entrar no `.gitignore`, porque o Prettier deixaria de formatar o arquivo que o teste usa.

## Fluxo de trabalho

Desenvolvimento guiado por specs: requirements, design e tasks, cada um aprovado antes do seguinte, numa pasta `specs/NNN-nome/` por marco. Convenções de numeração e status em [specs/README.md](specs/README.md). Uma branch por PR; o PR é mesclado pelo mantenedor depois da revisão. Antes de abrir o PR, rode o portão de qualidade e confira se o README (nas duas línguas), este arquivo e `docs/stack.md` refletem a mudança.

**Issue, PR ou spec, conforme o tamanho da mudança:**

- **Simples** (escopo evidente pelo diff, sem decisão a discutir: texto, docs, dependência, CI, correção pontual): direto num PR.
- **Complexa** (pede contexto, tem mais de uma solução, muda comportamento visível ou cabe em mais de um PR): uma issue antes, e o PR a fecha com `Closes #N`.
- **Grande** (funcionalidade nova, arquitetura, contrato público, migração): uma spec em `specs/` (requirements → design → tasks, cada fase aprovada antes da seguinte), acompanhada por uma issue.

Na dúvida, o nível de cima.

## Gestão de dependências

pnpm 12 (campo `packageManager` do `package.json`); `package.json` e `pnpm-lock.yaml` sempre juntos no commit. As `dependencies` são as bibliotecas que vão ao navegador, em versão exata: subir uma delas muda o que a página carrega, então rode `pnpm dependencias:copiar` e os testes depois. As `devDependencies` são só ferramentas (ESLint, Prettier, TypeScript como verificador de JSDoc, `@types/node`).

> Cuidado: `pnpm-workspace.yaml` guarda a configuração do pnpm 12 (o campo `pnpm` do `package.json` é ignorado): `minimumReleaseAge` de uma semana e, quando houver, as exceções aceitas do `pnpm audit` (`auditConfig.ignoreGhsas`), cada uma com o motivo e a condição de saída comentados ali.

> Cuidado: o Dependabot agrupa minor e patch num PR por ecossistema, com cooldown de 7 dias. Revise cada PR pelo diff e pelo changelog do pacote.
