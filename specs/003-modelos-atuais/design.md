---
feature: Modelos atuais (Claude, Gemma 4 e os tokenizadores mais novos, com a página revista)
status: concluído
date: 2026-12-08
related:
  - 003-modelos-atuais/requirements.md
  - 001-pagina/design.md
  - 002-hospedagem/design.md
origin: concepção
---

# 003 — Modelos atuais — design

## Visão geral da abordagem

A arquitetura da spec 001 fica: módulos ES servidos como estão, um Web Worker por tokenizador, lógica pura testada com os mesmos arquivos que o navegador carrega. A spec mexe em três frentes que se tocam pouco.

**Vocabulários.** O catálogo troca Llama 3, Qwen3 e Mistral Nemo por Llama 4, Qwen4 e Mistral Large 4 e ganha o Gemma 4. Os `tokenizer.json` passam a ser guardados em JSON compacto (o mesmo conteúdo, sem os espaços), porque dois deles passam do limite de 25 MiB por arquivo da hospedagem. A tabela do script de vocabulários guarda dois hashes: o do arquivo publicado e o do servido. O adaptador dos modelos abertos ganha o esquema de leitura do Gemma, o único que não é byte-level. O Llama 4 vem no formato nativo da Meta, o do `tiktoken` (`tokenizer.model`), publicado sem aceite no GitHub, e é contado pelo `GptEncoding` do `gpt-tokenizer`, a mesma biblioteca dos encodings da OpenAI.

**Claude.** A contagem do Claude nunca é feita pela página. Um script mede os doze textos dos exemplos pela API da Anthropic, com o login de quem roda, e grava o resultado num módulo de dados versionado (`public/js/medicao-claude.js`), preso aos textos por hash. No navegador, um módulo puro (`claude.js`) decide o que o quadro mostra: a medida, quando os dois campos são os textos de um mesmo exemplo; a estimativa a partir do o200k_base, quando a margem medida é de até 10%; ou a frase de que a contagem existe só nos exemplos.

**Página.** O HTML ganha o quadro do Claude, o "Como funciona" em quatro passos, a seção "O que ele garante", o rodapé completo e o menu do celular, que é um `<details>` com um script de melhoria progressiva (`menu.js`).

## Layout de módulos

```text
public/
  index.html                      muda: cabeçalho com menu, quadro do Claude, "Como funciona",
                                  "O que ele garante", rodapé
  licencas.html                   muda: seções dos vocabulários novos, sai a dos antigos
  css/pagina.css                  muda: quadro do Claude, passos, garantias, rodapé, menu
  js/
    catalogo.js                   muda: seis entradas, família "Google", selo do Llama 4
    claude.js                     novo: o que o quadro do Claude mostra (puro)
    medicao-claude.js             novo: a medição do Claude (dados, gerado pelo script)
    menu.js                       novo: fecha o menu (Esc, link, clique fora, foco, largura)
    pagina.js                     muda: liga o quadro do Claude e o menu
    tela.js                       muda: desenha o quadro do Claude
    adaptadores/huggingface.js    muda: esquema do Gemma ao lado do byte-level
    adaptadores/tiktoken.js       novo: lê um arquivo de ranks e conta pelo GptEncoding
  vocabularios/
    llama-4/                      novo: tokenizer.model, LICENSE, USE_POLICY.md, NOTICE
    qwen4/                        novo: tokenizer.json compacto, LICENSE
    mistral-large-4/              novo: tokenizer.json compacto, LICENSE
    gemma-4/                      novo: tokenizer.json compacto, LICENSE
    llama-3/, qwen3/, mistral-nemo/   saem
scripts/
  baixar-vocabularios.mjs         muda: dois hashes e compactação
  copiar-dependencias.mjs         muda: GptEncoding e o padrão do o200k entre as entradas
  medir-claude.mjs                novo: mede os exemplos no Claude e grava medicao-claude.js
test/
  claude.test.js                  novo
  medir-claude.test.js            novo
  menu.test.js                    novo
  adaptadores.test.js, catalogo.test.js, paginas.test.js, tela.test.js,
  vocabularios.test.js            mudam
```

## Modelo de dados

**Entrada da tabela de vocabulários** (`scripts/baixar-vocabularios.mjs`), por arquivo:

| Campo         | Tipo                  | O que é                                                                  |
| ------------- | --------------------- | ------------------------------------------------------------------------ |
| `repositorio` | `string`              | `dono/nome` no Hugging Face ou no GitHub                                 |
| `commit`      | `string`              | o commit fixado, com 40 caracteres                                       |
| `caminho`     | `string`              | o caminho do arquivo no repositório                                      |
| `sha256`      | `string`              | o hash do arquivo publicado, como a origem o serve                       |
| `compactar`   | `boolean`             | se o arquivo é guardado em JSON compacto (os `tokenizer.json`)           |
| `sha256Salvo` | `string \| undefined` | o hash do arquivo guardado em `public/vocabularios/`, quando `compactar` |

O `NOTICE` do Llama 4 não vem da origem: o texto é o que a licença fixa, escrito pelo projeto (ADR-10).

**Medição do Claude** (`public/js/medicao-claude.js`), um objeto congelado:

```js
export const MEDICAO_CLAUDE = Object.freeze({
  data: "AAAA-MM-DD", // o dia da medição
  geracoes: [
    {
      id: "nova",
      nome: "Claude 4.7 em diante",
      modelo: "claude-opus-5-5", // o modelo pedido à API
      moldura: 0, // tokens que a API soma a toda mensagem (ADR-7)
      contagens: { email: { pt: 0, en: 0 } /* um por exemplo */ },
      fator: { pt: 0, en: 0 }, // tokens do Claude ÷ tokens do o200k_base (ADR-8)
    },
    { id: "antiga", nome: "Claude até 4.6", modelo: "claude-sonnet-4-6" /* … */ },
  ],
  margem: 0, // em %, inteiro, arredondado para cima (RF-07)
  hashes: { email: { pt: "<sha256>", en: "<sha256>" } /* um por exemplo */ },
});
```

**O que o quadro mostra** (`claude.js`), um de cinco estados:

| `estado`      | Quando                                                                     | Números                        |
| ------------- | -------------------------------------------------------------------------- | ------------------------------ |
| `oculto`      | um dos campos vazio                                                        | nenhum                         |
| `medido`      | os dois campos são os textos de um mesmo exemplo                           | os medidos, por geração        |
| `estimado`    | texto editado, margem até 10% e as contagens do o200k_base dos dois campos | `≈`, por geração, com a margem |
| `espera`      | texto editado, margem até 10%, sem a contagem do o200k_base                | nenhum, e a frase de espera    |
| `so-exemplos` | texto editado e margem acima de 10%                                        | nenhum, e a frase dos exemplos |

Cada geração devolvida tem `nome`, `pt`, `en` e o imposto, calculado pela mesma função da spec 001 (`calcularImposto`).

## Componentes

### Catálogo (`catalogo.js`)

Seis entradas, na ordem do seletor:

| `id`              | `nome`          | `familia`  | `modelos`                | `selo`             |
| ----------------- | --------------- | ---------- | ------------------------ | ------------------ |
| `o200k_base`      | o200k_base      | OpenAI     | GPT-4o, GPT-4.1 e GPT-5  | —                  |
| `cl100k_base`     | cl100k_base     | OpenAI     | GPT-4 e GPT-3.5          | —                  |
| `llama-4`         | Llama 4         | Meta       | Llama 4 Scout e Maverick | "Built with Llama" |
| `qwen4`           | Qwen4           | Alibaba    | Qwen3.5 ao Qwen4         | —                  |
| `mistral-large-4` | Mistral Large 4 | Mistral AI | Mistral Large 4          | —                  |
| `gemma-4`         | Gemma 4         | Google     | Gemma 4                  | —                  |

O tipo `IdDoTokenizador` e o de `familia` acompanham. O `bytesDownload` de cada entrada é medido como na spec 001 (ADR-13 dela) e conferido pelo teste que já existe.

