# 🧮 Tokenômetro

**Português (Brasil)** · [English](README.en.md)

![JavaScript](https://img.shields.io/badge/JavaScript-ES2024-F7DF1E?logo=javascript&logoColor=black)
[![CI](https://img.shields.io/github/actions/workflow/status/ryanvmorais/tokenometro/ci.yml?label=CI&logo=githubactions&logoColor=white)](https://github.com/ryanvmorais/tokenometro/actions/workflows/ci.yml)
![license](https://img.shields.io/badge/license-Apache%202.0-blue?logo=apache&logoColor=white)

**O Tokenômetro é um contador de tokens de IA que roda no navegador: você cola um texto e vê como cada modelo o quebra em tokens, em português e em inglês lado a lado, e quanto o português custa a mais.**

**Use agora:** [tokenometro.ryanmorais.com.br](https://tokenometro.ryanmorais.com.br)

As APIs de modelos de IA cobram por token e medem o limite de contexto em tokens. Os tokenizadores são treinados com mais texto em inglês do que em português, e o mesmo conteúdo escrito em português costuma virar mais tokens: paga mais e cabe menos na mesma janela. Os contadores de tokens mais usados são em inglês e mostram um texto por vez, sem comparar os idiomas.

Ele é feito para quem usa a API de um modelo de IA e quer entender a conta, e para quem ensina ou estuda como esses modelos leem um texto. É JavaScript puro, sem build e sem servidor: o texto colado não sai do navegador.

> **Status:** no ar. Tudo o que está descrito abaixo funciona e tem testes.

## O que ele faz

- **Compara português e inglês:** dois campos, um para cada língua, com até 10.000 caracteres cada. A contagem de tokens e de caracteres de cada campo se atualiza logo que você para de escrever.
- **Mostra cada token:** o texto aparece quebrado em blocos, um por token, com cores alternadas e borda. Espaços, quebras de linha e tabulações ganham um sinal visível, e um caractere que o tokenizador parte em mais de um token fica num bloco tracejado que diz quantos tokens são.
- **Mede o imposto do português:** um mostrador na abertura da página diz quantos por cento a mais de tokens o português usa para dizer o mesmo que o inglês.
- **Seis tokenizadores:** o `o200k_base` (GPT-4o, GPT-4.1 e GPT-5) e o `cl100k_base` (GPT-4 e GPT-3.5), da OpenAI, e os dos modelos abertos Llama 4, Qwen4, Mistral Large 4 e Gemma 4. Cada um só é baixado quando escolhido, com o tamanho mostrado antes, e uma tabela compara as contagens de todos os que já foram carregados.
- **O Claude, medido e estimado:** a Anthropic não publica o tokenizador do Claude, e a página não manda o seu texto à Anthropic. Um quadro mostra as duas gerações de tokenizador (Claude 4.7 em diante e Claude até 4.6): nos seis exemplos, a contagem medida pela API da Anthropic, com a data da medição; no seu texto, uma estimativa a partir do `o200k_base`, com "≈" e a margem de erro medida. A medição, o método e a margem ficam versionados no repositório.
- **Seis exemplos prontos:** e-mail de trabalho, prompt para IA, código comentado, cláusula de contrato, conversa informal e trecho de tutorial, escritos para o projeto nas duas línguas.
- **Não manda o seu texto a lugar nenhum:** a contagem roda no navegador, num worker por tokenizador. O site não usa cookies, não guarda o texto e não carrega nada de terceiros: vocabulários, bibliotecas e fontes são servidos por ele mesmo.
- **Mostra as licenças:** a página de licenças traz o texto completo da licença de cada vocabulário, biblioteca e fonte servidos.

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
