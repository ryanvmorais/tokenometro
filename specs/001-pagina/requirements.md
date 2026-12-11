---
feature: A página do Tokenômetro (tokens em português e inglês, imposto do português, exemplos e licenças)
status: concluído
date: 2026-12-07
related: []
origin: concepção
---

# 001 — A página

## Contexto e problema

Quem usa um modelo de IA por API paga por token, e o limite de contexto também é contado em tokens. Os tokenizadores foram treinados com muito mais texto em inglês do que em português, então a mesma ideia escrita em português vira mais tokens: custa mais e cabe menos no contexto. Quase ninguém que usa essas APIs sabe disso, e as ferramentas que mostram tokens são em inglês e olham um texto de cada vez. As que comparam idiomas são de pesquisa e não deixam o visitante testar o próprio texto.

Hoje o repositório tem só a fundação: a cópia das bibliotecas de tokenização para `public/vendor/`, o portão de qualidade e o CI. Não há página.

Esta spec cria a página: o visitante escreve ou cola um texto em português e o mesmo texto em inglês, escolhe um tokenizador e vê os dois textos quebrados em tokens, a contagem de cada um e quanto o português custa a mais. Tudo roda no navegador.

## Objetivos

- Mostrar, token por token, como um tokenizador quebra o mesmo texto em português e em inglês.
- Dizer em números quanto o português custa a mais, em tokens e em espaço no limite de contexto.
- Cobrir os tokenizadores da OpenAI e os de modelos abertos de uso comum.
- Oferecer exemplos prontos, para quem chega sem um texto em mãos.
- Cumprir as obrigações das licenças dos vocabulários servidos.
- Garantir que nenhum texto do visitante saia do navegador.

## Não-objetivos

- Preços por modelo, a contagem do Claude e números medidos num corpus de exemplos: ficam para a spec 002.
- Tradução automática: o visitante escreve os dois textos, porque traduzir mandaria o texto para fora do navegador.
- Link para compartilhar o texto: poria o texto na URL.
- Histórico, texto guardado entre visitas e envio de arquivo.
- Funcionar offline (PWA).
- Página em inglês: a interface é só em português.
- Mostrar tokens coloridos de vários tokenizadores ao mesmo tempo: o visitante escolhe um, e os outros aparecem só na tabela-resumo.

## Personas

- **Quem programa com API de IA.** Como pessoa que paga a API por token, quero ver quantos tokens o meu prompt em português gasta a mais do que o mesmo prompt em inglês, para decidir em que idioma escrever e quanto reservar de contexto.
- **Quem está aprendendo sobre IA.** Como estudante, quero ver um texto quebrado em tokens, com as palavras partidas à mostra, para entender o que é um token e por que o idioma muda a conta.

## Requisitos funcionais

### Entrada de texto

### RF-01 — Mostrar dois campos de texto, um em português e um em inglês

- **Given** a página aberta, com um tokenizador carregado
  **When** o visitante escreve ou cola um texto no campo em português
  **Then** a contagem de tokens e de caracteres desse campo se atualiza sem nenhum botão.
- **Given** o mesmo estado
  **When** o visitante escreve no campo em inglês
  **Then** a contagem do campo em inglês se atualiza e a do português não muda.
- **Given** um campo vazio
  **When** a página mostra as contagens
  **Then** o campo vazio aparece com 0 tokens e 0 caracteres.

### RF-02 — Limitar cada campo a 10.000 caracteres

- **Given** um campo com menos de 10.000 caracteres
  **When** o visitante cola um texto que faria o campo passar de 10.000
  **Then** o campo fica com os primeiros 10.000 caracteres e a página avisa quantos caracteres ficaram de fora.
- **Given** um campo com 10.000 caracteres
  **When** o visitante tenta digitar mais
  **Then** o campo não aceita o caractere novo e o aviso do limite aparece.

### Tokenizadores

### RF-03 — Oferecer cinco tokenizadores, cada um com os modelos que o usam

**Superseded by** 003-modelos-atuais, RF-01.

- **Given** a página aberta
  **When** o visitante abre o seletor de tokenizador
  **Then** vê o200k_base (GPT-4o, GPT-4.1 e GPT-5), cl100k_base (GPT-4 e GPT-3.5), Llama 3, Qwen3 e Mistral Nemo, cada um com os modelos que o usam e o tamanho do download.
- **Given** um tokenizador carregado
  **When** o visitante o escolhe
  **Then** os dois campos são quebrados em tokens por ele.

### RF-04 — Abrir a página com o o200k_base carregado

- **Given** um visitante que acaba de chegar
  **When** a página abre
  **Then** o o200k_base começa a carregar sem nenhuma ação, a área de contagem mostra que ele está carregando e, quando termina, os campos passam a ser contados por ele.
