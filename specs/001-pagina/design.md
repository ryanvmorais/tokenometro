---
feature: A página do Tokenômetro (tokens em português e inglês, imposto do português, exemplos e licenças)
status: concluído
date: 2026-12-07
related:
  - 001-pagina/requirements.md
origin: concepção
---

# 001 — A página — design

## Visão geral da abordagem

A página é HTML, CSS e módulos ES servidos como estão, sem build. Cada tokenizador roda num Web Worker próprio, que carrega o vocabulário e devolve os bytes de cada token. A página principal junta as duas contagens e calcula o imposto. Depois desenha os tokens, o mostrador e a tabela só com `createElement` e `textContent`. A lógica (imposto, texto legível de cada token, limite de caracteres, protocolo do worker, catálogo) fica em módulos puros, sem DOM nem rede, e os testes importam os mesmos arquivos que o navegador carrega.

Os vocabulários dos modelos abertos ficam versionados em `public/vocabularios/`, baixados uma vez por um script que fixa o endereço num commit do Hugging Face e confere o SHA-256. Os da OpenAI vêm dentro do `gpt-tokenizer`, copiado para `public/vendor/` pelo script que já existe. Nenhum arquivo vem de fora do site: a CSP declarada nas duas páginas só aceita a própria origem.

## Layout de módulos

```text
public/
  index.html                    página principal (nasce)
  licencas.html                 página de licenças, RF-12 (nasce)
  css/pagina.css                estilos das duas páginas, temas e @font-face (nasce)
  js/
    pagina.js                   controlador: eventos, workers, espera de 150 ms, sequência (nasce)
    tela.js                     funções de desenho, só createElement e textContent (nasce)
    imposto.js                  calcularImposto e as frases da comparação (nasce)
    pedacos.js                  pedacosLegiveis: bytes de cada token → blocos legíveis (nasce)
    limite.js                   limitarTexto: corte em 10.000 caracteres (nasce)
    catalogo.js                 os cinco tokenizadores (nasce)
    exemplos.js                 os seis pares de exemplo (nasce)
    mensagens.js                tratamento puro das mensagens do worker (nasce)
    tokenizador.worker.js       o worker: carrega um tokenizador e conta (nasce)
    adaptadores/openai.js       o200k_base e cl100k_base pelo gpt-tokenizer (nasce)
    adaptadores/huggingface.js  tokenizer.json pela @huggingface/tokenizers (nasce)
  vocabularios/
    llama-3/                    tokenizer.json, LICENSE, USE_POLICY.md (nasce, versionado)
    qwen3/                      tokenizer.json, LICENSE (nasce, versionado)
    mistral-nemo/               tokenizer.json, LICENSE (nasce, versionado)
  vendor/                       gerado por pnpm dependencias:copiar (já existe; ganha as fontes)
scripts/
  baixar-vocabularios.mjs       baixa e confere os vocabulários (nasce)
  copiar-dependencias.mjs       ganha as fontes em DEPENDENCIAS (muda)
test/
  imposto.test.js, pedacos.test.js, limite.test.js, catalogo.test.js, mensagens.test.js,
  adaptadores.test.js, tela.test.js, paginas.test.js, vocabularios.test.js (nascem)
  lint-dom.test.js              ganha os casos de armazenamento (muda)
```

## Modelo de dados

Tipos em JSDoc, conferidos pelo `tsc`.

- **`Tokenizador`** (entrada do catálogo): `id` (`"o200k_base" | "cl100k_base" | "llama-3" | "qwen3" | "mistral-nemo"`), `nome` (string mostrada), `familia` (`"OpenAI" | "Meta" | "Alibaba" | "Mistral AI"`), `modelos` (string, ex.: `"GPT-4o, GPT-4.1 e GPT-5"`), `adaptador` (`"openai" | "huggingface"`), `arquivos` (caminhos do próprio site que o worker carrega), `bytesDownload` (número, ADR-13), `licenca` (`{ nome, caminho }`), `selo` (string ou `null`; só o Llama 3 tem).
- **`Contagem`** (resposta do worker): `seq` (número), `campo` (`"pt" | "en"`), `tokenizador` (id), `bytes` (`Uint8Array` com os bytes de todos os tokens em sequência) e `fronteiras` (`Uint32Array` com o fim de cada token em `bytes`). A quantidade de tokens é `fronteiras.length`.
- **`Pedaco`** (saída de `pedacosLegiveis`): `texto` (string legível), `tokens` (quantos tokens formam o pedaço: 1, ou mais quando um caractere foi partido) e `parcial` (booleano: o pedaço junta tokens que, sozinhos, não formam um caractere).
- **`Imposto`** (saída de `calcularImposto`): `situacao` (`"mais" | "menos" | "igual" | "incompleto"`), `x` e `y` (inteiros, ADR-11), `razao` (número, PT ÷ EN).
- **Estado da página** (só em `pagina.js`): o tokenizador escolhido, o estado de cada um (`"livre" | "carregando" | "carregado" | "erro"`), a última `Contagem` de cada campo por tokenizador e o último `seq` enviado por campo.

## Componentes

### Catálogo (`catalogo.js`)

Lista os cinco tokenizadores na ordem do seletor (RF-03). A página e o worker leem dele os arquivos a carregar. Os endereços são sempre relativos ao próprio site (RNF-01, RNF-02).

| id             | Família    | Modelos                 | Fonte do vocabulário                                                      | Licença                   |
| -------------- | ---------- | ----------------------- | ------------------------------------------------------------------------- | ------------------------- |
| `o200k_base`   | OpenAI     | GPT-4o, GPT-4.1 e GPT-5 | dentro do `gpt-tokenizer` (`public/vendor/`)                              | MIT                       |
| `cl100k_base`  | OpenAI     | GPT-4 e GPT-3.5         | dentro do `gpt-tokenizer` (`public/vendor/`)                              | MIT                       |
| `llama-3`      | Meta       | Llama 3 e 3.1           | `Xenova/llama3-tokenizer`, commit `72bff9e`                               | Llama 3 Community License |
| `qwen3`        | Alibaba    | Qwen3                   | `Qwen/Qwen3-8B`, commit fixado na tabela do script                        | Apache-2.0                |
| `mistral-nemo` | Mistral AI | Mistral Nemo            | `mistralai/Mistral-Nemo-Instruct-2407`, commit fixado na tabela do script | Apache-2.0                |

### Adaptadores (`adaptadores/`)

Os dois adaptadores expõem a mesma função, `contar(texto)`, que devolve os bytes de cada token sem tokens especiais (RNF-04).

- **`openai.js`** usa o `gpt-tokenizer` (ADR-2): `encode` para os ids e `decodeNativeGenerator` para os bytes de cada token.
- **`huggingface.js`** usa a `@huggingface/tokenizers` (ADR-3) com `add_special_tokens: false`. Ela devolve cada token na forma interna do vocabulário, e o adaptador a converte em bytes pelo esquema que o próprio `tokenizer.json` declara (ADR-5).

### Worker (`tokenizador.worker.js` e `mensagens.js`)

Um worker de módulo por tokenizador (ADR-4), criado quando o tokenizador é escolhido pela primeira vez. Ele recebe `carregar` e `contar` e responde `carregado`, `erro` ou `contagem` (seção Interfaces). A lógica do protocolo fica em `mensagens.js`, uma função pura que recebe a mensagem e o adaptador e devolve a resposta. O worker só liga essa função ao `onmessage`. Assim o protocolo é testado sem worker de verdade.

### Controlador (`pagina.js`)

- Liga os campos, o seletor e os exemplos.
- Abre o worker do `o200k_base` assim que a página carrega (RF-04) e os outros quando escolhidos (RF-05).
- Espera 150 ms depois da última tecla antes de pedir a contagem (ADR-10). Cada pedido leva um `seq` crescente por campo, e uma resposta com `seq` menor que o último enviado é descartada.
- Cada campo é contado por todos os tokenizadores já carregados, para manter a tabela atualizada (RF-10).
- Com as duas contagens do tokenizador escolhido, chama `calcularImposto` e as funções de `tela.js`.
- Os anúncios para leitor de tela ficam em regiões `aria-live="polite"`: a frase do imposto e o anúncio da contagem de cada campo (RNF-06). O anúncio sai só com a contagem do texto atual: ela guarda o `seq` do pedido que a gerou, e nenhuma mudança pode estar à espera dos 150 ms. Sai uma vez por tokenizador e pedido, e o campo vazio, uma vez por pedido.

### Lógica pura

- **`limitarTexto(texto)`** devolve `{ texto, cortados }`: os primeiros 10.000 caracteres e quantos ficaram de fora (RF-02). A conta é em pontos de código, para não partir um emoji no corte. O `maxlength="10000"` do campo impede a digitação além do limite, e a função trata o texto colado.
- **`pedacosLegiveis(bytes, fronteiras)`** decodifica os bytes como UTF-8, token a token. O token que termina no meio de um caractere se junta aos seguintes até o caractere fechar, num `Pedaco` com `parcial: true` e `tokens` igual ao número de tokens juntados (RF-07). Espaço, quebra de linha e tabulação ficam no texto do pedaço. A tela os mostra como `·`, `↵` e `→`, com o caractere real ao lado para quem copia. Juntar o `texto` de todos os pedaços refaz o texto do campo (RF-06).
- **`calcularImposto(tokensPt, tokensEn)`** aplica as fórmulas do RF-09 e devolve um `Imposto`. `fraseDoImposto(imposto)` devolve as duas frases da comparação.

### Tela (`tela.js`)

Funções que recebem dados e um elemento e montam os nós: `desenharTokens`, `desenharMostrador`, `desenharComparacao`, `desenharTabela`, `desenharSeletor`. Elas usam só `createElement`, `textContent`, `setAttribute`, `classList` e `replaceChildren`, porque o texto do visitante nunca vira marcação (RF-08). O mostrador é SVG criado com `createElementNS`, com o ângulo calculado pela lógica.

### Script de vocabulários (`scripts/baixar-vocabularios.mjs`)

Tabela com, para cada vocabulário aberto: o repositório, o commit, o arquivo, o SHA-256 e a licença. O script baixa os arquivos (rede só aqui, nunca nos testes), confere o hash e grava em `public/vocabularios/<id>/`, com o `LICENSE` do repositório de origem. Para o Llama 3, grava também a política de uso aceitável. Rodar de novo, com os arquivos já certos, não muda nada. Um hash diferente aborta sem gravar.

### Fontes

Chivo e Chivo Mono servidas pelo próprio site (ADR-14).

### Página de licenças (`licencas.html`)

Mesma folha de estilos, cabeçalho e escala da principal (RF-12). Traz uma seção por biblioteca, vocabulário e fonte servidos, cada uma com o nome, a licença e o texto completo dela:

- bibliotecas: `gpt-tokenizer` e `@huggingface/tokenizers`;
- vocabulários: os cinco;
- fontes: Chivo e Chivo Mono.

O Llama 3 tem o contrato completo e a política de uso aceitável. O desenho dela é fechado antes da tarefa que a constrói, como o da página principal.

**Desenho (2026-12-08).** A página não tem script.

- **Faixa:** a mesma faixa grafite da principal, sem o mostrador. Na coluna da esquerda ficam o sobretítulo "Licenças", o título e a abertura. Na da direita fica o sumário: três grupos (Vocabulários, Bibliotecas e Fontes), com um link de 44 px por seção e a licença em mono 14 px à direita, sem quebra. No desktop, o sumário tem duas colunas, e os vocabulários ocupam a primeira inteira. No celular, ele vem embaixo do texto. No cabeçalho, "Licenças" leva `aria-current="page"`, com o sublinhado de 3 px em `--sinal`, e a marca leva à página principal.
- **Seções:** uma por item, na ordem do sumário. Os vocabulários seguem a ordem do catálogo, e cada grupo tem a numeração própria ("Vocabulário · 03"). Cada seção é um bloco em `--superficie`, com borda de 1 px em `--linha`. No desktop, ela tem duas colunas, 5 : 7, com 48 px entre elas. Na da esquerda ficam o sobretítulo, o nome, de quem é e para que serve, a placa com a licença (mono 14 px negrito, borda `--linha-forte`) e a lista de origem e arquivos (rótulos de 6 em). Na da direita ficam os textos.
- **Textos:** cada um num `<details>` fechado, cujo resumo diz a licença, o número de linhas e o idioma. O texto é o do arquivo, com as quebras dele, em Chivo Mono 14 px com `pre-wrap`. A linha longa quebra na largura, e na coluna da direita do desktop cabem as linhas de 80 caracteres das licenças. A política do Llama 3 aparece como está no arquivo, com a marcação do Markdown, para o texto servido e o mostrado serem o mesmo.
- **Llama 3:** é o único destaque da página. Tem a borda de cima de 4 px em `--acao`, o selo ao lado da placa e uma frase com o que a licença exige.
- **o200k_base e cl100k_base:** cada um tem a própria seção, com o MIT da `gpt-tokenizer`, que os traz, repetido.

Foram descartadas duas outras opções. A primeira deixava os textos abertos: a página passaria de 32 mil px no desktop, e o Llama 3 ficaria entre três Apache iguais. A segunda convertia a política em títulos e listas: seria mais legível, mas o texto mostrado deixaria de ser o servido.

### Desenho

O desenho de referência foi feito a 390 e 1280 px, nos dois temas, com os estados pronto, carregando, vazio, erro e limite. Ele e a ferramenta que compara a página com ele (o comparador das notas de implementação) ficam fora do repositório; esta seção registra em texto as decisões e os valores que a página segue. O conceito é um **painel de instrumentos**, e o leiaute é a **faixa**: a abertura é uma faixa grafite de ponta a ponta com o mostrador do imposto.

Foram descartados dois outros conceitos (taxímetro e fita) e dois outros leiautes do painel:

- **cluster:** painel de carro com odômetros;
- **bancada:** medidor fixo ao lado dos campos.

A faixa ganhou porque dá o maior destaque ao imposto e, com as barras PT × EN, mostra a diferença antes de qualquer número.

A página não usa cookie, então não tem banner de consentimento, e o rodapé diz isso.

