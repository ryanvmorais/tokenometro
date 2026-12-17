---
feature: Fundação do repositório (portão de qualidade, CI, cadeia de suprimentos, proteção da main, comunidade e documentação)
status: concluído
date: 2026-12-17
related:
  - 000-fundacao/requirements.md
origin: engenharia reversa
---

# 000 — Fundação — design

## Visão geral da abordagem

O centro é um **portão único** de quatro etapas (Prettier, ESLint, `tsc` e testes), que roda igual no hook de pre-commit e no job `qualidade` do CI. Em volta dele, cada conferência de segurança é independente: a auditoria do lockfile num job próprio, o CodeQL e a revisão de dependências em workflows próprios e o Dependabot para manter tudo em dia. O que não cabe em arquivo (ruleset, relato privado, varredura de segredos) fica na configuração do GitHub. Nada disso custa ao projeto nem pede segredo (RNF-05, RNF-06).

O site não tem build (ADR-1 da spec 001), e isso desenha o resto: as bibliotecas chegam ao navegador por um script que copia e recusa o que não serviria, os tipos vivem em JSDoc, e é o lint que barra, antes do commit, o texto que viraria HTML.

Este documento foi escrito depois da construção. Os motivos dos ADRs são os registrados no `docs/stack.md`, nos comentários dos arquivos e nos PRs #1 a #3; quando nenhuma alternativa ficou registrada, o ADR diz isso.

## Layout de módulos

```text
package.json                      scripts do portão, dependências, versão do pnpm e do Node
pnpm-lock.yaml                    o grafo travado
pnpm-workspace.yaml               espera de uma semana para versão nova
eslint.config.mjs                 regras gerais e a regra de public/
tsconfig.json                     o verificador de JSDoc
.prettierrc.json, .prettierignore
.gitattributes, .gitignore
.githooks/pre-commit              o portão, em modo de conferência
.claude/
  settings.json                   liga os três hooks
  hooks/                          ferramentas.mjs, proteger-gerados.mjs, formatar.mjs, validar.mjs
.github/
  dependabot.yml                  npm e github-actions
  workflows/                      ci.yml, codeql.yml, dependency-review.yml
  ISSUE_TEMPLATE/                 bug_report.yml, feature_request.yml, config.yml
  pull_request_template.md
scripts/copiar-dependencias.mjs   node_modules → public/vendor/
test/                             copiar-dependencias, lint-dom, hooks e impessoalidade (.test.js)
docs/stack.md
specs/README.md
README.md, README.en.md, CLAUDE.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md
LICENSE, NOTICE
```

## Modelo de dados

A fundação não guarda dados. Duas listas no código dizem o que cada peça trata:

| Estrutura      | Onde                                 | Forma                                                                                                            |
| -------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `DEPENDENCIAS` | `scripts/copiar-dependencias.mjs`    | lista de `{ pacote, entradas, extras }`: o pacote, os módulos que a página importa e os arquivos levados à parte |
| `PROTEGIDOS`   | `.claude/hooks/proteger-gerados.mjs` | lista de `{ nome, casa, orientacao }`: o que é gerado, como reconhecê-lo e o caminho certo para mudá-lo          |

## Componentes

### `package.json`, lockfile e pnpm

`"type": "module"`, `engines` com Node 26 ou mais novo e a versão exata do pnpm em `packageManager`, de onde o CI a lê. As `dependencies` são o que vai ao navegador, em versão exata; as `devDependencies` são só ferramentas, com faixa. O `pnpm-workspace.yaml` guarda `minimumReleaseAge: 10080` (minutos, uma semana). — RF-03, RF-04, ADR-4, ADR-5

### Prettier, ESLint e `tsc`

O Prettier cuida do estilo (100 colunas, aspas duplas, vírgula final). O ESLint parte do preset recomendado, exige igualdade estrita, proíbe `var` e dá a cada pasta os globais do ambiente dela. O `tsc` roda com `checkJs`, `noEmit`, `strict` e `noUncheckedIndexedAccess` sobre o código do navegador, os testes, os scripts e os hooks. — RF-01, RNF-02, ADR-2

### Regra de `public/`

Um bloco do `eslint.config.mjs` vale para `public/**/*.js` e `public/**/*.mjs`, menos `public/vendor/`: `no-restricted-properties` com as formas de inserir HTML, mais `no-eval`, `no-new-func` e `no-implied-eval`. A mensagem da regra de HTML diz a saída certa: criar o nó e usar `textContent`. — RF-06, ADR-11

### Hook de pre-commit

`.githooks/pre-commit` é Bash com `set -euo pipefail`: anuncia e roda cada etapa, e a primeira que falha aborta o commit. Só confere. É ativado uma vez por clone. — RF-01, RNF-03, ADR-1

### `copiar-dependencias.mjs`