- **Given** o carregamento ainda em curso
  **When** o visitante escreve num campo
  **Then** o texto fica no campo e é contado assim que o carregamento termina.

### RF-05 — Carregar os outros tokenizadores só quando escolhidos

- **Given** um tokenizador ainda não carregado
  **When** o visitante o escolhe no seletor
  **Then** a página baixa o vocabulário dele, mostra que está carregando e, ao terminar, conta os dois campos com ele.
- **Given** uma falha no download ou na leitura do vocabulário
  **When** o carregamento termina com erro
  **Then** a página diz que o tokenizador não carregou, oferece tentar de novo e não mostra contagem de outro tokenizador como se fosse dele.
- **Given** um tokenizador já carregado nesta visita
  **When** o visitante volta a escolhê-lo
  **Then** a página o usa sem baixar o vocabulário de novo.

### Visualização dos tokens

### RF-06 — Mostrar cada texto quebrado em tokens coloridos

- **Given** um campo com texto e um tokenizador carregado
  **When** a página mostra os tokens desse campo
  **Then** cada token aparece como um bloco, na ordem do texto, com cores alternadas e uma separação visível que não depende só da cor.
- **Given** os blocos de um campo
  **When** o texto de cada bloco é juntado na ordem
  **Then** o resultado é o texto do campo, sem perda nem acréscimo.

### RF-07 — Mostrar o texto legível de cada token

- **Given** um token que o tokenizador guarda em forma de bytes (um espaço, um acento, uma letra fora do ASCII)
  **When** a página mostra esse token
  **Then** o bloco mostra o texto que ele representa, não a forma interna do vocabulário.
- **Given** um caractere que o tokenizador parte em mais de um token (um emoji, por exemplo)
  **When** a página mostra esses tokens
  **Then** cada pedaço aparece marcado como parte de um caractere, e o caractere inteiro continua legível no conjunto.
- **Given** um texto com espaços, quebras de linha e tabulações
  **When** a página mostra os tokens
  **Then** esses caracteres ficam visíveis no bloco onde estão.

### RF-08 — Tratar o texto do visitante como texto, nunca como marcação

- **Given** um campo com um texto que contém marcação HTML ou um `<script>`
  **When** a página mostra os tokens desse campo
  **Then** a marcação aparece como texto, letra por letra, e nada dela é interpretado nem executado.

### Comparação

### RF-09 — Mostrar o imposto do português

- **Given** os dois campos com texto e um tokenizador carregado, com o português usando mais tokens
  **When** a página mostra a comparação
  **Then** mostra "o português usa X% mais tokens" e "o mesmo limite de contexto guarda Y% menos texto em português", com X = (tokens PT ÷ tokens EN − 1) × 100 e Y = (1 − tokens EN ÷ tokens PT) × 100.
- **Given** o português usando menos tokens que o inglês
  **When** a página mostra a comparação
  **Then** as duas frases dizem o contrário ("menos tokens", "mais texto"), com os mesmos cálculos.
- **Given** os dois campos com o mesmo número de tokens
  **When** a página mostra a comparação
  **Then** diz que os dois textos usam o mesmo número de tokens.
- **Given** um dos campos vazio
  **When** a página mostra a área de comparação
  **Then** não mostra porcentagem e diz que a comparação precisa dos dois textos.

### RF-10 — Mostrar uma tabela-resumo com os tokenizadores já carregados

- **Given** dois ou mais tokenizadores carregados nesta visita e os dois campos com texto
  **When** a página mostra a tabela-resumo
  **Then** cada tokenizador carregado tem uma linha com os tokens em português, os tokens em inglês e o imposto do português.
- **Given** a tabela visível
  **When** o visitante muda o texto de um campo
  **Then** todas as linhas se atualizam.
- **Given** um tokenizador que não foi carregado
  **When** a página mostra a tabela
  **Then** ele não aparece nela.

### Exemplos

### RF-11 — Oferecer seis exemplos prontos em português e inglês

- **Given** a página aberta
  **When** o visitante vê a lista de exemplos
  **Then** encontra seis pares: e-mail de trabalho, prompt para IA, código comentado, cláusula de contrato, conversa informal e trecho de tutorial.
- **Given** qualquer texto nos campos
  **When** o visitante escolhe um exemplo
  **Then** o campo em português recebe a versão em português do exemplo, o campo em inglês recebe a versão em inglês, e as contagens se atualizam.

### Licenças

### RF-12 — Publicar uma página de licenças

- **Given** a página principal
  **When** o visitante segue o link de licenças no rodapé
  **Then** chega a uma página com a licença de cada biblioteca e de cada vocabulário servidos pelo site, com o contrato completo e a política de uso aceitável de cada vocabulário que os exige.

### RF-13 — Mostrar o selo exigido pela licença do Llama 3

**Superseded by** 003-modelos-atuais, RF-03.