**Cores.** O fundo é um cinza sem matiz (croma zero). Neutro, ele não disputa atenção com a única cor forte da página, o laranja do mostrador, das barras e das ações.

| Papel                         | Variável                   | Claro                 | Escuro                |
| ----------------------------- | -------------------------- | --------------------- | --------------------- |
| Fundo da página               | `--fundo`                  | `#e5e5e5`             | `#121314`             |
| Superfície (campos, cartões)  | `--superficie`             | `#fafafa`             | `#1b1c1e`             |
| Fundo do rodapé               | `--fundo-rodape`           | `#d9d9d9`             | `#0c0d0e`             |
| Texto                         | `--texto`                  | `#1b1c1e`             | `#ececea`             |
| Texto de apoio                | `--apoio`                  | `#4f5155`             | `#a5a7ab`             |
| Linha divisória               | `--linha`                  | `#c4c5c7`             | `#303236`             |
| Linha forte, marcas de escala | `--linha-forte`            | `#8e9094`             | `#55585d`             |
| Borda de campo e de opção     | `--borda-campo`            | `#76787c`             | `#7c7f84`             |
| Ação (botão marcado, rádio)   | `--acao`                   | `#b54400`             | `#ff8a3d`             |
| Texto sobre a ação            | `--sobre-acao`             | `#ffffff`             | `#121314`             |
| Link                          | `--link`                   | `#a13c00`             | `#ff9a57`             |
| Cabeçalho e faixa (grafite)   | `--faixa`, `--instrumento` | `#17181a`             | `#0a0a0b`             |
| Texto sobre o grafite         | `--sobre-instrumento`      | `#f0f0ee`             | `#f0f0ee`             |
| Apoio sobre o grafite         | `--instrumento-apoio`      | `#a9abaf`             | `#a9abaf`             |
| Linha sobre o grafite         | `--instrumento-linha`      | `#34363a`             | `#2c2e32`             |
| Sinal (laranja do mostrador)  | `--sinal`                  | `#ff6a13`             | `#ff6a13`             |
| Sinal como texto no grafite   | `--sinal-texto`            | `#ff9a57`             | `#ff9a57`             |
| Token par / ímpar             | `--tk-a`, `--tk-b`         | `#ffd2b5` / `#d9dadc` | `#5a2a10` / `#2e3034` |
| Barra da tabela               | `--barra`                  | `#b54400`             | `#ff8a3d`             |
| Trilho da barra               | `--trilho`                 | `#d9dadc`             | `#2e3034`             |

O tema segue a preferência do sistema (`prefers-color-scheme`), sem botão (RNF-06). No desenho de referência, o tema escuro troca as mesmas variáveis.

**Fontes e escala.** Chivo no texto e Chivo Mono nos números, nos rótulos técnicos e nos tokens. Seis tamanhos, em variáveis. O desktop vale a partir de 900 px de largura do contêiner. Os parágrafos usam `text-wrap: pretty`, para não deixar uma palavra sozinha na última linha. O tamanho de destaque (34 e 26 px) saiu em 2026-12, quando o título "Claude" da spec 003, o único que o usava, passou ao tamanho de bloco.

| Papel                    | Variável         | Desktop | Celular | Peso                                       |
| ------------------------ | ---------------- | ------- | ------- | ------------------------------------------ |
| Leitura do mostrador     | `--fs-mostrador` | 64 px   | 40 px   | 700, mono                                  |
| Título da página         | `--fs-titulo`    | 48 px   | 32 px   | 900, entrelinha 1,05, `text-wrap: balance` |
| Título de bloco e marca  | `--fs-bloco`     | 24 px   | 20 px   | 700 (marca e "Claude" 900)                 |
| Abertura e nome da opção | `--fs-abertura`  | 18 px   | 18 px   | 400 / 700                                  |
| Corpo, campos, tokens    | `--fs-corpo`     | 16 px   | 16 px   | 400, entrelinha 1,5                        |
| Apoio, legendas, selo    | `--fs-apoio`     | 14 px   | 14 px   | 400 / 700                                  |

**Leiaute geral.** Conteúdo com até 1200 px, centrado. Margens laterais de 40 px no desktop e 16 px no celular. O cabeçalho é uma faixa grafite com a marca à esquerda e a navegação à direita: "Como funciona", "Licenças" e "Código". Os alvos têm 44 px de altura. A marca é o ícone (um mostrador pequeno com o arco e o ponteiro em laranja) mais a palavra "Tokenômetro".

**Abertura (faixa).** Fundo `--instrumento`, borda inferior de 4 px em `--sinal`. No desktop, duas colunas iguais com 64 px entre elas e respiro de 64 px em cima e 72 px embaixo. No celular, uma coluna (texto e depois o mostrador), com respiro de 28 px em cima e 36 px embaixo.

- **Coluna do texto:**
  - sobretítulo em mono 14 px, negrito, caixa alta e espaçamento 0,1 em, em `--sinal-texto`;
  - título;
  - abertura em `--instrumento-apoio`, com até 56 caracteres por linha;
  - comparação: uma linha por idioma, com o rótulo (6,5 em), o trilho de 14 px (`#24262a`) e o número em mono 24/20 px. A barra mais longa ocupa o trilho inteiro e a outra é proporcional. A parte que só a mais longa tem aparece hachurada a 135° em `--sinal`.
- **Mostrador:**
  - SVG de 288 × 142 unidades, com até 504 px de largura; eixo em (144, 116) e arco em semicírculo de raio 92 (desvios 9 e 13);
  - escala de 0% (esquerda) a +100% (direita), 1,8° por ponto a partir do eixo, com trilho de traço 6 em `--instrumento-linha` e arco do valor com traço 12 em `--sinal`;
  - onze marcas a cada 10%, começando 8 unidades fora do arco, alternadas: nas dezenas pares, longas (12 unidades) em `--sobre-instrumento`; nas ímpares, curtas (6) em `--sinal`;
  - rótulos "0%", "+50%" e "+100%" em mono 11 unidades: o "+50%" dentro do arco, no alto, e o "0%" e o "+100%" centrados embaixo das pontas do arco, abaixo da linha do eixo;
  - ponteiro com traço 4, ponta arredondada, saindo de 14 unidades atrás do eixo até 50 à frente dele, sem cobrir os rótulos; eixo de raio 9 em `--sobre-instrumento`, com miolo de raio 3 em `--sinal`;
  - abaixo do mostrador: a leitura ("+13%") em `--sinal`, a legenda em mono 14 ("a mais em português · o200k_base") e a frase do imposto (até 42 caracteres por linha).
- **Estados da abertura:**
  - **vazio:** leitura "Livre", ponteiro parado na horizontal à esquerda, em `--instrumento-apoio`, sem arco de valor;
  - **carregando:** "Aguarde", com o ponteiro parado da mesma forma;
  - **erro:** "Falha", com o botão "Tentar de novo" (fundo `--sinal`, texto `#17181a`).

  As barras da comparação ficam vazias nesses três estados.

**Conteúdo principal.** Respiro de 48 px em cima e 64 px embaixo no desktop, de 32 px e 48 px no celular. No desktop, a grade tem duas colunas, com 40 px entre as linhas e 32 px entre as colunas, nesta ordem:

1. o seletor, em largura total;
2. os exemplos, em largura total;
3. o campo do português e o do inglês, lado a lado;
4. a tabela, em largura total;
5. "Como funciona", em largura total.

No celular, a mesma ordem numa coluna só.

- **Seletor:**
  - legenda "Tokenizador", com 12 px até os cartões (a `<legend>` fica fora da grade do `fieldset` e não recebe o vão);
  - cinco cartões, em cinco colunas no desktop e numa coluna no celular, com 8 px entre eles;
  - cada cartão tem fundo `--superficie`, borda de 1 px `--borda-campo`, raio de 6 px e respiro de 12 px. O marcado tem borda de 3 px `--texto` e respiro de 10 px;
  - dentro do cartão: o rádio de 20 px em `--acao`; a família em mono 14 px, negrito e caixa alta; o nome em 18 px negrito; e o apoio "modelos · estado", em que o estado é "carregado", "1,0 MB para baixar", "carregando 1,0 MB…" ou "não carregou";
  - o selo "Built with Meta Llama 3" fica na linha de baixo do cartão do Llama 3, em 14 px negrito, com borda de 1 px e sem quebra.
- **Exemplos:**
  - seis botões: "E-mail", "Prompt", "Código", "Contrato", "Conversa" e "Tutorial";
  - no celular, grade de três colunas; no desktop, em linha;
  - cada botão tem 44 px de altura mínima, respiro de 8 por 16 px, borda de 2 px `--texto`, raio de 6 px e texto em 16 px negrito;
  - o exemplo escolhido fica com `aria-pressed="true"` e fundo `--acao`.
- **Campos:**
  - rótulo "Português" ou "Inglês" no tamanho de bloco;
  - área de texto com 132 px de altura mínima, respiro de 12 px, borda de 2 px `--borda-campo` e raio de 6 px;
  - contagem em 14 px ("**69 tokens** · 266 caracteres"). Ela não é região viva: muda os caracteres a cada tecla e os tokens só quando a contagem chega, e o leitor de tela falava o número velho. Logo abaixo, uma região `aria-live` só para o leitor (`.so-leitor`), vazia desde o carregamento, recebe "Português: 69 tokens, 266 caracteres" com a contagem em dia e fica vazia sem ela (vocabulário carregando ou em falha, ou mudança ainda não contada);
  - aviso de limite em 14 px, com borda de 2 px `--texto` ("Este campo aceita até 10.000 caracteres: 1.240 ficaram de fora."). Ele é uma região `role="status"` que existe vazia desde o carregamento, para o leitor de tela anunciar o texto que chega nela, e descreve o campo (`aria-describedby`); vazio, sai da vista sem ocupar lugar;
  - caixa dos tokens em mono 16 px, com respiro de 12 px, borda de 1 px `--linha-forte`, raio de 6 px e altura mínima de 88 px. Os blocos quebram linha, com 6 px entre as linhas e 2 px entre os blocos.
- **Blocos de token:**
  - borda de 1 px `--borda-campo`, raio de 2 px e respiro lateral de 2 px; fundo alternado entre `--tk-a` e `--tk-b`;
  - a borda separa os blocos sem depender da cor (RF-06);
  - o espaço inicial aparece como "·", com opacidade 0,6;
  - o pedaço parcial (RF-07) tem borda tracejada de 2 px e fundo listrado com as duas cores. Ele mostra o caractere inteiro mais a quantidade de tokens em 14 px negrito ("3 tokens").
- **Tabela "Tokenizadores carregados":**
  - no desktop, o título e o apoio ficam na mesma linha; no celular, um embaixo do outro. O apoio diz: "Só os carregados nesta visita, cada um contando o mesmo par de textos. A barra vai de 0 a +50%.";
  - a tabela tem fundo `--superficie`, borda de 1 px `--linha` e raio de 10 px. O cabeçalho é em mono 14 px, caixa alta;
  - as células têm respiro de 18 por 24 px no desktop e de 14 por 10 px no celular;
  - colunas no desktop: tokenizador (nome em mono negrito, mais "família · modelos" em 14 px), PT, EN, PT ÷ EN ("1,13×") e imposto;
  - a coluna do imposto ocupa 44% da largura. O cabeçalho traz a escala "0 / +25% / +50%". O trilho tem 18 px em `--trilho`, com marcas de 1 px `--linha-forte` a cada 10%; a barra do valor tem 8 px em `--barra`, e o número fica em negrito ao lado;
  - no celular: sem a coluna PT ÷ EN e sem os modelos (só a família); o número do imposto fica na coluna, e a barra ganha uma linha própria em largura total logo abaixo, escondida do leitor de tela.
- **Como funciona:**
  - linha de 2 px `--texto` em cima e respiro de 24 px;
  - três colunas no desktop, com 40 px entre elas: "O que é um token", "Por que o português gasta mais" e "Seu texto fica com você";
  - cada coluna é numerada "01", "02" e "03", em mono 14 px negrito na cor de link;
  - o exemplo de palavra partida é "tr|abal|hando" (3 tokens) contra "working" (1 token) no o200k_base, com o desenho dos blocos de token (RF-15).

**Rodapé (ficha técnica).** Fundo `--fundo-rodape`, linha de 4 px `--texto` em cima e texto em 14 px.

- **Colunas:** três no desktop (1,1 : 1,5 : 0,8), com 56 px entre elas e respiro de 56 px em cima e 36 px embaixo. No celular, uma coluna, com 28 px entre os blocos.
- **Marca:** o ícone de 30 px e "Tokenômetro" no tamanho de bloco, peso 900. Embaixo, uma frase em `--apoio` sobre o que a página faz.
- **Dados:** uma lista de definições. Cada rótulo tem 8,5 em de largura, em mono negrito, caixa alta, na cor `--apoio`:
  - "Contagem: no seu navegador; o texto não sai dele";
  - "Vocabulários: servidos por este site, fixados por commit";
  - "Código: Apache-2.0";
  - "Tokenizadores: cada um com a sua licença", com o link "Licenças" (RF-12).
- **Outras ferramentas:** um título no mesmo estilo dos rótulos e a lista de links para as outras ferramentas do mesmo autor, cada um com 32 px de altura mínima.
- **Linha de base:** separada por 1 px `--linha-forte`. À esquerda, "Sem cookies e sem rastreamento: não há nada para aceitar."; à direita, "Código no GitHub · commit" seguido do hash curto do commit publicado. O hash vem de um marcador no HTML, preenchido pelo passo de deploy. Com o marcador vazio, a linha mostra só o link do código.

**Foco e modos.**

- Foco: contorno de 3 px em `--texto`, afastado 2 px. Sobre o grafite, o contorno é `--sobre-instrumento`.
- Em `forced-colors: active`, os blocos de token, as opções e os botões ganham borda `CanvasText`; o marcado e o pressionado ganham contorno `Highlight`. O fundo grafite vira a cor de fundo do sistema: no mostrador, os rótulos, o eixo, o arco de fundo, as marcas longas e o ponteiro passam a `CanvasText`, e as marcas curtas e o arco do valor seguem em `--sinal`. As barras e os trilhos das comparações e da tabela mantêm as cores (`forced-color-adjust: none`), porque a cor é o próprio desenho.
- O ponteiro só anima com `prefers-reduced-motion: no-preference` (transição de 300 ms).
- Leitor de tela: partes que a tela mostra separadas, em `<span>` lado a lado numa grade ou num flex (família, nome, apoio e selo do cartão; nome e apoio na primeira coluna da tabela), chegam coladas na leitura pelas setas. Entre elas vai um espaço sem quebra num `.so-leitor`, que não ocupa lugar na grade; o espaço comum e `display: block` não as separam no NVDA.