### Script de vocabulários (`scripts/baixar-vocabularios.mjs`)

Para cada arquivo da tabela: baixa da origem fixada no commit, confere o `sha256` do que baixou, e, se `compactar`, troca o texto por `JSON.stringify(JSON.parse(texto))`, confere que o resultado, lido de novo, é igual ao original lido, e confere o `sha256Salvo`. Só grava se todos os arquivos passarem, como hoje. Arquivo que já bate com o hash guardado não é baixado.

Todas as origens são públicas: o script não usa credencial.

### Adaptador do Llama 4 (`adaptadores/tiktoken.js`)

O `tokenizer.model` do Llama 4 tem uma linha por token, `<bytes em base64> <rank>`, e o código de referência da Meta o lê com o `tiktoken` e o padrão de divisão `O200K_PATTERN`, o mesmo do o200k_base. O adaptador:

1. lê o arquivo e monta a lista de ranks, cada uma com os bytes do token (a linha fora do formato, ou com rank fora de ordem, é recusada com erro);
2. cria um `GptEncoding` com essa lista, o `O200K_TOKEN_SPLIT_REGEX` do `gpt-tokenizer` e nenhum token especial;
3. conta como o adaptador `openai`: os ids saem do `encode` e os bytes de cada token, do decodificador, até `juntarPartes`.

O catálogo ganha o valor `tiktoken` em `adaptador`; os `arquivos` do Llama 4 são o `GptEncoding.js`, o módulo das constantes de padrão e o `tokenizer.model`. O `copiar-dependencias.mjs` passa a levar esses dois módulos do `gpt-tokenizer` para `vendor/` (ADR-4).

### Adaptador dos modelos abertos (`adaptadores/huggingface.js`)

Hoje o adaptador reconhece só o esquema byte-level (pré-tokenizador e decodificador `ByteLevel`) e recusa o resto. Ele passa a reconhecer um segundo esquema, o do Gemma, pelo próprio `tokenizer.json`: o espaço vira "▁" na normalização e o caractere fora do vocabulário vira tokens de byte, escritos `<0xNN>` (decodificador com `Replace` de "▁" por espaço e `ByteFallback`). Nesse esquema, os bytes de cada token saem assim:

- token `<0xNN>`: o byte `NN`;
- qualquer outro: o texto do token, com "▁" trocado por espaço, em UTF-8.

Daí em diante tudo é igual: os bytes vão para `pedacosLegiveis`, e o texto legível sai deles (ADR-5 da spec 001). Um `tokenizer.json` que não for de nenhum dos dois esquemas continua recusado com a mensagem de hoje (ADR-5).

### Medição do Claude (`scripts/medir-claude.mjs`)

Roda à mão, por quem tiver a CLI `ant` com login numa organização da Anthropic. Para cada geração (`claude-opus-5-5` e `claude-sonnet-4-6`):

1. mede a moldura: a contagem de uma mensagem com o texto `a`, menos 1 (ADR-7);
2. para cada um dos doze textos dos exemplos, chama `ant messages count-tokens` com o modelo e uma mensagem `user` com o texto, e desconta a moldura;
3. calcula o fator de cada idioma: a soma dos tokens do Claude nos seis textos dividida pela soma dos tokens do o200k_base nos mesmos textos (o o200k_base é contado ali mesmo, com o `gpt-tokenizer`).

Depois calcula a margem (ADR-8), o hash de cada texto e grava `public/js/medicao-claude.js`, formatado pelo Prettier. A chamada à CLI é feita sem shell, com o texto passado como argumento JSON, e o executor da CLI é um parâmetro da função principal, para o teste passar um de mentira.

### Quadro do Claude (`claude.js`, `tela.js`, `pagina.js`)

`estadoDoClaude(campos, contagensO200k, medicao, exemplos)` é puro e devolve o estado da tabela do modelo de dados. `pagina.js` chama a função a cada contagem, com as contagens do o200k_base quando ele estiver carregado (ele é o primeiro a carregar, RF-04 da spec 001, e o worker dele continua vivo quando outro tokenizador é escolhido). `tela.js` desenha o quadro: só `createElement` e `textContent`, como todo o resto (RF-08 da spec 001).

Um texto é "de exemplo" quando o campo em português é igual, caractere a caractere, ao texto em português de um exemplo, e o campo em inglês ao texto em inglês do **mesmo** exemplo (ADR-9). Um espaço a mais já faz do texto um texto editado.

A estimativa de uma geração é `Math.round(tokensO200k × fator)`, por idioma. O imposto estimado usa as duas estimativas.

### Menu (`menu.js`)

O menu é um `<details class="menu">` com um `<summary class="menu-botao">` (o botão de três traços) e a lista dos quatro links. Sem script, o `<details>` abre e fecha sozinho, e o véu que nasce do `<summary>` fecha o menu ao ser tocado.

`ligarMenu(details, janela)` acrescenta o que o `<details>` não faz:

- Esc com o menu aberto: fecha e devolve o foco ao `<summary>`;
- clique num link do menu: fecha;
- clique fora do `<details>`: fecha;
- `focusout` para um elemento fora do `<details>`: fecha;
- `matchMedia("(min-width: 900px)")` passa a casar: fecha.

O `<summary>` leva `aria-label="Menu"`; o estado aberto ou fechado é o do próprio `<details>`, que o leitor de tela anuncia. A partir de 900 px o menu some (`display: none`) e a navegação em linha aparece; abaixo, o contrário. Só uma das duas fica na árvore de acessibilidade por vez.

### Página de licenças (`licencas.html`)

Uma seção por vocabulário servido, no formato de hoje: nome, repositório e commit, links para os arquivos e o texto de cada um num `<pre>`. As seções do Llama 3, do Qwen3 e do Mistral Nemo saem. A do Llama 4 traz o contrato, a política de uso aceitável e o `NOTICE`; o contrato e a política vêm de `meta-llama/llama-models` no GitHub (`models/llama4/`), público e fixado num commit, como o próprio `tokenizer.model`. A do Mistral Large 4 traz a "Mistral Ecosystem Open-Weight License" com o aviso de atribuição dela. As do Qwen4 e do Gemma 4 trazem a Apache-2.0 publicada pelo mantenedor; o repositório do Gemma 4 no Hugging Face não tem arquivo de licença, e o texto vem do repositório oficial do Gemma no GitHub, fixado num commit.

### Desenho

O desenho de referência é o da spec 001, revisto a 390 e 1280 px, nos dois temas. Como lá, ele e o comparador das notas de implementação ficam fora do repositório, e esta seção registra em texto o que mudou. As cores, as fontes, a escala e o ponto de troca para o desktop (900 px de largura do contêiner) são os da spec 001; os valores abaixo são só os das partes novas.

Os nomes, os modelos, os tamanhos e o selo dos cards seguem o catálogo desta spec; o desenho de referência mostrava os tokenizadores anteriores, e a troca é só de texto.

**Seletor.** Seis opções; a partir de 900 px, em três colunas (`repeat(3, minmax(0, 1fr))`), duas linhas de três. Seis em linha foi descartado: o selo do Llama não cabia no card.

**Quadro do Claude.** Abaixo dos botões de exemplo, um quadro claro: fundo `--superficie`, borda de 1 px `--linha`, raio `--raio`, respiro de 16 px (20 × 24 px no desktop). No topo, "Claude" em `--fs-bloco`, peso 900 (o mesmo tamanho de "Tokenizador", para o quadro não chamar mais atenção que a seção onde está), e a situação em Chivo Mono, `--fs-apoio`, cor `--apoio`: "medido pela API da Anthropic em DD/MM/AAAA" ou "estimativa no seu navegador · margem ±N%". Abaixo, as duas gerações, uma sob a outra no celular e lado a lado no desktop (duas colunas, 24 × 48 px de vão). Cada geração tem:

- o nome em Chivo Mono, caixa alta, espaçamento 0,06em, e o imposto à direita, em `--fs-bloco`. Entre os dois, e entre a situação e o nome da primeira geração, um espaço sem quebra num `.so-leitor`, para o leitor de tela não os ler colados (como os cartões e a tabela, em "Foco e modos" da spec 001);
- duas linhas de barra no desenho da comparação da spec 001 (rótulo de 6,5em, trilho, número de 5,5ch): Português e Inglês. A barra mais longa enche o trilho; a base é a fatia comum e o excesso do português é hachurado a 135°, em `--barra` e `--trilho`, com listras de 3 px.

No estado estimado, cada número leva "≈" e, abaixo das gerações, uma nota em `--fs-apoio`, até 70 caracteres por linha: "O Claude não publica o tokenizador. No seu texto, a contagem é estimada a partir do o200k_base; nos seis exemplos, é a medida pela API." Foram descartados: uma linha na tabela dos carregados, o bloco sem barras, a faixa e um card no seletor. O quadro abaixo dos exemplos ganhou porque fica perto do que o mede (os exemplos) e não se confunde com um tokenizador que o visitante pode escolher.

**Como funciona.** Linha de 2 px `--texto` no topo e 24 px de respiro, como as outras seções. Quatro passos, cada um com o número em Chivo Mono, peso 700, cor `--link` ("01" a "04"), o título em `--fs-abertura`, peso 700, e o texto:

1. "Escolha um tokenizador": cada modelo corta o texto do seu jeito; a página baixa o vocabulário deste site, uma vez por visita.
2. "Escreva o texto e a tradução": português no primeiro campo, o mesmo texto em inglês no segundo, ou um exemplo pronto.
3. "Veja onde o texto é cortado": os blocos coloridos e o exemplo de palavra partida ("trabalhando" em 3 tokens, "working" em 1, no o200k_base).
4. "Leia o imposto do português": o mostrador e a nota de que o Claude é medido nos exemplos e estimado no texto editado.

Uma coluna no celular; 2 × 2 no desktop, com 40 px de vão. Quatro colunas foram descartadas: cada uma teria uns 30 caracteres por linha.

**O que ele garante.** Mesma linha de topo. Quatro itens (título em `--fs-abertura`, texto até 62 caracteres por linha), separados por linha de 1 px `--linha`; duas colunas no desktop, com 40 px de vão:

- "Seu texto não sai do navegador";
- "Os números são os dos modelos";
- "Nada vem de outro site";
- "O código é aberto", com os links para o código no GitHub e para as licenças.

Abaixo, "O que ele não garante" num quadro de borda 2 px `--texto`, com a lista: a margem da estimativa do Claude (ou que ele só é contado nos exemplos) com a data da medição, e "Token não é preço: cada modelo cobra um valor diferente por token." O rótulo "Garantias" foi descartado no menu: lembra garantia de produto.

**Rodapé.** Fundo `--fundo-rodape`, linha de 2 px `--texto` de ponta a ponta no topo, conteúdo até 1200 px. Três colunas no desktop (1,6fr, 1fr, 1fr, 56 px de vão; 56 × 40 px de respiro); uma coluna no celular (36 × 16 px):

- a marca (ícone de 30 px e "Tokenômetro" em peso 900) e a frase "Mostra como os modelos de IA partem um texto em tokens, em português e em inglês, e quanto o português custa a mais.";
- "O projeto": Como funciona, O que ele garante, Licenças, Código no GitHub;
- "Outras ferramentas": os links que o rodapé já tem.

Os títulos das colunas em Chivo Mono, caixa alta, cor `--apoio`. A linha de base, separada por 1 px `--linha-forte`, traz o aviso de marcas e "Tokenômetro · Apache-2.0", sem quebra. Foram descartados o rodapé sem a coluna "O projeto" e a linha de 4 px; a ficha de dados que o rodapé tinha sai, porque o que ela dizia está agora em "O que ele garante".

**Cabeçalho e menu.** O cabeçalho tem 64 px de altura mínima e, embaixo, uma linha de 1 px `--instrumento-linha` de ponta a ponta, que o separa da faixa do mostrador (os dois têm o mesmo fundo). A partir de 900 px, os quatro links em linha (Como funciona, O que garante, Código no GitHub, Licenças), cada um com 44 px de altura. Abaixo de 900 px, o botão de três traços (44 × 44 px) no lugar deles. Aberto, os traços viram um X (rotação de 45°, em 0,2 s, só sem `prefers-reduced-motion`), o painel desce sob o cabeçalho com fundo `--faixa`, um link por linha de 48 px, separados por 1 px `--instrumento-linha`, e um véu `rgb(0 0 0 / 0.55)` cobre a página. Com `forced-colors`, o véu some. Na página atual, o link do menu leva o mesmo sublinhado de 3 px em `--sinal` da navegação em linha. Uma linha laranja entre o menu e a faixa foi descartada.

**Links para fora.** Abrem em nova aba, sem ícone, com "(abre em nova aba)" num `<span>` visível só para leitor de tela.

## Interfaces

**`ant messages count-tokens`** (usada só por `scripts/medir-claude.mjs`):

```text
ant messages count-tokens --model <modelo> --message '{"role":"user","content":"<texto>"}'
→ {"input_tokens": N}
```

O endpoint por trás é o `POST /v1/messages/count_tokens`, gratuito, que conta com o tokenizador do modelo pedido e pode incluir tokens que a API acrescenta a toda mensagem.

## ADRs

### ADR-1 — Qwen4 pelo `tokenizer.json` de compatibilidade

**Decisão.** O vocabulário do Qwen vem de `Qwen/Qwen4-35B-A3B`, arquivo `tokenizer-compat/tokenizer.json`.
**Alternativas.** (a) O `tokenizer.json` do Qwen3.8 ou do Qwen3.6, na raiz do repositório. (b) O `tiktoken.model` do Qwen4, com um adaptador novo.
**Porquê.** O Qwen4 é o mais novo, e o README do tokenizador dele diz que o vocabulário BPE é o mesmo da série Qwen3.5. O `tokenizer.json` de compatibilidade é publicado pelo próprio mantenedor, no formato que o adaptador já lê.
**Trade-off.** O mantenedor descreve a pasta como compatibilidade, não como o caminho principal: se ela sumir numa versão futura, a troca exige outra decisão. O teste de fidelidade prova que os ids são os da referência.

### ADR-2 — Mistral Large 4, com o tokenizador novo

**Decisão.** O vocabulário da Mistral vem de `mistralai/Mistral-Large-4-1T-A52B` (204.800 ids).
**Alternativas.** (a) O tokenizador de 131.072 ids, pelo Mistral Small 4, também usado pelo Ministral 3 e pelo Medium 3.5.
**Porquê.** A regra do projeto é o tokenizador mais novo publicado pelo mantenedor, e o Large 4 é o modelo principal da Mistral AI. A licença (MIT modificada) permite redistribuir com o aviso; a cláusula de modelo como serviço trata de servir o modelo para inferência, o que o site não faz.
**Trade-off.** Os modelos menores da Mistral, mais usados em máquina própria, contam com o tokenizador anterior, que o site deixa de mostrar.

### ADR-3 — Todo `tokenizer.json` guardado em JSON compacto, com dois hashes

**Decisão.** Os `tokenizer.json` ficam em `public/vocabularios/` sem os espaços do original (`JSON.stringify(JSON.parse(texto))`). A tabela guarda o hash do publicado e o do guardado. Os outros arquivos (licenças) seguem byte a byte.
**Alternativas.** (a) Compactar só os que passam de 25 MiB. (b) Dividir o arquivo em partes. (c) Servir de outra hospedagem.
**Porquê.** O Gemma 4 (32,2 MB) e o Mistral Large 4 (27,9 MB) passam do limite por arquivo da hospedagem; o compacto do Gemma 4 tem 13 MB. Uma regra só para todos os vocabulários é mais simples de testar que duas, e o conteúdo lido pela biblioteca é o mesmo.
**Trade-off.** Quem quiser conferir o arquivo com a origem precisa compactar o original antes, ou comparar pelo hash do publicado, que o script confere a cada download. O invariante "byte a byte" do repositório passa a ser "conteúdo idêntico, com o hash do publicado".

