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
 * @typedef {"o200k_base" | "cl100k_base"} IdDoTokenizador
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
 * @property {"OpenAI"} familia Quem publica o tokenizador.
 * @property {string} modelos Os modelos que o usam, como a página os mostra.
 * @property {"openai"} adaptador Qual adaptador conta com ele (`public/js/adaptadores/`).
 * @property {string[]} arquivos O que o worker importa, relativo à raiz do site.
 * @property {number} bytesDownload O que o visitante baixa: os arquivos e o que eles importam,
 *   comprimidos em brotli de nível 4 (ADR-13).
 * @property {Licenca} licenca A licença do vocabulário.
 * @property {string | null} selo O selo que a licença exige junto da opção, ou `null`.
 */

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
    bytesDownload: 964_692,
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
    bytesDownload: 440_985,
    licenca: { nome: "MIT", caminho: "vendor/gpt-tokenizer/LICENSE" },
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