## Interfaces

**Mensagens do worker** (objetos simples, por `postMessage`):

| De → para       | Mensagem                                                  | Quando                                                    |
| --------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| página → worker | `{ tipo: "carregar", id }`                                | o worker acabou de nascer                                 |
| worker → página | `{ tipo: "carregado", id }`                               | o vocabulário foi lido e o tokenizador montado            |
| worker → página | `{ tipo: "erro", id, motivo }`                            | o download ou a leitura falhou; o worker é encerrado      |
| página → worker | `{ tipo: "contar", seq, campo, texto }`                   | 150 ms depois da última mudança do campo                  |
| worker → página | `{ tipo: "contagem", seq, campo, id, bytes, fronteiras }` | resposta ao `contar`; `bytes` e `fronteiras` transferidos |

`motivo` é um texto curto para o console, nunca o texto do visitante.

**Arquivos servidos.** Todas as páginas e arquivos são estáticos e servidos da própria origem:

- `index.html` e `licencas.html`;
- `css/pagina.css`;
- `js/**`;
- `vendor/**`: as bibliotecas e as fontes;
- `vocabularios/<id>/tokenizer.json`.

**CSP** (`<meta http-equiv="Content-Security-Policy">` nas duas páginas, ADR-8):

```text
default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; font-src 'self';
img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'
```

## ADRs

### ADR-1 — Sem build: módulos ES servidos como estão

**Decisão.** As bibliotecas são copiadas de `node_modules` para `public/vendor/`, e o código da página é servido sem empacotador nem transformação.
**Alternativas.** (a) esbuild; (b) Vite.
**Porquê.** Medido na concepção: esbuild, Vite e os módulos publicados dão o mesmo total, 1.280 KB em brotli (diferença menor que 1 KB). O build não reduz peso e acrescenta ferramentas (16 pacotes no Vite, 2 no esbuild).
**Trade-off.** O `o200k_base` chega em uma cascata de 23 módulos. Se a medida no ar acusar a cascata, o esbuild entra só nas dependências.

### ADR-2 — `gpt-tokenizer` para os encodings da OpenAI

**Decisão.** O `o200k_base` e o `cl100k_base` vêm do `gpt-tokenizer` (MIT, sem dependências), pelas entradas `esm/encoding/o200k_base.js` e `esm/encoding/cl100k_base.js`.
**Alternativas.** (a) `js-tiktoken`; (b) os `tokenizer.json` da OpenAI convertidos, lidos pela `@huggingface/tokenizers`.
**Porquê.** O `js-tiktoken` não carrega no navegador sem empacotador: um import dele leva a um pacote CommonJS. O caminho pela Hugging Face pesa 2,4 vezes mais (o `o200k_base` com 2,06 MB em brotli, contra 761 KB). Na amostra de 17 textos, o `gpt-tokenizer` deu ids idênticos aos do `tiktoken` de referência.
**Trade-off.** Uma biblioteca a mais para manter. A amostra de fidelidade é pequena, e o teste de fidelidade (RF-14) a amplia com os exemplos da página.

### ADR-3 — `@huggingface/tokenizers` para os modelos abertos, sem tokens especiais

**Decisão.** O Llama 3, o Qwen3 e o Mistral Nemo são lidos pelo arquivo `dist/tokenizers.min.mjs` da `@huggingface/tokenizers` (Apache-2.0, sem dependências nem `eval`, 10,2 KB em brotli), com `add_special_tokens: false`.
**Alternativas.** (a) `transformers.js` inteiro; (b) uma implementação própria de BPE.
**Porquê.** A biblioteca carrega os quatro `tokenizer.json` testados na concepção, com ida e volta do português sem perda, e é a referência que o RNF-04 cita. Sem a opção, o Mistral soma o token de início de texto à contagem.
**Trade-off.** Ela devolve cada token na forma interna do vocabulário, sem as posições no texto. O texto legível exige a camada do ADR-5.

### ADR-4 — Um Web Worker por tokenizador

**Decisão.** Cada tokenizador carrega e conta num worker de módulo próprio, criado quando o tokenizador é escolhido pela primeira vez.
**Alternativas.** (a) um worker para todos; (b) a contagem na thread principal.
**Porquê.** Cada vocabulário aberto ocupou de 90 a 190 MB de memória na concepção, e montar um levou até 1 s, o que travaria a digitação na thread principal (RNF-03). Com um worker por tokenizador, uma falha em um não derruba os outros, dois carregam ao mesmo tempo, e encerrar um worker devolve a memória dele inteira.
**Trade-off.** Com os cinco carregados, um celular modesto pode passar de 600 MB. A medida no celular está nas notas de implementação (Etapa 3), e o risco, em Riscos.

### ADR-5 — O texto legível sai dos bytes de cada token

**Decisão.** Cada adaptador devolve os bytes de cada token. `pedacosLegiveis` decodifica esses bytes como UTF-8 e junta os tokens que partem um caractere.
**Alternativas.** (a) recortar o texto original pelas posições de cada token; (b) mostrar a forma interna do vocabulário (`Ġ`, `Ã`).
**Porquê.** Nenhuma das duas bibliotecas devolve posições, e a forma interna é ilegível (RF-07). Os bytes, ao contrário, existem nas duas:

- o `gpt-tokenizer` os devolve por `decodeNativeGenerator`;
- na `@huggingface/tokenizers`, o adaptador os obtém pelo esquema que o `tokenizer.json` declara: o mapa de bytes do GPT-2 nos vocabulários byte-level, ou `<0xNN>` e `▁` nos vocabulários com byte fallback.

O teste de ida e volta prova o esquema de cada vocabulário: os bytes juntados refazem o texto.
**Trade-off.** Uma camada própria de conversão para manter, com um esquema por família de vocabulário.

### ADR-6 — DOM simulado nos testes: linkedom

**Decisão.** `linkedom` como `devDependency`, usado só para testar o que `tela.js` constrói. Leiaute, temas e comportamento de verdade são conferidos no navegador.
**Alternativas.** (a) jsdom; (b) happy-dom; (c) Playwright.
**Porquê.** Quadro medido na concepção, com as versões que já passaram da espera de 7 dias:

| Critério                            | jsdom 31.0.1 | happy-dom 21.0.4 | linkedom 0.18.15 |
| ----------------------------------- | ------------ | ---------------- | ---------------- |
| Pacotes instalados                  | 28           | 9                | 20               |
| Tamanho instalado                   | 21 MB        | 21 MB            | 7 MB             |
| Versões no último ano               | 17           | 81               | 3                |
| Avisos altos ou críticos desde 2024 | 0            | 7                | 0                |
| Marcação, acento e emoji como texto | passa        | passa            | passa            |
| Importar e montar o documento       | 747 ms       | 464 ms           | 213 ms           |

O happy-dom sai pelos avisos. Entre os outros dois, a fidelidade no uso da tela empata, e o linkedom ganha em tamanho, tempo e ritmo de versões. O Playwright baixa navegadores e pesa no CI para pouco ganho aqui.
**Trade-off.** O linkedom é menos fiel à especificação que o jsdom fora da fatia estreita que a tela usa (`createElement`, `textContent`, classes e `aria-*`). O que sai dessa fatia não é provado por ele.

### ADR-7 — Vocabulários abertos versionados, baixados por script com SHA-256

**Superseded by** 003-modelos-atuais, ADR-3 (na parte do byte a byte).

**Decisão.** `scripts/baixar-vocabularios.mjs` baixa cada `tokenizer.json` de um endereço fixado num commit do Hugging Face, confere o SHA-256 e grava em `public/vocabularios/<id>/`, com a licença. Os arquivos são versionados. Um teste confere o hash de cada arquivo versionado contra a tabela do script.
**Alternativas.** (a) baixar à mão; (b) baixar no deploy, sem versionar; (c) servir direto do Hugging Face.
**Porquê.** Com o commit fixo e o hash conferido, trocar um vocabulário fica visível no diff e não acontece sem querer. Servir do Hugging Face quebraria o RNF-01 e o RNF-02. Baixar no deploy põe a rede no caminho de cada publicação.
**Trade-off.** O repositório cresce cerca de 30 MB (os três arquivos: 9,1, 11,4 e 9,3 MB). Cada troca de vocabulário é um commit pesado.

### ADR-8 — CSP declarada numa tag `<meta>`

**Decisão.** As duas páginas declaram a política da seção Interfaces numa `<meta http-equiv="Content-Security-Policy">`. Um teste lê os HTMLs e confere a política e a ausência de qualquer endereço externo.
**Alternativas.** (a) só o cabeçalho HTTP; (b) as duas coisas desde já.
**Porquê.** A tag vale em qualquer hospedagem e em qualquer servidor local, e é testável sem servidor.
**Trade-off.** A tag não aceita `frame-ancestors` nem relatórios: esses só existem como cabeçalho HTTP, que depende do servidor.

### ADR-9 — Armazenamento do navegador barrado no lint

**Decisão.** A regra de `public/**` do ESLint passa a barrar também `localStorage`, `sessionStorage`, `indexedDB` e `document.cookie`, com casos em `test/lint-dom.test.js`.
**Alternativas.** (a) só revisão de código; (b) só a CSP.
**Porquê.** O RNF-01 proíbe guardar o texto, e a CSP não barra armazenamento. O lint é a guarda mecânica contra quem mexer na página depois.
**Trade-off.** Um acesso por nome montado em tempo de execução (`window["local" + "Storage"]`) passa pelo lint. A revisão e o RNF-01 cobrem esse caso.

### ADR-10 — Espera de 150 ms e número de sequência

**Decisão.** A contagem é pedida 150 ms depois da última mudança num campo. Cada pedido leva um `seq` crescente por campo, e uma resposta com `seq` menor que o último enviado é descartada.
**Alternativas.** (a) contar a cada tecla; (b) cancelar o worker a cada tecla.
**Porquê.** Contar a cada tecla, num texto de 10.000 caracteres, enfileira trabalho que já nasce velho. Os 150 ms cabem nos 300 ms do RNF-03, com folga para a contagem. O `seq` impede que uma resposta atrasada sobrescreva uma mais nova, sem matar o worker e perder o vocabulário carregado.
**Trade-off.** A contagem aparece 150 ms depois de o visitante parar, e não durante a digitação.

### ADR-11 — Porcentagens inteiras, em pt-BR

**Decisão.** X e Y (RF-09) são arredondados ao inteiro mais próximo e formatados com `Intl.NumberFormat("pt-BR")`. Com as contagens iguais, a frase é "o mesmo número de tokens". Com as contagens diferentes e X arredondado a 0, a frase diz "menos de 1%". A razão da tabela tem duas casas ("1,13×").
**Alternativas.** (a) uma casa decimal; (b) só a razão.
**Porquê.** Inteiros bastam para a decisão do visitante e não sugerem uma precisão que um texto curto não tem.
**Trade-off.** Diferenças abaixo de 0,5 ponto somem no número; a razão da tabela as mostra.

### ADR-12 — Exemplos num módulo ES

**Decisão.** Os seis pares ficam em `public/js/exemplos.js`, como dados. O rascunho está em "Rascunho dos exemplos", abaixo.
**Alternativas.** (a) um JSON buscado pela página; (b) os textos no HTML.
**Porquê.** O módulo é importado pela página e pelos testes de fidelidade, sem `fetch` nem leitura de arquivo.
**Trade-off.** Mudar um exemplo é mudar código, e o teste de fidelidade muda junto.

### ADR-13 — Tamanho do download gravado no catálogo e conferido por teste

**Superseded by** 003-modelos-atuais, desvio 5 (na parte do nível de brotli).

**Decisão.** O seletor mostra o tamanho que o visitante baixa (RF-03), gravado em `bytesDownload`. O número é o arquivo comprimido em brotli de nível 4, o nível que a borda da hospedagem usou na medida da concepção, mostrado em MB com uma casa ("2,3 MB"). Um teste comprime os arquivos reais no mesmo nível e confere o catálogo.
**Alternativas.** (a) o tamanho bruto; (b) medir no navegador, na hora.
**Porquê.** O tamanho bruto (9 a 11 MB) assustaria sem motivo. O tamanho real só existe depois do download.
**Trade-off.** O nível da borda pode mudar. Se mudar, só o nível do teste e os números do catálogo mudam.

### ADR-14 — Chivo e Chivo Mono servidas pelo próprio site

**Decisão.** As fontes vêm de `@fontsource-variable/chivo` e `@fontsource-variable/chivo-mono` (OFL-1.1), na versão exata que tiver passado da espera de 7 dias na instalação. Os arquivos `latin-wght-normal` e `latin-ext-wght-normal` são copiados como extras de `DEPENDENCIAS`. A folha da página declara o próprio `@font-face` com os nomes "Chivo" e "Chivo Mono", peso de 100 a 900, `font-display: swap` e o `unicode-range` do pacote.
**Alternativas.** (a) Google Fonts; (b) só fontes do sistema.
**Porquê.** O Google Fonts quebra o RNF-02. As fontes do sistema mudariam o desenho de referência. As fontes variáveis cobrem os pesos 400, 700 e 900 com um arquivo por subconjunto: 33 KB do Chivo e 26 KB do Chivo Mono no subconjunto latino, que já cobre o português.
**Trade-off.** O desenho de referência carregou as fontes estáticas do Google Fonts, e a página usa as variáveis. A comparação com o desenho de referência pode acusar diferença de traçado, que é aceita com esse motivo ou resolvida antes da tela ficar pronta.

### ADR-15 — Ponteiro e barras presos à escala, número com o valor real