Substitui, na parte do byte a byte, o ADR-7 da spec 001.

### ADR-4 — Llama 4 pelo `tokenizer.model` da Meta, contado pelo `GptEncoding`

**Decisão.** O vocabulário do Llama 4 é o `models/llama4/tokenizer.model` de `meta-llama/llama-models` no GitHub, fixado num commit, servido byte a byte e contado por um `GptEncoding` do `gpt-tokenizer` com o padrão do o200k_base.
**Alternativas.** (a) O `tokenizer.json` do repositório da Meta no Hugging Face, que exige aceitar a licença e um token no download. (b) Uma cópia sem aceite publicada por terceiros, como a do Llama 3 até aqui.
**Porquê.** É o arquivo que o código de referência da Meta usa, publicado sem aceite, com 3,6 MB contra uns 28 MB do `tokenizer.json`, que passaria do limite da hospedagem sem compactar. O padrão de divisão é o `O200K_PATTERN`, que o `gpt-tokenizer` já traz, e a biblioteca já está no projeto. A cópia de terceiros não é a oficial (RF-02).
**Trade-off.** Um terceiro adaptador, pequeno, e dois módulos a mais do `gpt-tokenizer` copiados para `vendor/`; o `GptEncoding` não é a entrada documentada do pacote, e uma versão nova dele pode mudar o construtor, o que o teste de fidelidade pega.

### ADR-5 — Dois esquemas no adaptador, reconhecidos pelo `tokenizer.json`

**Decisão.** O adaptador reconhece o esquema byte-level e o do Gemma ("▁" e `<0xNN>`), cada um pela configuração do pré-tokenizador, do normalizador e do decodificador, e recusa o resto.
**Alternativas.** (a) Um campo no catálogo dizendo o esquema. (b) Usar o `decode` da biblioteca para o texto de cada token.
**Porquê.** O arquivo já diz o esquema; um campo no catálogo poderia contradizê-lo. O `decode` de um token sozinho não devolve os bytes de um caractere partido (ADR-5 da spec 001).
**Trade-off.** Um terceiro esquema, se aparecer, pede código novo, e até lá o vocabulário é recusado com erro visível.

### ADR-6 — O Claude é medido fora da página, pela CLI, e versionado

**Decisão.** `scripts/medir-claude.mjs` mede com a CLI `ant` e grava `public/js/medicao-claude.js`. A página só lê esse módulo.
**Alternativas.** (a) Chamar a API a partir da página. (b) O script com chave em `ANTHROPIC_API_KEY`.
**Porquê.** (a) mandaria o texto para fora do navegador (RNF-01). A CLI usa o login de quem roda, sem chave em variável de ambiente, que outras ferramentas da máquina poderiam ler e usar. Um módulo ES é carregado como os exemplos (ADR-12 da spec 001), sem `fetch`.
**Trade-off.** Medir de novo exige a CLI com login numa organização com saldo, mesmo que a contagem seja gratuita.

### ADR-7 — Moldura medida com a mensagem `a`

**Decisão.** A moldura de cada modelo é a contagem de uma mensagem com o texto `a`, menos 1, descontada de cada medição.
**Alternativas.** (a) Não descontar. (b) A diferença entre duas mensagens com textos de tamanho conhecido.
**Porquê.** A API soma à mensagem tokens de formatação que não são do texto. Um tokenizador BPE tem cada letra ASCII como token próprio, então `a` sozinho vale 1. Sem o desconto, o número mostrado não seria o do texto, e o erro pesaria mais nos textos curtos.
**Trade-off.** Se a premissa falhar num modelo, todos os números dele ficam deslocados pelo mesmo valor; a moldura fica gravada na medição, à vista.

### ADR-8 — Estimativa por fator do o200k_base, margem por "deixa um de fora", limite decidido pelos dados

**Superseded by** desvio 4 (na parte do limite de 10%).

**Decisão.** A estimativa é `tokens do o200k_base × fator`, com um fator por idioma e geração. A margem é o maior erro relativo de uma validação "deixa um de fora" nos doze textos e nas duas gerações (cada texto estimado com o fator dos outros cinco do mesmo idioma), arredondado para cima. A página estima se `margem ≤ 10`; o limite é uma constante de `claude.js`, e o mesmo código cobre os dois caminhos.
**Alternativas.** (a) Fator único para os dois idiomas. (b) Regressão linear com intercepto. (c) Um corpus maior que os exemplos.
**Porquê.** O português e o inglês têm razões diferentes entre os dois tokenizadores, e um fator por idioma é o modelo mais simples que respeita isso. Os seis exemplos cobrem tipos de texto bem diferentes (código, contrato, conversa), que é o que mais mexe com a razão. Decidir pelo dado evita uma segunda rodada de código depois da medição.
**Trade-off.** Doze textos é pouco para uma margem estatística; ela é o pior caso observado, não um intervalo de confiança, e a página diz "margem", não "precisão".

### ADR-9 — Exemplo reconhecido por igualdade exata dos dois campos

**Decisão.** O quadro mostra a medida só quando os dois campos são, caractere a caractere, os textos de um mesmo exemplo.
**Alternativas.** (a) Medido por campo, misturando medida e estimativa. (b) Ignorar espaços nas pontas.
**Porquê.** A medida vale para o texto medido, e só para ele. Um quadro com um número medido e outro estimado precisaria de dois avisos.
**Trade-off.** Um espaço a mais troca a medida pela estimativa.

### ADR-10 — O `NOTICE` do Llama 4 é escrito pelo projeto

**Decisão.** `public/vocabularios/llama-4/NOTICE` traz o texto que a licença fixa ("Llama 4 is licensed under the Llama 4 Community License, Copyright © Meta Platforms, Inc. All Rights Reserved."), e o teste o compara com essa frase.
**Alternativas.** (a) Só a seção na página de licenças.
**Porquê.** A licença pede um arquivo "Notice" distribuído com as cópias, e o repositório de origem não traz um.
**Trade-off.** É o único arquivo de `public/vocabularios/` que não vem da origem; a tabela o marca como do projeto.

### ADR-11 — Menu em `<details>` com melhoria progressiva

**Decisão.** `<details>` e `<summary>` abrem e fecham sem script; `menu.js` acrescenta Esc, clique em link, clique fora, foco fora e largura.
**Alternativas.** (a) Botão com `aria-expanded` e todo o comportamento em script. (b) Navegação sempre em linha, quebrando em duas linhas.
**Porquê.** Com o `<details>`, o menu funciona com o script desligado ou falhando (RF-11), e o estado aberto é anunciado pelo próprio elemento. Em linha, quatro links não cabem a 390 px ao lado da marca.
**Trade-off.** O `<summary>` não é um `<button>`: o estilo e o anúncio dependem do navegador, conferidos com leitor de tela na conferência da página.

### ADR-12 — Os vocabulários anteriores saem

**Decisão.** Llama 3, Qwen3 e Mistral Nemo saem do catálogo, de `public/vocabularios/` e da página de licenças.
**Alternativas.** (a) Manter as versões anteriores ao lado das novas, como o cl100k_base ao lado do o200k_base.
**Porquê.** A regra do projeto é o tokenizador atual de cada modelo; o cl100k_base fica porque é outro encoding, não versão anterior do o200k_base (decisão resolvida 2 dos requisitos). Doze opções não caberiam no seletor.
**Trade-off.** Quem compara gerações de um modelo aberto perde essa comparação no site.

## Impacto no código existente

