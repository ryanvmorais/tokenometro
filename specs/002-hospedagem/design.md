---
feature: Hospedagem (a pasta public/ no ar em tokenometro.ryanmorais.com.br, com cabeçalhos de segurança, a 404 certa e os vocabulários comprimidos)
status: concluído
date: 2026-12-08
related:
  - 002-hospedagem/requirements.md
  - 001-pagina/design.md
origin: concepção
---

# 002 — Hospedagem — design

## Visão geral da abordagem

O site é a pasta `public/` servida como **Workers Static Assets**, um Worker só de arquivos (sem `main`, sem código de servidor), ligado a `tokenometro.ryanmorais.com.br` por uma rota de domínio personalizado. Tudo o que dá para versionar fica no repositório:

- o `wrangler.json`, com o projeto, a rota, a pasta e a 404;
- o `public/_headers`, com os cabeçalhos;
- o `public/robots.txt` e o `public/sitemap.xml`;
- o workflow `deploy.yml`;
- os limites do Lighthouse de produção;
- o script de conferência.

O que só existe no painel (o token, o ambiente `producao` e os segredos dele) é feito uma vez, pela conta dona do domínio. O repositório guarda só os nomes que o workflow espera.

```text
 PR ─▶ ci.yml (qualidade + seguranca)
 merge na main ─▶ ci.yml verde ─▶ deploy.yml (ambiente producao)
                                   ├─ confere que o commit ainda é a ponta da main
                                   ├─ pnpm install --frozen-lockfile --prod      (sem segredo)
                                   ├─ pnpm dependencias:copiar                    (sem segredo)
                                   ├─ npx wrangler deploy                         (só este passo tem o token)
                                   ├─ node scripts/conferir-hospedagem.mjs        (cabeçalhos, 404, conteúdo, compressão)
                                   └─ Lighthouse CI no endereço real              (celular e desktop)
```

A conferência do que está no ar (RF-09) é um passo do workflow, não do portão: o `pnpm test` continua sem rede (RNF-04). O portão confere os **arquivos**: a configuração, os cabeçalhos, o workflow e o endereço único. A conferência é testada no portão com respostas montadas (RF-12).

**Sem desenho de referência.** Esta spec não cria nem muda tela. Os toques em `public/*.html` ficam no `<head>` (`canonical`, `og:url`, `og:image`), e nenhum é visível.

## Layout de módulos