**Decisão.** O ponteiro do mostrador fica entre 0% e +100%; a barra da tabela, entre 0 e +50%. O número ao lado mostra sempre o valor real: +140% com o ponteiro no fim, ou −8% com o ponteiro no zero. Quando o inglês usa mais tokens, a barra hachurada da comparação passa para o inglês.
**Alternativas.** (a) escala que cresce com o valor; (b) mostrador com lado negativo.
**Porquê.** Escala fixa deixa dois textos comparáveis à vista. Os valores medidos na concepção ficam dentro dela; os de fora são raros e continuam legíveis no número.
**Trade-off.** Fora da escala, o desenho para de mostrar a diferença, e só o número a mostra.

## Rascunho dos exemplos

Textos escritos para o projeto, um par por tipo do RF-11. Os do e-mail são os do desenho de referência. O emoji no fim do e-mail mostra o caractere partido em vários tokens (RF-07).

1. **E-mail de trabalho**
   - PT: "Oi, Marina! Revisei a proposta do cliente e fiz três ajustes no cronograma: a entrega da primeira fase passa para o dia 15, a reunião de alinhamento fica na quinta-feira às 10h e o orçamento revisado segue em anexo. Pode dar uma olhada antes de enviarmos? Obrigado 🧾"
   - EN: "Hi Marina! I reviewed the client's proposal and made three changes to the schedule: the first phase is now due on the 15th, the alignment meeting is on Thursday at 10 a.m., and the revised budget is attached. Could you take a look before we send it? Thanks 🧾"
2. **Prompt para IA**
   - PT: "Você é um assistente que resume reuniões. Leia a transcrição abaixo e devolva: (1) as decisões tomadas, (2) as tarefas com o nome do responsável e o prazo, (3) as dúvidas que ficaram em aberto. Use tópicos curtos, escreva em português e não invente nada que não esteja na transcrição."
   - EN: "You are an assistant that summarizes meetings. Read the transcript below and return: (1) the decisions made, (2) the tasks with the owner's name and the deadline, (3) the questions left open. Use short bullet points, write in English and do not make up anything that is not in the transcript."
3. **Código comentado** (o código é o mesmo; mudam os comentários e os nomes)

   ```js
   // Calcula o preço final com desconto progressivo:
   // acima de 10 itens, 5% de desconto; acima de 50, 12%.
   function precoFinal(quantidade, precoUnitario) {
     const bruto = quantidade * precoUnitario;
     if (quantidade > 50) return bruto * 0.88;
     if (quantidade > 10) return bruto * 0.95;
     return bruto;
   }
   ```

   ```js
   // Computes the final price with a tiered discount:
   // over 10 items, 5% off; over 50, 12% off.
   function finalPrice(quantity, unitPrice) {
     const gross = quantity * unitPrice;
     if (quantity > 50) return gross * 0.88;
     if (quantity > 10) return gross * 0.95;
     return gross;
   }
   ```

4. **Cláusula de contrato**
   - PT: "Cláusula 7ª: Rescisão. Qualquer das partes poderá rescindir este contrato mediante aviso prévio por escrito de 30 (trinta) dias. Os serviços prestados até a data da rescisão serão pagos de forma proporcional, e as obrigações de confidencialidade previstas na Cláusula 5ª permanecerão em vigor por 2 (dois) anos."
   - EN: "Clause 7: Termination. Either party may terminate this agreement upon 30 (thirty) days' prior written notice. Services rendered up to the termination date shall be paid on a pro rata basis, and the confidentiality obligations set forth in Clause 5 shall remain in force for 2 (two) years."
5. **Conversa informal**
   - PT: "kkkk não acredito que você esqueceu o guarda-chuva de novo 😂 tá chovendo muito aqui, quer que eu passe aí pra te dar carona? chego em uns 15 min, só vou terminar de almoçar"
   - EN: "lol I can't believe you forgot your umbrella again 😂 it's pouring here, want me to swing by and give you a ride? I'll be there in like 15 min, just finishing lunch"
6. **Trecho de tutorial**
   - PT: "Para instalar as dependências do projeto, abra o terminal na pasta raiz e rode o comando abaixo. Ele lê o arquivo de configuração, baixa as bibliotecas necessárias e cria a pasta node_modules. Se aparecer um erro de permissão, confira se você está usando a versão do Node indicada no README."
   - EN: "To install the project's dependencies, open the terminal in the root folder and run the command below. It reads the configuration file, downloads the required libraries and creates the node_modules folder. If you see a permission error, check that you are using the Node version listed in the README."

A página abre com o e-mail escolhido, que é o exemplo do desenho de referência (69 tokens contra 61 no `o200k_base`; 83 contra 62 no `cl100k_base`).

## Impacto no código existente

- **`package.json`:**
  - `@fontsource-variable/chivo` e `@fontsource-variable/chivo-mono` entram em `dependencies`, com versão exata;
  - `linkedom` entra em `devDependencies`;
  - um script novo, `vocabularios:baixar`.
- **`scripts/copiar-dependencias.mjs`:** as duas fontes entram em `DEPENDENCIAS`, sem entradas JS e só com os arquivos `woff2` e a licença como `extras`. Se o script exigir ao menos uma entrada, essa regra muda junto, com teste.
- **`eslint.config.mjs` e `test/lint-dom.test.js`:** a regra de `public/**` ganha os quatro nomes de armazenamento (ADR-9). Ela passa a valer também para o worker, que roda num contexto de worker (`globals.worker`).
- **`NOTICE`:** passa a listar os vocabulários e as fontes servidos, com as licenças.
- **Documentação:** os `README` (nas duas línguas) ganham "O que ele faz", e o `docs/stack.md` ganha linkedom, Web Workers e as fontes.
- **Fora do repositório:** o deploy continua precisando de `pnpm dependencias:copiar` antes de publicar.

## Riscos

- **Memória no celular** (ADR-4): com os cinco tokenizadores carregados, um celular modesto pode encerrar a aba. Mitigação: medir no celular durante a implementação. Se passar do aceitável, encerrar o worker do tokenizador menos usado, mantendo a contagem dele na tabela.
- **Compressão da borda** (ADR-13): não está documentado se a hospedagem comprime arquivos de 9 a 11 MB. Mitigação: medir a resposta da borda. Se não comprimir, servir os vocabulários já comprimidos e ajustar o catálogo.
- **Abertura perto do limite** (RNF-05): a estimativa é de cerca de 1,1 MB:
  - o `o200k_base`, com cerca de 1 MB na compressão da borda;
  - o código, com cerca de 25 KB;
  - as fontes, com 59 KB;
  - o CSS e o HTML.

  Mitigação: medir no navegador servido. Se passar de 1,5 MB, a primeira saída é o esbuild só nas dependências (ADR-1).

- **Diferença de traçado das fontes** (ADR-14): pode impedir a comparação com o desenho de referência de chegar a zero. Mitigação: aceitar a diferença com o motivo registrado, ou mudar o desenho de referência antes da tela ficar pronta.
- **Licença do Llama 3**: servir o vocabulário obriga ao selo junto da opção, ao contrato completo e à política de uso aceitável na página de licenças (RF-12, RF-13). Mitigação: um teste confere o texto exato do selo no catálogo e a presença dos dois arquivos na pasta do vocabulário.

## Estratégia de testes

**Pontos de encaixe.** A interface onde cada teste observa o comportamento:

| Ponto                                                       | Pega                                                                                                                                                                                    | Deixa passar                                   |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `calcularImposto(pt, en)` e `fraseDoImposto`                | as fórmulas; os casos de mais, menos, igual, vazio e "menos de 1%" (RF-09, ADR-11)                                                                                                      | o desenho da frase na tela                     |
| `pedacosLegiveis(bytes, fronteiras)`                        | o texto legível, o caractere partido, os espaços e os blocos que juntos refazem o texto (RF-06, RF-07)                                                                                  | a cor                                          |
| `limitarTexto(texto)`                                       | o corte em 10.000 pontos de código e a conta do que ficou de fora (RF-02)                                                                                                               | o aviso na tela                                |
| `contar` de cada adaptador, com o vocabulário lido do disco | os ids iguais aos da referência, gravados no teste, sem token especial, e a ida e volta dos bytes (RNF-04, ADR-5)                                                                       | o carregamento no navegador                    |
| a função de `mensagens.js`                                  | o protocolo: carregar, contar, erro e a resposta velha descartada (RF-04, RF-05, ADR-10)                                                                                                | o `postMessage` real                           |
| o catálogo                                                  | os endereços só do próprio site, o tamanho do download, o selo do Llama 3 e a licença de cada um (RNF-01, RNF-02, RF-13, ADR-13)                                                        | —                                              |
| as funções de `tela.js` com o linkedom                      | a marcação vira texto, o pedaço parcial fica marcado e a tabela só tem os carregados (RF-07, RF-08, RF-10)                                                                              | o leiaute e o CSS                              |
| o lint e a leitura dos HTMLs                                | o armazenamento barrado, a CSP e nenhum endereço externo (RNF-01, RNF-02, ADR-8, ADR-9)                                                                                                 | o acesso por nome montado em tempo de execução |
| os arquivos de `public/vocabularios/`                       | o SHA-256 de cada um contra a tabela do script e a licença ao lado (ADR-7)                                                                                                              | o conteúdo do vocabulário                      |
| a página servida, no navegador                              | a comparação com o desenho de referência a 390 e 1280 px, nos dois temas e em cada estado; o teclado; o axe; os 300 ms; o 1,5 MB; o celular de verdade (RNF-03, RNF-05, RNF-06, RNF-07) | —                                              |

**Unidade e integração.** Os testes de unidade são os da lógica pura, da tela e das mensagens. Os de integração leem os vocabulários reais do disco:

- os da OpenAI, de `node_modules`;
- os abertos, de `public/vocabularios/`.

Sem mocks de colaborador interno. O adaptador é passado à função de mensagens como parâmetro, e o teste passa um adaptador de mentira só para o protocolo.

**Referência gravada.** Os ids esperados de cada tokenizador, para os doze textos dos exemplos, são gerados uma vez pela implementação de referência e gravados no teste, com o comando que os gerou num comentário:

- o `tiktoken` para os encodings da OpenAI;
- a biblioteca `tokenizers` com o mesmo `tokenizer.json` para os abertos.

Nenhum teste chama a referência nem a rede. O script de vocabulários é testado com um `fetch` injetado, inclusive no caso de hash errado, que precisa abortar sem gravar.

**Negativos com controle positivo:**

- **Lint do armazenamento:** cada nome barrado tem um caso que reprova. O controle positivo é um arquivo igual, mas fora de `public/**`, que passa. Ele prova que a reprovação vem da regra, não de um erro de sintaxe.
- **CSP e endereço externo:** o teste também roda sobre um HTML montado com uma URL de fora e precisa reprová-lo.
- **Marcação como texto:** o teste confere que nenhum elemento `script` nem `img` nasceu. O controle positivo é a mesma marcação inserida por `innerHTML` no mesmo documento, que cria os elementos. Isso prova que o linkedom interpreta marcação quando pedem.
- **Tabela só com os carregados:** um tokenizador não carregado não aparece. O controle positivo é o mesmo tokenizador, depois de carregado, que aparece.

**Ver cada guarda falhar.** Cada teste novo é visto falhando uma vez antes do commit, com a sabotagem da linha que ele guarda registrada no PR:

- trocar o sinal da fórmula do imposto;
- tirar a junção de tokens parciais;
- cortar em 10.001 caracteres;
- ligar `add_special_tokens`;
- deixar passar a resposta com `seq` velho;
- trocar um byte de um vocabulário;
- tirar um nome da regra de lint;
- pôr um endereço externo num HTML.

## Desvios

1. **ADR-9.** O lint barra os três armazenamentos pelo nome solto (`localStorage`) e a partir de qualquer objeto (`window.localStorage`, `self.indexedDB`, a desestruturação de `window`), e o `cookie` a partir de qualquer objeto, não só de `document`. Assim também `elemento.ownerDocument.cookie` reprova. A regra fica mais estrita, sem mudar o que a página faz.
2. **ADR-4, ADR-9.** Os workers com a extensão `.worker.mjs` recebem os mesmos globais e as mesmas proibições dos `.worker.js`, como o resto de `public/**`, que já cobria as duas extensões.
3. **ADR-9, RNF-01.** O lint barra ainda `caches` (Cache API, presente também no worker) e `cookieStore`, pelas mesmas formas dos outros armazenamentos. Os dois guardam dados no navegador tanto quanto os quatro do ADR, e deixá-los abertos furaria a mesma garantia do RNF-01.
4. **RF-02.** Os campos não têm `maxlength`. Ele conta unidades de UTF-16, e um texto colado com emojis seria cortado em silêncio, sem o aviso de quanto ficou de fora. O limite fica no `beforeinput`, em pontos de código: o que passaria do limite é barrado, a parte que cabe entra, e o aviso diz quanto ficou de fora. Um corte no `input` pega o que o `beforeinput` não barra (a composição de um IME). Por isso `limitarTexto` aceita, além do texto, quantos caracteres ainda cabem no campo.
5. **ADR-4.** O worker responde às mensagens na ordem em que chegam: um `contar` que chega durante o carregamento espera o fim dele. Toda resposta `erro` encerra o worker, também a de uma contagem que falhou ou de uma mensagem desconhecida, e a página a trata como o tokenizador que não carregou.
6. **Desenho, "Foco e modos".** O ponteiro anima por Web Animations, e não por uma transição de `transform` no CSS. Ele nasce na posição nova, com as coordenadas do desenho de referência, e a animação o gira desde a posição anterior. Assim o desenho parado continua igual ao de referência, e a animação só roda com `prefers-reduced-motion: no-preference`.
7. **Desenho, "Rodapé".** A linha de base não mostra o hash do commit publicado: à direita fica só o link "Código no GitHub", sem marcador no HTML para o deploy preencher. O hash não diz nada a quem visita a página.
8. **Desenho (acréscimo).** O site ganha favicon, ícone de app, imagem social e página 404, que o desenho não previa. O desenho de referência deles:
   - **Favicon** (`favicon.svg`): o mostrador da marca do cabeçalho numa placa grafite `#17181a` com cantos de 8 em 36, sem as marcas de escala (a 16 px elas viram um borrão), com o arco de 4 de espessura em `#f0f0ee` e o segmento e a agulha em `--sinal`. A placa dá o mesmo contraste em abas claras e escuras.
   - **Ícone de app** (`apple-touch-icon.png`, 180 × 180): a mesma placa de ponta a ponta, sem cantos (o sistema arredonda), com a marca do cabeçalho inteira, marcas de escala incluídas, a 74%. Sem `manifest`: a página não é um app para instalar.
   - **Imagem social** (1280 × 640, a medida da prévia social do GitHub, também em `og:image` com `twitter:card` "summary_large_image"): a faixa da página aumentada para ler em miniatura, com a marca, o título, as barras de 69 contra 61 tokens e o mostrador em +13% do exemplo de e-mail no `o200k_base`.
   - **Página 404** (`404.html`, servida pela hospedagem em qualquer endereço que não existe): o cabeçalho da página, a faixa do instrumento ocupando a tela, com "Erro 404", o título "Esta página não existe", a frase "O endereço não leva a nenhuma página do Tokenômetro. A comparação entre português e inglês fica na página inicial." e o link "Voltar para a página inicial" em forma de botão `--sinal`; ao lado, o mostrador sem agulha e "404" no lugar da leitura, com a legenda "sem leitura neste endereço"; embaixo, a linha de base do rodapé. Sem script; o CSS, o ícone e os links partem da raiz, porque ela aparece em qualquer caminho. É a única página de erro: o site é estático, e os outros erros que o visitante vê são estados da página principal.