- **Given** a página principal
  **When** a opção Llama 3 aparece no seletor
  **Then** o selo que a licença do Llama 3 exige aparece visível junto dela, com o texto exato da licença.

### Explicação

### RF-15 — Explicar o que é um token e por que o português gasta mais

**Superseded by** 003-modelos-atuais, RF-08.

- **Given** a página principal
  **When** o visitante chega à seção "Como funciona", pelo link do cabeçalho ou rolando a página
  **Then** lê, em poucas linhas, o que é um token, por que o mesmo texto em português gera mais tokens que em inglês e o que a página faz com o texto dele (nada sai do navegador).
- **Given** a mesma seção
  **When** o visitante vê o exemplo de palavra partida
  **Then** vê uma palavra em português e a mesma em inglês quebradas em tokens por um tokenizador real, com o mesmo desenho dos blocos de token da página.

### Testes

### RF-14 — Suíte de testes sem rede

- **Given** a suíte rodando sem acesso à rede
  **When** os testes da spec rodam
  **Then** cobrem: o cálculo do imposto, inclusive os casos de mais, menos, igual e campo vazio; o texto legível de cada token, inclusive o caractere partido em mais de um token; o limite de 10.000 caracteres; a fidelidade de cada tokenizador contra a implementação de referência (RNF-04); e o texto com marcação mostrado como texto (RF-08).

## Requisitos não funcionais

### RNF-01 — O texto do visitante não sai do navegador

A página não envia o texto dos campos em nenhuma requisição, não o grava em nenhum armazenamento do navegador (`localStorage`, `sessionStorage`, IndexedDB, cookies, cache) e não o escreve em nenhum log. As únicas requisições da página buscam arquivos estáticos do próprio site.

### RNF-02 — Só a própria origem

A página declara uma Content Security Policy que só permite scripts, workers, estilos, fontes, imagens e conexões da própria origem, sem `unsafe-inline` nem `unsafe-eval`. Nenhum script, fonte, imagem ou serviço de terceiros é carregado.

### RNF-03 — A página continua respondendo enquanto conta

A página continua aceitando digitação enquanto um vocabulário baixa ou carrega. Com um tokenizador carregado e 10.000 caracteres num campo, a contagem se atualiza em até 300 ms depois que o visitante para de digitar, num computador de mesa comum.

### RNF-04 — Fidelidade à implementação de referência

Os ids que cada tokenizador devolve são iguais aos da implementação de referência: o `tiktoken` para o o200k_base e o cl100k_base, a biblioteca `tokenizers` com o `tokenizer.json` publicado para os modelos abertos. A contagem não inclui os tokens especiais que alguns tokenizadores acrescentam por padrão (o de início de texto, por exemplo).

### RNF-05 — Abertura leve

A abertura da página, com o código e o o200k_base, transfere no máximo 1,5 MB comprimidos. Os vocabulários dos outros tokenizadores só são baixados quando escolhidos (RF-05).

### RNF-06 — Acessibilidade

A página atende à WCAG 2.2 nível AA: tudo funciona pelo teclado, os blocos de token se distinguem sem depender só da cor, as contagens e a comparação são anunciadas por leitor de tela quando mudam, e o leiaute funciona de 390 px a 1280 px de largura, no tema claro e no escuro, que segue a preferência do sistema.

### RNF-07 — Navegadores

A página funciona nas duas versões mais recentes do Chrome, Edge, Firefox e Safari, no computador e no celular.

## Perguntas em aberto

1. **O Gemma 3 entra nesta spec?** O tokenizador do Gemma 3 é o mesmo do Gemini 2.0, o que o torna o único jeito de mostrar, no navegador, como o Gemini quebra um texto. O repositório oficial exige cadastro, e a cópia sem cadastro (`onnx-community/gemma-3-1b-it-ONNX`) tem tamanho diferente. O Gemma 3 entra se ficar provado que as duas cópias têm o mesmo vocabulário; sem essa prova, fica fora desta spec.

## Decisões resolvidas

Travadas na revisão dos requisitos (2026-12-07):

1. Cinco tokenizadores: o200k_base, cl100k_base, Llama 3, Qwen3 e Mistral Nemo (RF-03). O Gemma 3 depende da pergunta em aberto 1.
2. O visitante escreve os dois textos; não há tradução automática (RF-01).
3. Tokens coloridos de um tokenizador por vez, mais uma tabela-resumo com os já carregados (RF-06, RF-10).
4. O o200k_base abre carregado; os outros carregam quando escolhidos, com o tamanho à vista (RF-04, RF-05).
5. O imposto no limite de contexto é dito em proporção, sem tamanho de contexto de um modelo concreto (RF-09).
6. Seis exemplos escritos para o projeto, nos tipos do RF-11.
7. 10.000 caracteres por campo (RF-02).
8. Interface só em português.
9. Licenças numa página própria, com link no rodapé, e o selo do Llama 3 junto da opção dele (RF-12, RF-13).
10. Fora desta spec: link de compartilhar, PWA, histórico e envio de arquivo.
11. A página tem uma seção "Como funciona" com a explicação do token e um exemplo de palavra partida (RF-15), acrescentada na revisão do desenho (2026-12-07).

