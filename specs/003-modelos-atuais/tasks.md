---
feature: Modelos atuais (Claude, Gemma 4 e os tokenizadores mais novos, com a página revista)
status: concluído
date: 2026-12-08
related:
  - 003-modelos-atuais/requirements.md
  - 003-modelos-atuais/design.md
origin: concepção
---

# 003 — Modelos atuais — Tasks

O portão de qualidade de cada etapa é:

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
```

Cada teste novo é visto falhando uma vez antes do commit, com a sabotagem registrada no PR (como manda o `specs/README.md`). "Igual ao desenho de referência" significa comparado por medida com o código do desenho descrito no `design.md`: com os mesmos dados, a 390 e 1280 px e nos dois temas, até zero diferença. Os nomes, modelos, tamanhos e selo dos cards seguem o catálogo desta spec, não os do desenho. Uma diferença que não dá para tirar só fica se o mantenedor a aceitar, com o motivo registrado.

Cada etapa é publicada no merge e deixa a página coerente: nenhuma etapa mostra texto que fala de algo que só uma etapa seguinte entrega.

## Etapa 0 — Compactação no script de vocabulários

Bloqueada por: nenhuma.

- [x] `scripts/baixar-vocabularios.mjs`: campos `compactar` e `sha256Salvo` na tabela. Com `compactar`, o script confere o `sha256` do publicado, compacta com `JSON.stringify(JSON.parse(texto))`, confere que o compacto lido é igual ao original lido e confere o `sha256Salvo`; só grava se tudo passar. — ADR-3
- [x] `test/vocabularios.test.js` e o teste do script: com `fetch` injetado, a compactação que preserva o conteúdo, os dois hashes, o `sha256Salvo` errado que aborta sem gravar (controle: o certo grava) e o arquivo sem `compactar` gravado byte a byte. — ADR-3, RNF-04
- [x] `test/vocabularios.test.js`: nenhum arquivo de `public/vocabularios/` passa de 25 MiB (controle positivo: o teste reprova um tamanho montado acima do limite). — RNF-03
- [x] Portão de qualidade.

## Etapa 1 — A página revista: cabeçalho, menu, "Como funciona", garantias e rodapé

Bloqueada por: nenhuma.

- [x] `public/index.html`: cabeçalho com os quatro links (Como funciona, O que garante, Código no GitHub, Licenças) e o menu `<details class="menu">` com o `<summary class="menu-botao">` de três traços e `aria-label="Menu"`. — RF-11, ADR-11
- [x] `public/js/menu.js` e `test/menu.test.js`: `ligarMenu(details, janela)` fecha com Esc (foco de volta no `<summary>`), clique num link, clique fora, foco fora e `matchMedia("(min-width: 900px)")`. Com o linkedom e um `matchMedia` injetado; cada caso tem o controle do menu que continua aberto (tecla que não é Esc, clique dentro, foco dentro). `pagina.js` chama `ligarMenu`. — RF-11, ADR-11
- [x] `public/index.html`: "Como funciona" em quatro passos numerados, com o exemplo de palavra partida no passo 3; o passo 4 sem a frase do Claude, que entra na Etapa 5. — RF-08
- [x] `public/index.html`: a seção "O que ele garante" com os quatro itens e "O que ele não garante" só com "Token não é preço"; o item do Claude entra na Etapa 5. — RF-09
- [x] `public/index.html`: rodapé com a marca e a frase, "O projeto", "Outras ferramentas", o aviso de marcas e "Tokenômetro · Apache-2.0"; a ficha de dados sai. O aviso de marcas cita só as empresas cujos modelos a página mostra nesta etapa. — RF-10
- [x] `public/index.html`: todo link para fora do site com `target="_blank"`, `rel="noopener"` e "(abre em nova aba)" visível só para leitor de tela. — RF-12
- [x] `test/paginas.test.js`: os quatro links no cabeçalho e no menu, cada âncora apontando para uma seção que existe, os quatro passos, os quatro itens das garantias, as colunas do rodapé e o aviso de nova aba em todo link externo (controle: um link externo montado sem o aviso reprova). — RF-08 a RF-12
- [x] `public/css/pagina.css`: cabeçalho de 64 px com a linha de 1 px, menu e véu, passos em 2 × 2, garantias em duas colunas, quadro "O que ele não garante" e rodapé em três colunas, com os valores do `design.md`. — RF-08 a RF-11
- [x] Cabeçalho, menu fechado e aberto, "Como funciona", garantias e rodapé iguais ao desenho de referência, a 390 e 1280 px, nos dois temas, elemento por elemento. — RNF-06
- [x] `public/licencas.html` e `public/404.html`: o mesmo cabeçalho com o menu, sem script, e o rodapé novo (na 404, só a linha de base); comparados com o desenho de referência como a página principal. — RF-10, RF-11 (desvio 1 do design)
- [x] No navegador: o menu pelo teclado, com leitor de tela e com o JavaScript desligado; o axe sem falha nas duas larguras; nenhuma rolagem horizontal. — RF-11, RNF-05
- [x] Portão de qualidade. — Prettier, ESLint e `tsc` sem erro; 601 testes, 601 passando.

## Etapa 2 — Llama 4 pelo `tokenizer.model`

Bloqueada por: Etapa 0.

- [x] `scripts/copiar-dependencias.mjs`: o `GptEncoding.js` e o módulo das constantes de padrão do `gpt-tokenizer` entre as entradas; o teste com os pacotes de verdade importa a cópia isolada. — ADR-4
- [x] `public/js/adaptadores/tiktoken.js`: o leitor de ranks (`<base64> <rank>` por linha), que recusa linha fora do formato e rank fora de ordem, e o adaptador que monta o `GptEncoding` com o `O200K_TOKEN_SPLIT_REGEX` e nenhum token especial. `tokenizador.worker.js` escolhe o adaptador `tiktoken`. — ADR-4
- [x] `scripts/baixar-vocabularios.mjs`: a entrada do Llama 4 (`tokenizer.model`, `LICENSE` e `USE_POLICY.md` de `meta-llama/llama-models`, `models/llama4/`, fixados num commit) e o `NOTICE` marcado como do projeto; a do Llama 3 sai. Rodar `pnpm vocabularios:baixar`. — RF-02, ADR-4, ADR-10, ADR-12 — Servido como `tokenizer.model.txt` (desvio 3 do design).
- [x] `public/vocabularios/llama-4/NOTICE` com o texto que a licença fixa; `test/vocabularios.test.js` o compara com a frase. — ADR-10
- [x] `test/adaptadores.test.js`: os ids do Llama 4 para os doze textos, gerados uma vez pelo `encode_ordinary` do `tiktoken` com o `tokenizer.model` e o `O200K_PATTERN` (o comando num comentário), e a ida e volta dos bytes; o leitor de ranks com um texto montado, nos casos bom e ruins. — RNF-04, ADR-4
- [x] `public/js/catalogo.js`: o Llama 4 no lugar do Llama 3 (adaptador `tiktoken`, "Llama 4 Scout e Maverick", selo "Built with Llama", licença), com o `bytesDownload` medido; `test/catalogo.test.js` acompanha. — RF-01, RF-03, ADR-13 da spec 001
- [x] `public/licencas.html`: a seção do Llama 4 com o repositório, o commit, o contrato, a política de uso e o `NOTICE`; a do Llama 3 sai. `test/paginas.test.js` acompanha. — RF-02, RF-04
- [x] O card do Llama 4, com o selo, igual ao desenho de referência a 390 e 1280 px, nos dois temas. Anotar o tempo de carregamento do vocabulário num celular. — RNF-06, RF-03 — Zero diferença nos 4 pares. Da escolha à contagem: 0,9 s com a CPU 4 vezes mais lenta, em localhost (emulação; nas notas do design).
- [x] Portão de qualidade. — Prettier, ESLint e `tsc` sem erro; 623 testes, 623 passando.

## Etapa 3 — Qwen4 e Mistral Large 4

Bloqueada por: Etapa 0.

- [x] `scripts/baixar-vocabularios.mjs`: as entradas do Qwen4 (`tokenizer-compat/tokenizer.json` e `LICENSE` de `Qwen/Qwen4-35B-A3B`) e do Mistral Large 4 (`tokenizer.json` e `LICENSE` de `mistralai/Mistral-Large-4-1T-A52B`), com `compactar`; as do Qwen3 e do Mistral Nemo saem. Rodar `pnpm vocabularios:baixar`. — RF-02, ADR-1, ADR-2, ADR-3, ADR-12
- [x] Conferir que os dois são byte-level e que o compacto do Mistral Large 4 fica abaixo de 25 MiB; se não, parar e levar a decisão de volta ao design. — ADR-2, ADR-3
- [x] `test/adaptadores.test.js`: os ids dos dois para os doze textos, gerados uma vez pela biblioteca `tokenizers` com o arquivo publicado, antes da compactação (o comando num comentário), e a ida e volta dos bytes. Anotar a contagem do Qwen4 contra a do Qwen3.5 nos doze textos. — RNF-04, ADR-1
- [x] `public/js/catalogo.js`: Qwen4 ("Qwen3.5 ao Qwen4") e Mistral Large 4 nos lugares do Qwen3 e do Mistral Nemo, com o `bytesDownload` medido; `test/catalogo.test.js` acompanha. — RF-01
- [x] `public/licencas.html`: as seções do Qwen4 (Apache-2.0) e do Mistral Large 4 (Mistral Ecosystem Open-Weight License, com o aviso de atribuição); as do Qwen3 e do Mistral Nemo saem. `test/paginas.test.js` acompanha. — RF-02, RF-04
- [x] Os dois cards iguais ao desenho de referência a 390 e 1280 px, nos dois temas. — RNF-06
- [x] Portão de qualidade.

## Etapa 4 — Gemma 4

Bloqueada por: Etapa 0.

- [x] `public/js/adaptadores/huggingface.js`: o esquema do Gemma ("▁" e `<0xNN>`), reconhecido pela configuração do `tokenizer.json`, ao lado do byte-level; o resto continua recusado. — ADR-5
- [x] `test/adaptadores.test.js`: um `tokenizer.json` montado de cada esquema aceito e um de esquema desconhecido recusado. — ADR-5
- [x] `scripts/baixar-vocabularios.mjs`: a entrada do Gemma 4 (`tokenizer.json` de `google/gemma-4-E2B-it`, com `compactar`, e a `LICENSE` Apache-2.0 do repositório oficial do Gemma no GitHub, fixada num commit). Rodar `pnpm vocabularios:baixar`. — RF-02, ADR-3
- [x] `test/adaptadores.test.js`: os ids do Gemma 4 para os doze textos, gerados pela biblioteca `tokenizers` com o arquivo publicado (o comando num comentário), e a ida e volta dos bytes, inclusive num caractere que cai nos tokens de byte. — RNF-04, ADR-5
- [x] `public/js/catalogo.js`: o Gemma 4 como sexta opção, família "Google", com o `bytesDownload` medido; `test/catalogo.test.js` acompanha. — RF-01
- [x] `public/css/pagina.css`: o seletor em três colunas a partir de 900 px. — RF-01
- [x] `public/licencas.html`: a seção do Gemma 4; `test/paginas.test.js` acompanha. O aviso de marcas do rodapé passa a citar o Google. — RF-04, RF-10
- [x] O seletor com seis opções e o card do Gemma 4 iguais ao desenho de referência a 390 e 1280 px, nos dois temas. — RNF-06
- [x] Portão de qualidade. — Prettier, ESLint e `tsc` sem erro; 669 testes, 669 passando.

## Etapa 5 — Claude

Bloqueada por: Etapa 1.

- [x] `scripts/medir-claude.mjs` e `test/medir-claude.test.js`: a moldura (mensagem `a` menos 1), os doze textos nos dois modelos, o fator por idioma e geração, a margem por "deixa um de fora", os hashes e o módulo gravado, com um executor da CLI de mentira; a chamada real sem shell, com o texto como argumento JSON. — RF-07, ADR-6, ADR-7, ADR-8
- [x] Medir: `node scripts/medir-claude.mjs` com a CLI `ant` logada, gravando `public/js/medicao-claude.js`. Conferir a moldura à mão com dois textos de tamanho conhecido e anotar a margem. — RF-07, ADR-7 — Margem ±15% (nas notas do design).
- [x] `public/js/claude.js` e `test/claude.test.js`: `estadoDoClaude` com os cinco estados, a igualdade exata dos dois campos com um mesmo exemplo, a estimativa arredondada e o imposto; o limite de 10% numa constante, com os dois caminhos testados por medições montadas. — RF-05, RF-06, ADR-8, ADR-9 — Sem o limite e sem o estado `so-exemplos` (desvio 4 do design): quatro estados, e a estimativa testada com margens de 0 a 80%.
- [x] `test/claude.test.js`: a medição gravada, com o hash de cada texto igual ao de `exemplos.js` e o fator e a margem recalculados das contagens (controle: um exemplo mudado reprova). — RF-07
- [x] `public/js/tela.js` e `test/tela.test.js`: o quadro do Claude em cada estado, o "≈", a situação, a nota e as barras, só por `textContent`. `pagina.js` chama `estadoDoClaude` a cada contagem, com as do o200k_base quando carregado. — RF-05, RF-06
- [x] `public/index.html`: o quadro abaixo dos botões de exemplo; a frase do Claude no passo 4 de "Como funciona" e o item do Claude em "O que ele não garante", com a margem e a data, ou a frase de que ele só é contado nos exemplos. O aviso de marcas passa a citar a Anthropic. — RF-05, RF-08, RF-09, RF-10 — Com a margem e a data; o aviso de marcas também na página de licenças e na 404.
- [x] `public/css/pagina.css`: o quadro do Claude com os valores do `design.md`. — RF-05
- [x] O quadro do Claude, medido e estimado (ou só exemplos), igual ao desenho de referência a 390 e 1280 px, nos dois temas; o leitor de tela lê os números e o "≈". — RNF-05, RNF-06 — Zero diferença nos 16 pares do quadro, medido e estimado (rodada 12 do desenho de referência); o leitor de tela conferido pela árvore de acessibilidade do Chrome.
- [x] Portão de qualidade. — Prettier, ESLint e `tsc` sem erro; 700 testes, 700 passando.

## Etapa 6 — Conferência final e documentação

Bloqueada por: Etapa 1, Etapa 2, Etapa 3, Etapa 4, Etapa 5.

- [x] A página inteira igual ao desenho de referência a 390 e 1280 px, nos dois temas, nos estados pronto, menu aberto, estimado, vazio, erro, carregando e limite. — RNF-06. 26 pares sem diferença; a rodada 13 do desenho de referência mostra o quadro do Claude no carregando e no erro.
- [x] No navegador: o axe sem falha; a abertura abaixo de 1,5 MB comprimidos; cada vocabulário novo carrega e conta nos dois campos. — RNF-03, RNF-05, RNF-07. Abertura no ar com 1,17 MB; o seletor passou ao nível 3 de brotli (desvio 5).
- [x] `CLAUDE.md`: o aviso de `public/vocabularios/` com "conteúdo idêntico ao publicado, com o hash da origem" e o `NOTICE` do projeto; o script de medição nos comandos comuns; o estado atual. — ADR-3, ADR-6, ADR-10
- [x] `README.md`, `README.en.md`, `docs/stack.md` e `NOTICE`: os seis tokenizadores, o Claude e o `GptEncoding`. — RF-01, RF-05
- [x] `specs/`: `status: concluído` nos três arquivos e no roadmap do `specs/README.md`; os desvios e as medições (margem, tamanhos, tempos) no `design.md`. — RF-13
- [x] Portão de qualidade. — Prettier, ESLint e `tsc` sem erro; 700 testes, 700 passando.
