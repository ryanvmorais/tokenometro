/**
 * @file O catálogo dos tokenizadores que a página oferece (RF-03).
 *
 * A página e o worker leem daqui o nome, a família, os modelos, os arquivos a carregar e o
 * tamanho do download de cada tokenizador. Os arquivos são sempre caminhos relativos ao próprio
 * site (RNF-01, RNF-02): nada é buscado fora dele, e o `test/catalogo.test.js` confere isso.
 *
 * Módulo puro, sem DOM: a página, o worker e os testes importam o mesmo arquivo.
 */

// @ts-check

/**
 * @typedef {"o200k_base" | "cl100k_base" | "llama-4" | "qwen4" | "mistral-large-4" | "gemma-4"}
 *   IdDoTokenizador
 */

/**
 * @typedef {object} Licenca
 * @property {string} nome O nome curto da licença.
 * @property {string} caminho O texto completo, relativo à raiz do site.
 */

/**
 * @typedef {object} Tokenizador
 * @property {IdDoTokenizador} id Identificador, igual ao nome do encoding ou do modelo.
 * @property {string} nome O nome mostrado.
 * @property {"OpenAI" | "Meta" | "Alibaba" | "Mistral AI" | "Google"} familia Quem publica o
 *   tokenizador.
 * @property {string} modelos Os modelos que o usam, como a página os mostra.
 * @property {"openai" | "tiktoken" | "huggingface"} adaptador Qual adaptador conta com ele
 *   (`public/js/adaptadores/`).
 * @property {string[]} arquivos O que o worker carrega, relativo à raiz do site: no adaptador
 *   `openai`, o módulo do encoding; no `tiktoken`, o `GptEncoding`, o módulo dos padrões de
 *   divisão e o arquivo de ranks; no `huggingface`, a biblioteca e o `tokenizer.json`, nessa
 *   ordem.
 * @property {number} bytesDownload O que o visitante baixa: os arquivos e o que eles importam,
 *   comprimidos em brotli de nível 3 (ADR-13 da spec 001).
 * @property {Licenca} licenca A licença do vocabulário.
 * @property {string | null} selo O selo que a licença exige junto da opção, ou `null`.
 */

// A biblioteca que lê os vocabulários abertos, copiada para `vendor/` por
// `pnpm dependencias:copiar`.
const BIBLIOTECA_HUGGINGFACE = "vendor/huggingface/tokenizers/dist/tokenizers.min.mjs";

/**
 * Os tokenizadores, na ordem do seletor. O primeiro é o que a página carrega ao abrir (RF-04).
 *
 * @type {readonly Tokenizador[]}
 */
