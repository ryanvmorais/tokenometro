# <img align="absmiddle" alt="Tokenômetro logo: a gauge with the needle in the orange band" src="public/favicon.svg" width="30"> Tokenômetro

[Português (Brasil)](README.md) · **English**

![JavaScript](https://img.shields.io/badge/JavaScript-ES2024-F7DF1E?logo=javascript&logoColor=black)
[![CI](https://img.shields.io/github/actions/workflow/status/ryanvmorais/tokenometro/ci.yml?label=CI&logo=githubactions&logoColor=white)](https://github.com/ryanvmorais/tokenometro/actions/workflows/ci.yml)
![license](https://img.shields.io/badge/license-Apache%202.0-blue?logo=apache&logoColor=white)

**Tokenômetro is an AI token counter that runs in your browser: you paste a text and see how each model splits it into tokens, in Brazilian Portuguese and in English side by side, and how much more the Portuguese version costs.**

**Use it now:** [tokenometro.ryanmorais.com.br](https://tokenometro.ryanmorais.com.br)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/imagens/tokenometro-contador-de-tokens-parada-2.png">
  <img alt="Four steps in Tokenômetro with the e-mail example (the interface is in Portuguese): the banner with the gauge showing how many more tokens Portuguese uses than English, both texts split into colored blocks, one per token, picking Gemma 4, and the table comparing o200k_base and Gemma 4, with the Claude panel measured by the Anthropic API right below" src="docs/imagens/tokenometro-contador-de-tokens-demo-2.gif">
</picture>

_Real screenshots of the live site (in Portuguese), with the e-mail example._

<details>
<summary>See the whole page</summary>

![The whole Tokenômetro page with the e-mail example (in Portuguese): the banner with the title, the gauge and the Portuguese tax, the picker for the six tokenizers, the examples, both texts split into tokens, the table of loaded tokenizers, the Claude section, how it works, what it guarantees and the footer](docs/imagens/tokenometro-contador-de-tokens-pagina-inteira-2.png)

</details>

AI model APIs charge per token and measure the context limit in tokens. Tokenizers are trained on more English text than Portuguese text, and the same content written in Portuguese usually turns into more tokens: it costs more and fits less in the same window. The most used token counters are in English and show one text at a time, without comparing languages.

It is made for people who use an AI model's API and want to understand the bill, and for people who teach or study how these models read text. It is plain JavaScript, with no build step and no server: the text you paste never leaves your browser.

> **Status:** online. Everything described below works and is tested.

## What it does

- **Compares Portuguese and English:** two fields, one per language, with up to 10,000 characters each. The token and character count of each field updates as soon as you stop typing.
- **Shows every token:** the text is split into blocks, one per token, with alternating colors and a border. Spaces, line breaks and tabs get a visible sign, and a character the tokenizer splits into more than one token sits in a dashed block that says how many tokens it takes.
- **Measures the Portuguese tax:** a gauge at the top of the page shows how many percent more tokens Portuguese needs to say the same thing as English. Next to it, two bars compare the counts, with a caption naming the example and the tokenizer the numbers come from.
- **Six tokenizers:** OpenAI's `o200k_base` (GPT-4o, GPT-4.1 and GPT-5) and `cl100k_base` (GPT-4 and GPT-3.5), and those of the open models Llama 4, Qwen4, Mistral Large 4 and Gemma 4. Each one is downloaded only when chosen, with its size shown beforehand, and a table compares the counts of every tokenizer already loaded.
- **Claude, measured and estimated:** Anthropic does not publish Claude's tokenizer, and the page never sends your text to Anthropic. A panel shows both tokenizer generations (Claude 4.7 onward and Claude up to 4.6): on the six examples, the count measured through Anthropic's API, with the measurement date; on your own text, an estimate based on `o200k_base`, with "≈" and the measured error margin. The measurement, the method and the margin are versioned in the repository.
- **Six ready-made examples:** a work email, an AI prompt, commented code, a contract clause, a casual chat and a tutorial excerpt, written for the project in both languages.
- **Shows the licenses:** the licenses page has the full license text of each vocabulary, library and font served.

The interface is in Brazilian Portuguese.

### What you can rely on

- **Your text never leaves the browser.** Counting runs on your device, in one worker per tokenizer. Nothing you type is sent, recorded or stored: the page uses no cookies and no storage.
- **The vocabularies are the published ones.** Each tokenizer uses the vocabulary published for the model, in a fixed version, the same for every visitor. The tests check the hash of each served vocabulary against the source table, and a version change is recorded in the code.
- **Nothing comes from another site.** Vocabularies, libraries and fonts are served by the site itself. No third-party scripts, no tracking and no ads.
- **The Claude count says where it comes from.** On the examples, the number is the one measured through Anthropic's API, with the measurement date; on your own text, it is an estimate marked with "≈" and with the measured error margin.

## Tokenômetro and other tools

|               | Tokenômetro                                                                                | [OpenAI Tokenizer](https://platform.openai.com/tokenizer)   | [Tiktokenizer](https://tiktokenizer.vercel.app)       | [The Tokenizer Playground](https://huggingface.co/spaces/Xenova/the-tokenizer-playground) |
| ------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Texts at once | Two, Portuguese and English side by side, with how much more Portuguese takes              | One                                                         | One chat-format conversation, message by message      | One                                                                                       |
| Tokenizers    | `o200k_base`, `cl100k_base`, Llama 4, Qwen4, Mistral Large 4 and Gemma 4                   | OpenAI's only (GPT-5.x and o1/o3, GPT-4 and GPT-3.5, GPT-3) | OpenAI's and some open ones (Llama 3, Qwen2.5, Gemma) | Llama 3, Mistral v3, Gemma, GPT-4, Grok-1 and others, plus any tokenizer on Hugging Face  |
| Claude        | Measured through Anthropic's API on the examples; estimated, within ±15%, on your own text | None                                                        | None                                                  | A community-published "Claude" tokenizer, not Anthropic's count                           |
| Interface     | Portuguese                                                                                 | English                                                     | English                                               | English                                                                                   |

_Comparison checked on each tool's official pages and code in December 2026._

Use Tokenômetro to see how much more the same content costs in Portuguese and to compare several models at once. To count a whole conversation in OpenAI's chat format, with each message's special tokens, use Tiktokenizer; to try a tokenizer that is not here, use The Tokenizer Playground, which loads any tokenizer from Hugging Face. What Tokenômetro does not do is in [Scope and limitations](#scope-and-limitations).

## Scope and limitations

Tokenômetro counts tokens and compares two languages. For each limit, what to use instead.

- **Claude is estimated on your own text.** Anthropic does not publish Claude's tokenizer, and the page sends your text to no one: the estimate is based on `o200k_base`, within ±15%. _Instead:_ for the exact count, use the free token counting endpoint of Anthropic's API (`POST /v1/messages/count_tokens`).
- **No Gemini.** Google's SDK counts Gemini tokens on your own computer, with the Gemma 3 and Gemma 4 vocabularies depending on the model version, but the feature is experimental and covers text only. _Instead:_ use the token counting of the Gemini API or the [SDK's local counting](https://github.com/googleapis/python-genai) (`LocalTokenizer`).
- **A token is not a price.** Each model charges a different amount per token, and price lists change. _Instead:_ multiply the count by the provider's price list.
- **Up to 10,000 characters per field.** That is what keeps counting instant on an ordinary computer. _Instead:_ for a longer text, use the tokenizer library in your own code (`gpt-tokenizer`, `@huggingface/tokenizers`) or the provider's API count.
- **Portuguese and English.** The fields and the gauge compare these two languages. _Instead:_ paste a text in another language into one of the fields: the count works for any text, only the field name and the gauge still say Portuguese and English.

## Development

Requirements: Node 26 or newer and pnpm 12.

```bash
# Clone the repository
git clone https://github.com/ryanvmorais/tokenometro.git
cd tokenometro

# Install the dependencies
pnpm install

# Enable the pre-commit hook (once per clone)
git config core.hooksPath .githooks

# Run the tests
pnpm test
```

The quality gate is the same in the hook and in CI:

```bash
# Check formatting
pnpm format:check

# Lint
pnpm lint

# Type-check the JSDoc
pnpm typecheck

# Tests
pnpm test
```

Other commands:

```bash
# Fix formatting
pnpm format

# Tests with coverage
pnpm test:coverage

# Copy the libraries the browser loads into public/vendor/
pnpm dependencias:copiar
```

The code, the commits and the technical documentation are in Brazilian Portuguese; this README is the English version of [README.md](README.md). Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) (in Portuguese). The stack is in [docs/stack.md](docs/stack.md), the specs in [specs/](specs/) and the guide for Claude Code users in [CLAUDE.md](CLAUDE.md). To report a vulnerability, see [SECURITY.md](SECURITY.md), never a public issue.

## License

[Apache-2.0](LICENSE). The third-party libraries sent to the browser keep their own licenses, listed in [NOTICE](NOTICE).