9. **RF-09, ADR-15; desenho, "Mostrador".** O ponteiro cobria os rótulos da escala: o "0%", parado nos estados vazio e carregando, e o "+100%", no teto. Ele ficou mais curto, com a ponta a 50 unidades do eixo, e o mostrador ficou mais largo: o arco virou meia-elipse de 116 × 92, e os rótulos das pontas foram junto com ele, a 22 unidades da borda. As marcas seguem no ângulo de sempre, 1,8° por ponto, e por isso a animação do ponteiro não muda. A largura máxima subiu de 420 para 504 px, e a altura no desktop continua a mesma. O desenho de referência mudou antes do código.
10. **ADR-7; "Script de vocabulários".** A tabela do script fixa o repositório e o commit de cada arquivo, e não de cada vocabulário, porque duas licenças não estão no repositório do vocabulário. A política de uso aceitável do Llama 3 vem do repositório oficial da Meta no GitHub (`meta-llama/llama3`): a cópia sem cadastro do vocabulário traz a licença, mas não a política. O repositório do Mistral Nemo declara a Apache-2.0 sem trazer o texto dela, e o `LICENSE` vem do `mistralai/mistral-common`, a biblioteca de tokenização da própria Mistral AI, sob a mesma licença.
11. **ADR-3, RNF-04.** Um token especial escrito pelo visitante, como `<|begin_of_text|>`, conta como o token especial nos modelos abertos e como texto comum nos da OpenAI. Cada adaptador segue a referência do seu tokenizador: a biblioteca `tokenizers` reconhece o token mesmo com `add_special_tokens=False`, e o `encode_ordinary` do `tiktoken` não reconhece. O `add_special_tokens: false` continua tirando o que o vocabulário acrescentaria sozinho, como o `<s>` do Mistral Nemo.
12. **Modelo de dados, `Tokenizador`.** Nos modelos abertos, `arquivos` traz a biblioteca e o `tokenizer.json`, nessa ordem, e o `bytesDownload` soma os dois. O navegador baixa a biblioteca uma vez só, então o tamanho do segundo modelo aberto escolhido fica 12 KB acima do que ele baixa de fato.
13. **Desenho, "Mostrador".** A meia-elipse do desvio 9 não parecia metade de um círculo, e as marcas, que apontam para o eixo, não ficavam perpendiculares a ela. O arco virou semicírculo de raio 92, no mesmo SVG de 288 × 142, e o "0%" e o "+100%" saíram de dentro do arco para baixo das pontas dele, abaixo da linha do eixo, onde o ponteiro nunca chega: ele anda de 0% a +100% sempre na linha do eixo ou acima dela. Ponteiro, cores e largura máxima não mudam, e a altura da página continua a mesma em toda largura. O desenho de referência mudou antes do código; a alternativa recusada, um semicírculo de raio 116 com os rótulos dentro do arco, deixava o mostrador 29 px mais alto no celular e 42 no desktop.

## Notas de implementação

- **Etapa 0.** O `scripts/copiar-dependencias.mjs` já aceitava dependência só de extras (`entradas: []`): a busca parte de uma fila vazia, e só os extras são copiados. A tarefa acrescentou o teste. Versões instaladas: `@fontsource-variable/chivo` e `@fontsource-variable/chivo-mono` 5.3.0, `linkedom` 0.18.15. A cópia de cada fonte leva 3 arquivos: 0,06 MB do Chivo e 0,05 MB do Chivo Mono.
- **Etapa 0, testes vistos falhando.** Cada nome tirado da regra de armazenamento derrubou os casos dele; o worker de volta aos globais da página, o bloco dele removido e as proibições restritas à página derrubaram os casos de worker; a regra estendida a `test/` derrubou os controles positivos; o script exigindo entrada JS e um `woff2` tirado do `DEPENDENCIAS` derrubaram os testes de cópia; `innerHTML` no lugar de `textContent` derrubou o teste do linkedom, e o inverso, o controle dele.
- **Etapa 1, medidas.** O `o200k_base` chega em 23 módulos: 2,55 MB brutos e 964.692 bytes em brotli de nível 4, o "1,0 MB" do desenho de referência. Os ids do `gpt-tokenizer` bateram com os do `tiktoken` 0.14.0 (`encode_ordinary`) nos doze textos dos exemplos, em "trabalhando", em "working" e num texto com `<|endoftext|>`. O e-mail dá 69 tokens contra 61, e o 🧾 do fim vira três tokens, como no desenho. As fontes variáveis não mudaram nenhuma medida na comparação com o desenho de referência.
- **Etapa 1, o que não estava escrito.** A leitura do mostrador mostra "0%" com as contagens iguais e "<1%" quando a diferença arredonda a zero. A legenda diz "a menos em português" quando o português usa menos tokens, e "de diferença" quando empata. A frase das contagens iguais é "O português e o inglês usam o mesmo número de tokens neste texto." O estado de erro da faixa e o botão "Tentar de novo" entraram nesta etapa, para o `o200k_base`: sem eles, uma falha de download deixaria a faixa em "Aguarde".
- **Etapa 1, comparação com o desenho de referência.** Zero diferença nos 16 pares (pronto, carregando, vazio e limite; 390 e 1280 px; claro e escuro), sem nenhuma diferença de posição, tamanho, fonte ou cor; 1 px de `padding` a mais, como controle positivo, gerou 400 diferenças. Três diferenças ficam aceitas pelo mantenedor (2026-12-07), todas da chave de texto que o comparador dá a cada caixa e nenhuma visível: o "(abre em nova aba)" dos links externos e o caractere real ao lado do sinal de cada espaço, que existem só para o leitor de tela; e a `textarea`, cujo valor não entra no texto da caixa.
- **Etapa 1, testes vistos falhando.** O sinal da fórmula do imposto trocado derrubou 7 testes; o arredondamento sem valor absoluto e o "menos de 1%" desligado, 1 cada. O limite em 10.001 derrubou 3, e o corte contado em unidades de UTF-16, 2. A decodificação tolerante no lugar da estrita (sem a junção de tokens parciais) derrubou 4, e o pedaço juntado sem a marca de parcial, 2. No adaptador, o `encode` sem a opção de tokens especiais derrubou o teste do `<|endoftext|>`, os bytes de cada token trocados derrubaram 3, e um texto alterado antes do `encode` derrubou 28. O catálogo com 100 KB a mais e com 20 KB a mais derrubou o teste do tamanho, e um endereço de CDN, 3. A resposta com `seq` velho aceita, o motivo do erro com o texto e a fila desligada derrubaram 1 teste cada. Na tela, a marcação inserida como HTML, o parcial sem a marca, o ponteiro solto da escala e o excesso fixo no português derrubaram 1 cada. Nas páginas, uma folha de CDN derrubou 2, a CSP com `'unsafe-inline'`, 1, uma fonte de CDN no CSS, 2, e um link de nova aba sem `noopener`, 1.
- **Etapa 2, medidas.** O `cl100k_base` chega, como o `o200k_base`, num módulo com o vocabulário mais os 22 que ele importa: 440.985 bytes em brotli de nível 4, o que dá "0,4 MB" no seletor (o desenho de referência trazia "0,5 MB" como dado de exemplo). Os ids do `gpt-tokenizer` bateram com os do `tiktoken` 0.14.0 (`encode_ordinary`) nos doze textos dos exemplos. O e-mail dá 83 tokens contra 62, os números da tabela do desenho de referência.
- **Etapa 2, o que não estava escrito.** Os cartões do seletor nascem uma vez e depois só mudam de estado: refazê-los a cada carregamento tiraria o foco de quem percorre os rádios pelas setas. A largura da barra da tabela vai pelo CSSOM (`style.width`), que a CSP permite, e não por atributo `style`. Escrever num campo tira a marca do exemplo escolhido: o texto deixa de ser o do exemplo.
- **Etapa 3, medidas.** Em brotli de nível 4, cada modelo aberto chega com 12.023 bytes da biblioteca mais o vocabulário: Llama 3 com 2.217.685 bytes ("2,2 MB"), Qwen3 com 2.117.169 ("2,1 MB") e Mistral Nemo com 2.375.220 ("2,4 MB"). O desenho de referência trazia 2,3, 2,2 e 2,5 MB como dados de exemplo. Os ids da `@huggingface/tokenizers` 0.2.0 bateram com os da `tokenizers` 0.23.3 do Python (`add_special_tokens=False`) nos doze textos dos exemplos. O e-mail dá 83 contra 62 tokens no Llama 3, 85 contra 64 no Qwen3 e 79 contra 64 no Mistral Nemo. No Chrome do desktop, cada modelo aberto carrega em cerca de 1 s, e os cinco workers carregados somam 209 MB de heap: 20 e 10 MB nos da OpenAI, 70 no Llama 3, 41 no Qwen3 e 68 no Mistral Nemo.
- **Etapa 3, memória no celular.** Num moto g 5G com o Chrome 158, os cinco tokenizadores carregados somaram 165 MB de heap de JavaScript, medidos no painel Memory do DevTools remoto: 6,7 MB na página, 1,4 MB numa instância a mais e, nos cinco workers, 13,8, 7,6, 52,2, 31,4 e 52,4 MB. Os tokenizadores carregaram e contaram os dois campos. A medida fica longe dos 600 MB do risco do ADR-4, e a mitigação (encerrar o worker do tokenizador menos usado) não entrou.
- **Etapa 3, o que não estava escrito.** Os três vocabulários são byte-level, e o adaptador só aceita esse esquema: um `tokenizer.json` sem ele é recusado ao montar o adaptador. Os tokens acrescentados aos três vocabulários são ASCII visível, que o mapa de bytes deixa como está, e um teste confere isso token a token. O Qwen3 normaliza o texto para NFC antes de contar, e por isso um acento separado (`a` mais o acento combinante) vira o mesmo token do acento junto, e os pedaços mostram o texto normalizado. O teste de impessoalidade deixa de ler `public/vocabularios/`: são arquivos de terceiros, e os vocabulários têm nomes próprios como tokens.
- **Etapa 3, comparação com o desenho de referência.** A página inteira, com os cinco cartões e o erro no Llama 3, como no desenho, deu zero diferença nos 20 pares (pronto, carregando, vazio, erro e limite; 390 e 1280 px; claro e escuro). Só os tamanhos do seletor foram trocados pelos medidos. O Llama 3 com "2,3 MB" no catálogo, como controle positivo, gerou 2 diferenças em cada par do pronto.
- **Etapa 3, testes vistos falhando.** No script de vocabulários: gravar antes de conferir o hash derrubou 2 testes, não pular o arquivo já certo derrubou 2, ignorar o status da resposta derrubou 1, e o endereço do GitHub sem o commit derrubou 6. Um byte a mais na licença do Qwen3 derrubou o teste do hash dela, e o script a refez. No adaptador: ligar `add_special_tokens` derrubou os ids e os bytes do Mistral Nemo, o mapa de bytes deslocado em um derrubou os bytes dos três, o `|` fora dos bytes visíveis derrubou ids e bytes, e aceitar outro esquema derrubou 1. No catálogo e na tela: o selo também no Qwen3 derrubou 2 testes, a tela sem desenhar o selo derrubou 2, o Qwen3 com 100 KB a mais derrubou 1, o vocabulário do Mistral Nemo apontado para o Hugging Face derrubou 4, e a licença do Qwen3 fora da tabela do script derrubou 2. Um arquivo do projeto com o nome do mantenedor, como controle do filtro novo, derrubou o teste de impessoalidade.
- **Etapa 4, o que não estava escrito.** O texto de cada licença fica no HTML, escapado, e o `test/paginas.test.js` o compara com o arquivo que a seção aponta. A comparação vale linha por linha, com o número de linhas do resumo. O teste confere também as versões citadas, contra o `package.json`, e os commits, contra a tabela do script de vocabulários. Os arquivos de `vendor/` são lidos do `node_modules/`, de onde a cópia os tira. A licença do Qwen3 começa com uma linha em branco. O parser do HTML descarta a quebra logo depois do `<pre>`, e por isso o `<pre>` dela leva duas. O linkedom não descarta essa quebra, e o teste a tira como o navegador.
- **Etapa 4, comparação com o desenho de referência.** Zero diferença nos 8 pares: recolhida e com todos os textos abertos; 390 e 1280 px; claro e escuro. A página aberta mede 32.755 px no desktop, e nela cada texto é medido contra o do desenho. Controle positivo: a borda de cima do Llama 3 com 3 px gerou 1 diferença. O axe não acusou nada nos dois temas, recolhida e aberta. A página não rola de lado a 360, 390, 430 e 1280 px. O Tab percorre a marca, a navegação, o sumário e, em cada seção, os arquivos e os resumos, sempre com o contorno de foco, e o Enter abre o texto.
- **Etapa 4, testes vistos falhando.** A CSP tirada, uma folha a mais, um link de nova aba sem `noopener`, o id do Qwen3 trocado, outro texto no selo e o sumário fora de ordem derrubaram 1 teste cada. A seção do Chivo Mono apontando para a licença do Chivo derrubou 2: a seção da dependência e o texto. A licença do Qwen3 sem a linha em branco e "22 linhas" no lugar de "21" derrubaram o teste do texto. A `gpt-tokenizer` citada como 4.1.1 derrubou o teste das versões, e um commit errado, o dos commits.
- **Etapa 2, comparação com o desenho de referência.** Zero diferença nos 20 pares: pronto e erro, mais carregando, vazio e limite refeitos com a página inteira; 390 e 1280 px; claro e escuro. Nos pares, o desenho de referência fica só com os dois cartões da OpenAI, e o erro passa do Llama 3 ao `cl100k_base`, o único que pode falhar nesta etapa. O comparador passou a medir as cores com o canal azul zero, como o laranja `#b54400` da barra e do botão pressionado no tema claro, que antes ficavam de fora da medida; os estados da Etapa 1 foram refeitos com ele, sem diferença. Controle positivo: 1 px de respiro a menos num cartão, a barra de +13% alargada para 30% e um segundo exemplo pressionado geraram 11 diferenças a 390 px e 8 a 1280. O axe não acusou nada, nas duas larguras e nos dois temas, e a página não rola de lado.
- **Etapa 2, comportamento no navegador.** Conferido no Chrome: um worker só na abertura e outro ao escolher o `cl100k_base`, com "carregando 0,4 MB…" no cartão; voltar ao `o200k_base` não baixa nada de novo; um exemplo preenche os dois campos e é contado pelos dois carregados; com o vocabulário do `cl100k_base` respondendo 404, o cartão diz "não carregou", a faixa mostra "Falha" e "Tentar de novo", os campos não mostram a contagem do `o200k_base`, a tabela segue com ele, e o novo pedido sai ao tentar de novo.
- **Etapa 2, testes vistos falhando.** O tamanho do `cl100k_base` com 100 KB a mais derrubou 2 testes, e o adaptador montado com o módulo do `o200k_base`, 14. A razão com uma casa derrubou 1. No seletor, o estado "carregando" sem o tamanho derrubou 2; o cartão nunca marcado, os cartões refeitos a cada desenho e o selo nunca posto, 1 cada. Na tabela, as linhas sem os dois textos contados derrubaram 1; a escala até +100%, 2; a barra sem teto, 1; a linha da barra visível ao leitor de tela, 1; e o título apagado ao redesenhar, 2. Nas páginas, um `data-exemplo` trocado no HTML derrubou 1.
- **Etapa 5, medidas.** RNF-05: a abertura faz 40 pedidos, 2,74 MB brutos e 1.067.318 bytes em brotli de nível 4, abaixo de 1,5 MB; a saída do ADR-1 não foi preciso. RNF-03, no Chrome 158 sem interface, num notebook com Core i5-1135G7 e 7,7 GB, com 9.995 caracteres no campo e " casa" digitado no fim, sete rodadas por tokenizador. O tempo vai da última tecla ao fim da primeira pintura depois que o número novo entra no DOM, lido do traço do Chrome. Antes das duas correções abaixo, medianas de 432 a 652 ms e máximo de 944 ms; só com a primeira, de 341 a 424 ms e máximo de 529 ms; com as duas, de 222 a 262 ms e máximo de 290 ms. Por trecho: a resposta do worker chega de 165 a 200 ms depois da tecla (150 de espera), e o leiaute e a pintura dos cerca de 2.500 blocos levam uns 100 ms; com a caixa dos tokens escondida, a mediana fica entre 198 e 217 ms. Duas alavancas ficaram dentro do ruído de ±50 ms da máquina e não entraram: `contain: content` na caixa dos tokens e a espera de 100 ms no lugar de 150.
- **Etapa 5, o que não estava escrito.** Cada resposta de worker chama `desenharTudo`, e ele refazia os blocos dos dois campos mesmo sem mudança: ao pedir a contagem, a cada resposta de um tokenizador que só alimenta a tabela e na resposta do escolhido. Com 10.000 caracteres, isso somava mais de 100 ms por resposta e crescia com o número de tokenizadores carregados. `desenharTokens` agora guarda o último conteúdo de cada caixa e não refaz a mesma lista nem a mesma mensagem. E os blocos não entram mais no quadro da contagem: `agendarTokens` os desenha logo depois do quadro pintado, juntando os pedidos que chegam antes dele, então o número novo, a faixa e a tabela aparecem primeiro, e os blocos, uns 100 ms depois. O leitor de tela anuncia a contagem e o imposto ao digitar, ao escolher um exemplo e ao trocar o tokenizador (NVDA 2026.3.2 com o Chrome). A 404 tem a seção dela no `pagina.css` antes da do desktop, e não no fim, como no desenho de referência: a comparação deu zero diferença nas duas ordens, e assim as cores forçadas continuam valendo sobre o botão dela.
- **Etapa 5, comparação e navegadores.** A 404 deu zero diferença com o desenho de referência nos 4 pares (390 e 1280 px; claro e escuro; 17 elementos cada); o traçado do arco mudado e o botão com 6 px de `padding` a mais, como controles positivos, reprovaram. O axe (WCAG 2.2 A e AA e boas práticas) não acusou violação nas três páginas, a 390 e 1280 px, nos dois temas; o contraste que ele deixa incompleto é o dos rótulos do mostrador, que é alto, e o dos sinais de espaço dentro dos blocos, com 4,0:1 e 3,98:1 no tema claro, escondidos do leitor de tela, ao lado do caractere real. O mantenedor aceitou esse contraste (2026-12-08): os sinais vêm do desenho de referência, e o leitor de tela lê o caractere real. Pelo teclado, as três páginas têm ordem lógica e foco visível em toda parada, e as setas trocam o tokenizador. No Chrome 158, no Edge 158 e no Firefox 161, a página abre com +13% e 69 tokens, conta o que é digitado, carrega o Llama 3 e não acusa erro no console; as três páginas não rolam na horizontal a 360, 390, 430 e 1280 px.
- **Etapa 5, testes vistos falhando.** Na 404, um script, a CSP com `'unsafe-inline'`, a folha com caminho relativo, um link relativo, um link para página que não existe e um link de nova aba sem `noopener` derrubaram 1 teste cada. Os ícones fora da página de licenças, o favicon declarado como PNG, a imagem social com as medidas do ícone de app, o `og:image` de um arquivo que não existe, o `twitter:card` "summary" e o `og:title` diferente do título derrubaram 1 cada. Na tela, `desenharTokens` sem a guarda do conteúdo desenhado derrubou o teste dos blocos mantidos; o controle, com uma lista nova de mesmo texto, passa nas duas versões. O `agendarTokens` desenhando na hora derrubou 3 testes; sem juntar os pedidos, 2; sem pular o conteúdo que já está na caixa, 2. O teste do conteúdo novo depois de um pedido sem mudança pegou um defeito da primeira versão, que gravava o pedido e não o agendava.

