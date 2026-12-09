---
feature: Hospedagem (a pasta public/ no ar em tokenometro.ryanmorais.com.br, com cabeçalhos de segurança, a 404 certa e os vocabulários comprimidos)
status: concluído
date: 2026-12-08
related: [001-pagina]
origin: concepção
---

# 002 — Hospedagem

## Contexto e problema

A spec 001 entrega `public/` pronto: três páginas estáticas (`index.html`, `licencas.html` e `404.html`), o CSS, os módulos ES, o worker de contagem, os ícones, a imagem social, as bibliotecas copiadas para `public/vendor/` por `pnpm dependencias:copiar` e os três vocabulários abertos em `public/vocabularios/`, de 9,1 a 11,4 MB cada. Nada disso está no ar. O endereço segue o nome do repositório: `tokenometro.ryanmorais.com.br`, um subdomínio de uma zona que já está na Cloudflare (conferido pelos servidores de nome em 2026-12-08).

A plataforma é o **Workers Static Assets** da Cloudflare: serve arquivos sem código de servidor, com `_headers` na pasta de assets e `assets.not_found_handling = "404-page"` para a `404.html` com status 404. A documentação oficial, lida em 2026-12-08, dá o limite de 25 MiB por arquivo e de 20.000 arquivos por versão no plano gratuito, e o cache padrão `public, max-age=0, must-revalidate` com ETag, que o `_headers` pode trocar. Ela **não diz** se a borda comprime um arquivo de 9 a 11 MB, se o `_headers` aceita `Content-Encoding` nem se os cabeçalhos do `_headers` valem na resposta da `404.html`.

O que a spec 001 deixou para esta:

- **A CSP vai por `<meta>`**, que não cobre `frame-ancestors` nem os cabeçalhos `X-Content-Type-Options`, `Referrer-Policy` e `Permissions-Policy`.
- **O `og:image` é um caminho relativo** (desvio 8 da spec 001), e os leitores de prévia pedem o endereço absoluto.
- **O seletor mostra o tamanho comprimido de cada vocabulário** (ADR-13 da spec 001): o arquivo em brotli de nível 4, o nível que a borda usou na medida da concepção (nível 3 desde o desvio 5 da spec 003). O número só vale se a borda comprimir os vocabulários.
- **O deploy precisa de `pnpm dependencias:copiar`**, porque `public/vendor/` não é versionado.

Duas regras do projeto pesam aqui (`CLAUDE.md`):

- **O texto do visitante não sai do navegador**, e nenhum script, fonte ou imagem de terceiros entra na página. Nenhum recurso da hospedagem pode injetar script nela (a Web Analytics da Cloudflare injeta um _beacon_ e, ligada, quebraria a regra e a CSP).
- **A ferramenta de deploy é só de desenvolvimento.** Não pode entrar na árvore que o `pnpm audit` obrigatório do CI examina.

## Objetivos

- **Site no ar** em `tokenometro.ryanmorais.com.br`, em HTTPS, servindo o conteúdo de `public/` da `main`, com `public/vendor/` gerado no próprio deploy.
- **Cabeçalhos de segurança** do servidor, que a `<meta>` não dá, sem enfraquecer a CSP que já existe.
- **404 com status 404**, servindo a `404.html`, inclusive em caminho aninhado.
- **Um endereço só**: o `*.workers.dev` e as pré-visualizações públicas desligados.
- **Vocabulários comprimidos** na transferência, com o tamanho do seletor conferido contra o que a borda entrega.
- **Deploy repetível e auditável**: o que está no ar é o commit da `main`, sem passo manual escondido.
- **Medição do que está no ar**: a conferência de cabeçalhos e de conteúdo e o Lighthouse rodam contra o endereço real depois do deploy.
- **Prévia e buscador**: `canonical`, `og:url` e `og:image` absolutos, `robots.txt` e `sitemap.xml`.

## Não-objetivos

- **Estatística própria**, Web Analytics da Cloudflare ou qualquer rastreador.
- **Função, API ou código de servidor** (`main` no `wrangler`): o site é só arquivo.
- **Pré-visualização por PR** com endereço público.
- **Lighthouse nos PRs**: a medição desta spec é a do endereço real.
- **E-mail do domínio**, outros subdomínios e qualquer outra coisa da zona.
- **Mudar o conteúdo de `public/`** além do que a hospedagem e a descoberta exigem (`_headers`, `robots.txt`, `sitemap.xml`, `canonical`, `og:url`, `og:image`).

## Personas

