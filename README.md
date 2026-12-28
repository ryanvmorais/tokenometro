# <img align="absmiddle" alt="Logotipo do Tokenômetro: um medidor com o ponteiro na faixa laranja" src="public/favicon.svg" width="30"> Tokenômetro

**Português (Brasil)** · [English](README.en.md)

![JavaScript](https://img.shields.io/badge/JavaScript-ES2024-F7DF1E?logo=javascript&logoColor=black)
[![CI](https://img.shields.io/github/actions/workflow/status/ryanvmorais/tokenometro/ci.yml?label=CI&logo=githubactions&logoColor=white)](https://github.com/ryanvmorais/tokenometro/actions/workflows/ci.yml)
![license](https://img.shields.io/badge/license-Apache%202.0-blue?logo=apache&logoColor=white)

**O Tokenômetro é um contador de tokens de IA que roda no navegador: você cola um texto e vê como cada modelo o quebra em tokens, em português e em inglês lado a lado, e quanto o português custa a mais.**

**Use agora:** [tokenometro.ryanmorais.com.br](https://tokenometro.ryanmorais.com.br)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/imagens/tokenometro-contador-de-tokens-parada-2.png">
  <img alt="Quatro passos no Tokenômetro com o exemplo de e-mail: a faixa com o mostrador de quanto o português usa a mais que o inglês, os dois textos quebrados em blocos coloridos, um por token, a escolha do Gemma 4 e a tabela que compara o o200k_base e o Gemma 4, com o quadro do Claude medido pela API da Anthropic logo abaixo" src="docs/imagens/tokenometro-contador-de-tokens-demo-2.gif">
</picture>

_Prints reais do site no ar, com o exemplo de e-mail._

<details>
<summary>Ver a página inteira</summary>

![A página inteira do Tokenômetro com o exemplo de e-mail: a faixa com o título, o mostrador e o imposto do português, o seletor dos seis tokenizadores, os exemplos, os dois textos quebrados em tokens, a tabela dos tokenizadores carregados, a seção do Claude, como funciona, o que ele garante e o rodapé](docs/imagens/tokenometro-contador-de-tokens-pagina-inteira-2.png)

</details>

As APIs de modelos de IA cobram por token e medem o limite de contexto em tokens. Os tokenizadores são treinados com mais texto em inglês do que em português, e o mesmo conteúdo escrito em português costuma virar mais tokens: paga mais e cabe menos na mesma janela. Os contadores de tokens mais usados são em inglês e mostram um texto por vez, sem comparar os idiomas.

Ele é feito para quem usa a API de um modelo de IA e quer entender a conta, e para quem ensina ou estuda como esses modelos leem um texto. É JavaScript puro, sem build e sem servidor: o texto colado não sai do navegador.

> **Status:** no ar. Tudo o que está descrito abaixo funciona e tem testes.

## O que ele faz

- **Compara português e inglês:** dois campos, um para cada língua, com até 10.000 caracteres cada. A contagem de tokens e de caracteres de cada campo se atualiza logo que você para de escrever.
- **Mostra cada token:** o texto aparece quebrado em blocos, um por token, com cores alternadas e borda. Espaços, quebras de linha e tabulações ganham um sinal visível, e um caractere que o tokenizador parte em mais de um token fica num bloco tracejado que diz quantos tokens são.
- **Mede o imposto do português:** um mostrador na abertura da página diz quantos por cento a mais de tokens o português usa para dizer o mesmo que o inglês. Ao lado, duas barras comparam as contagens, com uma legenda que diz de que exemplo e de que tokenizador vêm os números.
- **Seis tokenizadores:** o `o200k_base` (GPT-4o, GPT-4.1 e GPT-5) e o `cl100k_base` (GPT-4 e GPT-3.5), da OpenAI, e os dos modelos abertos Llama 4, Qwen4, Mistral Large 4 e Gemma 4. Cada um só é baixado quando escolhido, com o tamanho mostrado antes, e uma tabela compara as contagens de todos os que já foram carregados.
- **O Claude, medido e estimado:** a Anthropic não publica o tokenizador do Claude, e a página não manda o seu texto à Anthropic. Um quadro mostra as duas gerações de tokenizador (Claude 4.7 em diante e Claude até 4.6): nos seis exemplos, a contagem medida pela API da Anthropic, com a data da medição; no seu texto, uma estimativa a partir do `o200k_base`, com "≈" e a margem de erro medida. A medição, o método e a margem ficam versionados no repositório.
- **Seis exemplos prontos:** e-mail de trabalho, prompt para IA, código comentado, cláusula de contrato, conversa informal e trecho de tutorial, escritos para o projeto nas duas línguas.
- **Mostra as licenças:** a página de licenças traz o texto completo da licença de cada vocabulário, biblioteca e fonte servidos.

### O que ele garante

- **Seu texto não sai do navegador.** A contagem roda no seu aparelho, num worker por tokenizador. Nada do que você escreve é enviado, gravado ou guardado: a página não usa cookies nem armazenamento.
- **Os vocabulários são os publicados.** Cada tokenizador usa o vocabulário publicado para o modelo, numa versão fixa, a mesma para todo visitante. Os testes conferem o hash de cada vocabulário servido contra a tabela da origem, e uma troca de versão fica registrada no código.
- **Nada vem de outro site.** Vocabulários, bibliotecas e fontes são servidos pelo próprio site. Nenhum script de terceiros, sem rastreamento e sem anúncio.
- **A conta do Claude diz de onde vem.** Nos exemplos, o número é o medido pela API da Anthropic, com a data da medição; no seu texto, é uma estimativa marcada com "≈" e com a margem de erro medida.

## Tokenômetro e outras ferramentas

|                | Tokenômetro                                                                           | [OpenAI Tokenizer](https://platform.openai.com/tokenizer) | [Tiktokenizer](https://tiktokenizer.vercel.app)         | [The Tokenizer Playground](https://huggingface.co/spaces/Xenova/the-tokenizer-playground)  |
| -------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Textos por vez | Dois, português e inglês lado a lado, com quanto o português usa a mais               | Um                                                        | Uma conversa no formato de chat, mensagem por mensagem  | Um                                                                                         |
| Tokenizadores  | `o200k_base`, `cl100k_base`, Llama 4, Qwen4, Mistral Large 4 e Gemma 4                | Só os da OpenAI (GPT-5.x e o1/o3, GPT-4 e GPT-3.5, GPT-3) | Os da OpenAI e alguns abertos (Llama 3, Qwen2.5, Gemma) | Llama 3, Mistral v3, Gemma, GPT-4, Grok-1 e outros, e qualquer tokenizador do Hugging Face |
| Claude         | Medido pela API da Anthropic nos exemplos; estimado, com margem de ±15%, no seu texto | Não tem                                                   | Não tem                                                 | Um tokenizador "Claude" publicado pela comunidade, não a contagem da Anthropic             |
| Interface      | Português                                                                             | Inglês                                                    | Inglês                                                  | Inglês                                                                                     |

_Comparação conferida nas páginas oficiais e no código de cada ferramenta em dezembro de 2026._

Use o Tokenômetro para ver quanto o mesmo conteúdo custa a mais em português e comparar vários modelos de uma vez. Para contar uma conversa inteira no formato de chat da OpenAI, com os tokens especiais de cada mensagem, use o Tiktokenizer; para testar um tokenizador que não está aqui, use o The Tokenizer Playground, que carrega qualquer um do Hugging Face. O que o Tokenômetro não faz está em [Escopo e limitações](#escopo-e-limitações).

## Escopo e limitações

O Tokenômetro conta tokens e compara duas línguas. Para cada limite, o que usar no lugar.

- **O Claude é estimado no seu texto.** A Anthropic não publica o tokenizador do Claude, e a página não manda o seu texto a ninguém: a estimativa parte do `o200k_base`, com margem de ±15%. _Em vez disso:_ para a contagem exata, use o endpoint gratuito de contagem de tokens da API da Anthropic (`POST /v1/messages/count_tokens`).
- **Não tem o Gemini.** O SDK do Google conta tokens do Gemini no próprio computador, com os vocabulários do Gemma 3 e do Gemma 4 conforme a versão do modelo, mas o recurso é experimental e só vale para texto. _Em vez disso:_ use a contagem de tokens da API do Gemini ou a [contagem local do SDK](https://github.com/googleapis/python-genai) (`LocalTokenizer`).
- **Token não é preço.** Cada modelo cobra um valor diferente por token, e as tabelas mudam. _Em vez disso:_ multiplique a contagem pela tabela de preços do provedor.
- **Até 10.000 caracteres por campo.** É o que cabe para a contagem continuar imediata num computador comum. _Em vez disso:_ para um texto maior, use a biblioteca do tokenizador no seu código (`gpt-tokenizer`, `@huggingface/tokenizers`) ou a contagem da API do provedor.
- **Português e inglês.** Os campos e o mostrador comparam essas duas línguas. _Em vez disso:_ cole um texto em outra língua num dos campos: a contagem vale para qualquer texto, só o nome do campo e o mostrador continuam falando em português e inglês.

## Desenvolvimento

Pré-requisitos: Node 26 ou mais novo e pnpm 12.

```bash
# Clone o repositório
git clone https://github.com/ryanvmorais/tokenometro.git
cd tokenometro

# Instale as dependências
pnpm install

# Ative o hook de pre-commit (uma vez por clone)
git config core.hooksPath .githooks

# Rode os testes
pnpm test
```

O portão de qualidade é o mesmo no hook e no CI:

```bash
# Confira a formatação
pnpm format:check

# Lint
pnpm lint

# Checagem de tipos do JSDoc
pnpm typecheck

# Testes
pnpm test
```

Outros comandos:

```bash
# Corrige a formatação
pnpm format

# Testes com cobertura
pnpm test:coverage

# Copia para public/vendor/ as bibliotecas que o navegador carrega
pnpm dependencias:copiar
```

O código, os commits e a documentação técnica do repositório são em português; este README tem uma versão em inglês, o [README.en.md](README.en.md). Contribuições são bem-vindas: veja o [CONTRIBUTING.md](CONTRIBUTING.md). A stack está em [docs/stack.md](docs/stack.md), as specs em [specs/](specs/) e o guia para quem usa o Claude Code em [CLAUDE.md](CLAUDE.md). Para relatar uma vulnerabilidade, veja o [SECURITY.md](SECURITY.md), nunca uma issue pública.

## Licença

[Apache-2.0](LICENSE). As bibliotecas de terceiros que vão ao navegador mantêm as próprias licenças, listadas no [NOTICE](NOTICE).