## Adendo (2026-12-11): faixa que apresenta o produto

> Status do adendo: concluído (2026-12-11). O texto acima fica como está.

### Visão geral da abordagem do adendo

A faixa troca o texto da coluna da esquerda e ganha três peças: os dois botões, a linha de garantias e a legenda das barras. O mostrador, as barras, a frase do imposto e os estados ficam como estão. Os textos fixos e os botões são HTML no `index.html`. A legenda é a única peça que muda com o uso: o `pagina.js` diz ao `desenharFaixa` de que exemplo vem o texto, e o `tela.js` escreve a legenda com o resto da faixa. Nada novo vai à rede, e o texto do visitante não entra na legenda.

### Componentes do adendo

- **`index.html`:** a coluna do texto da faixa com o sobretítulo, o título, a abertura, os botões (`.chamadas`), a linha de garantias (`.linha-fina`) e a comparação, que ganha a legenda vazia (`<p class="legenda-exemplo"></p>`) como primeira linha e o nome fixo "Tokens nos dois idiomas". A `section` do campo em português ganha o `id="texto-pt"`, destino do primeiro botão. A `description` e o `og:description` passam ao texto do RF-19.
- **`tela.js`:** o `EstadoDaFaixa` ganha o campo `exemplo`, e o `desenharFaixa` escreve a legenda (ADR-16).
- **`pagina.js`:** o `desenharAbertura` passa o nome do exemplo que está nos campos, achado pela `exemploDosCampos` do `claude.js`, ou `null` (ADR-16).
- **`pagina.css`:** as regras novas no bloco 5 (faixa), com os valores do desenho abaixo.

### Desenho do adendo

O desenho de referência da faixa foi feito a 390 e 1280 px, nos estados exemplo, texto editado e campo vazio no tema claro, e no estado exemplo no tema escuro, sobre o CSS e os números da página no ar. Ele fica fora do repositório; esta seção registra as decisões e os valores. As cores, as fontes, a escala e o resto da faixa são os do desenho da spec.

- **Coluna do texto,** de cima para baixo, com 16 px entre os blocos:
  - sobretítulo "Contador de tokens", com o estilo de sempre (a caixa alta vem do CSS; o HTML guarda a caixa normal, que o leitor de tela lê como palavras);
  - título, com "a mais na IA." num `<span class="junto">` (`white-space: nowrap`);
  - abertura;
  - botões (`.chamadas`): flex com quebra, 12 px entre eles e 4 px de respiro em cima. O primeiro, "Testar com meu texto", é o `.botao.botao-principal` com fundo e borda `--sinal`, texto `#17181a` e, sob o ponteiro, fundo e borda `#ff8a3d`. O segundo, "Como funciona", é o `.botao.botao-secundario`, com fundo transparente, borda e texto `--sobre-faixa` e, sob o ponteiro, fundo `--instrumento-linha`. Os dois são `<a>` sem sublinhado, com a altura de 44 px, a fonte e o raio do `.botao`. Abaixo de 900 px de contêiner, cada um cresce até a largura toda (`flex: 1 1 auto`), um por linha; a partir de 900 px, ficam do tamanho do texto, lado a lado (`flex: 0 0 auto`);
  - linha de garantias (`.linha-fina`) em `--fs-apoio`, `--instrumento-apoio`;
  - comparação, com a legenda (`.legenda-exemplo`) como primeira linha, em `--fs-apoio`, `--instrumento-apoio` e `min-height: 1.5em`; o nome do exemplo, ou "Seu texto", vai num `<b>` em `--sobre-faixa`, peso 700.
- **Alturas medidas no desenho:** a faixa tem 1.059 px a 390 px e 712 px a 1280 px, iguais nos três estados (RNF-08). Antes, eram 763 e 576 px.
- **Modos.** O tema escuro só troca o grafite (`--instrumento`), como no resto da faixa. Em `forced-colors: active`, os dois botões ganham a borda `CanvasText` do `.botao`. Não há movimento novo.

### Interfaces do adendo

```js
/**
 * @typedef {object} EstadoDaFaixa
 * ...os campos de hoje...
 * @property {string | null} exemplo O nome do exemplo que está nos dois campos ("E-mail"), ou
 *   `null` quando o texto é do visitante. Só é lido em `pronto`.
 */
```

O `desenharFaixa(faixa, estado)` continua com a mesma assinatura. Com leitura, a `.legenda-exemplo` recebe o texto "Exemplo: ", um `<b>` com o nome do exemplo e o texto " · ‹tokenizador›"; com o texto do visitante, um `<b>` com "Seu texto" e o mesmo final. Sem leitura, fica sem filhos. Os nós nascem por `createElement` e `textContent`, como o resto da página.

### ADR-16 — O controlador diz de que exemplo vem o texto

**Decisão.** O `pagina.js` chama a `exemploDosCampos` (do `claude.js`) com o texto dos dois campos e põe o nome do exemplo achado, ou `null`, no `exemplo` do `EstadoDaFaixa`. O `tela.js` só escreve a legenda.
**Alternativas.** (a) O `tela.js` recebe os exemplos e compara os textos. (b) A legenda segue o botão de exemplo pressionado, que se desmarca na primeira tecla. (c) Mudar a `exemploDosCampos` para o `exemplos.js`.
**Porquê.** O critério é o do quadro do Claude (decisão resolvida 3 do adendo), e a função que o aplica já existe e é testada. Com (a), a tela passaria a conhecer os exemplos e a regra de comparação. Com (b), a faixa e o quadro do Claude poderiam dizer coisas diferentes sobre o mesmo texto. (c) mexeria no código e nos testes da spec 003 sem ganho para a faixa.
**Trade-off.** O `pagina.js` importa do `claude.js` uma função que não é só do Claude. A comparação percorre os seis exemplos a cada desenho da faixa, com até 10.000 caracteres por campo: custo pequeno perto da contagem.

### ADR-17 — A linha da legenda guardada pelo CSS

**Decisão.** A `.legenda-exemplo` tem `min-height: 1.5em`, a altura de uma linha. Sem leitura, ela fica sem filhos e guarda a linha.
**Alternativas.** (a) Tirar o elemento sem leitura. (b) Manter um texto escondido com `visibility: hidden`.
**Porquê.** Com (a), a faixa encolhe 31 px quando a legenda some e cresce quando ela volta: na carga, quando o vocabulário termina, e quando o visitante esvazia um campo, o conteúdo abaixo pula (RNF-08). (b) guarda a altura, mas deixa um texto que não vale para o estado na árvore do documento.
**Trade-off.** Sem leitura, sobra uma linha em branco entre o fio de cima da comparação e as barras.

### ADR-18 — Os botões da faixa são links para pontos da página

**Decisão.** "Testar com meu texto" é um `<a class="botao botao-principal" href="#texto-pt">`, e "Como funciona", um `<a class="botao botao-secundario" href="#como-funciona">`. O destino do primeiro é a `section` do campo em português.
**Alternativas.** (a) `<button>` com script que rola a página e põe o foco no campo. (b) O link para o `#campo-pt`, o próprio `textarea`.
**Porquê.** O RF-17 pede que funcionem sem JavaScript, e um link para um ponto da página faz isso. (a) poria o cursor no meio do texto do exemplo (decisão resolvida 5 do adendo). Com (b), a página pararia no campo e esconderia o rótulo acima dele.
**Trade-off.** Quem usa o teclado chega ao bloco, mas o foco não vai ao campo: o Tab seguinte parte do ponto de chegada, como em qualquer link para um ponto da página.

