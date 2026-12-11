---
feature: A página do Tokenômetro (tokens em português e inglês, imposto do português, exemplos e licenças)
status: concluído
date: 2026-12-07
related:
  - 001-pagina/requirements.md
  - 001-pagina/design.md
origin: concepção
---

# 001 — A página — Tasks

O portão de qualidade de cada etapa é:

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
```

Cada teste novo é visto falhando uma vez antes do commit, com a sabotagem registrada no PR (como manda o `specs/README.md`). "Igual ao desenho de referência" significa comparado por medida com o desenho de referência da seção "Desenho" do `design.md`, que fica fora do repositório: com os mesmos dados, a 390 e 1280 px e nos dois temas, até zero diferença. Uma diferença que não dá para tirar só fica se o mantenedor a aceitar, com o motivo registrado.

## Etapa 0 — Preparação

Bloqueada por: nenhuma.

- [x] `eslint.config.mjs` e `test/lint-dom.test.js`: barrar `localStorage`, `sessionStorage`, `indexedDB` e `document.cookie` em `public/**`. Cada nome tem um caso que reprova e um controle positivo fora de `public/**` que passa. — RNF-01, ADR-9
- [x] `eslint.config.mjs`: os arquivos `*.worker.js` de `public/**` passam a usar `globals.worker`, com as mesmas proibições da página. — ADR-4, ADR-9
- [x] `package.json` e `scripts/copiar-dependencias.mjs`: instalar `@fontsource-variable/chivo` e `@fontsource-variable/chivo-mono` em versão exata, já fora da espera de 7 dias. Pôr as duas em `DEPENDENCIAS`, só com os `woff2` `latin` e `latin-ext` normais e a licença. Se o script exigir entrada JS, aceitar dependência só de extras, com teste. — ADR-14
- [x] `package.json`: instalar `linkedom` em `devDependencies`, com um teste mínimo que monta um documento. — ADR-6
- [x] Portão de qualidade: Prettier, ESLint e `tsc` verdes; 142 testes, 142 passaram.

## Etapa 1 — O o200k_base de ponta a ponta

Bloqueada por: Etapa 0.

Entrega: a página abre, carrega o `o200k_base` sozinha e mostra os dois textos do exemplo do e-mail em tokens, com o mostrador, a comparação e a frase do imposto.

- [x] `public/js/imposto.js` e `test/imposto.test.js`: `calcularImposto` e `fraseDoImposto`, com os casos de mais, menos, igual, campo vazio e "menos de 1%". — RF-09, ADR-11
- [x] `public/js/limite.js` e `test/limite.test.js`: `limitarTexto`, com o corte em 10.000 pontos de código, a conta do que ficou de fora e o emoji na fronteira. — RF-02
- [x] `public/js/pedacos.js` e `test/pedacos.test.js`: `pedacosLegiveis`. Testar o texto legível, o caractere partido em vários tokens, espaço, quebra de linha e tabulação, e a junção que refaz o texto. — RF-06, RF-07, ADR-5
- [x] `public/js/exemplos.js`: os seis pares do design, como dados. — RF-11, ADR-12
- [x] `public/js/adaptadores/openai.js` e `test/adaptadores.test.js`:
  - `contar` com o `gpt-tokenizer`, devolvendo bytes e fronteiras;
  - os ids dos doze textos dos exemplos, gravados a partir do `tiktoken`, com o comando num comentário;
  - a ida e volta dos bytes.

  — RNF-04, ADR-2, RF-14

- [x] `public/js/catalogo.js` e `test/catalogo.test.js`:
  - a entrada do `o200k_base`;
  - endereços só do próprio site;
  - `bytesDownload` conferido contra o arquivo comprimido no nível do ADR-13.

  — RF-03, RNF-01, ADR-13

- [x] `public/js/mensagens.js`, `public/js/tokenizador.worker.js` e `test/mensagens.test.js`: o protocolo `carregar` / `carregado` / `erro` / `contar` / `contagem`, testado com um adaptador de mentira. Nenhuma mensagem de erro leva o texto do visitante. — RF-04, ADR-4
- [x] `public/js/tela.js` e `test/tela.test.js`:
  - `desenharTokens`, `desenharMostrador` e `desenharComparacao`, testadas com o linkedom;
  - a marcação (`<script>`, `<img onerror>`) vira texto, com o controle positivo por `innerHTML`;
  - o pedaço parcial fica marcado;
  - o ponteiro e as barras ficam presos à escala, com o valor real no número.

  — RF-06, RF-07, RF-08, ADR-15

- [x] `public/js/pagina.js`:
  - o `o200k_base` abre sozinho;
  - os campos são contados 150 ms depois da última mudança;
  - o `seq` descarta resposta velha;
  - o texto digitado durante o carregamento é contado ao fim;
  - o aviso de limite aparece;
  - a frase e as contagens ficam em `aria-live`.

  — RF-01, RF-02, RF-04, ADR-10, RNF-03, RNF-06

- [x] `public/index.html` e `public/css/pagina.css`:
  - os blocos transpostos do desenho de referência: cabeçalho, faixa, campos com os tokens, "Como funciona" e rodapé;
  - as variáveis dos dois temas por `prefers-color-scheme`;
  - o `@font-face` de Chivo e Chivo Mono;
  - a CSP em `<meta>`;
  - o rodapé mostra só "Código no GitHub", sem o hash do commit (desvio 7 do `design.md`).

  — RF-01, RF-15, RNF-02, RNF-06, ADR-8, ADR-14

- [x] `test/paginas.test.js`: o `index.html` tem a CSP do design e nenhum endereço externo. O controle positivo é um HTML montado com uma URL de fora, que reprova. — RNF-01, RNF-02, ADR-8
- [x] Os blocos desta etapa iguais ao desenho de referência, a 390 e 1280 px, nos dois temas, elemento por elemento, nos estados pronto, carregando, vazio e limite. — RF-01, RF-02, RF-04, RF-06, RF-09, RF-15
- [x] Portão de qualidade.

## Etapa 2 — Seletor, exemplos e tabela com os dois da OpenAI

Bloqueada por: Etapa 1.

Entrega: o visitante escolhe entre o `o200k_base` e o `cl100k_base`, troca de exemplo e vê a tabela dos carregados.

- [x] `public/js/catalogo.js` e o teste: a entrada do `cl100k_base`, com o `bytesDownload` conferido. — RF-03, ADR-13
- [x] `test/adaptadores.test.js`: os ids de referência do `cl100k_base` para os doze textos. — RNF-04, RF-14
- [x] `public/js/tela.js` e o teste: `desenharSeletor`, com a família, os modelos, o estado e o tamanho de cada opção. — RF-03
- [x] `public/js/tela.js` e o teste: `desenharTabela`, com PT, EN, PT ÷ EN e imposto, só para os carregados. O controle positivo é o mesmo tokenizador, depois de carregado, aparecendo na tabela. — RF-10, ADR-11, ADR-15
- [x] `public/js/pagina.js`:
  - o worker nasce quando o tokenizador é escolhido;
  - o carregamento aparece no seletor;
  - um erro mostra "Tentar de novo" e não usa a contagem de outro tokenizador;
  - voltar a um tokenizador já carregado não baixa de novo;
  - todos os carregados contam os dois campos.

  — RF-03, RF-05, RF-10, ADR-4

- [x] `public/js/pagina.js`: os seis botões de exemplo preenchem os dois campos e marcam `aria-pressed`. — RF-11
- [x] `public/index.html` e `public/css/pagina.css`: o seletor, os exemplos e a tabela, transpostos do desenho de referência, com a linha própria da barra no celular. — RF-03, RF-10, RF-11
- [x] O seletor, os exemplos e a tabela iguais ao desenho de referência, a 390 e 1280 px, nos dois temas, elemento por elemento, nos estados pronto e erro. — RF-03, RF-05, RF-10, RF-11
- [x] Portão de qualidade: Prettier, ESLint e `tsc` verdes; 299 testes, 299 passaram.

## Etapa 3 — Os modelos abertos

Bloqueada por: Etapa 2.

Entrega: o Llama 3, o Qwen3 e o Mistral Nemo carregam sob demanda, com o selo do Llama 3. A página principal fica completa.

- [x] `scripts/baixar-vocabularios.mjs` e `test/vocabularios.test.js`:
  - a tabela com repositório, commit, arquivo, SHA-256 e licença;
  - o teste usa um `fetch` injetado e cobre o caso de hash errado, que aborta sem gravar;
  - rodar de novo com os arquivos certos não muda nada.

  — ADR-7, RF-14

- [x] `package.json` e `public/vocabularios/`: o script `vocabularios:baixar`, rodado uma vez. Os arquivos ficam versionados, com o `LICENSE` de cada pasta e a política de uso aceitável do Llama 3. — ADR-7, RF-12
- [x] `test/vocabularios.test.js`: o SHA-256 de cada arquivo versionado bate com a tabela do script, e a licença está ao lado. — ADR-7
- [x] `public/js/adaptadores/huggingface.js` e `test/adaptadores.test.js`:
  - `contar` com `add_special_tokens: false`;
  - os bytes de cada token pelo esquema declarado no `tokenizer.json`;
  - os ids dos doze textos, gravados a partir da biblioteca `tokenizers`;
  - a ida e volta dos bytes nos três vocabulários.

  — RNF-04, ADR-3, ADR-5, RF-14

- [x] `public/js/catalogo.js` e o teste:
  - as três entradas, com o `bytesDownload` conferido;
  - o selo do Llama 3 com o texto exato "Built with Meta Llama 3";
  - a licença de cada uma.

  — RF-03, RF-13, ADR-13

- [x] `public/js/tela.js` e o teste: o selo aparece só junto da opção do Llama 3. — RF-13
- [x] `NOTICE`: os vocabulários e as fontes servidos, com as licenças. — RF-12
- [x] A memória com os cinco tokenizadores carregados, medida num celular de verdade. Se passar do aceitável, a mitigação dos Riscos do design. — ADR-4
- [x] A página inteira igual ao desenho de referência, a 390 e 1280 px, nos dois temas, elemento por elemento, nos estados pronto, carregando, vazio, erro e limite. — RF-01 a RF-11, RF-13, RF-15, RNF-06
- [x] Portão de qualidade: Prettier, ESLint e `tsc` verdes; 415 testes, 415 passaram.

## Etapa 4 — Página de licenças

Bloqueada por: Etapa 3.

Entrega: a página de licenças, ligada pelo cabeçalho e pelo rodapé.

- [x] O desenho da página de licenças fechado num desenho de referência, a 390 e 1280 px, nos dois temas, antes de qualquer código dela. — RF-12
- [x] `public/licencas.html`: uma seção por biblioteca, vocabulário e fonte servidos, com a licença completa; o contrato e a política de uso aceitável do Llama 3; a CSP em `<meta>`. — RF-12, RNF-02, ADR-8
- [x] `test/paginas.test.js`:
  - o `licencas.html` tem a CSP e nenhum endereço externo;
  - cada entrada do catálogo e cada fonte tem a sua seção.

  — RF-12, RNF-02

- [x] A página de licenças igual ao desenho de referência, a 390 e 1280 px, nos dois temas, elemento por elemento. — RF-12
- [x] Portão de qualidade.

## Etapa 5 — Conferência final e documentação

Bloqueada por: Etapa 3, Etapa 4.

Entrega: os requisitos não funcionais medidos na página servida e a documentação em dia.

- [x] Medir, com 10.000 caracteres num campo, o tempo entre a última tecla e a contagem nova, num computador de mesa comum (até 300 ms). — RNF-03
- [x] Medir o que a abertura transfere comprimido (até 1,5 MB). Se passar, a saída do ADR-1. — RNF-05, ADR-1
- [x] Conferir as duas páginas pelo teclado, com o axe e com um leitor de tela. Os anúncios da contagem e do imposto devem soar ao mudar. — RNF-06
- [x] Conferir no Chrome, no Edge e no Firefox do computador, nas versões atuais. Conferir também a 360 e 430 px. — RNF-07, RNF-06
- [x] `public/favicon.svg`, `public/apple-touch-icon.png` e a imagem social, transpostos do desenho de referência; no `index.html`, no `licencas.html` e no `404.html`, o `<link rel="icon">` e o `apple-touch-icon`, e no `index.html` o `og:*` e o `twitter:card`. `test/paginas.test.js` confere que cada arquivo citado existe. — desvio 8 do `design.md`
- [x] `public/404.html` e a seção dela em `public/css/pagina.css`: sem script, com a CSP em `<meta>` e os caminhos a partir da raiz. `test/paginas.test.js` confere a CSP, a ausência de script e os recursos. — desvio 8 do `design.md`, RNF-02
- [x] A 404 igual ao desenho de referência, a 390 e 1280 px, nos dois temas, elemento por elemento. — desvio 8 do `design.md`
- [x] `README.md` e `README.en.md`: a seção "O que ele faz". `docs/stack.md`: linkedom, Web Workers e as fontes. `CLAUDE.md`: o estado atual. — RF-11, ADR-6, ADR-14
- [x] Portão de qualidade: Prettier, ESLint e `tsc` limpos; 443 testes passando.

## Adendo (2026-12-11): faixa que apresenta o produto

> Status do adendo: concluído (2026-12-11). O texto acima fica como está.

O portão de qualidade é o mesmo do começo deste arquivo. "Igual ao desenho de referência" vale aqui para o desenho do adendo, na seção "Desenho do adendo" do `design.md`: os mesmos dados (o e-mail; o e-mail com " Obrigado." no fim do português; o português apagado), a 390 e 1280 px, até zero diferença.

## Etapa 6 — A legenda das barras

Bloqueada por: nenhuma.

Entrega: na faixa de hoje, a legenda que diz de que exemplo e de que tokenizador vêm os números, vazia sem leitura, sem mudar a altura da faixa.

- [x] `public/index.html`: `<p class="legenda-exemplo"></p>` como primeira linha da `.comparacao`, e o grupo das barras chamado "Tokens nos dois idiomas". — RF-18
- [x] `public/css/pagina.css`, bloco 5: a `.legenda-exemplo` (`--fs-apoio`, `--instrumento-apoio`, `min-height: 1.5em`) e o `<b>` dela (`--sobre-faixa`, 700). — RNF-08, ADR-17
- [x] `public/js/tela.js`: o campo `exemplo` no `EstadoDaFaixa`; o `desenharFaixa` escreve a legenda com `createElement` e `textContent` e a deixa sem filhos sem leitura. — RF-18, ADR-16
- [x] `public/js/pagina.js`: o `desenharAbertura` passa o nome do exemplo achado pela `exemploDosCampos`, ou `null`. — RF-18, ADR-16
- [x] `test/tela.test.js`: a legenda com o exemplo, com o texto do visitante e com outro tokenizador; o nome no `<b>`; a legenda refeita ao trocar de estado; sem filhos em vazio, carregando e erro, com o controle positivo da mesma faixa pronta. — RF-18, RF-20
- [x] `test/paginas.test.js`: a legenda vazia na carga e o nome fixo do grupo; a regra `min-height` da `.legenda-exemplo` lida do `pagina.css`, com o controle da mesma folha sem a regra, que reprova. — RF-18, RNF-08, RF-20
- [x] No navegador: com o exemplo, editado, de volta ao texto exato do exemplo, com outro tokenizador e com um campo vazio, a legenda acompanha e a faixa mantém a altura. — RF-18, RNF-08, ADR-16
- [x] Portão de qualidade: Prettier, ESLint e `tsc` limpos; 741 testes passando.

## Etapa 7 — O texto e os botões da faixa

Bloqueada por: Etapa 6.

Entrega: a faixa inteira do desenho do adendo, com os dois botões levando à ferramenta e à explicação, a descrição nova para buscadores e redes, e a documentação em dia.

- [x] `public/index.html`: na coluna do texto da faixa, o sobretítulo, o título com o `span.junto`, a abertura, as `.chamadas` com os dois links e a `.linha-fina`, na ordem do RF-16; o `id="texto-pt"` na `section` do campo em português. — RF-16, RF-17, ADR-18
- [x] `public/index.html`: a `description` e o `og:description` com o texto do RF-19. — RF-19
- [x] `public/css/pagina.css`, bloco 5: o `.junto`, as `.chamadas`, os dois botões (com o fundo sob o ponteiro e a largura abaixo e a partir de 900 px) e a `.linha-fina`, com os valores do desenho do adendo. A largura a partir de 900 px fica no bloco 11, com o resto do desktop. — RF-16, RF-17
- [x] `test/paginas.test.js`: os textos da faixa e a ordem deles, o `span.junto`, os dois links e o destino de cada um, e as duas descrições. O teste de âncoras que já existe confere que os destinos existem. — RF-16, RF-17, RF-19, RF-20
- [x] A faixa igual ao desenho de referência do adendo, a 390 e 1280 px, nos três estados no tema claro e no estado exemplo no escuro, elemento por elemento, com a mesma altura nos três estados: zero diferença nos 8 pares; a faixa com 1.059 e 712 px. — RF-16, RF-18, RNF-08
- [x] No navegador: Tab e Enter nos dois links, também com o JavaScript desligado; o axe sem violação a 390 e 1280 px, nos dois temas; a 360 e 430 px, sem rolagem lateral nem texto cortado. — RF-17, RNF-06
- [x] `README.md` e `README.en.md`, `CLAUDE.md` e `docs/stack.md`: acompanhar a faixa nova onde a descrevem. O `docs/stack.md` não descreve a faixa e fica como está.
- [x] Fechar o adendo: o status do adendo como concluído nos três arquivos, e a spec de volta a `concluído` no frontmatter e no roadmap do `specs/README.md`.
- [x] Portão de qualidade: Prettier, ESLint e `tsc` limpos; 745 testes passando.

## Adendo (2026-12-11): ajustes de leiaute das seções

> Status do adendo: concluído (2026-12-11). O texto acima fica como está.

O portão de qualidade é o mesmo do começo deste arquivo. Cada parte do adendo tem as suas etapas. "Igual ao desenho de referência" vale para o desenho da parte, na seção dela no `design.md`: os mesmos dados, a 390 e 1280 px, nos dois temas, até zero diferença.

## Etapa 8 — O selo na coluna dos textos (parte 1)

Bloqueada por: nenhuma.

Entrega: o cartão do Llama 4 com o selo alinhado à família, ao nome e ao apoio, com a mesma altura de antes.

- [x] `test/paginas.test.js`, no bloco do `css/pagina.css`: o `.selo` com `grid-column: 2`, o `.opcao` com duas colunas e o `.opcao input` com `grid-row: span 4`, visto falhando com a regra de hoje (`'1 / -1' !== '2'`). — RF-22, ADR-19
- [x] `public/css/pagina.css`: o `.selo` com `grid-column: 2` e o comentário da regra em dia. — RF-21, ADR-19
- [x] O seletor igual ao desenho de referência da parte 1, a 390 e 1280 px, nos dois temas, elemento por elemento, com o cartão do Llama 4 na mesma altura de antes; a 360 e 430 px, sem rolagem lateral nem selo quebrado. — RF-21 — Zero diferença nos 4 pares (27 elementos cada); o controle com o selo na largura toda reprova os 4. O cartão do Llama 4 mede 358 × 139 e 368 × 118 px, como antes; a 360 e 430 px, 328 × 139 e 398 × 118, sem rolagem lateral, com o selo numa linha. O axe no seletor não acusa nada.
- [x] Portão: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`.

## Etapa 9 — A seção do Claude abaixo da tabela (parte 2)

Bloqueada por: nenhuma.

Entrega: o Claude numa seção própria, logo abaixo de "Tokenizadores carregados", sempre à vista, com a explicação em três itens; o passo 4 apontando para ela; e o apoio da tabela embaixo do título.

- [x] `test/tela.test.js`, no bloco de `desenharClaude`: a função recebe a seção; no estado oculto, a frase à vista e o quadro escondido; nos outros, o contrário; o estimado sem nota; a espera com a nota. Visto falhando com a função de hoje. — RF-24, RF-27, ADR-21 — Os 4 testes que olham a frase e a nota falharam com a função de hoje (a frase ficava à vista com o quadro, e o estimado trazia a nota).
- [x] `test/paginas.test.js`: a seção `.claude#claude` depois de `.resumo` e antes de `.como`, com o `h2` "Claude", os três itens com os textos, a frase à vista e o quadro escondido, sem `h3`, sem `role` e sem `aria-labelledby`; "Exemplos" sem `.claude-quadro`; o passo 4 terminando em "tem uma seção à parte." com o link para `#claude`, que existe; o apoio da tabela com o texto novo; no `css/pagina.css`, a área `claude` nas duas grades, os itens em três colunas no bloco de 900 px, a `.resumo-topo` sem `flex` nesse bloco e o `max-width: 70ch` do `.resumo-apoio`. No lugar dos testes do quadro abaixo dos exemplos e do passo 4 antigo. Visto falhando com a página de hoje. — RF-23, RF-25, RF-26, RF-27, ADR-20, ADR-22 — Os 10 falharam com a página e a folha de hoje.
- [x] `public/js/tela.js` e `public/js/pagina.js`: `desenharClaude(secao, estado)` alterna o quadro e a frase, `notaDoClaude` sem o estimado, e `pagina.js` passa a seção. — RF-24, ADR-21
- [x] `public/index.html`: o quadro sai de "Exemplos"; a seção nova depois da tabela, com o comentário de cabeçalho; o passo 4 com o link; o apoio da tabela. — RF-23, RF-25, RF-26
- [x] `public/css/pagina.css`: as áreas da grade, as regras da seção e dos itens, sem a `.claude-nome`; o topo da tabela em grade no desktop e o apoio com `max-width: 70ch`. — RF-23, RF-26, ADR-20, ADR-22
- [x] A página igual ao desenho de referência da parte 2, a 390 e 1280 px: medido nos dois temas, estimado e vazio no tema claro, elemento por elemento, da seção "Exemplos" à seção do Claude; a 360 e 430 px, sem rolagem lateral; o link do passo 4 rola até a seção; o axe na seção e na tabela sem falha. — RF-23 a RF-26 — Zero diferença nos 8 pares (62 elementos a 390 px, 68 a 1280 px, 24 no vazio), sem aceitas; o controle com o vão dos itens e uma barra mudados reprova os 8. A 360, 390, 430 e 1280 px, nos dois temas, sem rolagem lateral; os itens com 3 linhas (4 a 360 px); o link do passo 4 leva a `#claude`; o axe na seção, na tabela e em "Como funciona" não acusa nada.
- [x] `specs/003-modelos-atuais/requirements.md`: o RF-05 e o RF-06 apontam para esta parte; `CLAUDE.md`: o "Estado atual" com a seção abaixo da tabela. — RF-23, RF-24
- [x] Portão de qualidade: Prettier, ESLint e `tsc` limpos; 755 testes passando.

## Etapa 10 — Os textos de "Como funciona" e "O que ele garante" (parte 3)

Bloqueada por: nenhuma.

Entrega: as duas seções com os textos do desenho da parte 3, no mesmo leiaute, e o README com o título novo da segunda garantia.

- [x] `test/paginas.test.js`: o texto inteiro de cada passo de "Como funciona", com o limite vindo do `LIMITE` e o passo 4 terminando no link para `#claude`, que existe; os títulos das quatro garantias, o texto da primeira, da segunda e da quarta, com o link da segunda para `#claude` e os da quarta para o código e para as licenças; os quatro itens de "O que ele não garante", com a margem e a data da `MEDICAO_CLAUDE`. No lugar do teste dos títulos das garantias e do teste do passo 4 da parte 2. Visto falhando com a página de hoje. — RF-28, RF-29, RF-30, ADR-23 — Os 4 testes de texto falharam com a página de hoje. O do link do passo 4, que já passava, falhou com o link tirado, com um elemento depois dele e com a seção sem o `id`; o dos links das garantias, com a segunda apontando para outra seção. O teste confere o texto da terceira garantia também, que o desenho mudou.
- [x] `public/index.html`: os textos dos quatro passos e das garantias, o título "Os vocabulários são os publicados", o link da segunda garantia e os quatro itens de "O que ele não garante". — RF-28, RF-29
- [x] As duas seções iguais ao desenho de referência da parte 3, a 390 e 1280 px, nos dois temas, elemento por elemento; a 360 e 430 px, sem rolagem lateral; os dois links para `#claude` levam à seção; o axe nas duas seções sem falha. — RF-28, RF-29 — Zero diferença nos 4 pares (49 elementos a 390 px, 48 a 1280 px), sem aceitas; o controle com o vão das garantias e a margem de um passo mudados reprova os 4. A 360, 390, 430 e 1280 px, nos dois temas, sem rolagem lateral; o passo 4 com 8 linhas a 390 px e 5 a 1280 px; os dois links levam a `#claude`, com o topo da seção em 0; o axe nas duas seções não acusa nada.
- [x] `specs/003-modelos-atuais/requirements.md`: o RF-08 e o RF-09 apontam para esta parte; `README.md` e `README.en.md`: a segunda garantia com o título novo. — RF-29
- [x] Portão de qualidade: Prettier, ESLint e `tsc` limpos; 757 testes passando.

## Etapa 11 — O rodapé (parte 4)

Bloqueada por: nenhuma.

Entrega: o rodapé das três páginas com quatro ferramentas, a frase da marca, o aviso de marcas e a licença do desenho da parte 4, e, no celular, a licença afastada do aviso.

- [x] `test/paginas.test.js`: os quatro links de "Outras ferramentas", com os endereços, no `index.html` e no `licencas.html`; a frase da marca nos dois; o texto inteiro do aviso e da licença nas três páginas; o `.rodape-base` com `gap: 16px 24px` no `css/pagina.css`. No lugar do teste que monta a lista de empresas pelo `CATALOGO` e da contagem de cinco ferramentas. Visto falhando com a página e a folha de hoje. — RF-31, RF-32, RF-33, ADR-24 — Os 6 testes falharam com a página e a folha de hoje. O do `gap` falhou também com os 16 px no lugar e um `gap` de volta aos 8 px só no bloco do desktop.
- [x] `public/index.html` e `public/licencas.html`: sem o item do DMARC Fácil; a frase da marca, o aviso e a licença novos. `public/404.html`: o aviso e a licença novos. — RF-31, ADR-24
- [x] `public/css/pagina.css`: o `.rodape-base` com `gap: 16px 24px` e o comentário da regra em dia. — RF-32
- [x] O rodapé igual ao desenho de referência da parte 4, a 390 e 1280 px, nos dois temas, elemento por elemento; a 360 e 430 px, sem rolagem lateral; o rodapé da página de licenças e a linha de base da 404 com os mesmos textos e a mesma distância; o axe no rodapé sem falha. — RF-31, RF-32 — Zero diferença nos 8 pares (o rodapé da página principal e o da página de licenças, 17 elementos cada), sem aceitas; o controle com a distância de volta aos 8 px e o vão de "O projeto" mudado reprova os 8. Nas três páginas, a 360, 390, 430 e 1280 px, nos dois temas, sem rolagem lateral; a frase da marca com 2 linhas; o aviso com 3 linhas até 430 px e 2 a 1280; a licença 16 px abaixo do aviso até 430 px e na mesma linha a 1280; o axe no rodapé não acusa nada.
- [x] `specs/003-modelos-atuais/requirements.md`: o RF-10 aponta para esta parte. — RF-31
- [x] Portão de qualidade: Prettier, ESLint e `tsc` limpos; 760 testes passando.