Para cada item de `DEPENDENCIAS`, lê os imports estáticos da entrada, segue os relativos e junta os arquivos alcançados aos extras, como a licença. O leitor procura a declaração no começo da linha, porque os pacotes trazem megabytes de vocabulário em texto, e a palavra `import` no meio dos dados não é uma declaração. — RF-05, RNF-04, ADR-6

### `ci.yml`

Dois jobs independentes, `qualidade` e `seguranca`, os dois com `pnpm install --frozen-lockfile`. O primeiro repete o portão; o segundo roda `pnpm audit --audit-level high`. Um push novo no mesmo pull request cancela o run anterior; na `main`, cada run é mantido. — RF-02, RF-07, RNF-01, ADR-1, ADR-7

### `codeql.yml` e `dependency-review.yml`

O CodeQL tem um job por linguagem (`actions` e `javascript-typescript`), sem build, em pull request, push na `main` e aos domingos. A revisão de dependências roda em todo pull request e falha a partir da severidade alta. — RF-08, RF-09, ADR-8, ADR-9

### `dependabot.yml`

Dois blocos, `npm` (que cobre o pnpm) e `github-actions`, semanais, com `cooldown` de 7 dias, minor e patch agrupados, limite de 5 pull requests abertos e prefixo de commit na convenção. As correções de segurança são ligadas no repositório e não esperam o `cooldown`. — RF-04, RF-10, ADR-10

### Hooks do Claude Code

`proteger-gerados` roda antes da edição e sai com 2 quando o arquivo é gerado; `formatar` roda depois dela e sempre sai com 0; `validar` roda ao fim do turno. `ferramentas.mjs` guarda o que os três usam: a raiz do projeto, a leitura do evento, `relativoAoProjeto` e a execução das ferramentas pelo `node`, direto em `node_modules`. Os comandos partem de `$CLAUDE_PROJECT_DIR`, para valer com a sessão aberta em qualquer pasta. — RF-12, RF-13, ADR-12

### Teste de impessoalidade

`test/impessoalidade.test.js` percorre o `git ls-files` e procura o nome do mantenedor, os comandos pessoais, o que só existe na máquina dele e o rastro de uma sessão. Fora de um clone, sem `.git`, ele é pulado. — RF-14, ADR-13

### Comunidade e documentação

O `SECURITY.md` promete confirmar o relato em até 7 dias e avaliá-lo em até 14, com divulgação em até 90, e separa a falha do projeto do erro comum de contagem. O Código de Conduta é o Contributor Covenant 3.0. O formulário de bug pede só texto de exemplo escrito por quem relata. O `docs/stack.md` diz o que cada ferramenta faz, por que foi escolhida e o que ficou de fora; o `CLAUDE.md`, os comandos e o que não pode regredir. — RF-15, RF-16, ADR-14

### Configuração do repositório no GitHub

Aplicada fora dos arquivos: o ruleset `proteger-main`, o squash como único método de integração, a exclusão da branch integrada, o relato privado, os alertas e as correções do Dependabot, a varredura de segredos com bloqueio no push, a exigência de SHA completo nas Actions e o token só de leitura por padrão. — RF-11

## Interfaces