### Impacto no código existente do adendo

- `public/index.html`: a coluna do texto da faixa, a legenda, o nome do grupo das barras, o `id` do bloco do português e as duas descrições.
- `public/css/pagina.css`: as regras do desenho do adendo, no bloco 5.
- `public/js/tela.js` e `public/js/pagina.js`: o campo `exemplo` e a legenda.
- `test/tela.test.js` e `test/paginas.test.js`: os testes do RF-20.
- A `404.html`, a `licencas.html`, o mostrador e os workers não mudam. O peso da abertura cresce só pelos poucos bytes de HTML e CSS.

### Riscos do adendo

- **Legenda longa no celular:** a mais longa, "Exemplo: Contrato · Mistral Large 4", tem 35 caracteres em 14 px, abaixo da largura da coluna a 360 px. Mitigação: a comparação com o desenho de referência e a conferência a 360 px.
- **Diferença de traçado das fontes** (ADR-14): o desenho de referência carregou as fontes variáveis do Google Fonts, e a página serve as suas. A comparação pode acusar diferença de traçado, aceita com esse motivo ou resolvida antes da faixa ficar pronta.

### Estratégia de testes do adendo

**Pontos de encaixe:**

| Ponto                                   | Pega                                                                                                                                                                                                                            | Deixa passar                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `desenharFaixa` com o linkedom          | a legenda com o exemplo, com o texto do visitante e com outro tokenizador; a legenda vazia em vazio, carregando e erro; o nome no `<b>`; o texto refeito ao trocar de estado (RF-18)                                            | a escolha do exemplo pelo controlador |
| `exemploDosCampos` (testes da spec 003) | o texto igual a um exemplo, caractere por caractere, e o texto editado (ADR-16)                                                                                                                                                 | —                                     |
| a leitura do `index.html`               | os textos da faixa e a ordem deles, o `span.junto`, os dois links e o destino de cada um, a legenda vazia na carga, o nome fixo do grupo das barras e as duas descrições (RF-16, RF-17, RF-18, RF-19)                           | o comportamento no navegador          |
| a leitura do `pagina.css`               | a regra `min-height` da `.legenda-exemplo` (RNF-08, ADR-17)                                                                                                                                                                     | a regra que existe e não funciona     |
| a página servida, no navegador          | a comparação com o desenho de referência a 390 e 1280 px, nos três estados no tema claro e no estado exemplo no escuro, com a mesma altura da faixa nos três; o Tab e o Enter nos dois links; o axe; 360 px sem rolagem lateral | —                                     |

O caminho do `pagina.js` (o nome do exemplo que chega ao `desenharFaixa`) não tem teste de unidade, como o resto do controlador: a comparação no estado de texto editado o confere no navegador.

**Negativos com controle positivo:**

- **Legenda vazia sem leitura:** em vazio, carregando e erro, a legenda não tem filhos. O controle positivo é a mesma faixa, depois de pronta, com a legenda escrita.
- **Regra da altura:** o teste do `pagina.css` reprova a mesma folha sem a regra.
- **Destino dos links:** o teste de âncoras que já existe reprova o `id` que não existe; o controle é o dele.

**Dados da comparação.** A página abre com o e-mail no `o200k_base` (69 × 61, +13%). O texto editado é o e-mail com " Obrigado." no fim do campo em português (72 × 61, +18%). O vazio é o campo em português apagado.

## Adendo (2026-12-11): ajustes de leiaute das seções

> Status do adendo: concluído (2026-12-11). O texto acima fica como está.

Cada parte dos requisitos do adendo tem aqui o desenho, as decisões e a estratégia de testes dela. A numeração dos ADR continua a da spec. O desenho de referência de cada parte é feito sobre o CSS e a marcação da página no ar, a 390 e 1280 px, nos dois temas; cada parte registra aqui as decisões e os valores dele.

### Parte 1 — O selo do Llama alinhado aos textos do cartão

#### Visão geral da abordagem

Uma regra do `pagina.css` muda: o `.selo` do cartão passa da largura toda da grade (`grid-column: 1 / -1`) para a segunda coluna (`grid-column: 2`). O `tela.js`, que monta o cartão, a marcação e a ordem das partes ficam como estão.

#### Desenho

- **Selo:** na segunda coluna da grade do cartão, a dos textos. O resto da regra fica: 14 px em negrito, borda de 1 px em `--texto`, raio de 3 px, respiro de `0 6px`, `margin-top: 4px`, `white-space: nowrap` e `justify-self: start`.
- **Por que o cartão não cresce:** o rádio já ocupa as quatro linhas da grade (`grid-row: span 4`): família, nome, apoio e selo. O selo cai na quarta linha, ao lado do rádio, em vez de abrir uma quinta.
- **Medidas no desenho:** o selo começa 32 px à direita do começo do rádio (20 px do rádio e 12 px de espaço entre as colunas), na mesma linha da família. O cartão do Llama 4 tem 358 × 139 px a 390 px e 368 × 118 px a 1280 px, as mesmas medidas de antes.
- **Modos:** o tema escuro e o alto contraste não mudam: as cores e a borda do selo são as de antes. Não há movimento novo.

#### ADR-19 — O selo vai à coluna dos textos pela grade do cartão

**Decisão.** O `.selo` ganha `grid-column: 2`.
**Alternativas.** (a) Manter a largura toda e recuar o selo com `margin-left: 32px`. (b) Envolver a família, o nome, o apoio e o selo num bloco próprio, na segunda coluna.
**Porquê.** A grade do cartão já define a coluna dos textos. Com (a), o recuo repetiria a largura do rádio e o espaço entre as colunas, e se desalinharia quando um dos dois mudasse. (b) mudaria a marcação que o `tela.js` monta e os testes dela, sem ganho para o leitor de tela, que lê as partes na mesma ordem.
**Trade-off.** O selo fica preso à segunda coluna: um cartão com outra grade precisa rever a regra.

#### Impacto no código existente

- `public/css/pagina.css`: a regra `.selo` do bloco do seletor. A `.licenca-placas .selo` não muda.
- `test/paginas.test.js`: o teste do RF-22.
- O `index.html`, o `tela.js`, a página de licenças e os workers não mudam.

#### Riscos

- **Diferença de traçado das fontes** (ADR-14): o desenho de referência carregou as fontes do Google Fonts, e a página serve as suas. A comparação pode acusar diferença de traçado, aceita com esse motivo ou resolvida antes da parte ficar pronta.

#### Estratégia de testes

**Pontos de encaixe:**

| Ponto                          | Pega                                                                                                                                                       | Deixa passar                      |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| a leitura do `pagina.css`      | o `.selo` na segunda coluna, a grade do cartão com duas colunas e o rádio nas quatro linhas (RF-21, ADR-19)                                                | a regra que existe e não funciona |
| a página servida, no navegador | a comparação com o desenho de referência a 390 e 1280 px, nos dois temas, com a mesma altura do cartão; 360 e 430 px sem rolagem lateral nem selo quebrado | —                                 |

**Dados da comparação.** A página abre com o `o200k_base` escolhido e carregado, e os outros cinco cartões com o tamanho para baixar, como no ar.

### Parte 2 — A seção do Claude abaixo da tabela

#### Visão geral da abordagem

O quadro do Claude sai de dentro de "Exemplos" e entra numa seção nova do `index.html`, `section.claude#claude`, logo depois de `.resumo`, na área de grade `claude`. A seção tem o título, os três itens da explicação, a frase do campo vazio e o quadro, que perde o nome próprio. `desenharClaude` passa a receber a seção: com um campo vazio, mostra a frase e esconde o quadro, em vez de esconder tudo. A nota do texto editado sai de `notaDoClaude`. O topo da tabela perde a regra do desktop que punha o apoio ao lado do título, e o apoio ganha texto novo. `claude.js`, `medicao-claude.js` e o script de medição não mudam.

#### Desenho

- **Lugar:** a grade do `.principal` ganha a área `claude` entre `resumo` e `como`: `"seletor" "exemplos" "pt" "en" "resumo" "claude" "como" "garantias"` no celular e `"claude claude"` depois de `"resumo resumo"` no desktop.
- **Seção:** `section.claude#claude`, com `aria-labelledby` no título, em grade de uma coluna com 16 px de vão. No topo, `div.claude-topo` (grade, 4 px de vão) com o `h2.titulo-bloco` "Claude", o mesmo estilo de "Tokenizadores carregados".
- **Explicação:** `ul.claude-itens`, sem margem, respiro nem marcador, em grade com 12 px de vão; no desktop (contêiner a partir de 900 px), três colunas iguais com 32 px de vão. Cada `li` é uma grade com 2 px de vão e `align-content: start` (sem ele, o item mais curto estica as linhas e desce o texto), em `--fs-apoio` e `--apoio`; o rótulo é um `b` em `--texto`, seguido do texto num `span`. Os textos:
  1. **Por que à parte:** "A Anthropic não publica o tokenizador do Claude, por isso a página não consegue contar os tokens dele no seu navegador, como faz com os carregados."
  2. **Medido ou estimado:** "Nos seis exemplos, os números foram medidos pela API. No seu texto, são estimados a partir do o200k_base e marcados com ≈ (aproximadamente)."
  3. **Como ler:** "São duas contagens porque o tokenizador mudou no Claude 4.7. A parte hachurada da barra é o que o português gasta a mais."

  No desenho, cada item tem 3 linhas a 1280 e a 390 px.

- **Campo vazio:** um `p.contagem`, filho direto da seção, depois da lista: "Escolha um exemplo ou escreva nos dois campos para ver a contagem do Claude." Ele fica escondido quando o quadro aparece. O HTML sai com a frase à vista e o quadro escondido, como a tabela sai com a frase dela, porque os campos nascem vazios.
- **Quadro:** o mesmo `.claude-bloco.claude-quadro`, com o fundo, a borda, o raio, o respiro, a situação, as gerações e as barras de hoje, sem o `h3.claude-nome`, sem o `role="group"` e sem o `aria-labelledby`: o título é o da seção. O espaço sem quebra só para o leitor depois da situação continua. A regra `.claude-nome` sai do CSS.
- **Nota:** só no estado de espera ("A estimativa aparece quando o o200k_base terminar de carregar."). No estado estimado, `notaDoClaude` devolve `null`.
- **Passo 4:** "O mostrador diz quantos tokens o português gasta a mais que o inglês no mesmo texto. Os tokenizadores aprenderam com muito mais texto em inglês, por isso partem o português em mais pedaços. O Claude, que não publica o tokenizador, tem uma seção à parte.", com "uma seção à parte" num `<a href="#claude">`.
- **Topo da tabela:** sai do bloco de 900 px a regra `.resumo-topo { display: flex; … }`, e o topo fica em grade, como no celular. O `.resumo-apoio` ganha `max-width: 70ch`. O texto: "Os tokenizadores que você escolheu nesta visita, contando o mesmo par de textos. A barra mostra o imposto do português, de 0 a +50%.", com um espaço sem quebra entre "A" e "barra" para o artigo não ficar sozinho no fim da linha. No desenho, a 1280 px, cada frase ocupa uma linha.
- **Modos:** só tokens de cor que o tema escuro já redefine (`--texto`, `--apoio`); no alto contraste, os itens são texto comum. Não há movimento novo.

#### ADR-20 — O Claude numa seção abaixo da tabela

**Decisão.** O quadro sai de "Exemplos" e vira a seção "Claude", logo abaixo de "Tokenizadores carregados".
**Alternativas.** (a) Manter o quadro abaixo dos botões de exemplo, como na spec 003. (b) Uma linha a mais na tabela dos carregados. (c) A seção entre os campos e a tabela.
**Porquê.** (a) ficava perto do que o mede, mas entre o exemplo escolhido e os tokens dele, e o item "Medido ou estimado" agora faz a ligação com os exemplos. (b) foi descartada na spec 003: o Claude não é carregado nem escolhido como os outros. Abaixo da tabela, os dois blocos que comparam português e inglês ficam juntos, e a leitura segue em ordem: escolher, escrever, ver os tokens, comparar os carregados e, por fim, o caso que não dá para carregar.
**Trade-off.** No celular, quem toca num exemplo não vê o quadro mudar sem rolar até a seção.

#### ADR-21 — A seção fica à vista, com uma frase no lugar do quadro

**Decisão.** Com um campo vazio, a seção mostra o título, os itens e uma frase, e só o quadro se esconde. `desenharClaude(secao, estado)` recebe a seção e alterna o quadro e a frase.
**Alternativas.** (a) Esconder a seção inteira, como o quadro some hoje. (b) Manter `desenharClaude(quadro, estado)` e alternar a frase em `pagina.js`.
**Porquê.** Com (a), um `h2` some e volta conforme o visitante apaga um campo, e quem navega por títulos perde a seção. A tabela já faz o mesmo com a frase dela. Com (b), a regra "quadro ou frase" ficaria em dois arquivos, e o teste de `tela.js` não a pegaria.
**Trade-off.** A seção ocupa espaço mesmo sem números.

#### ADR-22 — A explicação em três itens com rótulo

**Decisão.** Uma lista de três itens, cada um com um rótulo em negrito: "Por que à parte", "Medido ou estimado" e "Como ler".
**Alternativas.** (a) Um parágrafo de apoio abaixo do título, como na tabela. (b) Os três textos dentro do quadro.
**Porquê.** (a) dava 8 linhas seguidas em cinza no celular, e cada pergunta do visitante ficava no meio do texto. Os itens respondem uma pergunta cada e seguem o desenho de "Como funciona". (b) misturaria a explicação, que não muda, com os números, que mudam a cada tecla.
**Trade-off.** A seção fica 105 px mais alta no celular que com o parágrafo.

#### Impacto no código existente