## Adendo (2026-12-11): faixa que apresenta o produto

> Status do adendo: concluído (2026-12-11). O texto acima fica como está.

**Contexto do adendo.** A faixa grafite é a primeira coisa que o visitante vê. Hoje ela tem o sobretítulo "Tokens · português × inglês", o título "Quanto o português pesa no medidor da IA" e uma abertura que pede para escrever o mesmo texto nos dois idiomas. O mostrador e as barras mostram a contagem do exemplo carregado. A faixa, porém, não diz o que a ferramenta é, não diz por que o número importa a quem usa IA e não diz de que texto vem o número na tela. Também não oferece um caminho até a ferramenta, que começa abaixo dela. A descrição da página para buscadores e redes repete a abertura antiga.

**Objetivos do adendo.**

- Dizer, na primeira tela, o que a ferramenta é (um contador de tokens) e o que ela mostra a quem a usa.
- Levar o visitante à ferramenta por um botão, e à explicação por outro.
- Dizer de que texto e de que tokenizador vêm os números da faixa.
- Pôr na primeira tela a garantia de que o texto não sai do navegador (RNF-01).

**Não-objetivos do adendo.**

- O mostrador, as barras, a frase do imposto, os estados da faixa e o cálculo (RF-09) ficam como estão.
- O `<title>` da página fica como está: ele já diz que a página é um contador de tokens que roda no navegador.
- As outras seções da página, a página de licenças e a imagem social ficam como estão.

**Personas do adendo.** As da spec, mais uma: **quem chega por uma busca ou por um link compartilhado sem saber o que é token.** Como visitante de primeira vez, quero entender em poucos segundos o que a página faz e por que me interessa, para decidir se desço até a ferramenta.

### RF-16 — Apresentar a ferramenta na faixa

- **Given** a página aberta
  **When** a faixa aparece
  **Then** a coluna do texto mostra, nesta ordem: o sobretítulo "Contador de tokens"; o título "Descubra quanto seu texto em português gasta a mais na IA."; a abertura "Compara o mesmo texto em português e em inglês nos tokenizadores do GPT-5, do Llama 4, do Qwen4, do Mistral e do Gemma 4, com estimativa para o Claude, e mostra token por token onde o português gasta mais."; os botões do RF-17; a linha "Roda no seu navegador: nada do que você cola sai daqui · Sem cadastro · Código aberto, Apache-2.0"; e a comparação, com a legenda do RF-18.
- **Given** a faixa em qualquer largura de 390 a 1280 px
  **When** o título quebra em mais de uma linha
  **Then** "a mais na IA." fica inteiro na última linha.

### RF-17 — Levar à ferramenta e à explicação

- **Given** a faixa
  **When** o visitante aciona "Testar com meu texto"
  **Then** a página desce até o bloco do campo em português, com o rótulo e o campo à vista, sem pôr o cursor no campo e sem mudar o texto dele.
- **Given** a faixa
  **When** o visitante aciona "Como funciona"
  **Then** a página desce até a seção "Como funciona".
- **Given** o JavaScript desligado
  **When** o visitante aciona qualquer um dos dois
  **Then** a página desce do mesmo jeito: os dois são links para um ponto da própria página.

### RF-18 — Dizer de onde vêm os números da faixa

- **Given** os dois campos com o texto de um exemplo, caractere por caractere, e o tokenizador escolhido com a leitura pronta
  **When** a faixa mostra a comparação
  **Then** a legenda acima das barras diz "Exemplo: ‹nome do exemplo› · ‹nome do tokenizador›", como "Exemplo: E-mail · o200k_base".
- **Given** os dois campos com texto, ao menos um deles diferente do texto de qualquer exemplo, e a leitura pronta
  **When** a faixa mostra a comparação
  **Then** a legenda diz "Seu texto · ‹nome do tokenizador›".
- **Given** a legenda à vista
  **When** o visitante troca de exemplo, de tokenizador ou edita um dos campos
  **Then** a legenda passa a dizer o exemplo e o tokenizador da leitura nova.
- **Given** um campo vazio, o vocabulário carregando ou a falha de carregamento
  **When** a faixa aparece sem leitura
  **Then** a legenda fica vazia.
- **Given** um leitor de tela
  **When** chega às barras da comparação
  **Then** o grupo se chama "Tokens nos dois idiomas" em todos os estados, e a legenda diz de onde vem o texto.

### RF-19 — Descrever a página para buscadores e redes