- **Comandos:** `pnpm install`, `git config core.hooksPath .githooks`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:coverage`, `pnpm format` e `pnpm dependencias:copiar`.
- **Nome do check:** `qualidade` é contrato com o ruleset. Renomear o job trava todo pull request até o ruleset mudar junto.
- **Nome do workflow:** `CI` é contrato com o deploy da spec 002, que parte dele.
- **Hooks do Claude Code:** recebem o evento em JSON pelo stdin, com o arquivo em `tool_input.file_path`; a saída 2 bloqueia e devolve o stderr ao agente.

## ADRs

### ADR-1 — Um portão só, repetido no commit e no CI

**Decisão.** A mesma sequência de quatro etapas, na mesma ordem, no hook versionado em `.githooks/` e no job `qualidade`, sempre em modo de conferência.
**Alternativas.** Nenhuma registrada.
**Porquê.** O que passa no commit passa no CI, e verde no CI significa o mesmo que verde num clone limpo.
**Trade-off.** O commit espera a suíte inteira, e o hook precisa ser ativado uma vez por clone. Quem não o ativa só descobre a falha no CI.

### ADR-2 — TypeScript só como verificador de JSDoc

**Decisão.** Os tipos ficam em comentários JSDoc nos `.js`, conferidos por `tsc --noEmit` em modo estrito.
**Alternativas.** (a) arquivos `.ts`.
**Porquê.** Dá a segurança de tipos sem passo de build: o navegador não executa `.ts`, e o arquivo servido é o que está no repositório.
**Trade-off.** A sintaxe do JSDoc é mais verbosa que a do TypeScript.

### ADR-3 — Testes com o `node:test`

**Decisão.** A suíte usa o runner e o `assert` do próprio Node.
**Alternativas.** (a) Jest; (b) Vitest.
**Porquê.** Os dois trariam uma árvore grande de dependências para testar funções puras e scripts; o runner nativo não instala nada.
**Trade-off.** A cobertura depende de uma opção experimental do Node (`--experimental-test-coverage`).

### ADR-4 — pnpm com espera de uma semana

**Decisão.** O pnpm 12 gerencia os pacotes, com `minimumReleaseAge` de uma semana, o mesmo prazo do `cooldown` do Dependabot.
**Alternativas.** Nenhuma registrada.
**Porquê.** O lockfile é estrito, e uma versão recém-publicada pode estar quebrada ou comprometida no dia em que sai. Com o prazo nos dois lugares, a espera vale também para quem instala à mão.
**Trade-off.** Uma correção comum também espera a semana.

### ADR-5 — Versão exata no que vai ao navegador

**Decisão.** As `dependencies` são fixadas em versão exata; as `devDependencies` usam faixa, travada pelo lockfile.
**Alternativas.** Nenhuma registrada.
**Porquê.** Subir uma biblioteca do navegador muda o que a página carrega, e pede refazer a cópia e rodar os testes.
**Trade-off.** Toda atualização dessas bibliotecas passa pelo `package.json`, inclusive as de patch.

### ADR-6 — Bibliotecas copiadas para `public/vendor/`, fora do git

**Decisão.** Um script do projeto copia de `node_modules` só o que as entradas alcançam, com a licença, e recusa o que o navegador não resolveria. A pasta é gerada e não é versionada.
**Alternativas.** (a) CDN de terceiros; (b) empacotador (ADR-1 da spec 001).
**Porquê.** O site não depende de servidor externo para carregar código. Se uma versão nova passar a importar um pacote pelo nome, o erro aparece na cópia e nos testes, e não na página. Servir os arquivos é redistribuí-los, e por isso a licença vai junto.
**Trade-off.** Um script próprio para manter e um comando a rodar antes de abrir a página.

### ADR-7 — Auditoria em job próprio, que reprova a partir da severidade alta

**Decisão.** O `pnpm audit --audit-level high` roda num job separado do portão.
**Alternativas.** Nenhuma registrada.
**Porquê.** Com jobs independentes, a falha de um não esconde a do outro. Alta e crítica são as severidades que justificam furar a espera de uma semana; baixa e moderada aparecem no log e esperam a atualização normal.
**Trade-off.** As dependências são instaladas duas vezes por run.

### ADR-8 — CodeQL como workflow, não como "default setup"

**Decisão.** O CodeQL roda de um workflow versionado.
**Alternativas.** (a) o "default setup" do GitHub.
**Porquê.** O default roda num rótulo de runner que o repositório não controla, e os runs dele não podem ser reexecutados: um job pode ficar na fila para sempre. Como workflow, o runner é fixo e um job travado pode ser refeito.
**Trade-off.** Mais um workflow para manter.

### ADR-9 — Revisão de dependências fora dos checks exigidos

**Decisão.** O `dependency-review` roda em todo pull request, mas o ruleset não o exige.
**Alternativas.** (a) exigi-lo, como o `qualidade`.
**Porquê.** Um check instável ensina a ignorar os checks.
**Trade-off.** O ruleset não barra um pull request com ele vermelho; quem revisa precisa olhá-lo.

### ADR-10 — Atualizações agrupadas por semana

**Decisão.** O Dependabot junta minor e patch num pull request por ecossistema; cada major vem em separado.
**Alternativas.** (a) um pull request por pacote.
**Porquê.** Vários pull requests no mesmo lockfile, integrados em sequência, deixam o `pnpm-lock.yaml` em conflito ou inconsistente. O bloco das Actions existe porque, sem ele, os SHAs fixados envelhecem em silêncio.
**Trade-off.** Se um pacote do grupo quebra, o grupo inteiro espera.

### ADR-11 — HTML a partir de texto barrado no lint

**Decisão.** O ESLint recusa, em todo o `public/`, as formas de transformar texto em HTML ou em código.
**Alternativas.** Nenhuma registrada.
**Porquê.** A página devolve na tela o texto que o visitante cola, e ele pode conter `<script>`. A regra nasceu antes da página e vale para qualquer módulo de `public/`, com uma mensagem só, porque a saída certa é sempre a mesma.
**Trade-off.** Todo nó é criado à mão, com `createElement` e `textContent`.

### ADR-12 — Hooks do Claude Code que só agem no projeto

**Decisão.** Três hooks em JavaScript, sem dependência: um bloqueia a edição do que é gerado, um formata e um valida. Os dois primeiros ignoram arquivo de fora do projeto, e o `validar` não roda os testes.
**Alternativas.** (a) chamar as ferramentas por `pnpm exec`; (b) rodar também os testes ao fim do turno.
**Porquê.** O hook roda a cada edição: chamar o binário direto pelo `node` evita o custo de subir o pnpm e a diferença entre o executável do Windows e o do Unix. O agente também edita arquivos de outros lugares, que seguem as regras de lá. Os testes podem estar legitimamente vermelhos no meio de uma mudança, e já rodam no commit e no CI.
**Trade-off.** O caminho dos binários dentro de `node_modules` fica escrito no código.

### ADR-13 — Impessoalidade conferida por teste

**Decisão.** Um teste da suíte lê os arquivos versionados e reprova o que só serve a quem mantém o projeto.
**Alternativas.** Nenhuma registrada.
**Porquê.** O que está versionado é escrito para quem clona: um comando ou um caminho que só existe na máquina do mantenedor deixa essa pessoa sem saber o que fazer. Como teste, a regra roda em todo commit, inclusive nos que só mudam documentação.
**Trade-off.** Um comando pessoal de uma família nova precisa entrar na lista do teste.

### ADR-14 — Só os formulários, sem issue em branco nem link de vulnerabilidade

**Decisão.** O seletor de issues oferece bug e ideia, com a issue em branco desligada, e o `config.yml` não traz link para o relato de vulnerabilidade.
**Alternativas.** (a) um link próprio para o relato privado.
**Porquê.** Os dois formulários cobrem bug e ideia. Com o relato privado ligado e o `SECURITY.md`, o GitHub já mostra essa opção, e o link apareceria duplicado.
**Trade-off.** Uma dúvida que não é bug nem ideia usa um dos dois formulários.

## Impacto no código existente

Repositório novo: antes do PR #1 havia só a licença e um README mínimo, sem código nem migração.

## Estratégia de testes

Tudo com `node:test`, sem rede (RF-17, ADR-3). Os pontos de encaixe:

| Ponto de encaixe                                                                       | O que o teste pega                                                                                                             |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| as funções exportadas por `scripts/copiar-dependencias.mjs`                            | import não seguido, recusa que deixou de recusar, arquivo a mais ou a menos, licença ausente, mensagem com texto cru do pacote |
| a cópia dos pacotes de verdade, importada de uma pasta isolada                         | versão nova de um pacote que deixou de servir ao navegador                                                                     |
| o ESLint com a configuração do projeto, sobre trechos de código                        | forma de inserir HTML que deixou de ser recusada, regra que não alcança uma pasta ou uma extensão                              |
| os hooks `proteger-gerados` e `formatar`, chamados como processo com o evento no stdin | edição de arquivo gerado que passou, ação num arquivo fora do projeto, queda com evento sem caminho ou que não é JSON          |
| `.claude/settings.json`                                                                | comando com caminho relativo ou que aponta para um script que não existe                                                       |
| os arquivos do `git ls-files`                                                          | nome, caminho, comando ou link pessoal em arquivo versionado                                                                   |

Os testes negativos têm controle positivo: o lint aceita `textContent` e `createElement`, o hook deixa editar o arquivo comum, e os detectores de impessoalidade são testados nos dois sentidos, com o que devem acusar e o que devem deixar passar. O portão, os workflows e a configuração do repositório são conferidos pelos próprios runs do CI e pela API do GitHub.

## Notas de implementação

- **Suíte na entrega:** 114 testes em quatro arquivos, cada um visto vermelho ao menos uma vez, em 115 sabotagens descritas no PR #1.
- **Conferência na entrega (PR #1):** os seis checks do primeiro run verdes; zizmor (também em `--persona pedantic`), semgrep, detect-secrets e gitleaks, rodados à parte do CI, sem achado; assinaturas e atestações do registro conferidas com `npm audit signatures`; cada SHA de Action conferido contra a tag.
- **Configuração do GitHub:** ruleset criado em 2026-12-07; lida pela API em 2026-12-17, com tudo o que o RF-11 descreve.
- **O que as specs seguintes acrescentaram à fundação:**
  - a regra de `public/` barra também o armazenamento do navegador, e os workers têm os próprios globais (ADR-9 da spec 001);
  - os vocabulários ficam fora da conversão de fim de linha, do Prettier e do teste de impessoalidade (ADR-7 da spec 001);
  - o linkedom entrou nas `devDependencies` (ADR-6 da spec 001), e as fontes, nas bibliotecas copiadas;
  - o workflow de deploy entrou ao lado dos três da fundação (ADR-6 da spec 002), e a pasta de um pacote com escopo perdeu o `@` em `public/vendor/` (PR #23).
- **Outras mudanças depois da entrega:** o checklist virou a última seção do template de pull request (PR #11), o `SECURITY.md` ganhou o endereço do formulário privado (PR #44) e o Código de Conduta passou a apontar para o relato privado do GitHub (PR #47).