| Arquivo                                                  | O que é                                                                                                                                             |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wrangler.json`                                          | Novo. Projeto `tokenometro`: rota do domínio, pasta `./public`, `404-page`, `workers_dev` e `preview_urls` desligados. **Fonte única do endereço.** |
| `public/_headers`                                        | Novo. Os cabeçalhos de segurança, num bloco para `/*`. A plataforma o consome e não o serve.                                                        |
| `public/robots.txt`, `public/sitemap.xml`                | Novos. Descoberta (RF-10), com o endereço absoluto.                                                                                                 |
| `public/index.html`                                      | Ganha `<link rel="canonical">` e `og:url`; o `og:image` passa a ser absoluto.                                                                       |
| `public/licencas.html`                                   | Ganha `<link rel="canonical">`. A `404.html` não muda.                                                                                              |
| `.github/workflows/deploy.yml`                           | Novo. Deploy depois do CI verde na `main`, conferência e Lighthouse no endereço real.                                                               |
| `.github/lighthouse/producao-{mobile,desktop}.json`      | Novos. Os limites do RF-09, medindo o endereço real.                                                                                                |
| `scripts/conferir-hospedagem.mjs`                        | Novo. Consulta o endereço real e compara com `public/`. Lógica em funções puras exportadas; a rede entra por parâmetro.                             |
| `package.json`                                           | Ganha o script `hospedagem:conferir`. Nenhuma dependência nova.                                                                                     |
| `test/hospedagem.test.js` e os outros da seção de testes | Novos, mais uma exceção estreita em `test/paginas.test.js`.                                                                                         |

## Modelo de dados

### `wrangler.json`

```json
{
  "name": "tokenometro",
  "compatibility_date": "<a data da implementação>",
  "workers_dev": false,
  "preview_urls": false,
  "routes": [{ "pattern": "tokenometro.ryanmorais.com.br", "custom_domain": true }],
  "assets": {
    "directory": "./public",
    "not_found_handling": "404-page",
    "html_handling": "auto-trailing-slash"
  },
  "observability": { "enabled": false }
}
```

Sem `main` (só assets) e sem `$schema`, porque o `wrangler` não é dependência do projeto. O `html_handling` repete o padrão da plataforma de propósito: o ADR-3 depende dele, e escrito ele não muda se o padrão mudar. JSON estrito, sem comentário; o porquê de cada chave está nos ADRs. O `public/vendor/`, que o `.gitignore` tira do Git, é enviado: o `wrangler` não lê o `.gitignore`.

### `public/_headers`

```text
/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), accelerometer=(), gyroscope=(), magnetometer=(), interest-cohort=()
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Resource-Policy: same-origin
```

Sem `Cache-Control`: todo arquivo fica com o padrão da plataforma (ADR-5). Os limites da plataforma são 100 regras e 2.000 caracteres por linha, e a linha da CSP tem menos de 300.

### `public/sitemap.xml` e `public/robots.txt`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://tokenometro.ryanmorais.com.br/</loc></url>
  <url><loc>https://tokenometro.ryanmorais.com.br/licencas</loc></url>
</urlset>
```

```text
User-agent: *
Allow: /

Sitemap: https://tokenometro.ryanmorais.com.br/sitemap.xml
```

Sem `<lastmod>`: uma data escrita à mão envelhece sozinha. A página de licenças entra como `/licencas`, o endereço final depois do redirecionamento (ADR-3).

### Lighthouse de produção

`.github/lighthouse/producao-mobile.json` e `producao-desktop.json` (o desktop com `preset: desktop`) medem `https://tokenometro.ryanmorais.com.br/` com três corridas e gravam o relatório em `.lighthouseci/producao-<forma>`. As asserções:

| Asserção                   | Nível   | Limite                                                       |
| -------------------------- | ------- | ------------------------------------------------------------ |
| `total-byte-weight`        | `error` | `maxNumericValue: 1500000` (1,5 MB decimal, como o catálogo) |
| `categories:accessibility` | `error` | `minScore: 1`                                                |
| as outras categorias       | `warn`  | `minScore: 0.9`, só registradas                              |

## Componentes

### Deploy (`.github/workflows/deploy.yml`)

Roda em `workflow_run` do `CI`, na `main`, e em `workflow_dispatch` (o primeiro deploy e a republicação à mão). O job `publicar` só roda quando:

- o disparo é à mão e na `main`; ou
- o run do CI terminou com sucesso, veio de `push` e do próprio repositório.

Os passos, na ordem:

1. Faz o checkout do `head_sha` do run, com `persist-credentials: false`.
2. Lê a ponta da `main` por `gh api`, com o token do GitHub só nesse passo, e segue só se o commit ainda for a ponta.
3. Instala o pnpm e o Node 26, e roda `pnpm install --frozen-lockfile --prod` e `pnpm dependencias:copiar`, sem segredo. O script de cópia só usa módulos do Node, então as `devDependencies` ficam de fora.
4. Baixa o `wrangler` por `npx`, num passo sem segredo, para os scripts de instalação da árvore dele rodarem longe do token.
5. `npx wrangler@$WRANGLER_VERSION deploy --message "<sha>"`, com `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` só neste passo e `WRANGLER_SEND_METRICS=false`.
6. Com o deploy bem-sucedido, mesmo que um passo anterior a este falhe: `node scripts/conferir-hospedagem.mjs`, o Lighthouse no celular e no desktop, e o upload dos relatórios como artefato `lighthouse-producao`, guardado por 14 dias.

A concorrência fica no grupo `deploy`, sem cancelar o que está rodando: dois merges seguidos não se atropelam no meio do envio. As `permissions` são só `contents: read`. As versões do `wrangler` e do `@lhci/cli` ficam em variáveis do workflow, escolhidas no dia da implementação: a mais nova publicada há mais de 7 dias. A variável `npm_config_min_release_age: "7"` aplica a mesma carência à árvore que o `npx` resolve na hora (RNF-06).

### Conferência (`scripts/conferir-hospedagem.mjs`)

Lê o endereço da rota do `wrangler.json`, a pasta `public/` (com o `public/vendor/` já copiado) e o catálogo, consulta o endereço real e escreve uma tabela na saída do terminal, que no workflow é o log do passo, e também no resumo do run (`$GITHUB_STEP_SUMMARY`). A conferência que falha é repetida até quatro vezes, com 30 s entre as tentativas (desvio 2). Sai com código 1 se a última tentativa falhar. As verificações, na ordem:

1. **Página inicial:** `GET /` dá 200, o corpo é idêntico ao `public/index.html` (SHA-256), traz os cabeçalhos do `_headers` e o `Cache-Control` da plataforma (`public, max-age=0, must-revalidate`).
2. **Página de licenças:** `GET /licencas.html` dá 307 para `/licencas`; `GET /licencas` dá 200, com o corpo idêntico ao `public/licencas.html` e os cabeçalhos.
3. **Página 404:** `GET /conferencia-caminho-inexistente/a/b` dá **404**, com o corpo idêntico ao `public/404.html` e os cabeçalhos.
4. **Código:** `css/pagina.css`, `js/pagina.js`, `js/tokenizador.worker.js`, um módulo do `gpt-tokenizer` e o `.mjs` do `@huggingface/tokenizers`, todos em `vendor/`: 200, `Content-Type` de CSS ou de JavaScript, corpo idêntico ao de `public/`, cabeçalhos presentes (o worker recebe a CSP do próprio cabeçalho).
5. **Vocabulários:** para cada tokenizador do catálogo, cada arquivo do mesmo conjunto que o teste do catálogo soma (os `arquivos` e o que eles importam, listados por `listarAlcancados` sobre `public/vendor/`), pedido com `Accept-Encoding: br`. Cada arquivo vem com `Content-Encoding: br`, e o corpo descomprimido é idêntico ao de `public/`. A soma dos bytes crus fica em até 110% do `bytesDownload` (RF-06). A mesma soma, pedida com o `Accept-Encoding` do Chrome (`gzip, deflate, br, zstd`), vai só para a tabela, com a codificação recebida. Um vocabulário aberto é pedido de novo com `If-None-Match`, e a resposta tem de ser 304 (RF-04).
6. **Descoberta:** `robots.txt` e `sitemap.xml` dão 200 com o corpo idêntico ao de `public/`. No `robots.txt`, o bloco que a zona põe na frente, terminado em `# END Cloudflare Managed Content`, é aceito como prefixo. O `social.png` dá 200.
7. **`_headers` não é público:** `GET /_headers` não devolve o arquivo.
8. **`http://` não é servido:** o mesmo host em `http://` redireciona para `https://` ou recusa a conexão; nunca dá 200. Se nem o `https://` abriu, a verificação falha, em vez de contar a falha de conexão como recusa.

Roda à mão com `pnpm hospedagem:conferir`.

## Interfaces

```js
/** @typedef {{ status: number, cabecalhos: Headers, corpoCru: Uint8Array, corpo: Uint8Array }} Resposta */
/** @typedef {(endereco: string, cabecalhos?: Record<string, string>) => Promise<Resposta>} Buscar */
/** @typedef {{ nome: string, ok: boolean, detalhe: string }} Verificacao */
/** @typedef {{ ok: boolean, verificacoes: Verificacao[] }} ResultadoConferencia */