- **Given** a página publicada
  **When** um buscador ou uma rede lê a descrição dela
  **Then** a `description` e o `og:description` dizem "Contador de tokens: compare o mesmo texto em português e em inglês e veja quanto o português gasta a mais no GPT, no Llama e no Gemma. Roda no seu navegador."

### RNF-08 — A legenda não muda a altura da faixa

Na mesma largura, a linha da legenda ocupa a mesma altura com e sem texto. Assim, a faixa não muda de altura quando a legenda aparece (o vocabulário terminou de carregar) ou some (o visitante esvaziou um campo), e o conteúdo abaixo dela não pula.

### Decisões resolvidas do adendo

Travadas na revisão dos requisitos do adendo (2026-12-11):

1. Sobretítulo, título e abertura do RF-16, escolhidos no desenho de referência da faixa. Foram descartados dois títulos: "Seu texto em português gasta mais tokens que em inglês?", porque a pergunta deixa a resposta para o mostrador e pede mais leitura; e "Veja quantos tokens seu texto gasta no GPT, no Claude e no Llama.", porque perde o português, que é o que distingue a ferramenta, e ocupa quatro linhas no desktop.
2. A legenda leva só o nome do tokenizador, como a legenda do mostrador ("a mais em português · o200k_base"). Os modelos de cada tokenizador ficam nos cartões do seletor, e a legenda cabe numa linha no celular com qualquer um deles.
3. O texto conta como exemplo quando os dois campos são iguais, caractere por caractere, aos de um exemplo: o mesmo critério do quadro do Claude (spec 003). Editar e voltar ao texto exato do exemplo traz de volta "Exemplo: …".
4. Sem leitura, a legenda fica vazia em vez de dizer o estado, que o mostrador já diz ("Livre", "Aguarde", "Falha").
5. "Testar com meu texto" é um link para o bloco do campo em português, sem foco no campo: o campo começa com o texto do exemplo, e o foco convidaria a digitar no meio dele.
6. O grupo das barras tem nome fixo para o leitor de tela, e quem diz a origem do texto é a legenda.
7. A descrição para buscadores e redes muda junto com a faixa; o `<title>` fica.

### RF-20 — Testes do adendo

- **Given** a suíte rodando sem acesso à rede
  **When** os testes do adendo rodam
  **Then** cobrem: os textos da faixa e a ordem deles (RF-16); os dois links e o destino de cada um, que precisa existir na página (RF-17); a legenda com o exemplo, com o texto editado, com a troca de tokenizador e vazia sem leitura, e o nome fixo do grupo das barras (RF-18); a descrição para buscadores e redes (RF-19); e a legenda vazia com a mesma altura da preenchida (RNF-08).

## Adendo (2026-12-11): ajustes de leiaute das seções

> Status do adendo: concluído (2026-12-11). O texto acima fica como está.

Este adendo reúne os ajustes de leiaute das seções da página abaixo da faixa. Cada ajuste entra como uma parte, com contexto, requisitos, decisões e testes próprios, e a numeração dos RF continua a da spec. As personas são as da spec.

### Parte 1 — O selo do Llama alinhado aos textos do cartão

**Contexto.** Cada cartão do seletor é uma grade de duas colunas: o rádio na primeira, e a família, o nome e a linha de apoio na segunda, um embaixo do outro. No cartão do Llama 4, o selo "Built with Llama" (RF-03 da spec 003) ocupa a largura toda da linha de baixo. Ele começa embaixo do rádio, à esquerda dos textos, e quebra a linha vertical que a família, o nome e o apoio formam.

**Objetivo.** Pôr o selo na coluna dos textos do cartão, começando na mesma linha vertical da família, do nome e do apoio.

**Não-objetivos.**

- O texto do selo, a borda e o lugar dele no cartão (a linha de baixo) ficam como estão (RF-03 da spec 003).
- O selo da página de licenças, os outros cartões e o resto do seletor ficam como estão.
- O que o leitor de tela lê no cartão não muda: a ordem das partes é a mesma.

#### RF-21 — Alinhar o selo aos textos do cartão

- **Given** a página em qualquer largura de 390 a 1280 px, nos temas claro e escuro
  **When** a opção Llama 4 aparece no seletor
  **Then** o selo "Built with Llama" fica na linha de baixo do cartão e começa na mesma linha vertical da família, do nome e da linha de apoio, à direita do rádio.
- **Given** o selo na coluna dos textos
  **When** o cartão do Llama 4 aparece
  **Then** o cartão tem a mesma altura que tinha com o selo na largura toda, e o selo não quebra de linha.

#### Decisões resolvidas da parte 1

Travadas no desenho de referência da parte 1 (2026-12-11):

1. O selo vai para a coluna dos textos, na mesma linha de baixo. Foi descartado o selo na largura toda, como estava: começando embaixo do rádio, ele fica fora da linha dos textos do cartão.