export const CATALOGO = Object.freeze([
  {
    id: "o200k_base",
    nome: "o200k_base",
    familia: "OpenAI",
    modelos: "GPT-4o, GPT-4.1 e GPT-5",
    adaptador: "openai",
    // O módulo traz o vocabulário inteiro; o navegador busca sozinho os 22 módulos que ele
    // importa, todos em `vendor/gpt-tokenizer/`.
    arquivos: ["vendor/gpt-tokenizer/esm/encoding/o200k_base.js"],
    bytesDownload: 1_077_279,
    licenca: { nome: "MIT", caminho: "vendor/gpt-tokenizer/LICENSE" },
    selo: null,
  },
  {
    id: "cl100k_base",
    nome: "cl100k_base",
    familia: "OpenAI",
    modelos: "GPT-4 e GPT-3.5",
    adaptador: "openai",
    // Como o do o200k_base: um módulo com o vocabulário, mais os 22 que ele importa.
    arquivos: ["vendor/gpt-tokenizer/esm/encoding/cl100k_base.js"],
    bytesDownload: 479_420,
    licenca: { nome: "MIT", caminho: "vendor/gpt-tokenizer/LICENSE" },
    selo: null,
  },
  // Os modelos abertos, com os vocabulários versionados em `vocabularios/` (ADR-7). O tamanho
  // soma o que lê cada um, que o navegador baixa uma vez só.
  {
    id: "llama-4",
    nome: "Llama 4",
    familia: "Meta",
    modelos: "Llama 4 Scout e Maverick",
    adaptador: "tiktoken",
    // O vocabulário da Meta, no formato do `tiktoken`, contado pelo `GptEncoding` do
    // `gpt-tokenizer` com o padrão de divisão do o200k_base (ADR-4 da spec 003). Os dois
    // módulos importam mais 19, todos sem vocabulário.
    arquivos: [
      "vendor/gpt-tokenizer/esm/GptEncoding.js",
      "vendor/gpt-tokenizer/esm/encodingParams/constants.js",
      "vocabularios/llama-4/tokenizer.model.txt",
    ],
    bytesDownload: 1_769_633,
    licenca: { nome: "Llama 4 Community License", caminho: "vocabularios/llama-4/LICENSE" },
    // A licença exige o selo à vista em quem distribui o vocabulário (RF-03).
    selo: "Built with Llama",
  },
  // A mesma biblioteca lê o `tokenizer.json` dos outros modelos abertos.
  {
    id: "qwen4",
    nome: "Qwen4",
    familia: "Alibaba",
    // O Qwen4 usa o mesmo vocabulário BPE da série Qwen3.5 (ADR-1 da spec 003).
    modelos: "Qwen3.5 ao Qwen4",
    adaptador: "huggingface",
    arquivos: [BIBLIOTECA_HUGGINGFACE, "vocabularios/qwen4/tokenizer.json"],
    bytesDownload: 3_527_452,
    licenca: { nome: "Apache-2.0", caminho: "vocabularios/qwen4/LICENSE" },
    selo: null,
  },
  {
    id: "mistral-large-4",
    nome: "Mistral Large 4",
    familia: "Mistral AI",
    modelos: "Mistral Large 4",
    adaptador: "huggingface",
    arquivos: [BIBLIOTECA_HUGGINGFACE, "vocabularios/mistral-large-4/tokenizer.json"],
    bytesDownload: 4_259_422,
    licenca: {
      nome: "Mistral Ecosystem Open-Weight License",
      caminho: "vocabularios/mistral-large-4/LICENSE",
    },
    selo: null,
  },
  // O único vocabulário aberto que não é byte-level: o adaptador lê o esquema do Gemma no próprio
  // `tokenizer.json` (ADR-5 da spec 003). Mostrado só como Gemma 4: o relatório do modelo não diz
  // de que versão do Gemini é o tokenizador.
  {
    id: "gemma-4",
    nome: "Gemma 4",
    familia: "Google",
    modelos: "Gemma 4",
    adaptador: "huggingface",
    arquivos: [BIBLIOTECA_HUGGINGFACE, "vocabularios/gemma-4/tokenizer.json"],
    bytesDownload: 4_998_025,
    licenca: { nome: "Apache-2.0", caminho: "vocabularios/gemma-4/LICENSE" },
    selo: null,
  },
]);

/**
 * Procura um tokenizador pelo id.
 *
 * @param {string} id O id procurado.
 * @returns {Tokenizador | undefined} A entrada do catálogo, ou `undefined` se não existe.
 */
export const buscarTokenizador = (id) => CATALOGO.find((tokenizador) => tokenizador.id === id);

// Uma casa decimal sempre ("1,0 MB"): o número do seletor não muda de largura entre as opções.
const MEGABYTES = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/**
 * Escreve um tamanho em megabytes, como o seletor e a frase de carregamento o mostram.
 *
 * Megabyte decimal (1.000.000 bytes), o mesmo das ferramentas do navegador.
 *
 * @param {number} bytes O tamanho em bytes.
 * @returns {string} "1,0 MB", por exemplo.
 */
export const formatarMegabytes = (bytes) => `${MEGABYTES.format(bytes / 1_000_000)} MB`;
