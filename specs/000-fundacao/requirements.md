---
feature: Fundação do repositório (portão de qualidade, CI, cadeia de suprimentos, proteção da main, comunidade e documentação)
status: concluído
date: 2026-12-17
related: []
origin: engenharia reversa
---

# 000 — Fundação

## Contexto e problema

O Tokenômetro é um site estático sem build: o navegador carrega os módulos ES do repositório como estão, mais as bibliotecas de tokenização copiadas de `node_modules`. Sem compilador nem empacotador no caminho, não há etapa que pegue um erro antes de ele chegar ao visitante, e o que vem de terceiros é servido pelo próprio site.

Duas garantias da página dependem do que existe antes dela: o texto colado não sai do navegador e nunca vira marcação. Elas pedem uma guarda mecânica desde o primeiro arquivo, e não uma revisão depois de a página pronta.

A fundação foi construída em 2026-12-07, nos PRs #1 a #3, antes da spec 001. Esta spec a registra por engenharia reversa, a partir do código, dos testes, dos comentários e dos PRs. Ela leva o número `000` porque foi escrita depois das outras e construída antes delas; as outras não mudam de número. O que as specs 001 a 003 acrescentaram depois à mesma base está nas notas de implementação do design.

## Objetivos

- Um **portão de qualidade** só, com a mesma sequência no commit e no CI.
- **Instalação reprodutível** a partir do lockfile, com espera de uma semana para versão nova.
- **Cópia das bibliotecas do navegador** para dentro do site, com a licença de cada uma, sem CDN e sem build.
- **Guarda mecânica** contra texto virar HTML ou código em `public/`.
- **Trilha de segurança** no GitHub: auditoria das dependências, CodeQL, revisão de dependências e Dependabot, com permissão mínima.
- **`main` protegida**: só muda por pull request, com o portão exigido.
- **Documentação e arquivos de comunidade** para quem usa, contribui ou relata uma falha.

## Não-objetivos

- **A página**, os tokenizadores e os vocabulários: specs 001 e 003.
- **Hospedagem, deploy** e conferência do site no ar: spec 002.
- **Versão numerada, tag ou release**: o site se atualiza a cada merge na `main`.
- **CI em Windows ou macOS**: os jobs rodam só em Linux.

## Personas

- Como **quem mantém o projeto**, quero que o mesmo portão rode no commit e no CI, para um erro não depender de alguém lembrar de conferir.
- Como **quem contribui**, quero preparar o ambiente com poucos comandos e saber o que é exigido de um pull request.
- Como **quem edita com o Claude Code**, quero que o arquivo saia formatado e que a edição de um arquivo gerado seja barrada na hora, com o caminho certo.
- Como **quem encontra uma vulnerabilidade**, quero um canal privado e um prazo de resposta.
- Como **dev que lê o repositório**, quero saber por que cada ferramenta está aqui.

## Requisitos funcionais

### RF-01 — Rodar o portão de qualidade antes de cada commit

- **Given** um clone com o hook ativado (`git config core.hooksPath .githooks`) e as dependências instaladas
  **When** a pessoa faz um commit
  **Then** rodam, nesta ordem, `pnpm format:check`, `pnpm lint`, `pnpm typecheck` e `pnpm test`, e a primeira etapa que falha aborta o commit.
- **Given** um arquivo fora da formatação
  **When** o hook roda
  **Then** ele acusa o arquivo e não o altera.

### RF-02 — Rodar o mesmo portão no CI

- **Given** um pull request, um push na `main` ou um disparo manual
  **When** o workflow `CI` roda
  **Then** o job `qualidade` instala as dependências do lockfile e executa a sequência do RF-01, na mesma ordem.

### RF-03 — Reproduzir a instalação a partir do lockfile

- **Given** um clone novo com o Node 26 ou mais novo e o pnpm
  **When** a pessoa roda `pnpm install`
  **Then** as versões saem do `pnpm-lock.yaml`, com a versão do pnpm do campo `packageManager`.
- **Given** um `pnpm-lock.yaml` que não bate com o `package.json`
  **When** o CI instala com `--frozen-lockfile`
  **Then** o job falha antes de qualquer conferência.

