---
feature: Fundação do repositório (portão de qualidade, CI, cadeia de suprimentos, proteção da main, comunidade e documentação)
status: concluído
date: 2026-12-17
related:
  - 000-fundacao/requirements.md
  - 000-fundacao/design.md
origin: engenharia reversa
---

# 000 — Fundação — Tasks

O registro da construção, feita em 2026-12-07: uma etapa por pull request e uma para a configuração do GitHub. O portão de qualidade das etapas 1 a 3 é:

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
```

## Etapa 1 — Esqueleto, portão e CI (PR #1)

Bloqueada por: nenhuma.

Entrega: um clone limpo instala pelo lockfile, passa no portão e tem o mesmo resultado no CI.

- [x] `LICENSE` (Apache-2.0), no commit inicial, e `NOTICE` com o que é redistribuído. — RNF-04
- [x] `package.json`, `pnpm-lock.yaml` e `pnpm-workspace.yaml`: scripts do portão, Node 26, pnpm em `packageManager`, bibliotecas do navegador em versão exata e espera de uma semana. — RF-03, RF-04, ADR-4, ADR-5
- [x] `.prettierrc.json`, `.prettierignore` e `tsconfig.json`: formatação e verificação do JSDoc em modo estrito, sem emitir. — RF-01, RNF-02, ADR-2
- [x] `.gitattributes` e `.gitignore`: LF em todo texto; gerados, caches e `.env` fora do git. — RNF-03, RNF-06
- [x] `eslint.config.mjs` e `test/lint-dom.test.js`: globais por ambiente e a regra de `public/`, com um caso por forma proibida e o controle positivo. — RF-06, RF-17, ADR-3, ADR-11
- [x] `scripts/copiar-dependencias.mjs` e `test/copiar-dependencias.test.js`: leitura dos imports, recusas, licenças, mensagens tratadas e a cópia dos pacotes de verdade importada de uma pasta isolada. — RF-05, RF-17, RNF-04, ADR-6
- [x] `.githooks/pre-commit`: o portão em modo de conferência, com o bit de execução. — RF-01, RNF-03, ADR-1
- [x] `.claude/settings.json`, `.claude/hooks/` e `test/hooks.test.js`: `proteger-gerados`, `formatar` e `validar`, com os comandos a partir da pasta do projeto. — RF-12, RF-13, RF-17, RNF-03, ADR-12
- [x] `test/impessoalidade.test.js`: os arquivos versionados e os detectores, testados nos dois sentidos. — RF-14, RF-17, ADR-13
- [x] `.github/workflows/ci.yml`: jobs `qualidade` e `seguranca`. — RF-02, RF-07, RNF-01, RNF-05, ADR-1, ADR-7
- [x] `.github/workflows/codeql.yml` e `.github/workflows/dependency-review.yml`. — RF-08, RF-09, RNF-01, RNF-05, ADR-8, ADR-9
- [x] `.github/dependabot.yml`: `npm` e `github-actions`, semanais e agrupados, com `cooldown` de 7 dias. — RF-04, RF-10, ADR-10
- [x] Portão de qualidade. — 114 testes; Prettier, ESLint e `tsc` verdes, também num clone limpo com `pnpm install --frozen-lockfile`; os 6 checks do primeiro run verdes; `pnpm audit --audit-level high` sem reprovar

## Etapa 2 — Documentação e política de segurança (PR #2)

Bloqueada por: etapa 1.

Entrega: quem chega sabe o que é o projeto, como desenvolver, como contribuir e como relatar uma vulnerabilidade.

- [x] `README.md` e `README.en.md`: o que é, para quem, o estado e o desenvolvimento, com o portão. — RF-16
- [x] `CLAUDE.md`: comandos, camadas, o que ler antes de mexer e o que não pode regredir. — RF-16
- [x] `docs/stack.md`: cada tecnologia, o porquê e o que ficou de fora. — RF-16, ADR-2, ADR-3, ADR-4, ADR-6
- [x] `specs/README.md`: convenções, como uma spec é testada e o roadmap. — RF-16, RF-17
- [x] `CONTRIBUTING.md`, `SECURITY.md` e `CODE_OF_CONDUCT.md`. — RF-15
- [x] Portão de qualidade. — 114 testes; Prettier, ESLint e `tsc` verdes, com os arquivos novos lidos pelo teste de impessoalidade

## Etapa 3 — Formulários de issue e template de pull request (PR #3)

Bloqueada por: etapa 2.

Entrega: bug, ideia e pull request chegam com o que é preciso para agir.

- [x] `.github/ISSUE_TEMPLATE/`: `bug_report.yml`, `feature_request.yml` e `config.yml`, sem issue em branco. — RF-15, ADR-14
- [x] `.github/pull_request_template.md`: o checklist das garantias do projeto e o registro da sabotagem dos testes. — RF-15, RF-17
- [x] Portão de qualidade. — 114 testes; Prettier, ESLint e `tsc` verdes

## Etapa 4 — Configuração do repositório no GitHub

Bloqueada por: etapa 1 (o check exigido precisa existir).

Entrega: a `main` só muda por pull request, com o portão exigido, e os recursos de segurança do GitHub estão ligados.

- [x] Ruleset `proteger-main`: pull request, histórico linear, check `qualidade`, sem push forçado nem exclusão. — RF-11
- [x] Squash como único método de integração e exclusão da branch integrada. — RF-11
- [x] Relato privado de vulnerabilidade, alertas e correções do Dependabot, varredura de segredos com bloqueio no push, SHA completo exigido nas Actions e token do Actions só de leitura por padrão. — RF-11, RNF-01
- [x] Portão da etapa, por leitura da API em 2026-12-17. — ruleset ativo com as cinco regras, só o squash habilitado e cada item acima ligado