#### RF-22 — Testes da parte 1

- **Given** a suíte rodando sem acesso à rede
  **When** os testes da parte 1 rodam
  **Then** cobrem o selo na coluna dos textos do cartão (RF-21).

### Parte 2 — A seção do Claude abaixo da tabela

**Contexto.** O quadro do Claude (RF-05 e RF-06 da spec 003) fica dentro de "Exemplos", entre os botões e os dois campos. Quem escolhe um exemplo encontra um bloco sobre outro modelo antes de ver os campos e os tokens, e o quadro parece um detalhe dos exemplos, não um resultado. Ele também some quando um campo está vazio. Ao lado, o topo de "Tokenizadores carregados" é o único da página com título e apoio na mesma linha no desktop, e o apoio diz até onde vai a barra sem dizer o que ela mede.

**Objetivo.** Dar ao Claude uma seção própria, logo abaixo da tabela dos carregados, que explica por que ele está à parte, o que é medido e o que é estimado, e como ler as barras; e alinhar o topo da tabela ao resto da página.

**Não-objetivos.**

- Os números, as gerações, a situação ("medido pela API da Anthropic em …" ou "estimativa no seu navegador · margem ±…") e as barras do quadro ficam como estão (RF-05 a RF-07 da spec 003).
- A tabela em si (colunas, linhas, barra do imposto) fica como está.
- O menu e o rodapé não ganham link para a seção.
- "O que ele não garante" fica como está.

#### RF-23 — Mostrar o Claude numa seção própria abaixo da tabela

- **Given** a página em qualquer largura de 390 a 1280 px, nos temas claro e escuro
  **When** ela abre
  **Then** uma seção com o título "Claude" fica logo abaixo de "Tokenizadores carregados" e antes de "Como funciona", e "Exemplos" tem só o título e os botões.
- **Given** a seção do Claude
  **When** o visitante a lê
  **Then** ela explica, em três itens com rótulo, por que o Claude está à parte ("Por que à parte"), o que é medido e o que é estimado ("Medido ou estimado") e como ler as barras ("Como ler"), um embaixo do outro no celular e lado a lado no desktop.
- **Given** os dois campos com texto
  **When** a página mostra o quadro do Claude dentro da seção
  **Then** o quadro começa pela situação, sem repetir o nome "Claude", e o leitor de tela o lê dentro da seção "Claude".

#### RF-24 — Manter a seção à vista com um campo vazio

Substitui, no quadro do Claude, o terceiro cenário do RF-05 da spec 003 (o quadro some com um campo vazio) e a explicação do texto editado no RF-06 de lá.

- **Given** um dos campos vazio
  **When** a página mostra os tokens
  **Then** a seção do Claude continua à vista, com o título e os três itens, e no lugar do quadro diz "Escolha um exemplo ou escreva nos dois campos para ver a contagem do Claude."
- **Given** os dois campos com um texto editado e o o200k_base carregado
  **When** a página mostra a estimativa
  **Then** o quadro não tem nota abaixo das gerações: a explicação está nos itens da seção.
- **Given** um texto editado com o o200k_base sem carregar
  **When** a página mostra o quadro
  **Then** a nota de espera continua como está.

#### RF-25 — Apontar o passo 4 de "Como funciona" para a seção

- **Given** o passo 4 de "Como funciona"
  **When** o visitante o lê
  **Then** a última frase diz que o Claude, que não publica o tokenizador, tem uma seção à parte, e "uma seção à parte" é um link para a seção do Claude.

#### RF-26 — Pôr o apoio da tabela embaixo do título

- **Given** a página em qualquer largura de 390 a 1280 px
  **When** a seção "Tokenizadores carregados" aparece
  **Then** o texto de apoio fica embaixo do título, com no máximo 70 caracteres por linha, e diz que a tabela traz os tokenizadores escolhidos nesta visita, contando o mesmo par de textos, e que a barra mostra o imposto do português, de 0 a +50%.

#### Decisões resolvidas da parte 2

Travadas no desenho de referência da parte 2 (2026-12-11):

1. A seção fica abaixo da tabela dos carregados. Foi descartado manter o quadro abaixo dos botões de exemplo: perto do que o mede, mas no meio do caminho entre o exemplo e os tokens.
2. A explicação são três itens com rótulo. Foi descartado um parágrafo de apoio só: no celular, eram 8 linhas seguidas.
3. A seção fica à vista com um campo vazio, com uma frase no lugar do quadro, como a tabela já faz. Foi descartado esconder a seção: um título que aparece e some atrapalha quem navega por títulos.
4. A nota do texto editado sai, porque o item "Medido ou estimado" diz o mesmo. A margem não entra no texto dos itens: ela já está na situação do quadro e muda a cada medição.
5. O apoio da tabela fica embaixo do título também no desktop. Foi descartado o apoio numa linha só, com uns 130 caracteres.