- `catalogo.js`, `adaptadores/huggingface.js`, `tokenizador.worker.js` (o adaptador `tiktoken`), `pagina.js`, `tela.js`, `index.html`, `licencas.html` e `pagina.css` mudam; os testes de cada um acompanham.
- `scripts/baixar-vocabularios.mjs` ganha os campos `compactar` e `sha256Salvo`, e o teste dele, os casos de compactação; o `copiar-dependencias.mjs` ganha as duas entradas do `gpt-tokenizer`.
- A pasta `public/vocabularios/` troca três vocabulários por quatro; o `.gitattributes` e as exclusões do Prettier e do teste de impessoalidade já cobrem a pasta inteira.
- O aviso "`public/vocabularios/` fica byte a byte" do `CLAUDE.md` passa a dizer "conteúdo idêntico ao publicado, com o hash da origem" (ADR-3), e o script de medição entra nos comandos comuns.
- O README nas duas línguas, o `docs/stack.md` e o `NOTICE` da raiz trocam os tokenizadores e citam o Claude.
- A abertura da página ganha só `menu.js`, `claude.js` e `medicao-claude.js` (poucos KB); o limite de 1,5 MB do Lighthouse não muda.

## Riscos

| Risco                                                                                 | Mitigação                                                                                                                     |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| O `tokenizer.json` do Mistral Large 4 não ser byte-level                              | o adaptador recusa com erro, e o teste de fidelidade fica vermelho na etapa do vocabulário; a decisão volta antes de seguir   |
| O compacto do Mistral Large 4 passar de 25 MiB                                        | o teste de tamanho dos arquivos servidos reprova antes do deploy                                                              |
| Ler as 200 mil linhas do `tokenizer.model` demorar no celular                         | a leitura roda no worker, com o estado de carregamento à vista; o tempo é medido na etapa do Llama 4                          |
| O `tokenizer-compat` do Qwen4 contar diferente do Qwen3.5                             | o teste de fidelidade grava os ids da referência com o próprio arquivo; a comparação com o Qwen3.5 é anotada na implementação |
| O `claude-sonnet-4-6` sair da API (não antes de 17/02/2027) e um exemplo mudar depois | a medição antiga continua válida para os textos medidos; um exemplo novo sem medição antiga tira a geração antiga do quadro   |
| A margem passar de 10%                                                                | o quadro mostra só os exemplos, pelo mesmo código; nada é refeito                                                             |
| A premissa da moldura falhar                                                          | a moldura fica gravada e é conferida à mão com dois textos de tamanho conhecido na medição                                    |
| O vocabulário do Gemma 4 (13 MB compacto) demorar a carregar no celular               | ele só baixa quando escolhido, com o tamanho à vista no card, e o carregamento já tem estado próprio (RF-05 da spec 001)      |

## Estratégia de testes

**Pontos de encaixe.** A interface onde cada teste observa o comportamento:

| Ponto                                                           | Pega                                                                                                                                                                                                    | Deixa passar                                 |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| o catálogo                                                      | as seis opções, a ordem, a família, o selo "Built with Llama", a licença de cada uma e o tamanho do download (RF-01, RF-03)                                                                             | o desenho do card                            |
| `contar` do adaptador, com o vocabulário lido do disco          | os ids iguais aos da referência para os doze textos, nos quatro vocabulários novos, e a ida e volta dos bytes, inclusive no esquema do Gemma e no adaptador `tiktoken` (RNF-04, ADR-4, ADR-5)           | o carregamento no navegador                  |
| `criarAdaptadorHuggingFace` com um `tokenizer.json` montado     | a recusa de um esquema desconhecido e a aceitação dos dois conhecidos (ADR-5)                                                                                                                           | —                                            |
| o leitor de ranks do adaptador `tiktoken`, com um texto montado | a lista de ranks, e a recusa de linha fora do formato e de rank fora de ordem (ADR-4)                                                                                                                   | —                                            |
| as funções do script de vocabulários, com `fetch` injetado      | a compactação que preserva o conteúdo e os dois hashes, e o hash errado que aborta sem gravar nada (ADR-3)                                                                                              | o download de verdade                        |
| os arquivos de `public/vocabularios/`                           | o hash de cada um contra a tabela, o tamanho abaixo de 25 MiB, o `NOTICE` do Llama 4 e a pasta só com os arquivos da tabela (RNF-03, RNF-04, ADR-10)                                                    | —                                            |
| `estadoDoClaude`                                                | os cinco estados, a igualdade exata, a estimativa, o arredondamento e o imposto (RF-05, RF-06, ADR-8, ADR-9)                                                                                            | o desenho do quadro                          |
| a medição gravada                                               | o hash de cada texto contra `exemplos.js`, o fator e a margem recalculados a partir das contagens gravadas (RF-07, ADR-8)                                                                               | se os números batem com a API                |
| a função principal de `medir-claude.mjs`, com executor injetado | a moldura descontada, os doze textos nos dois modelos, o fator, a margem e o módulo gravado (ADR-6, ADR-7)                                                                                              | a CLI de verdade                             |
| as funções de `tela.js` com o linkedom                          | o quadro do Claude em cada estado, o "≈", a nota e o texto só por `textContent` (RF-05, RF-06, RF-08 da spec 001)                                                                                       | o leiaute e o CSS                            |
| `ligarMenu` com o linkedom e um `matchMedia` injetado           | o fechamento por Esc (com o foco no `<summary>`), por link, por clique fora, por foco fora e por largura (RF-11)                                                                                        | o `<details>` sem script, que é do navegador |
| a leitura dos HTMLs                                             | os quatro links do cabeçalho e do menu, as seções novas, o rodapé, os links externos com o aviso de nova aba, uma seção de licença por vocabulário servido (RF-04, RF-08 a RF-12)                       | —                                            |
| a página servida, no navegador                                  | a comparação elemento por elemento com o desenho de referência a 390 e 1280 px, nos dois temas e em cada estado; o menu pelo teclado e com o script desligado; o axe; o 1,5 MB (RNF-03, RNF-05, RNF-06) | —                                            |

**Referência gravada.** Os ids esperados dos quatro vocabulários novos, para os doze textos, são gerados uma vez pela implementação de referência: o `tiktoken` com o `tokenizer.model` e o `O200K_PATTERN` (o `encode_ordinary`, como no código da Meta) para o Llama 4; a biblioteca `tokenizers` com o arquivo **publicado** (antes da compactação) para os outros e gravados no teste, com o comando num comentário, como na spec 001. O teste conta com o arquivo compactado: ids iguais provam que a compactação não mudou o vocabulário.

**Unidade e integração.** Unidade: `claude.js`, a medição gravada, as funções do script de vocabulários e as de `medir-claude.mjs`, `tela.js` e `menu.js`. Integração: os adaptadores com os vocabulários reais do disco. Nenhum teste chama a rede, a API da Anthropic nem a CLI `ant`.

**Testes negativos e controle positivo.** Cada teste de "não acontece" leva, no mesmo teste, o caso em que a coisa acontece:

- "Linha fora do formato no arquivo de ranks é recusada": o mesmo teste lê um arquivo bem formado.
- "Esquema desconhecido é recusado": o mesmo teste aceita os dois esquemas conhecidos.
- "O quadro não aparece com campo vazio": o mesmo teste, com os dois campos preenchidos, o encontra.
- "Texto editado não mostra a medida": o mesmo teste, com o exemplo exato, mostra.

**Vista a falhar.** Cada guarda é sabotada uma vez antes do commit: o desconto da moldura tirado, o fator trocado de idioma, a igualdade exata trocada por igualdade sem espaços nas pontas, o padrão de divisão trocado pelo do cl100k_base, o Esc sem devolver o foco e a compactação trocada por uma que perde um campo. O PR de cada etapa diz o que foi sabotado e o resultado.

## Desvios