- `public/index.html`: o quadro sai de "Exemplos"; a seção nova depois de `.resumo`, com o comentário de cabeçalho das outras seções; o passo 4 com o link; o texto do apoio da tabela.
- `public/css/pagina.css`: as áreas da grade (celular e desktop), a regra `.principal > .claude`, as regras da seção e dos itens, a coluna tripla no bloco de 900 px, sem a `.claude-nome`; o `max-width` do `.resumo-apoio` e sem a `.resumo-topo` do bloco de 900 px.
- `public/js/tela.js`: `desenharClaude` recebe a seção e alterna o quadro e a frase; `notaDoClaude` sem a nota do estimado.
- `public/js/pagina.js`: o elemento passado a `desenharClaude` passa a ser a seção.
- `test/paginas.test.js` e `test/tela.test.js`: os testes do RF-27, no lugar dos que fixam o quadro dentro de "Exemplos", o `role="group"`, a nota do estimado e o texto antigo do passo 4.
- `specs/003-modelos-atuais/requirements.md`: o RF-05 e o RF-06 apontam para esta parte, onde ela os substitui.
- `CLAUDE.md`: o "Estado atual" diz que o quadro fica numa seção abaixo da tabela.
- `claude.js`, `medicao-claude.js`, `scripts/medir-claude.mjs`, a página de licenças e os workers não mudam.

#### Riscos

- **Diferença de traçado das fontes** (ADR-14), como na parte 1.
- **A imagem social e o GIF do README** mostram o quadro abaixo dos exemplos; esta parte não os muda.

#### Estratégia de testes

**Pontos de encaixe:**

| Ponto                                | Pega                                                                                                                                                                                                                                        | Deixa passar                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| a leitura do `index.html`            | a seção depois de `.resumo` e antes de `.como`, o título, os três itens, a frase à vista e o quadro escondido sem nome nem `role`; "Exemplos" sem quadro; o passo 4 com o link para uma seção que existe; o apoio da tabela (RF-23 a RF-26) | o leiaute                         |
| a leitura do `pagina.css`            | a área `claude` nas duas grades, os itens em três colunas no desktop, a `.resumo-topo` sem `flex` no desktop e o `max-width` do apoio (RF-23, RF-26)                                                                                        | a regra que existe e não funciona |
| `desenharClaude` com um DOM de teste | a frase à vista e o quadro escondido no estado oculto, e o contrário nos outros; o estimado sem nota; a nota de espera (RF-24, ADR-21)                                                                                                      | o que `pagina.js` passa à função  |
| a página servida, no navegador       | a comparação com o desenho de referência a 390 e 1280 px, nos dois temas, nos estados medido, estimado e vazio; 360 e 430 px sem rolagem lateral; o link do passo 4 rolando até a seção                                                     | —                                 |

**Dados da comparação.** A página abre com o exemplo E-mail e o `o200k_base` carregado (medido: 121 e 92 no Claude 4.7 em diante, 90 e 65 no Claude até 4.6). O estimado é o e-mail com " Obrigado." no fim do português (≈120 e ≈89, ≈95 e ≈67; 72 e 61 na tabela). O vazio é o campo em português apagado. O medido é comparado nos dois temas; o estimado e o vazio, no tema claro.

### Parte 3 — Os textos de "Como funciona" e "O que ele garante"

#### Visão geral da abordagem

Só o texto das duas seções do `index.html` muda: o parágrafo de cada passo, o primeiro, o segundo e o quarto parágrafo das garantias, o título da segunda garantia e a lista de "O que ele não garante". A marcação, as classes, o CSS e o JavaScript ficam como estão. A segunda garantia ganha um link para a seção do Claude, igual ao do passo 4.

#### Desenho

Os textos, na ordem da página, no `p` ou no `li` que já existe. Depois de cada texto com link, o trecho que vira link e para onde ele leva.

- **Passo 1:** "A página abre com o o200k_base, o do GPT-5. Ao escolher outro, ela baixa deste site o vocabulário dele, uma vez por visita; daí em diante, o corte acontece no seu navegador. Cada um que você carrega entra na tabela, para comparar."
- **Passo 2:** "Português no primeiro campo e o mesmo texto em inglês no segundo: a comparação só vale se os dois disserem a mesma coisa. Cada campo aceita até 10.000 caracteres; o que passar disso fica de fora, com um aviso. Sem um texto à mão? Os seis exemplos já vêm nas duas línguas."
- **Passo 3:** "Os modelos não leem letras nem palavras: leem pedaços chamados tokens, e cada bloco colorido é um deles. Palavra que o tokenizador viu muito vira um token só; a que ele viu pouco é partida em vários, mesmo sendo comum em português. No o200k_base:", seguido da palavra partida, que não muda.
- **Passo 4:** "O mostrador diz quantos tokens o português gasta a mais que o inglês no mesmo texto. Os tokenizadores aprenderam com muito mais texto em inglês, por isso partem o português em mais pedaços. Mais tokens custam mais e ocupam mais do limite que o modelo lê de uma vez. O Claude não publica o tokenizador, por isso tem uma seção à parte.", com "uma seção à parte" num `<a href="#claude">`.
- **Seu texto não sai do navegador:** "A contagem acontece no seu aparelho. Nada do que você escreve é enviado, gravado ou guardado: a página não usa cookies nem armazenamento. Nem para o Claude: a API foi usada antes, só nos seis exemplos; a estimativa do seu texto é calculada aqui."
- **Os vocabulários são os publicados** (título novo): "Cada tokenizador usa o vocabulário publicado para o modelo, na versão exata, a mesma para todo visitante. Uma troca de versão fica registrada no código, à vista de todos. O Claude é a exceção, explicada na seção dele.", com "na seção dele" num `<a href="#claude">`.
- **Nada vem de outro site:** "Vocabulários, bibliotecas e fontes saem deste site. Nenhum script de terceiros, nenhum rastreamento, nenhum anúncio."
- **O código é aberto:** "Licença Apache-2.0: qualquer pessoa pode ler o código no GitHub, conferir e reaproveitar. Vocabulários e bibliotecas seguem a licença de cada autor; o texto completo de todas está em Licenças.", com "ler o código no GitHub" no link do repositório e "Licenças" num `<a href="licencas.html">`, como hoje. O link do GitHub continua com `target="_blank"`, `rel="noopener"` e o aviso "(abre em nova aba)" só para o leitor de tela.
- **O que ele não garante**, quatro itens:
  1. "A contagem do Claude no seu texto é uma estimativa, com margem de ±15%. Nos exemplos, é a medida pela API da Anthropic em 08/12/2026." (como hoje: a margem e a data são as da medição gravada)
  2. "A comparação vale o quanto vale a tradução: uma versão em inglês mais curta ou mais longa muda o imposto."
  3. "Os números valem para a versão de cada vocabulário: um modelo novo pode trocar o tokenizador, como o Claude fez na 4.7."
  4. "Token não é preço: cada modelo cobra um valor diferente por token." (como hoje)

**Medidas no desenho.** As duas seções juntas medem 2386 px a 390 px (eram 1942) e 1222 px a 1280 px (eram 1090). O passo 4 tem 8 linhas a 390 px e 5 a 1280 px; a 1280 px, a linha dos passos 3 e 4 fica com a altura do passo 3 e da palavra partida. **Modos:** nenhum token de cor, regra ou movimento novo.

#### ADR-23 — Os testes fixam o texto inteiro de cada parágrafo

**Decisão.** Os testes do `index.html` comparam o texto inteiro de cada passo, de cada garantia e de cada item de "O que ele não garante", com o espaço em branco normalizado. Os números que vêm de outro lugar entram no texto esperado pela fonte deles: o limite pelo `LIMITE` de `js/limite.js`, e a margem e a data pela `MEDICAO_CLAUDE`, como o teste de hoje já faz.
**Alternativas.** (a) Conferir só as frases-chave (o limite, o link, o título novo). (b) Conferir o texto inteiro, com os números escritos no próprio teste.
**Porquê.** O texto é a entrega desta parte, e cada mudança de texto passa antes pelo desenho de referência. Com (a), uma frase reescrita no código passaria sem o desenho. Com (b), mudar o limite ou medir o Claude de novo deixaria a página dizendo um número velho sem nenhum teste falhar.
**Trade-off.** Qualquer ajuste de redação muda também o teste.

#### Impacto no código existente

- `public/index.html`: os textos das duas seções e o link da segunda garantia.
- `test/paginas.test.js`: os testes do RF-30, no lugar do teste dos títulos das garantias e do teste do passo 4 da parte 2 (RF-25), que fixava a frase antiga; o teste de "O que ele não garante" passa a ter quatro itens.
- `specs/003-modelos-atuais/requirements.md`: o RF-08 e o RF-09 apontam para esta parte, onde ela muda os textos.
- `README.md` e `README.en.md`: a garantia "Os números são os dos modelos" ("The numbers are the models' own") passa a se chamar "Os vocabulários são os publicados" ("The vocabularies are the published ones"), como na página.
- O CSS, o JavaScript, a página de licenças, a 404 e os workers não mudam.

#### Riscos

- **Diferença de traçado das fontes** (ADR-14), como nas partes 1 e 2.
- **Data e margem do Claude:** o primeiro item de "O que ele não garante" continua escrito no HTML. Uma medição nova muda a `MEDICAO_CLAUDE`, e o teste reprova a página até o texto acompanhar.

#### Estratégia de testes

**Pontos de encaixe:**

| Ponto                          | Pega                                                                                                                                                                                                               | Deixa passar |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| a leitura do `index.html`      | o texto inteiro dos quatro passos, com o limite e o link do passo 4 para uma seção que existe; os títulos e textos das garantias, com os links; os quatro itens de "O que ele não garante" (RF-28 a RF-30, ADR-23) | o leiaute    |
| a página servida, no navegador | a comparação com o desenho de referência a 390 e 1280 px, nos dois temas; 360 e 430 px sem rolagem lateral; os dois links para `#claude` levando à seção                                                           | —            |

**Dados da comparação.** As duas seções não dependem do estado da página: ela abre com o exemplo E-mail e o `o200k_base` carregado, como na parte 2.

### Parte 4 — O rodapé

#### Visão geral da abordagem

O rodapé muda nas três páginas que o têm: o rodapé inteiro do `index.html` e do `licencas.html` e a linha de base da `404.html`. Saem o item do DMARC Fácil e três textos; no `css/pagina.css`, o `gap` do `.rodape-base`. A marcação, as classes, as outras regras e o JavaScript ficam como estão.

#### Desenho

- **Outras ferramentas:** sai o `li` do DMARC Fácil. Ficam FalhaViva, WebVigil, MailVigil e TLSVigil, com os endereços, o `target="_blank"`, o `rel="noopener"` e o aviso "(abre em nova aba)" só para o leitor de tela, como hoje.
- **Frase da marca:** "Mostra como a IA parte um texto em tokens e quanto o português custa a mais que o inglês."
- **Aviso de marcas:** "Os nomes dos modelos e das empresas são marcas dos seus proprietários. O Tokenômetro não tem vínculo com nenhuma delas."
- **Licença:** "Código aberto · Apache-2.0".
- **`.rodape-base`:** `gap: 16px 24px` (era `8px 24px`). O primeiro valor é a distância entre o aviso e a licença quando a linha quebra; o segundo, a distância entre eles na mesma linha, não muda.

**Medidas no desenho.** A frase da marca fica com 2 linhas a 390 e 1280 px (eram 3). O aviso fica com 3 linhas a 390 px (eram 4) e 2 a 1280 px, onde o `max-width: 72ch` o quebra. A licença fica 16 px abaixo do aviso a 390 px; a 1280 px, os dois seguem na mesma linha. O rodapé da página principal mede 653 px a 390 px (eram 719) e 336 px a 1280 px (eram 368). **Modos:** nenhum token de cor, regra de tema ou movimento novo.

#### ADR-24 — O aviso de marcas não nomeia as empresas

**Decisão.** O aviso diz que o Tokenômetro não tem vínculo com "nenhuma delas", sem a lista. O teste confere o texto inteiro do aviso nas três páginas, escrito no próprio teste, e deixa de montar a lista a partir do `CATALOGO`.
**Alternativas.** (a) Manter a lista, montada no teste a partir do catálogo, como hoje. (b) Gerar a lista na página a partir do catálogo.
**Porquê.** Com (a), cada tokenizador de uma empresa nova muda o aviso em três páginas, e a frase fica longa: quatro linhas no celular. (b) poria script numa linha que hoje é texto, e a página de licenças e a 404 não têm script (RNF-02). A forma geral cobre as empresas de hoje e as que vierem.
**Trade-off.** O aviso não diz quais são as empresas; quem quiser saber as vê na página, no seletor e na seção do Claude.

#### Impacto no código existente

- `public/index.html` e `public/licencas.html`: sem o item do DMARC Fácil; a frase da marca, o aviso e a licença novos.
- `public/404.html`: o aviso e a licença novos.
- `public/css/pagina.css`: o `gap` do `.rodape-base`.
- `test/paginas.test.js`: os testes do RF-33, no lugar do teste que monta a lista de empresas e do que conta cinco ferramentas.
- `specs/003-modelos-atuais/requirements.md`: o RF-10 aponta para esta parte.
- O JavaScript, os workers e as outras seções não mudam.

#### Riscos

- **Diferença de traçado das fontes** (ADR-14), como nas partes anteriores.

#### Estratégia de testes

**Pontos de encaixe:**

| Ponto                          | Pega                                                                                                                                                                                                      | Deixa passar |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| a leitura dos HTMLs            | os quatro links de "Outras ferramentas", com os endereços, na página principal e na de licenças; a frase da marca nas duas; o texto inteiro do aviso e da licença nas três páginas (RF-31, RF-33, ADR-24) | o leiaute    |
| a leitura do `css/pagina.css`  | o `gap: 16px 24px` do `.rodape-base` (RF-32)                                                                                                                                                              | o leiaute    |
| a página servida, no navegador | a comparação do rodapé com o desenho de referência a 390 e 1280 px, nos dois temas; 360 e 430 px sem rolagem lateral; a linha de base da 404 e o rodapé da página de licenças com os mesmos textos        | —            |

**Dados da comparação.** O rodapé não depende do estado da página.