- Como **visitante**, quero abrir `https://tokenometro.ryanmorais.com.br`, ver a página carregar rápido, baixar só o vocabulário que escolhi, do tamanho que o seletor anunciou, e confiar que o texto que colei não sai do meu navegador.
- Como **visitante que errou o endereço**, quero ver a 404 do site com o link de volta, e não a página de erro da hospedagem.
- Como **quem compartilha o link**, quero que a prévia mostre o título, a descrição e a imagem do Tokenômetro.
- Como **mantenedor**, quero que o merge na `main` publique sozinho, que um deploy ruim se desfaça em minutos e que um segredo vazado tenha o menor alcance possível.
- Como **dev que lê o repositório**, quero ver num lugar só quais cabeçalhos o site manda e por quê.

## Requisitos funcionais

### Endereço e conteúdo

### RF-01 — Servir o site só no endereço decidido

- **Given** o deploy feito
  **When** o visitante abre `https://tokenometro.ryanmorais.com.br/`
  **Then** recebe o `index.html` de `public/`, com HTTPS válido e status 200.
- **Given** uma requisição `http://`
  **When** chega ao domínio
  **Then** é redirecionada para `https://` ou recusada, nunca servida em texto claro.
- **Given** o endereço `*.workers.dev` do projeto, ou a pré-visualização pública da plataforma
  **When** alguém o abre
  **Then** não serve o site: `tokenometro.ryanmorais.com.br` é o único endereço.
- **Given** a configuração do projeto de hospedagem
  **When** é lida
  **Then** aponta para `./public` e não envia nada fora dela (`node_modules`, `specs/`, `scripts/`, `.git`).

### RF-02 — Gerar as bibliotecas do navegador no deploy

- **Given** um deploy
  **When** os arquivos são enviados
  **Then** `public/vendor/` foi recriado por `pnpm dependencias:copiar` a partir das dependências do `pnpm-lock.yaml`, no mesmo run, antes do envio.
- **Given** o site no ar
  **When** a página abre e o visitante escolhe cada um dos cinco tokenizadores
  **Then** todos os módulos de `vendor/` e todos os vocabulários respondem 200, e a contagem aparece.

### Cabeçalhos

### RF-03 — Mandar os cabeçalhos de segurança

- **Given** qualquer resposta do site
  **When** o cabeçalho é examinado
  **Then** traz `X-Content-Type-Options: nosniff`, `Referrer-Policy` restritiva (o valor decidido no design) e `Permissions-Policy` desligando os recursos que a página não usa.
- **Given** as páginas HTML
  **When** o cabeçalho é examinado
  **Then** traz `Content-Security-Policy` com as diretivas da `<meta>` do `index.html` e mais `frame-ancestors 'none'`.
- **Given** a CSP do cabeçalho e a `<meta>` de cada página
  **When** o teste as compara
  **Then** o cabeçalho nunca é mais frouxo que a `<meta>` do `index.html`; a `<meta>` de outra página pode ser mais estrita, nunca mais frouxa que o cabeçalho; e nenhuma das políticas tem `unsafe-inline` nem `unsafe-eval`.
- **Given** o domínio com HTTPS
  **When** a resposta chega
  **Then** traz `Strict-Transport-Security` com `max-age` de um ano, sem `includeSubDomains` e sem `preload`.
- **Given** o arquivo de cabeçalhos
  **When** a hospedagem o aplica
  **Then** os cabeçalhos valem também para os arquivos de `css/`, `js/`, `vendor/` e `vocabularios/`, para o worker de contagem e para a 404.

### RF-04 — Revalidar o cache a cada visita

- **Given** qualquer arquivo do site, cujo nome não muda entre versões
  **When** o cabeçalho de cache é definido
  **Then** o navegador revalida antes de reusar (o padrão da plataforma, com ETag), de modo que um deploy novo chega a todos sem misturar módulos de versões diferentes; nenhum arquivo leva `immutable` nem `max-age` maior que zero.
- **Given** um vocabulário que o visitante já baixou e que não mudou
  **When** ele volta à página e escolhe o mesmo tokenizador
  **Then** a revalidação responde 304, sem baixar o arquivo de novo.

### Página 404

### RF-05 — Responder 404 com a página do site

- **Given** um endereço que não existe (`/nada`, `/a/b/c.js`)
  **When** é aberto
  **Then** a resposta tem **status 404** e o corpo é a `404.html`, com CSS, ícone e link de volta funcionando.
- **Given** um arquivo que existe
  **When** é aberto
  **Then** não vira 404 nem redireciona para a página inicial (nada de _fallback_ de SPA).
- **Given** um erro 5xx da plataforma
  **When** acontece
  **Then** a página de erro é a da plataforma, sem personalização (a 404 é a única página de erro, desvio 8 da spec 001).

### Vocabulários

### RF-06 — Entregar os vocabulários comprimidos, do tamanho anunciado