1. **RF-10, RF-11; desenho, "Cabeçalho e menu" e "Rodapé".** A página de licenças e a 404 ganham o mesmo cabeçalho, com o menu, e o rodapé novo, decisão do mantenedor em 08/12/2026, na Etapa 1: as três páginas ficam com a mesma navegação. A de licenças traz o rodapé inteiro, com os links de "O projeto" levando à página principal; a 404 traz só a linha de base, com o aviso de marcas e "Tokenômetro · Apache-2.0", sobre o fundo da página, como na spec 001. As duas continuam sem script (RNF-02 da spec 001): nelas o menu abre e fecha pelo `<details>` e fecha pelo toque no véu, mas não pelo Esc, pelo clique fora nem pelo foco fora. Na página de licenças, o link "Licenças" do cabeçalho e do menu leva `aria-current="page"`.
2. **ADR-11; "Menu (`menu.js`)".** A classe `menu` fica no `<nav>` que envolve o `<details>`, como no desenho de referência, e não no próprio `<details>`: é o `<nav>` que some a partir de 900 px, levando junto o nome "Principal" da árvore de acessibilidade. O painel aberto tem a linha de 1 px `--instrumento-linha` também em cima e embaixo, além da que separa os links, como no desenho de referência.
3. **ADR-4; "Adaptador do Llama 4" e o layout de `vocabularios/llama-4/`.** O `tokenizer.model` é servido como `tokenizer.model.txt`, com o conteúdo byte a byte, decisão do mantenedor em 08/12/2026, na Etapa 2. A hospedagem dá o tipo pela extensão: sem uma conhecida, o arquivo sai sem `Content-Type` e sem compressão (medido no site no ar com o `LICENSE`, que não tem extensão), e o download dobraria (3,6 MB contra 1,7 MB em brotli). Com `.txt`, ele sai como `text/plain`, que a borda comprime, como o `robots.txt`. A documentação da plataforma não diz se trocar o tipo pelo `_headers` liga a compressão, e por isso essa saída foi descartada. A página de licenças e a tabela do script citam o caminho de origem, `models/llama4/tokenizer.model`.
4. **RF-06, ADR-8; "O que o quadro mostra" (modelo de dados).** A página estima o Claude no texto editado com qualquer margem, e não só até 10%: a margem medida saiu ±15%, e o mantenedor decidiu em 08/12/2026, na Etapa 5, manter a estimativa com a margem à vista no quadro ("margem ±15%") e em "O que ele não garante", em vez de mostrar que a contagem existe só nos exemplos (rodada 12 do desenho de referência). O limite sai do código, e com ele o estado `so-exemplos`: o quadro tem quatro estados (`oculto`, `medido`, `estimado` e `espera`). Foi descartado subir o limite para 20%. A margem continua calculada e gravada pelo método do RF-07.
5. **"Catálogo"; ADR-13 da spec 001.** O `bytesDownload` passa a ser medido em brotli de nível 3, e não de 4, decisão do mantenedor em 08/12/2026, na Etapa 6. A conferência do site no ar mediu a borda abaixo do nível 4 em cinco dos seis tokenizadores (de 104,0 a 108,8% do número do catálogo; o Llama 4 a 99,6%) e entre 97,2 e 98,9% do nível 3 em todos: o seletor mostrava até 8% a menos do que o visitante baixa, e passa a mostrar de 1 a 3% a mais. Os números mudam no seletor: o200k_base 1,1 MB, cl100k_base 0,5, Llama 4 1,8, Qwen4 3,5, Mistral Large 4 4,3 e Gemma 4 5,0. Foi descartado manter o nível 4, que cabia na margem de 10% da conferência. É a saída que o trade-off do ADR-13 previa: mudam só o nível do teste e os números do catálogo.

## Notas de implementação

