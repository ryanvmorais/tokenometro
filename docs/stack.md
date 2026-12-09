# A stack, e o porquê

Cada tecnologia que sustenta o Tokenômetro: o que faz, por que foi escolhida no lugar da alternativa e os poucos conceitos que valem estudar primeiro.

Este mapa não é exaustivo: o grafo completo de versões está no `pnpm-lock.yaml`. Aqui está a forma do projeto e o raciocínio por trás de cada peça. Ele cobre o que existe hoje no repositório: a página com os seis tokenizadores, a página de licenças, os portões de qualidade, o CI, a cópia das dependências do navegador e a hospedagem.

O projeto é JavaScript sem build, mais ferramentas que rodam só na máquina de quem desenvolve:

```text
node_modules/ (gpt-tokenizer, @huggingface/tokenizers, Chivo e Chivo Mono)
        │ pnpm dependencias:copiar
        ▼
public/vendor/ (módulos ES e licenças, gerado)  ──►  o navegador carrega direto
        ▲
        │ os mesmos módulos
test/*.test.js (node:test, Node 26)
        ▲
        │ conferidos por
Prettier · ESLint · tsc (JSDoc)  ──►  pre-commit local e job `qualidade` do CI
```

---

## Linguagem e módulos

### JavaScript (ES2024, módulos nativos)

O código do projeto. O que vai ao navegador são módulos ES (`import`/`export`), carregados direto, sem empacotador. O `"type": "module"` do `package.json` faz o Node ler os mesmos arquivos do mesmo jeito nos testes.

**Por que este:** medido em 2026-12-07, um empacotador não reduz o que o visitante baixa. O esbuild, o Vite e os módulos ES publicados deram o mesmo total, cerca de 1.280 KB em brotli, com diferença menor que 1 KB. O Vite instalaria 16 pacotes contra 2 do esbuild, e nenhum dos dois compensa o passo de build a mais. Alternativa descartada: um empacotador. Trade-off: o `gpt-tokenizer` chega ao navegador como uma cascata de cerca de 23 módulos; se a medição de desempenho no ar acusar essa cascata, um empacotador entra só para as dependências.

**Estudar:** `import`/`export` e módulos ES no navegador (`<script type="module">`), imports relativos com extensão `.js`, `textContent` contra `innerHTML`.