- **Given** um navegador que aceita brotli
  **When** baixa um vocabulário de `vocabularios/` ou o vocabulário do o200k_base e do cl100k_base em `vendor/`
  **Then** a resposta vem comprimida, e os bytes transferidos ficam no máximo 10% acima do `bytesDownload` do catálogo para aquele tokenizador.
- **Given** a borda que não comprime um desses arquivos, ou que comprime acima da margem
  **When** a conferência do RF-09 mede a transferência
  **Then** o run falha e aponta o tokenizador e os bytes medidos.

### Deploy

### RF-07 — Publicar a `main` depois do CI verde

- **Given** um merge na `main`
  **When** o CI de qualidade termina verde
  **Then** o deploy publica o commit exato da `main`, e o registro do deploy guarda o commit.
- **Given** um PR aberto ou a branch de um fork
  **When** o CI roda
  **Then** nenhum deploy de produção acontece e o segredo de deploy nunca é entregue ao código do PR.
- **Given** o segredo de deploy (o token da Cloudflare)
  **When** é criado
  **Then** tem o menor escopo possível (o deploy deste site, na conta e na zona do mantenedor), vive só como segredo de um ambiente do GitHub restrito à `main` e nunca aparece em log, no repositório ou em `.claude/`.
- **Given** um deploy com falha ou um site quebrado no ar
  **When** o mantenedor precisa desfazer
  **Then** há dois caminhos para voltar à versão anterior em minutos (reverter o commit na `main`, ou o _rollback_ da plataforma), e os dois são exercitados uma vez, logo depois do primeiro deploy.
- **Given** o workflow de deploy
  **When** é lido
  **Then** cada `uses:` está fixada por SHA, o job roda em `ubuntu-26.04`, todo `actions/checkout` tem `persist-credentials: false`, e a ferramenta de deploy não entra no `package.json` nem na árvore do `pnpm audit`.

### RF-08 — Não deixar a hospedagem injetar nada

- **Given** o site no ar
  **When** o HTML, o JavaScript e o CSS servidos são comparados aos de `public/`
  **Then** são idênticos byte a byte depois de descomprimidos: a hospedagem não injetou script nem _beacon_ e não minificou nem reescreveu nada.
- **Given** a zona do domínio
  **When** a hospedagem é configurada
  **Then** a Web Analytics e as otimizações automáticas que mexem no conteúdo não alcançam o subdomínio, e a comparação acima o confere.

### Conferência

### RF-09 — Conferir o que está no ar depois de cada deploy

- **Given** o site recém-publicado
  **When** o passo de conferência roda
  **Then** busca a página inicial, a de licenças, um endereço inexistente, um módulo de `js/`, um de `vendor/` e cada vocabulário, e falha se faltar um cabeçalho do RF-03, se o cache fugir do RF-04, se a 404 não tiver status 404, se o conteúdo diferir do de `public/` (RF-08) ou se a transferência de um vocabulário fugir do RF-06.
- **Given** o endereço real
  **When** o deploy termina
  **Then** o Lighthouse o mede no celular e no desktop, e o run falha se a abertura transferir mais de 1,5 MB (RNF-05 da spec 001) ou se a nota de acessibilidade ficar abaixo de 1,0; as outras notas ficam registradas no resumo do run.
- **Given** a falha de alguma conferência
  **When** acontece depois do deploy
  **Then** o run fica vermelho; o deploy já feito não é desfeito sozinho.

### Descoberta

### RF-10 — Dar à prévia e ao buscador o endereço absoluto

- **Given** o `index.html`
  **When** é examinado
  **Then** tem `<link rel="canonical">` e `og:url` apontando para `https://tokenometro.ryanmorais.com.br/`, e `og:image` com o endereço absoluto de `social.png`.
- **Given** a `licencas.html`
  **When** é examinada
  **Then** tem `<link rel="canonical">` com o endereço absoluto dela.
- **Given** a requisição a `/robots.txt`
  **When** o site responde
  **Then** devolve 200 com `User-agent: *`, `Allow: /` e a linha `Sitemap:` com o endereço absoluto do sitemap.
- **Given** a requisição a `/sitemap.xml`
  **When** o site responde
  **Then** devolve 200 com um sitemap válido que lista a página inicial e a de licenças, nos mesmos endereços dos `canonical`.
- **Given** a `404.html`
  **When** é examinada
  **Then** não tem `canonical` e não entra no sitemap.
- **Given** o endereço público
  **When** aparece no `wrangler.json`, nos `canonical`, no `og:url`, no `og:image`, no `robots.txt`, no `sitemap.xml` e na conferência
  **Then** é o mesmo em todos, com uma fonte só (a rota do `wrangler.json`) e um teste que compara os demais com ela.

