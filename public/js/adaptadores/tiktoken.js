/**
 * @file Adaptador do Llama 4: lê o `tokenizer.model` da Meta e conta pelo `GptEncoding` do
 * `gpt-tokenizer` (ADR-4 da spec 003).
 *
 * O `tokenizer.model` está no formato do `tiktoken`: uma linha por token, `<bytes em base64>
 * <rank>`. O código de referência da Meta o lê com o `tiktoken` e o padrão de divisão
 * `O200K_PATTERN`, o mesmo do o200k_base, e por isso o `GptEncoding`, que conta os encodings da
 * OpenAI, conta também este vocabulário: basta dar a ele a lista de ranks e o padrão. A contagem
 * daí em diante é a do adaptador `openai`.
 *
 * Os dois módulos do `gpt-tokenizer` vêm de fora, como no adaptador `openai`: o worker os importa
 * de `vendor/`, e os testes, de `node_modules`. O `GptEncoding` não é a entrada documentada do
 * pacote; se uma versão nova mudar o construtor, o teste de fidelidade acusa
 * (`test/adaptadores.test.js`).
 *
 * O código da Meta parte o texto em trechos de até 25 mil caracteres seguidos sem espaço (ou só
 * de espaço) antes de contar. A página aceita até 10 mil caracteres por campo (`limite.js`), e
 * por isso essa partição nunca muda a contagem aqui.
 */

// @ts-check

import { criarAdaptadorOpenAI } from "./openai.js";

/** @typedef {import("./openai.js").ModuloOpenAI} ModuloOpenAI */
/** @typedef {import("./partes.js").ResultadoDaContagem} ResultadoDaContagem */

/**
 * Um token da lista de ranks: o texto, quando os bytes são UTF-8 válido, ou os próprios bytes.
 * É a forma que o `gpt-tokenizer` usa nos vocabulários que traz.
 *
 * @typedef {string | Uint8Array} Token
 */

/**
 * O que o adaptador usa do módulo `esm/GptEncoding.js`.
 *
 * @typedef {object} ModuloGptEncoding
 * @property {new (parametros: {
 *   bytePairRankDecoder: Token[],
 *   specialTokensEncoder: Map<string, number>,
 *   tokenSplitRegex: RegExp,
 * }) => ModuloOpenAI["default"] & { encode: ModuloOpenAI["encode"] }} GptEncoding
 */

/**
 * O que o adaptador usa do módulo `esm/encodingParams/constants.js`.
 *
 * @typedef {object} ModuloPadroes
 * @property {RegExp} O200K_TOKEN_SPLIT_REGEX O padrão de divisão do o200k_base.
 */

// Uma linha do arquivo: o token em base64 (com o preenchimento `=` do fim, se houver), um
// espaço e o rank em decimal, sem zero à esquerda.
const LINHA = /^([A-Za-z0-9+/]+={0,2}) (0|[1-9]\d*)$/;

// Estrito: os bytes que não são UTF-8 válido ficam como bytes. Sem `ignoreBOM`, o decodificador
// apagaria o U+FEFF do começo de um token, e o token passaria a valer outro texto.
const UTF8_ESTRITO = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/**
 * Decodifica um token em base64 para bytes.
 *
 * @param {string} base64 O token, já conferido pelo padrão da linha.
 * @returns {Uint8Array} Os bytes.
 * @throws {Error} Se o base64 não decodifica (o preenchimento no lugar errado, por exemplo).
 */
const decodificarBase64 = (base64) => {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let indice = 0; indice < binario.length; indice += 1) {
    bytes[indice] = binario.charCodeAt(indice);
  }
  return bytes;
};

/**
 * Lê um arquivo de ranks no formato do `tiktoken` e devolve a lista em que a posição é o rank.
 *
 * O arquivo tem de vir inteiro e em ordem: cada linha traz o rank igual ao número dela, a partir
 * de 0, e só a última pode terminar com a quebra de linha. Um vocabulário com uma linha a menos
 * ou trocada contaria errado sem aviso; recusado, o erro aparece no carregamento.
 *
 * @param {string} texto O conteúdo do arquivo.
 * @returns {Token[]} Os tokens, na ordem dos ranks.
 * @throws {Error} Se uma linha está fora do formato, se um rank está fora de ordem ou se o
 *   arquivo está vazio.
 */
export const lerRanks = (texto) => {
  if (texto === "" || texto === "\n") throw new Error("arquivo de ranks vazio");
  const linhas = texto.endsWith("\n") ? texto.slice(0, -1).split("\n") : texto.split("\n");

  return linhas.map((linha, numero) => {
    const partes = LINHA.exec(linha);
    if (partes === null) throw new Error(`linha ${numero + 1} fora do formato do arquivo de ranks`);
    const [, base64 = "", rank = ""] = partes;
    if (Number(rank) !== numero) {
      throw new Error(`linha ${numero + 1}: rank ${rank} fora de ordem (esperado ${numero})`);
    }

    let bytes;
    try {
      bytes = decodificarBase64(base64);
    } catch {
      throw new Error(`linha ${numero + 1}: base64 inválido`);
    }
    try {
      return UTF8_ESTRITO.decode(bytes);
    } catch {
      return bytes;
    }
  });
};

/**
 * Cria o adaptador de um vocabulário no formato do `tiktoken`, com o padrão de divisão do
 * o200k_base e nenhum token especial.
 *
 * @param {ModuloGptEncoding} moduloEncoding O módulo `esm/GptEncoding.js`.
 * @param {ModuloPadroes} moduloPadroes O módulo `esm/encodingParams/constants.js`.
 * @param {string} ranks O conteúdo do arquivo de ranks (`tokenizer.model`).
 * @returns {{ contar: (texto: string) => ResultadoDaContagem }} O adaptador.
 * @throws {Error} Se o arquivo de ranks é recusado por `lerRanks`.
 */
export const criarAdaptadorTiktoken = (moduloEncoding, moduloPadroes, ranks) => {
  const codificacao = new moduloEncoding.GptEncoding({
    bytePairRankDecoder: lerRanks(ranks),
    // Os tokens especiais do Llama 4 ficam de fora: o texto do visitante é contado como texto,
    // como o `encode_ordinary` do `tiktoken`, de onde saem os ids de referência.
    specialTokensEncoder: new Map(),
    tokenSplitRegex: moduloPadroes.O200K_TOKEN_SPLIT_REGEX,
  });

  // A contagem é a do adaptador `openai`, que recebe o módulo de um encoding: aqui, o `encode` e
  // a instância montada fazem esse papel.
  return criarAdaptadorOpenAI({ encode: codificacao.encode, default: codificacao });
};