#### RF-27 — Testes da parte 2

- **Given** a suíte rodando sem acesso à rede
  **When** os testes da parte 2 rodam
  **Then** cobrem: a seção do Claude depois da tabela, com o título, os três itens e o quadro sem nome próprio, e "Exemplos" sem o quadro (RF-23); a frase no lugar do quadro com um campo vazio, o quadro sem nota no texto editado e com a nota de espera (RF-24); o passo 4 com o link para a seção, que precisa existir na página (RF-25); e o apoio da tabela embaixo do título, com o texto novo (RF-26).

### Parte 3 — Os textos de "Como funciona" e "O que ele garante"

**Contexto.** Os textos de "Como funciona" e de "O que ele garante" (RF-08 e RF-09 da spec 003) foram escritos antes da seção do Claude e não acompanharam a página. O passo 1 não diz que a página abre com o o200k_base carregado nem que cada tokenizador carregado entra na tabela. O passo 2 não diz que cada campo aceita até 10.000 caracteres (RF-02). O passo 3 diz que palavra comum vira um token só, e o exemplo logo abaixo parte "trabalhando", palavra comum em português, em três. O passo 4 não diz por que o imposto importa a quem usa um modelo. Nas garantias, a página fala em "API da Anthropic" sem dizer que o texto do visitante não vai para ela, e o título "Os números são os dos modelos" vale para os seis tokenizadores, não para a estimativa do Claude. "O que ele não garante" não diz que o imposto depende da tradução nem que um modelo novo pode trocar o tokenizador.

**Objetivo.** Rever os textos das duas seções para que digam o que a página faz hoje, sem mudar o leiaute.

**Não-objetivos.**

- O leiaute, as classes e o CSS das duas seções ficam como estão: os quatro passos, as quatro garantias e o quadro "O que ele não garante".
- Os títulos dos passos, a palavra partida do passo 3 e os links do passo 4 e da garantia do código ficam como estão.
- O menu e o rodapé ficam como estão.

#### RF-28 — Dizer em "Como funciona" o que a página faz hoje

Substitui, no passo 4, o texto do RF-25 da parte 2: o link continua o mesmo.

- **Given** o passo 1 de "Como funciona"
  **When** o visitante o lê
  **Then** fica sabendo que a página abre com o o200k_base, que escolher outro tokenizador baixa o vocabulário dele deste site, uma vez por visita, que daí em diante o corte acontece no navegador e que cada tokenizador carregado entra na tabela.
- **Given** o passo 2
  **When** o visitante o lê
  **Then** fica sabendo que cada campo aceita até 10.000 caracteres e que o que passar disso fica de fora, com um aviso, além do que o passo já diz sobre a tradução e os seis exemplos.
- **Given** o passo 3, com "trabalhando" partido em três tokens e "working" em um
  **When** o visitante o lê
  **Then** a regra diz que a palavra que o tokenizador viu muito vira um token só e a que ele viu pouco é partida em vários, mesmo sendo comum em português.
- **Given** o passo 4
  **When** o visitante o lê
  **Then** fica sabendo que mais tokens custam mais e ocupam mais do limite que o modelo lê de uma vez, e a última frase diz que o Claude não publica o tokenizador e, por isso, tem uma seção à parte, com "uma seção à parte" num link para a seção do Claude.

#### RF-29 — Dizer em "O que ele garante" o que vale também para o Claude

- **Given** a garantia "Seu texto não sai do navegador"
  **When** o visitante a lê
  **Then** fica sabendo que o texto também não vai para o Claude: a API foi usada antes, só nos seis exemplos, e a estimativa do texto dele é calculada no navegador.
- **Given** a segunda garantia
  **When** o visitante a lê
  **Then** o título é "Os vocabulários são os publicados", e o texto diz que o Claude é a exceção, com um link para a seção dele.
- **Given** a garantia do código aberto
  **When** o visitante a lê
  **Then** fica sabendo que vocabulários e bibliotecas seguem a licença de cada autor e que o texto completo de todas está na página de licenças.
- **Given** "O que ele não garante"
  **When** o visitante o lê
  **Then** encontra quatro itens: a estimativa do Claude, com a margem e a data da medição, como hoje; que a comparação depende da tradução, porque uma versão em inglês mais curta ou mais longa muda o imposto; que os números valem para a versão de cada vocabulário, porque um modelo novo pode trocar o tokenizador, como o Claude fez na 4.7; e que token não é preço, como hoje.

#### Decisões resolvidas da parte 3

Travadas no desenho de referência da parte 3 (2026-12-11):