### Documentação

### RF-11 — Dizer onde o site está e o que o repositório espera

- **Given** o `README.md`, o `README.en.md`, o `CLAUDE.md` e o `docs/stack.md`
  **When** a spec é concluída
  **Then** dizem onde o site está e qual tecnologia o serve, sem prometer data.
- **Given** o repositório
  **When** é lido
  **Then** guarda o workflow, a configuração e os nomes do ambiente e dos segredos que o workflow espera, nunca os valores nem o passo a passo do painel da conta.

### Testes

### RF-12 — Testar a configuração sem rede

- **Given** a suíte de `pnpm test`
  **When** roda
  **Then** cobre: a pasta de assets, o `not_found_handling` e o `workers.dev` desligado; os cabeçalhos do RF-03 e a CSP do cabeçalho contra a `<meta>` de cada página; o cache do RF-04; as regras do workflow de deploy do RF-07; e o endereço único do RF-10.
- **Given** a conferência do que está no ar (RF-09)
  **When** é escrita
  **Then** é um script que o workflow de deploy roda, testado sem rede contra respostas montadas, que falha diante de cada defeito que ele promete pegar.

## Requisitos não funcionais

### RNF-01 — Privacidade

A hospedagem guarda, no máximo, a estatística agregada e o registro de requisição de arquivo estático da própria Cloudflare. O texto do visitante nunca chega a ela, porque a contagem roda no navegador (RNF-01 da spec 001). O repositório e a página não prometem o que a plataforma controla.

### RNF-02 — Custo zero

Plano gratuito da Cloudflare e do GitHub. Se a plataforma exigir cartão, ou tiver limite que o site possa atingir, a spec para e a decisão volta antes de seguir.

### RNF-03 — Configuração como arquivo

Tudo o que dá para versionar (projeto, pasta de assets, 404, cabeçalhos, workflow, conferência) fica no repositório. O que só existe no painel da conta (token, ambiente do GitHub, primeiro deploy) fica fora dele, e o RF-11 diz o que o repositório guarda.

### RNF-04 — Testes sem rede

Os testes de `pnpm test` não acessam a rede nem a Cloudflare. A conferência do que está no ar (RF-09) é um passo do workflow de deploy, não do portão.

### RNF-05 — Reversibilidade

Nenhuma etapa desta spec deixa a zona num estado que não se desfaça: apagar o projeto de hospedagem e o registro DNS do subdomínio devolve a zona ao que era.

### RNF-06 — Ferramentas de deploy com carência

A versão do `wrangler` e a do Lighthouse são fixas no workflow, publicadas há mais de 7 dias quando entram, como o `minimumReleaseAge` do `pnpm-workspace.yaml`. A árvore delas também respeita a carência, porque é resolvida na hora, no passo que recebe o token.

## Perguntas em aberto

Nenhuma.

## Decisões resolvidas

1. Endereço `tokenometro.ryanmorais.com.br`, igual ao nome do repositório, num subdomínio grátis de uma zona que já está na Cloudflare (decisão de projeto, 2026-12-08).
2. Plataforma: **Workers Static Assets**, porque a requisição a asset é gratuita e ilimitada, o `_headers` vale e a 404 é explícita (decisão de projeto, 2026-12-08).
3. Deploy por workflow do GitHub Actions depois do CI verde na `main`, com o `wrangler` por `npx` e o token como segredo de um ambiente restrito à `main`; nenhum PR alcança o segredo (decisão de projeto, 2026-12-08).
4. Cache: o padrão da plataforma em todos os arquivos, sem `immutable`, porque nenhum nome muda entre versões e a revalidação de um vocabulário igual custa uma resposta 304 (decisão de projeto, 2026-12-08).
5. Compressão dos vocabulários: a conferência mede a transferência contra o catálogo, com 10% de margem. O que fazer se a borda não comprimir (servir o arquivo já comprimido ou mudar o catálogo) se decide no design ou num desvio, com a medida real (decisão de projeto, 2026-12-08).
6. Lighthouse só no endereço real, no deploy, falhando no limite de 1,5 MB da abertura e na nota de acessibilidade abaixo de 1,0; as outras notas ficam registradas, porque não há medida anterior para fixar limite (decisão de projeto, 2026-12-08).
7. `canonical`, `og:url`, `og:image` absoluto, `robots.txt` e `sitemap.xml` entram nesta spec, com o endereço vindo da rota do `wrangler.json` (decisão de projeto, 2026-12-08).
8. HSTS só com `max-age` de um ano, sem `includeSubDomains` e sem `preload`, porque os dois alcançariam outros endereços da zona e o `preload` é quase irreversível (decisão de projeto, 2026-12-08).