- **Etapa 1, comparação com o desenho de referência.** Zero diferença nos 34 pares: cabeçalho, menu aberto (390 px), "Como funciona", "O que ele garante" e rodapé da página principal, e o cabeçalho e o rodapé da página de licenças e da 404; 390 e 1280 px; claro e escuro. Cada par recorta um trecho da página. No desenho de referência saíram a frase do Claude no passo 4, o item dele em "O que ele não garante" e o Google e a Anthropic no aviso de marcas, que entram nas Etapas 4 e 5. Ficam aceitas pelo mantenedor 52 diferenças de dois tipos: a distância do primeiro elemento de cada trecho até o anterior, que fica fora do recorte (acima dele, o desenho tem o sexto card e o quadro do Claude), e o fundo da linha de base da 404. Controles positivos: a borda de "O que ele não garante" com 1 px, a borda do painel do menu em outra cor, os traços do botão com 3 de espessura, o peso da licença no rodapé, a largura da marca no rodapé das licenças e o vão dos passos com 36 px reprovaram; o vão com 39 px ficou na tolerância de 1 px do comparador.
- **Etapa 1, navegador.** No Chrome 158 sem interface, o axe (WCAG 2.2 A e AA e boas práticas) não acusou violação nas três páginas, a 390 e 1280 px, nos dois temas, com o menu fechado e aberto, e nenhuma rolou na horizontal. A 390 px, o Tab chega ao botão depois da marca; Enter e Espaço abrem, o Esc fecha e devolve o foco ao botão, e o link, o toque no véu, o foco fora e a janela alargada para 1000 px fecham. Com o JavaScript desligado, o clique e o Enter abrem e fecham, e o toque no véu fecha. O NVDA 2026.3.2 anuncia "Menu, botão, recolhido", "expandido" ao abrir, a lista com 4 itens, "Código no GitHub (abre em nova aba), link" e, depois do Esc, "Menu, botão, recolhido".
- **Etapa 1, o que não estava escrito.** O `menu.js` lê e muda o atributo `open`, e não a propriedade: o navegador trata os dois igual, e o DOM dos testes só tem o atributo. O foco que sai do menu sem ir para outro elemento (a janela perde o foco) não fecha o menu. A conferência dos links para fora passou a pegar todo link com esquema, tenha ou não `target`, e não só os que já abriam em nova aba.
- **Etapa 1, testes vistos falhando.** No `menu.js`: o Esc sem devolver o foco, o Esc sem conferir a tecla, o clique em qualquer ponto do painel fechando, o clique fora sem conferir se foi dentro, o foco fora sem conferir o destino e a largura sem conferir se a consulta casa derrubaram 1 teste cada (o clique fora, 2). Na página: um link externo sem o aviso, o menu em outra ordem, o botão sem `aria-label`, outro título no passo 4, outra garantia, o item do Claude em "O que ele não garante", o Google no aviso de marcas e a coluna "O projeto" com outro título derrubaram 1 teste cada; a seção sem o `id` das garantias derrubou 6: as âncoras das três páginas, o controle das âncoras e os dois testes das garantias.
- **Etapa 2, origem e fidelidade.** O Llama 4 continua o mais novo da Meta (conferido em 08/12/2026 pela API do Hugging Face). Os três arquivos vêm de `meta-llama/llama-models`, commit `0e0b8c5`, a ponta da `main` naquele dia; o `tokenizer.model` tem 200.000 ranks, de 0 a 199.999, em ordem. Os ids do adaptador `tiktoken` saíram iguais aos do `tiktoken` 0.14.0 nos doze textos já na primeira rodada, com a ida e volta dos bytes. O e-mail conta 67 tokens em português e 61 em inglês.
- **Etapa 2, o que não estava escrito.** O `GptEncoding` sem tokens especiais recusa todo texto no `encode` padrão (o padrão dos especiais proibidos, vazio, casa com qualquer texto); o adaptador passa `disallowedSpecial` vazio, como o adaptador `openai`, e reaproveita a contagem dele. O leitor de ranks decodifica o UTF-8 com `ignoreBOM`: sem ele, o token que começa com U+FEFF perderia o caractere. O `NOTICE` entra na tabela com `fonte: "projeto"`: o script só confere o hash dele e para se o arquivo faltar ou mudar. A entrada `esm/GptEncoding.js` da cópia não muda o que é copiado (o módulo do o200k_base já o importa), mas o catálogo exige que todo módulo que ele cita seja entrada. O download do Llama 4 soma 1.728.034 bytes em brotli de nível 4: 29 KB dos 21 módulos do `gpt-tokenizer` e o resto do vocabulário. O `NOTICE` da raiz e as menções ao Llama 3 no README, no `docs/stack.md` e no `CLAUDE.md` mudaram já nesta etapa, para não descreverem o que o site deixou de servir.
- **Etapa 2, comparação com o desenho de referência.** Zero diferença no card do Llama 4, a 390 e 1280 px, nos dois temas, com o desenho de referência trocado só nos dados do card (nome, modelos, tamanho e selo) e sem o Gemma, com a grade de cinco colunas que a página ainda tem. Recortado no próprio card, o comparador não mede a caixa da raiz; recortado no seletor inteiro, as diferenças são só dos outros cards (o cl100k_base carregado no desenho e os tamanhos, que seguem o catálogo). Controles positivos: o selo antigo, o `padding` do card com 14 px e a borda do card com 2 px reprovaram.
- **Etapa 2, navegador.** No Chrome 158 sem interface, servido em localhost (sem rede e sem compressão), da escolha do Llama 4 até a contagem dos dois campos: 0,7 s a 1280 px, 0,5 s a 390 px e 0,9 s com a CPU 4 vezes mais lenta, a emulação de celular. Sem erro no console; o axe sem violação na página principal com o Llama 4 escolhido e na página de licenças com os textos abertos, a 390 e 1280 px e nos dois temas; nenhuma rolagem horizontal.
- **Etapa 2, testes vistos falhando.** O padrão de divisão do cl100k_base no lugar do o200k_base derrubou 6 testes; o rank sem conferir a ordem e a linha sem a âncora de fim, 2 cada; o decodificador sem `ignoreBOM`, o base64 inválido aceito, o arquivo vazio aceito, o arquivo do projeto tratado como os outros, o selo antigo no catálogo e a seção de licenças sem o `NOTICE`, 1 cada; todo token como bytes, 28; o `NOTICE` com outra frase e o catálogo com o vocabulário no lugar do módulo dos padrões, 2 cada; o `GptEncoding` fora das entradas da cópia, 1 no teste do catálogo.
- **Etapa 3, origem e fidelidade.** O Qwen4 e o Mistral Large 4 continuam os mais novos de cada família (conferido em 08/12/2026 pela API do Hugging Face). O Qwen4 vem de `Qwen/Qwen4-35B-A3B`, commit `c93e56b` (a ponta da `main` naquele dia; o commit só mexe nos pesos), e o Mistral Large 4, de `mistralai/Mistral-Large-4-1T-A52B`, commit `6c0166e`. Os dois são byte-level. O `tokenizer.json` do Qwen4 tem 13,3 MB publicado e 9,1 MB compacto; o do Mistral Large 4, 27,9 MB e 12,6 MB, abaixo dos 25 MiB. Os ids do adaptador saíram iguais aos da `tokenizers` 0.23.3 com o arquivo publicado nos doze textos, já na primeira rodada. Uma conferência única, fora dos testes: os ids do `tokenizer-compat` do Qwen4 são iguais aos do tokenizador principal da equipe do Qwen (o `tiktoken` 0.14.0 com o `tiktoken.model` do mesmo commit e o padrão de `tokenization_qwen4.py`) nos doze textos e em sete casos-limite (acentos decompostos, CRLF e espaços, números, emoji, ideogramas, ligaduras, espaço sem quebra), e aos do `tokenizer.json` do Qwen3.5 (`Qwen/Qwen3.5-35B-A3B`) nos doze textos: o Qwen4 conta igual ao Qwen3.5. Os dois só divergem num token de controle escrito no texto (`<think>`, `<|im_end|>`): o `tokenizer.json` o reconhece como um token, e o tokenizador principal o conta como texto. O e-mail conta 71 tokens em português e 64 em inglês no Qwen4, e 66 e 62 no Mistral Large 4.
- **Etapa 3, o que não estava escrito.** O `tokenizer.json` do Qwen4 não normaliza o texto, como o tokenizador principal; o do Qwen3 normalizava para NFC, e o teste do acento separado passou a conferir que ele conta à parte. O do Mistral Large 4 não põe o `<s>` no começo, e o teste dos tokens especiais passou a montar, sobre o mesmo vocabulário, um modelo de abertura que o poria. O download soma, em brotli de nível 4, 3.317.602 bytes no Qwen4 e 3.948.296 no Mistral Large 4. O aviso de `public/vocabularios/` do `CLAUDE.md` mudou já nesta etapa ("conteúdo idêntico ao publicado, com o hash da origem"), porque os dois `tokenizer.json` servidos são compactos; o resto daquela tarefa da Etapa 6 continua lá. O `NOTICE` da raiz, os READMEs e o `docs/stack.md` também mudaram nesta etapa.
- **Etapa 3, comparação com o desenho de referência.** Zero diferença nos cards do Qwen4 e do Mistral Large 4, a 390 e 1280 px, nos dois temas (8 pares), com o desenho de referência trocado só nos dados dos cards e sem o Gemma, como na Etapa 2. Recortado no seletor inteiro, as diferenças são só do card do cl100k_base, carregado no desenho. Controles positivos: outro texto de modelos no card do Qwen4 e, no seletor inteiro, a borda dos cards com 2 px reprovaram.
- **Etapa 3, navegador.** No Chrome sem interface, servido em localhost (sem rede e sem compressão), da escolha até a contagem dos dois campos com o e-mail: Qwen4 em 0,9 s a 1280 px e 1,1 s a 390 px; Mistral Large 4 em 1,1 s e 1,2 s; com a CPU da página 4 vezes mais lenta, 1,3 s e 1,4 s. Sem erro no console; o axe sem violação na página principal com o Mistral Large 4 escolhido e na página de licenças com os textos abertos, a 390 e 1280 px e nos dois temas; nenhuma rolagem horizontal. A 390 px, o nome da licença da Mistral quebra em duas linhas na placa da página de licenças.
- **Etapa 3, testes vistos falhando.** O `tokenizer.json` do Mistral Large 4 sem `compactar` derrubou 2 testes; o do Qwen4 pela raiz do repositório, 1; a licença da Mistral sem o aviso de atribuição, 2; o adaptador com os tokens especiais, 1; o adaptador normalizando para NFC, 1; o Mistral Large 4 contado com o vocabulário do Qwen4, 14; o catálogo com outro texto de modelos, 1; a página de licenças citando outro commit, 1.
- **Etapa 4, origem e fidelidade.** O Gemma 4 continua o mais novo do Google (conferido em 08/12/2026 pela API do Hugging Face: nenhum Gemma 5 publicado). O `tokenizer.json` vem de `google/gemma-4-E2B-it`, commit `4adf157`, sem aceite, com 32,2 MB publicado e 13,6 MB compacto, abaixo dos 25 MiB; a Apache-2.0, de `google-deepmind/gemma` no GitHub, commit `19e2a13`, a ponta da `main` naquele dia. O arquivo declara o esquema do design: normalizador `Replace` do espaço por "▁", pré-tokenizador `Split` no espaço (`MergedWithPrevious`), decodificador `Sequence` com `Replace`, `ByteFallback` e `Fuse`, e o BPE com `byte_fallback` e os 256 tokens `<0xNN>`. Os ids do adaptador saíram iguais aos da `tokenizers` 0.23.3 com o arquivo publicado nos doze textos, já na primeira rodada. O e-mail conta 70 tokens em português e 65 em inglês.
- **Etapa 4, o que não estava escrito.** O esquema do Gemma é reconhecido com estas regras: o normalizador é só o `Replace` do espaço por "▁"; o pré-tokenizador é um `Split` que guarda o trecho dividido (o `Removed` o tiraria do texto); o decodificador é uma sequência só de `Replace`, `ByteFallback` e `Fuse`, com um único `Replace`, o de "▁" por espaço. Assim, o esquema clássico do SentencePiece, que põe um "▁" no começo (`Prepend` ou `Metaspace`) e o tira na volta (`Strip`), é recusado: a ida e volta dos bytes ganharia um espaço. O "▁" escrito pelo visitante volta como espaço, como no decodificador do próprio Gemma, porque o vocabulário não distingue os dois; a contagem não muda. O texto `<0x41>` escrito no campo é contado como texto, e não como o token de byte. O 🧾 é um token inteiro no Gemma 4; o teste dos tokens de byte usa o ꙮ (U+A66E), que sai em três. A exceção do adaptador passou a nomear os dois esquemas; o visitante continua vendo o motivo fixo de hoje. A seção do Gemma 4 na página de licenças tem duas linhas de origem, a do vocabulário e a da licença, cada uma com o commit. O aviso de marcas diz "o Google", e o teste do rodapé passou a montar o artigo de cada empresa. O download soma 4.628.952 bytes em brotli de nível 4: 12 KB da biblioteca e o resto do vocabulário.
- **Etapa 4, comparação com o desenho de referência.** Zero diferença no card do Gemma 4, a 390 e 1280 px, nos dois temas (4 pares), com o desenho de referência trocado só nos dados dos cards e a grade de três colunas dele. Recortado no seletor inteiro (4 pares), as diferenças são só do card do cl100k_base, carregado no desenho, como nas Etapas 2 e 3. Controles positivos: a grade com cinco colunas, no seletor inteiro, e outro texto de modelos no card do Gemma 4 reprovaram.
- **Etapa 4, navegador.** No Chrome sem interface, servido em localhost (sem rede e sem compressão), da escolha do Gemma 4 até a contagem dos dois campos com o e-mail: 1,1 s a 1280 e a 390 px, e 1,3 s com a CPU da página 4 vezes mais lenta. Sem erro no console; o axe sem violação na página principal com o Gemma 4 escolhido e na página de licenças com os textos abertos, a 390 e 1280 px e nos dois temas; nenhuma rolagem horizontal.
- **Etapa 4, testes vistos falhando.** Cada regra do esquema do Gemma desligada derrubou 1 teste: o normalizador, o tipo `Split`, o comportamento que guarda o texto, as etapas permitidas no decodificador, o `Replace` único, o `Replace` de "▁" por espaço e o `ByteFallback` (o tipo `Split` e o `Replace` de "▁" sobreviveram à primeira rodada e ganharam um caso cada). O token de byte lido como texto derrubou 2; o "▁" sem voltar a espaço, 15; os vocabulários byte-level convertidos pelo esquema do Gemma, 26, e o Gemma pelo byte-level, 27. No resto: outra família no catálogo, outro commit do vocabulário ou da licença na página de licenças, "a Google" no aviso de marcas e outro nome de licença na tabela derrubaram 1 cada; o `tokenizer.json` do Gemma 4 sem `compactar`, 3.
- **Etapa 5, a medição.** Em 08/12/2026, com a CLI `ant` 2.17.0: o `claude-opus-5-5` (Claude 4.7 em diante) com moldura de 8 tokens e fator 1,6706 em português e 1,4632 em inglês; o `claude-sonnet-4-6` (Claude até 4.6) com moldura de 7 e fator 1,3199 e 1,1035. A moldura foi conferida à mão: "a b c d" e "a b c d e f g h" deram 4 e 8 tokens além dela, nos dois modelos. A margem saiu ±15%: os piores erros do "deixa um de fora" são a conversa (−14,9% em inglês no Sonnet 4.6, −11,7% no Opus 5.5), o código (+12,9% em português no Opus 5.5) e o tutorial (−12,5% em português no Opus 5.5). O e-mail mede 121 e 92 tokens no Opus 5.5 e 90 e 65 no Sonnet 4.6.
- **Etapa 5, o que não estava escrito.** A data da medição sai do dia local de quem mede, e não do dia em UTC, que a partir das 21h no Brasil já é o seguinte. O estado `espera` (texto editado antes de o o200k_base carregar) mostra o título e a situação, sem as gerações, e a nota "A estimativa aparece quando o o200k_base terminar de carregar."; o desenho de referência não tem esse estado. Uma geração sem a medida do exemplo nos campos fica de fora do quadro medido. O `o200k_base` é contado no script pelo mesmo adaptador da página, para o fator valer para o número que ela mostra. O script, os testes e a página usam a mesma `estimar`.
- **Etapa 5, comparação com o desenho de referência.** Zero diferença no quadro do Claude, medido e estimado, a 390 e 1280 px, nos dois temas (16 pares: o quadro pelos filhos e a seção dos exemplos, que mede a caixa dele), com o desenho de referência trocado só nos dados: os números medidos, a data, a margem, as estimativas e as larguras das barras. Na página, o estado estimado sai do e-mail com "Marina" trocado por "Paula" nos dois campos, que mantém as contagens do o200k_base (69 e 61). No passo 4 e em "O que ele não garante" (8 pares), os textos são iguais, e a única diferença é a distância até o elemento anterior, fora do recorte, como na Etapa 1. Controles positivos: o respiro do quadro com 14 px, a largura de uma barra e uma palavra da nota reprovaram.
- **Etapa 5, navegador.** No Chrome sem interface, servido em localhost: o quadro medido com o e-mail ao abrir, a estimativa com um espaço a mais num campo, o quadro escondido com um campo vazio e a medida de novo com outro exemplo e outro tokenizador escolhido. Sem erro no console; o axe sem violação a 390 e 1280 px, nos dois temas; nenhuma rolagem horizontal. A árvore de acessibilidade traz a situação, o nome de cada geração, o imposto e os números, sem as barras.
- **Etapa 5, testes vistos falhando.** No script: o desconto da moldura tirado, o fator trocado de idioma, o arredondamento da margem sem tirar o resto do ponto flutuante, a moldura sem o "−1" (2 testes), a mensagem sem JSON (3) e a data em UTC derrubaram 1 teste cada, salvo onde está o número. No `claude.js`: a igualdade exata trocada pela igualdade sem espaços nas pontas, o fator trocado de idioma, o quadro escondido só com os dois campos vazios, a geração sem a medida mostrada com zero e um limite de 10% recolocado (2) derrubaram 1 cada. No `tela.js`: os números estimados sem o "≈" e as gerações visíveis sem números, 1 cada. Na medição gravada, uma contagem mudada à mão, 1. Na página, outra data em "O que ele não garante" e o aviso de marcas sem a Anthropic, 1 cada.
- **Etapa 6, comparação com o desenho de referência.** Zero diferença na página inteira, a 390 e 1280 px, nos dois temas, nos estados pronto, menu aberto (só a 390 px), estimado, vazio, erro, carregando e limite (26 pares), com o desenho de referência trocado só nos dados (os cards das Etapas 2 a 4, os tamanhos do nível 3, os números do Claude e o erro no Llama 4) e a borda da `textarea` preenchida aceita, como na spec 001. A primeira rodada achou uma diferença de desenho: o desenho de referência escondia o quadro do Claude nos estados carregando e erro, e a página o mostra, medido, porque só o campo vazio o esconde (RF-05, estado `oculto`). O mantenedor decidiu em 08/12/2026 pela página, e o desenho de referência ganhou a rodada 13. Controle positivo: os tamanhos do nível 4 no desenho de referência deram 3 diferenças por par.
- **Etapa 6, navegador.** No Chrome sem interface: o axe (WCAG 2.2 A e AA) sem violação a 390 e 1280 px, nos dois temas, com o e-mail e com o texto editado, e nenhuma rolagem horizontal. A abertura do site no ar, até o o200k_base contar o e-mail, transfere 1,17 MB nas duas larguras, com a rede do worker. Em localhost (sem rede e sem compressão), da escolha até a contagem dos dois campos com o e-mail: cl100k_base em 0,2 s, Llama 4 em 0,6 s, Qwen4 e Mistral Large 4 em 0,8 s e Gemma 4 em 1,2 s, a 1280 px; contagens PT e EN de 83 e 62, 67 e 61, 71 e 64, 66 e 62 e 70 e 65. Sem erro no console.
- **Etapa 6, tamanhos no ar.** Em brotli, servido pela borda em 08/12/2026: o200k_base 1.049.662 bytes, cl100k_base 467.033, Llama 4 1.720.947, Qwen4 3.450.060, Mistral Large 4 4.211.535 e Gemma 4 4.944.296 (desvio 5).
- **Etapa 6, testes vistos falhando.** O nível do teste do catálogo de volta a 4, com os números do nível 3 no catálogo, derrubou os 6 testes de tamanho.