/** Lê `public/_headers` e devolve os cabeçalhos da regra `/*`. */
export const lerCabecalhosEsperados = (textoHeaders) => {};

/** Compara os cabeçalhos esperados com os de uma resposta; devolve o que faltou ou diferiu. */
export const compararCabecalhos = (esperados, recebidos) => {};

/** Tira do `robots.txt` servido o bloco gerenciado da zona, se houver. */
export const semBlocoDaZona = (texto) => {};

/** Roda as verificações do RF-09 contra `endereco`; `buscar` é injetado nos testes. */
export const conferirHospedagem = async ({ endereco, pasta, buscar }) => {};
```

O `buscar` de verdade usa `node:https` (e `node:http` para a verificação 8), não o `fetch`: o `fetch` descomprime sozinho e esconde os bytes que o visitante baixa. Ele devolve os bytes crus e os descomprimidos (`node:zlib`, com brotli, gzip e zstd), sem seguir redirecionamentos.

## ADRs

### ADR-1 — Workers Static Assets, sem Worker de código

**Decisão.** O site é um Worker só de assets: `wrangler.json` sem `main`, `assets.directory` em `./public`.
**Alternativas.** (a) Cloudflare Pages, que a própria documentação manda trocar por Workers em projeto novo; (b) outra hospedagem estática, mas a zona já está na Cloudflare e o custo é zero nas duas.
**Porquê.** A requisição a asset é gratuita e ilimitada, o `_headers` vale, a 404 é explícita e o domínio personalizado é uma linha da configuração. Os maiores arquivos, de 11,4 MB, cabem no limite de 25 MiB por arquivo, e os cerca de 60 arquivos cabem no de 20.000 por versão.
**Trade-off.** A documentação não diz se a borda comprime arquivos desse tamanho nem que `Content-Type` dá ao `.mjs`. A conferência mede os dois a cada deploy (ADR-7).

### ADR-2 — O endereço tem uma fonte só: a rota do `wrangler.json`

**Decisão.** `routes[0].pattern` é o endereço público. Os `canonical`, o `og:url`, o `og:image`, o `robots.txt`, o `sitemap.xml`, os limites do Lighthouse de produção e a conferência leem dele ou são comparados com ele por teste.
**Alternativas.** (a) Uma constante num módulo de `public/js/`, que seria código de produção só para servir um teste; (b) repetir o texto sem teste, e o endereço divergiria em silêncio.
**Porquê.** O `wrangler.json` é o arquivo que de fato põe o site no ar. Se ele mudar, o resto muda junto, e o teste falha na hora.
**Trade-off.** `public/` não lê o `wrangler.json`, porque é estático. Os arquivos de `public/` repetem o texto, e o teste faz a ligação.

### ADR-3 — `html_handling` padrão, com os links como estão

**Decisão.** `html_handling: "auto-trailing-slash"`, escrito no `wrangler.json`. Os links continuam apontando para `licencas.html`; na hospedagem, esse endereço recebe 307 para `/licencas`, que serve a página. O `canonical` da página de licenças e o sitemap usam `/licencas`.
**Alternativas.** (a) Links sem extensão, que quebrariam os servidores locais sem mapeamento de `/licencas` para o arquivo; (b) `html_handling: "none"`, que serve `/licencas.html` com 200, mas a documentação não diz se `/` continua servindo o `index.html` nem se a `404-page` continua valendo; (c) mover a página para `licencas/index.html`, que muda os caminhos relativos dela e os testes da spec 001.
**Porquê.** As páginas não mudam e continuam funcionando em qualquer servidor local (ADR-8 da spec 001). O redirecionamento é da própria plataforma, dentro do mesmo host.
**Trade-off.** Um salto de redirecionamento por clique no link das licenças. A conferência confere o 307 e o destino.

### ADR-4 — Cabeçalhos num bloco só, com a CSP da `<meta>` mais `frame-ancestors`

**Decisão.** O `_headers` tem uma regra, `/*`, que vale para as páginas, a 404, o código, o worker, os vocabulários e a imagem. A CSP do cabeçalho repete as diretivas da `<meta>` do `index.html` e acrescenta `frame-ancestors 'none'`, que a `<meta>` não aceita. Ficam também:

- HSTS só com `max-age=31536000`;
- `Referrer-Policy: no-referrer`;
- `Permissions-Policy` desligando câmera, microfone, localização, pagamento, USB, Bluetooth, serial, sensores e `interest-cohort`;
- `Cross-Origin-Opener-Policy` e `Cross-Origin-Resource-Policy` com `same-origin`.

**Alternativas.** (a) Uma regra por página, com várias CSPs para manter; (b) só a `<meta>`, sem `frame-ancestors` nem os outros cabeçalhos; (c) `includeSubDomains` e `preload` no HSTS, que alcançariam outros endereços da zona, sendo o `preload` quase irreversível.
**Porquê.** Um cabeçalho para o site todo se confere de uma vez contra todas as páginas. O worker de contagem recebe a CSP pelo cabeçalho do próprio script, e as diretivas da página já cobrem o que ele faz: importar módulos e baixar vocabulários da própria origem. A página não usa nenhum dos recursos desligados, e os links externos já levam `noopener noreferrer`.
**Trade-off.** Uma `Permissions-Policy` enumerada envelhece quando os navegadores criam recursos novos; a lista cobre o que existe hoje, e a nota de boas práticas do Lighthouse aponta o que faltar.

### ADR-5 — Cache: o padrão da plataforma em todos os arquivos

**Decisão.** Nenhum `Cache-Control` no `_headers`. Todo arquivo fica com `public, max-age=0, must-revalidate` e ETag: o navegador pergunta antes de reusar e recebe 304 se nada mudou.
**Alternativas.** (a) Nomes com _hash_ e cache longo, o que exige build, contra o ADR-1 da spec 001; (b) `immutable` nos vocabulários e nas fontes, cujos nomes não mudam quando o conteúdo muda: um vocabulário trocado (ADR-7 da spec 001) ficaria velho no navegador por até um ano.
**Porquê.** Os módulos importam uns aos outros por caminho fixo, e a revalidação impede que uma página monte um `pagina.js` novo com um `catalogo.js` velho. A revalidação de um vocabulário igual custa uma resposta 304, sem corpo.
**Trade-off.** Cada visita revalida a página, o código e o vocabulário aberto, com cerca de 30 respostas 304. O peso é de cabeçalho.

### ADR-6 — Deploy por workflow depois do CI verde, com `public/vendor/` gerado no job e o `wrangler` por `npx`

**Decisão.** O `deploy.yml` encadeia no `CI` por `workflow_run` e tem o ambiente `producao`, com os segredos `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` e a branch de deploy restrita à `main`. O `public/vendor/` sai de `pnpm install --frozen-lockfile --prod` e `pnpm dependencias:copiar`, em passos sem segredo, antes do deploy. O `wrangler` entra por `npx`, com a versão fixa numa variável.
**Alternativas.** (a) Workers Builds, a integração Git da Cloudflare: sem token no GitHub, mas o build e a conferência ficariam fora do CI; (b) a ação `cloudflare/wrangler-action`, mais uma ação de terceiros no caminho do segredo, sem ganho sobre o `npx`; (c) `push` com um job que repete o portão, duplicando o CI; (d) o `wrangler` como `devDependency`, que engordaria a árvore do `pnpm audit` obrigatório; (e) gerar o `public/vendor/` no CI e passá-lo como artefato, que liga dois workflows por um arquivo intermediário sem ganho.
**Porquê.** Se o `qualidade` ou o `seguranca` falham, o deploy nem começa. O filtro de `push` no próprio repositório impede que um PR ou um fork dispare o deploy ou toque o segredo. A conferência da ponta da `main` impede que dois merges seguidos publiquem o mais velho por último. O `--prod` tira as ferramentas de desenvolvimento do job que recebe o token, e o `--frozen-lockfile` publica exatamente as versões do lockfile.
**Trade-off.** O Dependabot não vê o `npx`, então a versão do `wrangler` e a do `@lhci/cli` são revisadas à mão. O `workflow_run` roda o arquivo da branch padrão: mexer no workflow só vale depois do merge, e o primeiro deploy é por `workflow_dispatch`.

### ADR-7 — Conferir o que está no ar no mesmo run, contando os bytes crus

**Decisão.** Depois do deploy, o `conferir-hospedagem.mjs` roda no mesmo job e lê as respostas por `node:https`, com os bytes como chegam e descomprimidos por `node:zlib`. A compressão dos vocabulários é medida com `Accept-Encoding: br` contra o `bytesDownload` (até 110%), e a do `Accept-Encoding` do Chrome é só registrada. No `robots.txt`, o bloco gerenciado da zona é aceito como prefixo. Uma falha deixa o run vermelho e não desfaz o deploy.
**Alternativas.** (a) O `fetch`, que descomprime sozinho e não mostra o que o visitante baixa; (b) reverter sozinho na falha, que esconderia o motivo, e uma falha de rede passageira reverteria um deploy bom; (c) conferir só à mão; (d) reprovar também pelo zstd, que o catálogo não promete.
**Porquê.** Os testes de arquivo garantem o que é enviado, não o que chega. O `_headers` pode estar certo no arquivo e não valer na 404. O `.mjs` pode chegar com um tipo que o navegador recusa. A borda pode não comprimir um arquivo de 11 MB. Nesta zona, a preferência de robôs da Cloudflare põe um bloco na frente do `robots.txt` de todo host, e ela protege os outros endereços da zona.
**Trade-off.** O visitante já vê o deploy ruim enquanto o run avisa; o caminho de volta é o do ADR-11. A conferência vê o que o runner do GitHub recebe, que pode diferir do que um navegador recebe.

### ADR-8 — Lighthouse só no endereço real, com dois limites que reprovam

**Decisão.** O `@lhci/cli`, por `npx`, mede o endereço real no celular e no desktop depois do deploy. Reprovam o `total-byte-weight` acima de 1.500.000 bytes e a nota de acessibilidade abaixo de 1. As outras categorias ficam como aviso.
**Alternativas.** (a) Lighthouse também nos PRs, com servidor local, fora desta spec, porque a medida que ela pede é a do endereço real; (b) limites em todas as categorias, que seriam inventados sem medida anterior.
**Porquê.** O limite de bytes é o RNF-05 da spec 001, e a acessibilidade é o RNF-06 dela. A dúvida que sobrou da stack (a cascata de módulos sem build, ADR-1 da spec 001) só se responde medindo no ar.
**Trade-off.** Se o Lighthouse não contar o que o worker baixa, o limite de bytes vê só a página e o código. A soma da conferência (ADR-7) cobre o vocabulário do o200k_base.

### ADR-9 — Nada injetado: comparação byte a byte, sem mexer na zona

**Decisão.** A conferência compara o SHA-256 do HTML, do CSS, do JavaScript, dos vocabulários, do `robots.txt` e do `sitemap.xml` servidos (já descomprimidos) com os de `public/`. A configuração da zona não é alterada: a Web Analytics não é ligada para o subdomínio, e nenhuma otimização que reescreve conteúdo entra para ele.
**Alternativas.** (a) Confiar que o plano gratuito não injeta nada, mas a Web Analytics se liga pelo painel, sem commit; (b) olhar só no navegador.
**Porquê.** A regra de que o texto do visitante não sai do navegador vale para a página inteira. A CSP bloquearia um _beacon_ injetado, mas quebraria a página em silêncio. A comparação transforma "nada foi injetado" de promessa em fato verificado a cada deploy.
**Trade-off.** O que depende do agente ou do navegador escapa da comparação. Por isso a página é aberta uma vez num navegador, com o painel de rede, antes de o endereço ser divulgado.

### ADR-10 — Descoberta: `canonical`, `og:url`, `og:image` absoluto, `robots.txt` e `sitemap.xml`

**Decisão.** O `index.html` ganha `<link rel="canonical" href="https://tokenometro.ryanmorais.com.br/">` e `og:url` com o mesmo endereço, e o `og:image` passa a `https://tokenometro.ryanmorais.com.br/social.png`. A `licencas.html` ganha o `canonical` de `/licencas`. O `robots.txt` permite tudo e aponta o sitemap, e o sitemap lista as duas páginas. A `404.html` não muda.
**Alternativas.** (a) Nada disso, e o buscador adivinha; (b) `canonical` e `og:image` relativos, que o padrão e os leitores de prévia não aceitam; (c) `noindex` na 404, redundante com o status 404.
**Porquê.** Os leitores de prévia pedem o endereço absoluto da imagem (desvio 8 da spec 001). O `canonical` junta `/licencas.html` e `/licencas` num endereço só.
**Trade-off.** O teste de "nenhum recurso externo" da spec 001 recusa qualquer `link[href]` absoluto. Ele ganha uma exceção estreita: o `rel="canonical"` com o endereço da rota. As `<meta>` não são recurso e não passam por esse teste.

### ADR-11 — Token com o menor escopo e dois caminhos de volta

**Decisão.** O token tem o menor escopo que publica este site, na conta e na zona do domínio, e vive só como segredo do ambiente `producao`. Há dois caminhos de volta:

1. Reverter o commit por PR. O deploy automático republica o estado anterior.
2. Na emergência, `wrangler rollback` na conta, para a versão anterior.

Os dois são exercitados uma vez antes de o endereço ser divulgado.
**Alternativas.** (a) Token da conta inteira, com alcance maior que o necessário; (b) a chave global, nunca; (c) sem caminho de volta exercitado.
**Porquê.** Um segredo vazado pode, no máximo, trocar o conteúdo deste site.
**Trade-off.** Criar o domínio personalizado pode pedir permissão de DNS na zona. Ela só aparece no primeiro deploy, que é à mão, e é ampliada o mínimo necessário, só para essa zona.

## Impacto no código existente

- **`public/index.html` e `public/licencas.html`:** linhas novas no `<head>` (ADR-10). Nada visível muda, e a `404.html` não muda.
- **`public/`:** três arquivos novos (`_headers`, `robots.txt` e `sitemap.xml`). O peso da abertura não muda.
- **`test/paginas.test.js`:**
  - a verificação de recurso externo aceita o `rel="canonical"` com o endereço da rota, e só ele;
  - a do `og:image` passa a tirar o caminho do endereço absoluto e conferir que o arquivo existe.
- **`package.json`:** o script `hospedagem:conferir`, sem dependência nova.
- **`CLAUDE.md`:** a hospedagem, o deploy, a conferência e os arquivos novos.
- **`docs/stack.md`:**
  - Workers Static Assets;
  - o `wrangler`, o `_headers`, o HSTS e o ambiente `producao`;
  - o Lighthouse CI de produção.
- **READMEs, nos dois idiomas:** o endereço do site, sem data, e a linha do `v0.2` onde a tabela de marcos aparecer.
- **`specs/README.md`:** a linha da 002 acompanha o status.
- **Spec 001:** nenhuma mudança de comportamento.

## Riscos

- **A borda pode não comprimir os vocabulários,** ou comprimir com um nível que passe dos 110%. Mitigação: a conferência mede no primeiro deploy. Se falhar, a saída (servir o arquivo já comprimido ou mudar o nível e os números do catálogo) é decidida com a medida e registrada em "Desvios".
- **O `.mjs` pode chegar com um `Content-Type` que não é de JavaScript,** e o navegador recusaria o módulo. Mitigação: a verificação 4. Se falhar, o script de cópia grava o arquivo com a extensão `.js`, porque ele não importa nada.
- **O Lighthouse pode não contar o que o worker baixa.** Mitigação: a soma da conferência (ADR-8).
- **O `_headers` pode não valer na 404.** Mitigação: a verificação 3. Se faltar, a `<meta>` da `404.html`, que é igual à das outras páginas, segue valendo, e o desvio é registrado.
- **O token pode não ter permissão para criar o domínio.** Mitigação: ADR-11; a falha aparece no primeiro deploy, que é à mão.
- **Dois merges seguidos.** Mitigação: o passo da ponta da `main` e a concorrência sem cancelamento (ADR-6).
- **`workflow_run` e o segredo.** Mitigação: a condição de `push` no próprio repositório, o ambiente restrito à `main` e um teste que falha se o deploy aceitar `pull_request`.
- **O `wrangler` e a documentação mudam.** Mitigação: a versão fixa, revisada à mão, e a conferência a cada deploy.
- **O primeiro deploy já publica.** O domínio e o certificado podem levar minutos, e a primeira conferência pode falhar só por isso. Mitigação: a verificação 8 não conta a falha de conexão como recusa, a conferência que falha se repete por até 90 s (desvio 2) e, depois disso, roda de novo à mão.

## Estratégia de testes

**Pontos de encaixe.** A interface onde cada teste observa o comportamento:

| Ponto                                                                | Pega                                                                                                                                                                                                                                                                                                                                                                   | Deixa passar                                 |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| o `wrangler.json` lido como JSON                                     | `main` ausente, a pasta `./public`, a `404-page`, o `html_handling`, o `workers_dev` e o `preview_urls` desligados, a rota `custom_domain`, a `observability` desligada; `wrangler` fora do `package.json` (RF-01)                                                                                                                                                     | o que a plataforma faz com a configuração    |
| o `public/_headers` lido como texto                                  | cada cabeçalho do RF-03; a CSP do cabeçalho igual à `<meta>` do `index.html` mais `frame-ancestors 'none'`; nenhuma `<meta>` mais frouxa que o cabeçalho; sem `unsafe-*`; HSTS sem `includeSubDomains` nem `preload`; nenhum `Cache-Control` (RF-04); os limites de linha e de regras                                                                                  | se a plataforma aplica o arquivo             |
| os HTMLs, o `robots.txt`, o `sitemap.xml` e os limites do Lighthouse | o mesmo endereço da rota em todos; o sitemap bem formado com as duas páginas; a `404.html` sem `canonical`; o `og:image` absoluto apontando para um arquivo que existe (RF-10)                                                                                                                                                                                         | como o buscador e os leitores de prévia leem |
| o `deploy.yml` lido como texto                                       | `uses:` por SHA; `ubuntu-26.04`; `persist-credentials: false`; gatilhos só `workflow_run` do `CI` na `main` e `workflow_dispatch`; a condição de sucesso, `push` e repositório; o ambiente `producao`; `contents: read`; os segredos só no passo do deploy; o `--prod`; as versões fixas; a carência de 7 dias; a concorrência sem cancelamento (RF-02, RF-07, RNF-06) | o comportamento do GitHub Actions            |
| `lerCabecalhosEsperados`, `compararCabecalhos` e `semBlocoDaZona`    | o cabeçalho faltando, o valor diferente e o repetido; o bloco da zona tirado e o texto sem bloco intacto                                                                                                                                                                                                                                                               | —                                            |
| `conferirHospedagem` com um `buscar` montado                         | cada defeito do RF-09: script injetado no HTML, a 404 com status 200, um cabeçalho ausente na 404, o `.mjs` com tipo errado, um vocabulário sem compressão ou acima de 110%, o 200 sem a revalidação 304, o `_headers` público, o `http://` servido com 200, o `http://` "recusado" com o `https://` fora do ar                                                        | a rede real e o `buscar` de verdade          |

**Unidade e integração.** Tudo roda no `pnpm test`, sem rede (RNF-04). O `buscar` montado responde a partir dos arquivos de `public/`: o feliz comprime de verdade com `node:zlib`, e cada variação estraga uma coisa só. A conferência real é um passo do `deploy.yml`, fora do portão.

**Controle positivo.** Cada teste de "não acontece" tem o caso feliz que passa com o mesmo `buscar`: o `buscar` montado sem defeito dá todas as verificações verdes, e cada variação deixa vermelha só a verificação que ela estraga. O teste do `deploy.yml` que recusa `pull_request` é visto falhando num texto de workflow com esse gatilho.

**Visto falhando.** Cada teste novo é visto falhando uma vez antes do commit: por exemplo, tirar o `frame-ancestors` do `_headers`, trocar o endereço no `sitemap.xml`, trocar um `uses:` por tag e afrouxar a margem de 110% na conferência. O PR diz o que foi sabotado e o resultado.

## Desvios

1. **ADR-1, ADR-7; RF-09.** A borda da Cloudflare responde 307 a todo caminho com `@` e manda para a mesma forma com `%40`. O `@` estava no `vendor/` desde a spec 001: os pacotes com escopo eram copiados para `vendor/@huggingface/` e `vendor/@fontsource-variable/`. O navegador segue o 307, mas cada fonte e a biblioteca dos modelos abertos custavam uma ida e volta a mais, e a verificação 4 do primeiro deploy reprovou o `.mjs` da biblioteca. A cópia agora grava cada pacote numa pasta com o nome dele sem o `@` (`vendor/huggingface/tokenizers/`, `vendor/fontsource-variable/chivo/`) e recusa duas dependências cujas pastas se sobreponham sem ele. A página, a folha e a página de licenças apontam para as pastas novas, e o teste da cópia reprova qualquer caminho com `@`. As alternativas recusadas: escrever `%40` nos endereços, que deixariam de ser o nome da pasta no disco e dependeriam de quem decodifica o caminho, e aceitar o 307 na conferência, mantendo a ida e volta a mais.
2. **RF-09, ADR-7.** No deploy da correção do desvio 1, a conferência rodou segundos depois de publicar e falhou; o mesmo commit, publicado de novo, passou nas 13 verificações, e a conferência feita à mão minutos depois também. A versão nova leva alguns segundos para chegar ao ponto da borda que atende o runner. Ninguém soube qual verificação falhou: a tabela ia só para o resumo do run, e o log do passo ficava vazio. A conferência agora se repete enquanto falha, até quatro tentativas com 30 s entre elas; a tabela diz em que tentativa passou, para que um defeito intermitente fique à vista, e reprova só se a última falhar. Uma pasta sem o `vendor/` continua falhando na hora. A tabela vai também para o terminal, que é o log do passo, junto com a de cada tentativa que falhou: sem ela, o detalhe de uma falha que a tentativa seguinte resolve se perderia. A alternativa recusada, esperar a página inicial bater com a de `public/` antes de conferir, não pegaria esse deploy: a página inicial não tinha mudado.

## Notas de implementação

- **Etapa 4, primeiro deploy.** Por `workflow_dispatch`, em 2026-12-08. O domínio e o certificado subiram no próprio deploy, e nenhuma verificação falhou por eles. O Lighthouse passou nos dois perfis, e a conferência reprovou só o código, pelo 307 da borda nos caminhos com `@` (desvio 1). Nos deploys seguintes, a conferência falhou na primeira tentativa e passou na segunda, sem mudança no que estava no ar (desvio 2); desde a tabela no log, passou na primeira.
- **Etapa 4, compressão.** Conferência feita à mão em 2026-12-08, no commit `a2d6f86`, com as 13 verificações verdes. Com `Accept-Encoding: br`, cada tokenizador chega em brotli, em bytes crus: `o200k_base` com 1.049.662 (108,8% do catálogo), `cl100k_base` com 467.032 (105,9%), Llama 3 com 2.336.590 (105,4%), Qwen3 com 2.240.142 (105,8%) e Mistral Nemo com 2.511.970 (105,8%). A borda comprime menos que o brotli de nível 4 do catálogo, e o `o200k_base` fica a 1,2 ponto da margem de 110%. Com o `Accept-Encoding` do Chrome, a borda escolhe zstd: 1.002.804, 452.919, 2.402.222, 2.178.335 e 2.565.124 bytes, na mesma ordem, menos que o brotli nos da OpenAI e no Qwen3 e até 2,8% mais nos outros dois, todos dentro dos 110%. O vocabulário aberto pedido de novo com o `ETag` deu 304.
- **Etapa 4, tipos e cabeçalhos.** O `.mjs` da `@huggingface/tokenizers` chega como `text/javascript`. A 404 responde com status 404, `Content-Type: text/html`, todos os cabeçalhos do `_headers` (a CSP com `frame-ancestors 'none'`, o HSTS, o COOP, o CORP, a `Permissions-Policy`, a `Referrer-Policy` e o `nosniff`) e o `Cache-Control: public, max-age=0, must-revalidate`; a borda a serve do cache dela. O `http://` responde 301 para o `https://`.
- **Etapa 4, Lighthouse.** Deploy do commit `a2d6f86`, Lighthouse 13.6.0 do `@lhci/cli` 0.16.1, três medidas por perfil. Na medida representativa, 100 em desempenho, acessibilidade, boas práticas e SEO nos dois perfis. No celular, LCP de 923 ms, TBT de 0 e CLS de 0,030; no desktop, LCP de 270 ms, TBT de 0 e CLS de 0,043. O `total-byte-weight` dá 1.143.911 bytes no celular e 1.143.769 no desktop, em 42 pedidos, abaixo dos 1.500.000. Ele conta o vocabulário que o worker baixa (1.023.702 bytes do `gpt-tokenizer`): o trade-off do ADR-8 não acontece, e o limite de bytes vê a abertura inteira. A primeira medida do celular deu 71 em desempenho, com TBT de 2.026 ms em três tarefas longas sem origem atribuída (795, 581 e 473 ms); as duas seguintes deram 100, com TBT de 0. O desempenho é só aviso.
- **Etapa 4, navegador.** No Chrome 158 sem interface, em 2026-12-08: a página aberta, o exemplo do e-mail escolhido e os cinco tokenizadores carregados um a um. Os 46 endereços pedidos, da página e dos workers, são todos da própria origem: documento, folhas, scripts, fontes e o `favicon.svg`, nenhum _beacon_. O console ficou vazio, sem erro de CSP. O e-mail dá 69 contra 61 tokens no `o200k_base` (+13%), 83 contra 62 no `cl100k_base` e no Llama 3 (+34%), 85 contra 64 no Qwen3 (+33%) e 79 contra 64 no Mistral Nemo (+23%), os números da spec 001, e a tabela traz os cinco.
- **Etapa 4, `workers.dev`.** Com o `workers_dev` e o `preview_urls` desligados, o painel mostra os dois endereços do `workers.dev` desligados, e os dois respondem 404 com "error code: 1042", sem o site.
- **Etapa 4, caminhos de volta.** Os dois foram exercitados com o PR #26, que só troca o título da página inicial. O rollback foi feito pelo painel (Implantações, Reverter), o mesmo efeito do `wrangler rollback`: a versão anterior, a do commit `095392c`, voltou a servir o site em segundos, e a conferência com o `public/` desse commit passou nas 13 verificações. Como controle, a conferência com o `public/` da `main` reprovou só a página inicial, nas quatro tentativas. Depois, o PR #27 reverteu o #26 pela `main`, deixando a `main` igual ao que estava no ar, e o deploy dele ficou verde, com a conferência no próprio run. O PR #28 reverteu o #27, e o título novo voltou pelo mesmo caminho.
