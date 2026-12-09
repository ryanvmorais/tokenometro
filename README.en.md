# 🧮 Tokenômetro

[Português (Brasil)](README.md) · **English**

![JavaScript](https://img.shields.io/badge/JavaScript-ES2024-F7DF1E?logo=javascript&logoColor=black)
[![CI](https://img.shields.io/github/actions/workflow/status/ryanvmorais/tokenometro/ci.yml?label=CI&logo=githubactions&logoColor=white)](https://github.com/ryanvmorais/tokenometro/actions/workflows/ci.yml)
![license](https://img.shields.io/badge/license-Apache%202.0-blue?logo=apache&logoColor=white)

**Tokenômetro is an AI token counter that runs in your browser: you paste a text and see how each model splits it into tokens, in Brazilian Portuguese and in English side by side, and how much more the Portuguese version costs.**

**Use it now:** [tokenometro.ryanmorais.com.br](https://tokenometro.ryanmorais.com.br)

AI model APIs charge per token and measure the context limit in tokens. Tokenizers are trained on more English text than Portuguese text, and the same content written in Portuguese usually turns into more tokens: it costs more and fits less in the same window. The most used token counters are in English and show one text at a time, without comparing languages.

It is made for people who use an AI model's API and want to understand the bill, and for people who teach or study how these models read text. It is plain JavaScript, with no build step and no server: the text you paste never leaves your browser.

> **Status:** online. Everything described below works and is tested.

## What it does

- **Compares Portuguese and English:** two fields, one per language, with up to 10,000 characters each. The token and character count of each field updates as soon as you stop typing.
- **Shows every token:** the text is split into blocks, one per token, with alternating colors and a border. Spaces, line breaks and tabs get a visible sign, and a character the tokenizer splits into more than one token sits in a dashed block that says how many tokens it takes.
- **Measures the Portuguese tax:** a gauge at the top of the page shows how many percent more tokens Portuguese needs to say the same thing as English.
- **Six tokenizers:** OpenAI's `o200k_base` (GPT-4o, GPT-4.1 and GPT-5) and `cl100k_base` (GPT-4 and GPT-3.5), and those of the open models Llama 4, Qwen4, Mistral Large 4 and Gemma 4. Each one is downloaded only when chosen, with its size shown beforehand, and a table compares the counts of every tokenizer already loaded.
- **Claude, measured and estimated:** Anthropic does not publish Claude's tokenizer, and the page never sends your text to Anthropic. A panel shows both tokenizer generations (Claude 4.7 onward and Claude up to 4.6): on the six examples, the count measured through Anthropic's API, with the measurement date; on your own text, an estimate based on `o200k_base`, with "≈" and the measured error margin. The measurement, the method and the margin are versioned in the repository.
- **Six ready-made examples:** a work email, an AI prompt, commented code, a contract clause, a casual chat and a tutorial excerpt, written for the project in both languages.
- **Never sends your text anywhere:** counting runs in the browser, in one worker per tokenizer. The site uses no cookies, does not store the text and loads nothing from third parties: vocabularies, libraries and fonts are served by the site itself.
- **Shows the licenses:** the licenses page has the full license text of each vocabulary, library and font served.

The interface is in Brazilian Portuguese.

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