**Docs:** [MDN: módulos JavaScript](https://developer.mozilla.org/pt-BR/docs/Web/JavaScript/Guide/Modules).

### JSDoc com `// @ts-check` e TypeScript como verificador

Os tipos vivem em comentários JSDoc (`@param {string}`, `@returns`, `@typedef`) dentro dos próprios `.js`. O `tsc --noEmit` lê os comentários e confere o código em modo `strict`; nada é compilado, e o que vai ao navegador é o arquivo que está no repositório. O `tsconfig.json` liga `noUncheckedIndexedAccess`, que obriga a tratar o `undefined` de um índice fora do limite.

**Por que este:** dá a segurança de tipos do TypeScript sem o passo de build. Alternativa descartada: arquivos `.ts`, que o navegador não executa sem transpilar.

**Estudar:** `@typedef` e `@param` com tipos de união, `// @ts-check`, `strict` e `noUncheckedIndexedAccess`.

**Docs:** [TypeScript: JSDoc Reference](https://www.typescriptlang.org/docs/handbook/jsdoc-supported-types.html).

---

## Tokenização

### `gpt-tokenizer`

Biblioteca MIT, sem dependências, que conta e codifica tokens dos encodings da OpenAI: `o200k_base` (do GPT-4o em diante) e `cl100k_base` (GPT-4). É publicada como ESM com imports relativos `.js`, então o navegador a carrega sem empacotar. A classe `GptEncoding` dela, montada com os ranks do `tokenizer.model` da Meta e o padrão de divisão do `o200k_base`, conta também o Llama 4 (`public/js/adaptadores/tiktoken.js`).

**Por que este, e não `js-tiktoken`:** o `js-tiktoken` 1.0.21 não carrega no navegador sem empacotador (um chunk importa `base64-js`, que é CommonJS) e não sai versão nova dele desde 2025-08. Fidelidade: nos testes de 2026-12-07, o `gpt-tokenizer` deu ids idênticos aos do `tiktoken` oficial em Python em 17 de 17 textos; o `test/copiar-dependencias.test.js` confere ids contra valores do `tiktoken`.

**Estudar:** o que é um encoding (`o200k_base` contra `cl100k_base`), `encode` e `decode`, por que o mesmo texto gera contagens diferentes em encodings diferentes.

**Docs:** [gpt-tokenizer no GitHub](https://github.com/niieani/gpt-tokenizer).

### `@huggingface/tokenizers`

Leitor do `tokenizer.json` dos modelos abertos que a página oferece (Qwen4, Mistral Large 4 e Gemma 4). É Apache-2.0, não tem dependências, e o arquivo do navegador (`dist/tokenizers.min.mjs`) tem 36,6 KB (10,2 KB em brotli), sem imports nem `eval`.

**Por que este:** lê o formato `tokenizer.json` sem trazer o `transformers.js` inteiro. Por que não usá-lo também para a OpenAI: o vocabulário `o200k` nesse formato pesa cerca de 2,4 vezes o do `gpt-tokenizer` (2,06 MB contra 761 KB em brotli).

**Estudar:** o formato `tokenizer.json` (vocabulário, regras de junção, pré-tokenizador), BPE (byte-pair encoding), a diferença entre `encode` e a lista de tokens como texto.

**Docs:** [tokenizers.js no GitHub](https://github.com/huggingface/tokenizers.js).

### Cópia das dependências para `public/vendor/`

O script `scripts/copiar-dependencias.mjs` (`pnpm dependencias:copiar`) copia de `node_modules` para `public/vendor/` só o que as entradas alcançam, seguindo os imports relativos, e leva a licença de cada pacote, porque servir os arquivos é redistribuí-los. Ele recusa o que o navegador não resolveria sozinho: import de pacote, endereço absoluto e import relativo que não aponta para um arquivo. O `public/vendor/` é gerado e não é versionado; o hook do Claude Code e o ESLint o tratam como código de terceiros.

**Por que este:** o site não depende de CDN de terceiros e não precisa de build. Se uma versão nova de uma dependência passar a importar um pacote pelo nome, o erro aparece na cópia e nos testes, e não na página. Alternativas descartadas: CDN de terceiros e empacotador.

**Estudar:** resolução de módulos ES no navegador (import relativo contra import de pacote), `node:fs/promises`, o que a licença de cada pacote exige ao redistribuir.

### Vocabulários abertos em `public/vocabularios/`

O script `scripts/baixar-vocabularios.mjs` (`pnpm vocabularios:baixar`) baixa o `tokenizer.json` do Qwen4 (o da pasta `tokenizer-compat/`, que a equipe do Qwen publica ao lado do tokenizador principal dela), do Mistral Large 4 e do Gemma 4, de um endereço fixado num commit do Hugging Face, e o `tokenizer.model` do Llama 4, do repositório da Meta no GitHub, também fixado num commit; confere o SHA-256 e grava em `public/vocabularios/<id>/`, com a licença ao lado (e, no Llama 4, a política de uso aceitável e o `NOTICE` que a licença exige, escrito pelo projeto e só conferido pelo script). O `tokenizer.model` é gravado como `tokenizer.model.txt`, porque a hospedagem só comprime arquivo com tipo de texto, e o tipo sai da extensão. Os `tokenizer.json` são gravados em JSON compacto, sem os espaços do publicado, para caber no limite de 25 MiB por arquivo da hospedagem (o do Mistral Large 4 tem 27,9 MB como publicado e 12,6 MB compacto; o do Gemma 4, 32,2 MB e 13,6 MB): o script confere o hash do publicado, que o compacto lido de novo é igual ao publicado lido, e o hash do compacto. Um hash diferente aborta sem gravar nada. Os outros arquivos são versionados byte a byte: o `.gitattributes` tira a pasta da conversão de fim de linha, e o `test/vocabularios.test.js` confere o hash de cada arquivo. O adaptador `public/js/adaptadores/huggingface.js` converte cada token de volta aos bytes do texto, pelo esquema que o `tokenizer.json` declara: o byte-level do GPT-2 (`Ġ` no lugar do espaço), no Qwen4 e no Mistral Large 4, ou o do Gemma (`▁` no lugar do espaço e o caractere fora do vocabulário em tokens de byte, `<0xNN>`); um vocabulário de outro esquema é recusado.

**Por que este:** com o commit fixo e o hash conferido, trocar um vocabulário aparece no diff e não acontece sem querer, e o site não depende do Hugging Face no ar. Alternativas descartadas: servir direto do Hugging Face (texto e visitante sairiam do site) e baixar no deploy (a rede entraria em toda publicação). O preço é cerca de 25 MB no repositório.

**Estudar:** SHA-256 como garantia de integridade, `.gitattributes` (`-text`), o mapa de bytes do GPT-2 (`bytes_to_unicode`), tokens especiais e `add_special_tokens`, normalização Unicode (NFC).

**Docs:** [Hugging Face Hub: download de arquivos](https://huggingface.co/docs/hub/models-downloading); [gitattributes](https://git-scm.com/docs/gitattributes).

### Medição do Claude pela CLI `ant`

O Claude não publica o tokenizador, e a página não manda o texto do visitante à Anthropic. O script `scripts/medir-claude.mjs` (`pnpm claude:medir`) roda à mão, com a CLI `ant` da Anthropic logada numa organização (`ant auth login` antes, `ant auth logout` depois): para cada geração de tokenizador, conta os doze textos dos exemplos pelo endpoint gratuito de contagem (`ant messages count-tokens`), desconta a moldura que a API soma a toda mensagem (a contagem do texto `a`, menos 1), calcula o fator de cada idioma contra o `o200k_base` e a margem de uma validação "deixa um de fora", e grava `public/js/medicao-claude.js`, com o hash de cada texto. A CLI é chamada sem shell, com a mensagem como argumento JSON. A página só importa o módulo gravado; `public/js/claude.js` decide se o quadro mostra a medida (os dois campos são um exemplo) ou a estimativa, com "≈" e a margem medida.

**Por que este:** a CLI usa o login de quem roda, sem chave de API numa variável de ambiente que outras ferramentas da máquina leriam, e o resultado versionado deixa a medição à vista no diff. Alternativas descartadas: chamar a API a partir da página (o texto sairia do navegador) e o script com chave em `ANTHROPIC_API_KEY`.

**Estudar:** contagem de tokens pela API (`count_tokens`), validação cruzada "deixa um de fora", `child_process.execFile` sem shell.

**Docs:** [Contagem de tokens](https://platform.claude.com/docs/en/build-with-claude/token-counting).

---

## Na página

### Web Workers de módulo

Cada tokenizador carrega o vocabulário e conta os tokens num worker próprio (`public/js/tokenizador.worker.js`, aberto com `type: "module"`), criado na primeira vez que ele é escolhido. A página manda o texto do campo 150 ms depois da última tecla, com um número de sequência por campo, e descarta a resposta que chega depois de uma mais nova. O worker devolve os bytes dos tokens e onde cada um termina, transferidos sem cópia. A página escreve a contagem na hora e monta os blocos na thread principal logo depois do quadro pintado, para o número novo não esperar o leiaute de milhares de blocos.

**Por que estes:** montar um vocabulário aberto leva até 1 s e ocupa de 90 a 190 MB; na thread principal, isso travaria a digitação. Com um worker por tokenizador, uma falha em um não derruba os outros, dois carregam ao mesmo tempo, e encerrar um devolve a memória dele. Alternativas descartadas: um worker para todos e a contagem na thread principal.

**Estudar:** `new Worker(url, { type: "module" })`, `postMessage` com objetos transferíveis (`ArrayBuffer`), espera de digitação (_debounce_) e descarte de resposta velha por número de sequência, por que trabalho longo na thread principal trava a página.

**Docs:** [MDN: usando Web Workers](https://developer.mozilla.org/pt-BR/docs/Web/API/Web_Workers_API/Using_web_workers).

### Chivo e Chivo Mono (`@fontsource-variable`)

As duas fontes da página, em versão variável (pesos de 100 a 900 num arquivo só), da OFL-1.1. O script de cópia leva os arquivos `woff2` dos subconjuntos latinos para `public/vendor/`, e a folha `public/css/pagina.css` declara o próprio `@font-face`, com `font-display: swap`.

**Por que estes:** o site serve as fontes sem depender de terceiros, e uma fonte variável cobre os pesos 400, 700 e 900 com um arquivo: 33 KB do Chivo e 26 KB do Chivo Mono no subconjunto latino, que já cobre o português. Alternativas descartadas: Google Fonts, que levaria o visitante a outro servidor, e só as fontes do sistema, que mudariam o desenho.

**Estudar:** `@font-face`, `font-display`, `unicode-range` e subconjuntos, fontes variáveis e o eixo `wght`.

**Docs:** [Fontsource: Chivo](https://fontsource.org/fonts/chivo); [MDN: @font-face](https://developer.mozilla.org/pt-BR/docs/Web/CSS/@font-face).

---

## Ferramentas de desenvolvimento

### Node 26 e `node:test`

O Node só roda as ferramentas e os testes; ele não está no site. O runner nativo (`node --test`) acha os arquivos `test/*.test.js` e roda sem instalar nada; `--experimental-test-coverage` dá a cobertura. O `engines` do `package.json` pede Node 26 ou mais novo, e o CI usa a mesma versão.

**Por que este:** zero dependência de teste. Alternativas descartadas: Jest e Vitest, que trariam uma árvore grande de dependências para testar funções puras e scripts.

**Estudar:** `describe`/`it`, `node:assert/strict`, tabelas de casos (um array de pares entrada/saída percorrido num laço).

**Docs:** [Node.js: test runner](https://nodejs.org/api/test.html).

### linkedom

Um DOM sem navegador, só nos testes: `test/tela.test.js` monta um documento com ele e confere o que `public/js/tela.js` constrói (blocos de token, contagem, mostrador, seletor e tabela), e `test/paginas.test.js` lê o HTML das páginas. Leiaute, temas e comportamento de verdade são conferidos num navegador.

**Por que este:** medido na concepção contra o jsdom e o happy-dom, com o mesmo resultado no uso da tela: instala 7 MB contra 21 MB dos outros dois, monta o documento em 213 ms contra 747 ms do jsdom e teve 3 versões no último ano. O happy-dom saiu por 7 avisos de segurança altos ou críticos desde 2024. Trade-off: fora da fatia que a tela usa (`createElement`, `textContent`, classes e `aria-*`), ele é menos fiel à especificação que o jsdom.

**Estudar:** `parseHTML` do linkedom, `createElement`/`createElementNS` e `textContent` contra `innerHTML`, o que um DOM simulado prova e o que só o navegador prova.

**Docs:** [linkedom no GitHub](https://github.com/WebReflection/linkedom).

### pnpm 12

O gerenciador de pacotes. A versão fica no campo `packageManager` do `package.json`, e o CI a lê de lá. A configuração mora em `pnpm-workspace.yaml`: `minimumReleaseAge` de uma semana, o mesmo cooldown do Dependabot. As versões nos manifestos são exatas nas dependências do navegador.

**Por que este:** lockfile estrito e o `minimumReleaseAge`, que dá ao `pnpm install` a mesma espera de uma semana do Dependabot: uma release recém-publicada pode estar quebrada ou comprometida no dia em que sai.

**Estudar:** `pnpm install --frozen-lockfile` (o que o CI roda), `pnpm audit`, `minimumReleaseAge`.

**Docs:** [pnpm](https://pnpm.io/pt/).

### ESLint 10

Encontra erro de lógica no código (variável não definida, `==` no lugar de `===`, `var`). A configuração em `eslint.config.mjs` separa os globais do navegador (`public/`) dos do Node (`test/`, `scripts/` e `.claude/`). Em `public/`, proíbe `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` e `new Function`, porque a página devolve na tela o texto que o visitante colou e ele pode conter `<script>`; `test/lint-dom.test.js` confere que a regra recusa cada forma.

**Por que este:** é o linter padrão do ecossistema. O estilo fica com o Prettier, então não há regra de formatação no ESLint.

**Estudar:** configuração flat (`eslint.config.mjs`), `globals`, `no-restricted-properties`.

**Docs:** [ESLint](https://eslint.org/docs/latest/).

### Prettier 3

Formata JavaScript, JSON, YAML e Markdown. O `pnpm format:check` falha se algum arquivo estiver fora do padrão e o `pnpm format` corrige.

**Por que este:** acaba com a discussão de estilo e deixa o diff do PR só com mudança de verdade.

**Estudar:** `.prettierrc.json`, `.prettierignore`, a diferença entre `--check` e `--write`.

**Docs:** [Prettier](https://prettier.io/docs/).

---

## Hospedagem

### Cloudflare Workers Static Assets

O site é a pasta `public/` servida como um Worker só de arquivos, sem código de servidor, no domínio da rota do `wrangler.json` (a fonte única do endereço). O `wrangler.json` diz a pasta, a 404 (`404-page`: a `404.html` com status 404) e desliga o endereço `*.workers.dev`, as pré-visualizações e a observabilidade. O `public/_headers` põe os cabeçalhos de segurança em tudo, num bloco só: a CSP da `<meta>` mais `frame-ancestors 'none'`, HSTS sem `includeSubDomains`, `nosniff`, `no-referrer`, `Permissions-Policy` e os dois `Cross-Origin-*`. O cache fica no padrão da plataforma: todo arquivo revalida, e o que não mudou volta como 304.

**Por que este:** servir arquivo é gratuito e ilimitado, o `_headers` vale e a 404 é explícita. A Cloudflare manda usar Workers no lugar do Pages em projeto novo.

**Estudar:** a diferença entre Worker e assets, o arquivo `_headers`, HSTS, ETag e a revalidação.

**Docs:** [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) · [`_headers`](https://developers.cloudflare.com/workers/static-assets/headers/).

### Deploy pelo GitHub Actions, com o `wrangler`

O `deploy.yml` roda depois do CI verde num push na `main` (`workflow_run`), ou à mão (`workflow_dispatch`). Ele confere se o commit ainda é a ponta da `main` e gera o `public/vendor/` com `pnpm install --frozen-lockfile --prod` e `pnpm dependencias:copiar`, sem segredo. Depois publica com `wrangler deploy`. O job usa o ambiente `producao` do GitHub, só para a `main`, com os segredos `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`, que entram só no passo que publica.

O `wrangler` e o `@lhci/cli` não são dependências do projeto: vêm por `npx`, com a versão fixa nas variáveis `WRANGLER_VERSION` e `LHCI_VERSION` do workflow e a carência de 7 dias do `npm_config_min_release_age`. O Dependabot não vê o `npx`, então essas duas versões são revisadas à mão: a mais nova publicada há mais de 7 dias, conferida com `npm view <pacote> time`.

**Por que este:** se o `qualidade` ou o `seguranca` falham, o deploy nem começa, e um PR ou um fork nunca toca o segredo. Fora do `package.json`, a árvore do `wrangler` não entra no `pnpm audit` obrigatório.

**Estudar:** `workflow_run`, ambientes e segredos de ambiente, por que o segredo fica num passo só.

**Docs:** [`wrangler`](https://developers.cloudflare.com/workers/wrangler/) · [eventos que disparam workflows](https://docs.github.com/pt/actions/reference/workflows-and-actions/events-that-trigger-workflows) · [ambientes](https://docs.github.com/pt/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).

### Conferência do que está no ar e Lighthouse de produção

Logo depois do deploy, no mesmo job, `scripts/conferir-hospedagem.mjs` consulta o endereço real e o compara com `public/`. Ele confere os cabeçalhos em cada tipo de resposta, a 404, o redirecionamento da página de licenças, o tipo do código, o corpo byte a byte e a compressão dos vocabulários. Também confere que o `http://` não serve o site. Ele usa `node:https`, não o `fetch`, para contar os bytes como chegam, e escreve uma tabela no log do passo e no resumo do run. Logo depois de publicar, a borda pode servir a versão anterior por alguns segundos, e por isso a conferência que falha se repete até quatro vezes, com 30 s entre as tentativas. Em seguida, o Lighthouse CI mede o endereço no celular e no desktop (`.github/lighthouse/`): reprovam o peso acima de 1,5 MB e a acessibilidade abaixo de 1. Os relatórios ficam 14 dias como artefato do run. A conferência roda à mão com `pnpm hospedagem:conferir`.

**Por que este:** os testes garantem o que é enviado, não o que chega. A comparação byte a byte mostra que nada foi injetado na página, e a falha deixa o run vermelho sem desfazer o deploy.

**Estudar:** `Content-Encoding` e `Accept-Encoding`, brotli, as categorias do Lighthouse.

**Docs:** [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci).

---

## Automação e segurança

### GitHub Actions

O CI tem o job `qualidade` (Prettier, ESLint, `tsc` e testes: a mesma sequência do pre-commit) e o job `seguranca` (`pnpm audit --audit-level high`: só severidade alta ou crítica reprova). Toda `uses:` é fixada por SHA de commit, com a versão no comentário, e o runner é `ubuntu-26.04`, nunca `ubuntu-latest`. Um workflow roda o CodeQL e outro o `dependency-review`.

**Por que este:** é grátis em repositório público e fica ao lado do código. Fixar por SHA impede que uma tag movida troque o código que roda no CI sem ninguém ver.

**Estudar:** `on: pull_request`, `permissions: contents: read`, `concurrency`, pin por SHA.

**Docs:** [GitHub Actions](https://docs.github.com/pt/actions).

### CodeQL e `dependency-review`

O CodeQL analisa o código-fonte em busca de padrões de vulnerabilidade. O `dependency-review` avisa no PR quando uma dependência nova traz vulnerabilidade conhecida.

**Por que estes:** são as ferramentas de segurança do próprio GitHub, grátis em repositório público, e o resultado aparece no PR e na aba Security sem serviço externo nem conta a mais.

**Estudar:** a aba Security do GitHub, o que é um alerta de code scanning.

**Docs:** [CodeQL e code scanning](https://docs.github.com/pt/code-security/code-scanning).

### Dependabot

Abre um PR por semana (domingo, 09:00, horário de Brasília) com as atualizações minor e patch agrupadas. Release nova espera sete dias antes de ser proposta; major vem em PR separado.

**Por que este:** os SHAs fixados das Actions envelhecem sozinhos; sem o Dependabot ninguém os atualiza. O cooldown dá tempo de uma versão quebrada ou comprometida ser retirada.

**Estudar:** `groups`, `cooldown`, a diferença entre atualização de versão e de segurança.

**Docs:** [Dependabot](https://docs.github.com/pt/code-security/dependabot).

---

## Peças menores

| Peça             | Para quê                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `@eslint/js`     | Preset `recommended` do ESLint.                                                                                                       |
| `globals`        | Lista dos globais do navegador e do Node para o `no-undef`.                                                                           |
| `@types/node`    | Tipos do Node para o `tsc` entender `node:test` e `node:assert`.                                                                      |
| `.githooks/`     | Hook de pre-commit versionado: o mesmo portão do CI. Ativa com `git config core.hooksPath .githooks`.                                 |
| `.claude/`       | Hooks do Claude Code: formatam o arquivo editado, bloqueiam edição manual do lockfile e de `public/vendor/`, validam no fim do turno. |
| `.gitattributes` | Fim de linha `LF` em todo arquivo de texto, no Windows e no Linux.                                                                    |

---

## O que deliberadamente não está na stack

- **Empacotador (Vite, esbuild, webpack):** não reduziu o peso medido (diferença menor que 1 KB em cerca de 1.280 KB em brotli) e acrescenta um passo de build e dependências. Só entra, restrito às dependências, se a medição de desempenho no ar acusar a cascata de módulos do `gpt-tokenizer`.
- **`js-tiktoken`:** não carrega no navegador sem empacotador (um chunk importa `base64-js`, que é CommonJS) e não recebe versão nova desde 2025-08.
- **`transformers.js` inteiro:** o `@huggingface/tokenizers` lê o `tokenizer.json` sozinho, sem trazer o resto.
- **Framework de interface (React, Vue, Svelte):** exigiria build e peso que o projeto não tem hoje.
- **CDN de terceiros:** as dependências do navegador são copiadas para `public/vendor/`, então o site não depende de servidor externo para carregar código.