1. O passo 3 troca "palavra comum" e "palavra rara" pelo que o tokenizador viu muito ou pouco. Foi descartado manter a regra: o exemplo logo abaixo a contradiz.
2. O passo 4 diz por que o imposto importa (custo e limite). Foram descartadas a frase sobre a tabela, que o passo 1 já diz, e "em porcentagem", que o mostrador já mostra. Também foi descartado juntar o motivo à leitura do mostrador numa frase só: ganhava uma linha no celular e deixava vago o que custa mais.
3. A segunda garantia muda de título, porque a estimativa do Claude não é um número do modelo. O texto continua falando dos seis tokenizadores.
4. Os dois itens novos de "O que ele não garante" são limites da comparação, não promessas: nenhum diz que algo vai mudar.

#### RF-30 — Testes da parte 3

- **Given** a suíte rodando sem acesso à rede
  **When** os testes da parte 3 rodam
  **Then** cobrem: os textos dos quatro passos, com o link do passo 4 para a seção do Claude, que precisa existir na página (RF-28); os títulos das quatro garantias, os links da segunda (para a seção do Claude) e da quarta (para o código e para as licenças), e os quatro itens de "O que ele não garante", com a margem e a data da medição gravada (RF-29).

### Parte 4 — O rodapé

**Contexto.** O rodapé (RF-10 da spec 003) lista cinco ferramentas em "Outras ferramentas", uma a mais que os quatro links de "O projeto", e as duas colunas terminam em alturas diferentes. A frase da marca ocupa três linhas, com "a mais." sozinho na última. O aviso de marcas nomeia as seis empresas, e a lista precisa mudar a cada tokenizador novo. A linha de base repete "Tokenômetro", que está em destaque na marca logo acima. No celular, o aviso e a licença ficam um embaixo do outro com 8 px entre eles e parecem um parágrafo só.

**Objetivo.** Enxugar o rodapé nas três páginas, sem mudar o leiaute.

**Não-objetivos.**

- A marca, os títulos das colunas, os links de "O projeto" e o leiaute das colunas ficam como estão.
- No desktop, o aviso e a licença continuam na mesma linha, com a mesma distância.
- O menu e as seções acima do rodapé ficam como estão.

#### RF-31 — Enxugar os textos e as ferramentas do rodapé

Substitui, no rodapé, o texto do RF-10 da spec 003: a frase da marca, as ferramentas, o aviso de marcas e a linha da licença.

- **Given** a coluna "Outras ferramentas", na página principal e na de licenças
  **When** o visitante a lê
  **Then** encontra quatro links, FalhaViva, WebVigil, MailVigil e TLSVigil, nessa ordem, e as duas colunas de links têm o mesmo número de itens.
- **Given** a frase da marca, na página principal e na de licenças
  **When** o visitante a lê
  **Then** lê "Mostra como a IA parte um texto em tokens e quanto o português custa a mais que o inglês."
- **Given** a linha de base, nas três páginas
  **When** o visitante a lê
  **Then** o aviso diz "Os nomes dos modelos e das empresas são marcas dos seus proprietários. O Tokenômetro não tem vínculo com nenhuma delas.", e a licença diz "Código aberto · Apache-2.0".

#### RF-32 — Separar o aviso da licença no celular

- **Given** uma tela em que o aviso e a licença não cabem na mesma linha
  **When** a linha de base quebra
  **Then** a licença fica 16 px abaixo do aviso (eram 8), nas três páginas.
- **Given** uma tela em que os dois cabem na mesma linha
  **When** a página aparece
  **Then** a distância entre eles continua a de hoje.

#### Decisões resolvidas da parte 4

Travadas no desenho de referência da parte 4 (2026-12-11):

1. Sai o DMARC Fácil, decisão do mantenedor: com quatro ferramentas, as duas colunas terminam juntas.
2. A frase da marca troca "os modelos de IA partem" por "a IA parte" e "em português e em inglês" por "a mais que o inglês": cabe em duas linhas a 390 e a 1280 px, sem palavra sozinha.
3. O aviso de marcas troca a lista das empresas por "nenhuma delas". Foi descartado manter a lista: ela muda a cada tokenizador novo e não protege mais que a forma geral. "Donos" vira "proprietários", o termo usual nesse tipo de aviso.
4. A licença troca "Tokenômetro" por "Código aberto", que diz o que a licença cobre.
5. A distância vem do `gap` da linha de base, que só vale quando ela quebra: no desktop nada muda.

#### RF-33 — Testes da parte 4

- **Given** a suíte rodando sem acesso à rede
  **When** os testes da parte 4 rodam
  **Then** cobrem: os quatro links de "Outras ferramentas" na página principal e na de licenças, com o endereço de cada um; a frase da marca nas duas; o texto inteiro do aviso e da licença nas três páginas (RF-31); e o `gap` de 16 px por 24 px do `.rodape-base` no `css/pagina.css` (RF-32).