### RF-04 — Esperar uma semana por uma versão nova

- **Given** uma versão de pacote publicada há menos de 7 dias
  **When** o pnpm resolve as dependências ou o Dependabot procura atualizações de rotina
  **Then** essa versão não é escolhida nem proposta.

### RF-05 — Copiar as bibliotecas do navegador para dentro do site

- **Given** as dependências instaladas
  **When** a pessoa roda `pnpm dependencias:copiar`
  **Then** `public/vendor/` é apagado e refeito só com os módulos que as entradas da lista alcançam pelos imports relativos, mais a licença de cada pacote, sem transformar nenhum arquivo.
- **Given** um módulo que importa um pacote pelo nome, um endereço absoluto, um arquivo fora do próprio pacote ou um caminho que não aponta para um arquivo
  **When** a cópia o alcança
  **Then** ela falha e diz qual import recusou.
- **Given** um texto vindo do pacote que entraria numa mensagem de erro
  **When** a cópia falha
  **Then** o caractere invisível aparece pelo código e o texto longo é cortado.

### RF-06 — Barrar no lint o texto que viraria HTML ou código

- **Given** um módulo em `public/` (`.js` ou `.mjs`), fora de `public/vendor/`
  **When** ele usa `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `setHTMLUnsafe`, `createContextualFragment`, `srcdoc`, `document.write`, `document.writeln`, `eval`, `new Function` ou a avaliação implícita de texto
  **Then** o ESLint reprova.
- **Given** o mesmo módulo com `createElement` e `textContent`
  **When** o ESLint roda
  **Then** ele passa.

### RF-07 — Auditar as dependências

- **Given** um pull request, um push na `main` ou um disparo manual
  **When** o job `seguranca` do CI roda
  **Then** uma vulnerabilidade conhecida de severidade alta ou crítica no lockfile reprova o job, e as de severidade menor ficam no log.

### RF-08 — Analisar o código com o CodeQL

- **Given** um pull request para a `main`, um push na `main` ou a execução semanal
  **When** o CodeQL roda
  **Then** os workflows e o JavaScript são analisados, cada um na própria categoria, e os alertas vão para a aba de segurança.

### RF-09 — Revisar as dependências que o pull request acrescenta

- **Given** um pull request que traz uma dependência com vulnerabilidade conhecida de severidade alta ou crítica
  **When** a revisão de dependências roda
  **Then** o check falha, sem ser um check exigido pela `main`.

### RF-10 — Manter as dependências e as Actions em dia

- **Given** o Dependabot ligado
  **When** chega o domingo, às 09:00 de São Paulo
  **Then** ele propõe as versões novas dos pacotes e das Actions, com minor e patch agrupados num pull request por ecossistema e cada major em separado.

### RF-11 — Proteger a `main`

- **Given** o ruleset `proteger-main` ativo
  **When** alguém tenta mudar a `main`
  **Then** a mudança só entra por pull request, com histórico linear e o check `qualidade` exigido, sem push forçado nem exclusão da branch.
- **Given** um pull request pronto
  **When** ele é integrado
  **Then** o repositório só oferece o squash, e a branch dele é apagada.
- **Given** as configurações do repositório
  **When** se confere a segurança
  **Then** estão ligados o relato privado de vulnerabilidade, os alertas e as correções de segurança do Dependabot, a varredura de segredos com bloqueio no push e a exigência de Action por SHA completo, e o token do Actions é, por padrão, só de leitura e não aprova pull request.

### RF-12 — Bloquear a edição manual de arquivo gerado

- **Given** o projeto aberto no Claude Code
  **When** o agente vai editar o `pnpm-lock.yaml` ou um arquivo de `public/vendor/`
  **Then** a edição é bloqueada e a mensagem diz o comando certo.
- **Given** outro arquivo do projeto, um arquivo fora dele ou um evento sem caminho
  **When** o hook roda
  **Then** ele deixa passar.

### RF-13 — Formatar o que foi editado e validar ao fim do turno

- **Given** um arquivo do projeto que o agente acabou de editar
  **When** a edição termina
  **Then** o Prettier o formata; um arquivo fora do projeto fica como está.
- **Given** um turno que termina com algum `.js` ou `.mjs` alterado
  **When** o ESLint ou o `tsc` acusa um erro
  **Then** o relatório volta ao agente para correção; se o erro persiste depois dela, o turno termina com um aviso, sem laço.
- **Given** um clone sem `node_modules`
  **When** os hooks rodam
  **Then** nenhum deles bloqueia por isso.

### RF-14 — Manter impessoal o que é versionado

- **Given** os arquivos versionados
  **When** a suíte roda
  **Then** ela reprova o nome do mantenedor fora dos arquivos de autoria e licença, o caminho ou a configuração que só existe na máquina dele, o link de uma sessão e o comando pessoal citado no `CLAUDE.md`, em `.claude/` ou nas specs.

### RF-15 — Oferecer os arquivos de comunidade

- **Given** uma pessoa que quer relatar, propor ou contribuir
  **When** ela abre o repositório
  **Then** encontra o `CONTRIBUTING.md`, o Código de Conduta, o `SECURITY.md` (canal privado, prazos, divulgação e escopo), os formulários de bug e de ideia, sem issue em branco, e o template de pull request com o checklist das garantias do projeto.

### RF-16 — Documentar o projeto

- **Given** quem chega ao repositório, em português ou em inglês
  **When** abre o `README.md` ou o `README.en.md`
  **Then** encontra o que é o projeto, como preparar o ambiente e os comandos do portão.
- **Given** quem vai mexer no código
  **When** procura o porquê de uma ferramenta ou o que não pode regredir
  **Then** encontra o `docs/stack.md`, o `CLAUDE.md` e as convenções das specs em `specs/README.md`.

### RF-17 — Guardar a fundação com uma suíte sem rede

- **Given** a suíte de testes
  **When** ela roda
  **Then** nenhum teste fala com a rede, e estão cobertos a cópia das bibliotecas (RF-05), a regra de lint (RF-06), os hooks `proteger-gerados` e `formatar` e o `settings.json` (RF-12, RF-13) e a impessoalidade (RF-14).
- **Given** um teste novo ou mudado
  **When** ele entra no repositório
  **Then** ele foi visto falhando uma vez, com a linha que guarda sabotada, e o pull request diz o que foi sabotado.

## Requisitos não funcionais

### RNF-01 — Cadeia de suprimentos dos workflows

Todo `uses:` é fixado pelo SHA completo, com a versão no comentário; o `permissions:` do topo é só de leitura, e o único job da fundação com escrita é o do CodeQL, para enviar os alertas; todo `actions/checkout` tem `persist-credentials: false`; todo job tem `timeout-minutes:` e todo workflow tem `concurrency:`; o runner é `ubuntu-26.04`, nunca `ubuntu-latest`.

### RNF-02 — Nada compilado

Nenhum passo transforma o que vai ao navegador. O TypeScript só confere os tipos do JSDoc, em modo estrito, sem emitir arquivo.

### RNF-03 — Mesmo resultado no Windows e no Linux

Os arquivos de texto têm fim de linha LF no repositório e no checkout, o hook de pre-commit é versionado com o bit de execução e os hooks do Claude Code chamam as ferramentas pelo `node`, sem depender do executável de cada sistema.

### RNF-04 — Licença e atribuição

O projeto é Apache-2.0. O `NOTICE` lista o que é redistribuído, e cada biblioteca copiada leva a própria licença.

### RNF-05 — Custo zero

Tudo o que a fundação usa é gratuito em repositório público: GitHub Actions, CodeQL, revisão de dependências, Dependabot e as ferramentas de código aberto.

### RNF-06 — Nenhum segredo

A fundação não usa segredo nem variável de ambiente, e o `.gitignore` deixa de fora os arquivos `.env`.

## Perguntas em aberto

Nenhuma.

## Decisões resolvidas

1. Repositório público, sob a Apache-2.0 (RNF-04).
2. Código, comentários, commits, documentação e specs em português; o README também em inglês (RF-16).
3. Sem versão numerada: cada spec é um marco da construção, e a fundação, anterior ao `v0.1`, não tem marco.
4. O check exigido na `main` é o `qualidade` (RF-11).
