/**
 * @file Adaptador dos modelos abertos com `tokenizer.json` (Qwen4, Mistral Large 4) pela
 * `@huggingface/tokenizers`.
 *
 * Recebe a classe `Tokenizer` da biblioteca e o `tokenizer.json` já lido, e conta sem tokens
 * especiais (ADR-3), devolvendo os ids e os bytes de cada token (ADR-5). Como no adaptador da
 * OpenAI, a biblioteca e o vocabulário vêm de fora: o worker os busca no próprio site, e os
 * testes os leem do disco.
 *
 * A biblioteca devolve cada token na forma interna do vocabulário, e não em bytes. Nos
 * vocabulários byte-level (os três de hoje), cada byte vira um caractere pelo mapa do GPT-2: os
 * bytes visíveis do latim ficam como são, e os outros (espaço, quebra de linha, controle) passam
 * para depois do U+0100, como o "Ġ" do espaço. O adaptador desfaz esse mapa. Os tokens
 * acrescentados ao vocabulário (`added_tokens`, como `<|begin_of_text|>`) são guardados como
 * foram escritos, sem passar pelo mapa. Nos três vocabulários, todos são ASCII visível, que o mapa
 * deixa como está, e por isso o mesmo mapa serve a eles; o teste confere isso token a token. Um
 * caractere fora do mapa é um erro, e não um byte inventado.
 *
 * Um `tokenizer.json` que não declara o esquema byte-level é recusado ao montar o adaptador, em
 * vez de mostrar tokens trocados. O teste de ida e volta dos bytes prova o esquema de cada
 * vocabulário (`test/adaptadores.test.js`).
 */

// @ts-check

import { juntarPartes } from "./partes.js";

/** @typedef {import("./partes.js").ResultadoDaContagem} ResultadoDaContagem */

/**
 * O que o adaptador usa da classe `Tokenizer` da `@huggingface/tokenizers`.
 *
 * @typedef {new (
 *   json: object,
 *   config: object,
 * ) => {
 *   encode: (
 *     texto: string,
 *     opcoes: { add_special_tokens: boolean },
 *   ) => { ids: number[], tokens: string[] },
 * }} ClasseTokenizer
 */

/**
 * O que o adaptador lê do `tokenizer.json`, além do que a biblioteca lê.
 *
 * @typedef {object} TokenizerJson
 * @property {{ type?: string, pretokenizers?: { type?: string }[] } | null} [pre_tokenizer]
 * @property {{ type?: string } | null} [decoder]
 */

/**
 * Monta o mapa do GPT-2 ao contrário: o caractere da forma interna leva ao byte que ele
 * representa.
 *
 * Os bytes visíveis (de `!` a `~`, de `¡` a `¬` e de `®` a `ÿ`) são o próprio caractere. Os
 * outros 68, na ordem, viram U+0100, U+0101 e assim por diante.
 *
 * @returns {Map<string, number>} Do caractere ao byte, com as 256 entradas.
 */
const criarMapaDeBytes = () => {
  /** @param {number} byte */
  const visivel = (byte) =>
    (byte >= 0x21 && byte <= 0x7e) || (byte >= 0xa1 && byte <= 0xac) || byte >= 0xae;

  const mapa = new Map();
  let deslocados = 0;
  for (let byte = 0; byte < 256; byte += 1) {
    const ponto = visivel(byte) ? byte : 0x100 + deslocados++;
    mapa.set(String.fromCodePoint(ponto), byte);
  }
  return mapa;
};

// Montado uma vez, ao carregar o módulo: a contagem o consulta a cada caractere de cada token.
const MAPA_DE_BYTES = criarMapaDeBytes();

// Sem tokens especiais somados à contagem (ADR-3): um vocabulário com modelo de abertura poria o
// `<s>` no começo de todo texto. Um token especial escrito pelo visitante continua sendo
// reconhecido, como na biblioteca de referência.
const SEM_ESPECIAIS = { add_special_tokens: false };

/**
 * Diz se o `tokenizer.json` declara o esquema byte-level: o pré-tokenizador `ByteLevel`, sozinho
 * ou numa sequência, e o decodificador `ByteLevel`.
 *
 * @param {TokenizerJson} json O vocabulário.
 * @returns {boolean} `true` se os tokens são bytes pelo mapa do GPT-2.
 */
export const ehByteLevel = (json) => {
  const pre = json.pre_tokenizer;
  const etapas = pre?.type === "Sequence" ? (pre.pretokenizers ?? []) : [pre];
  return etapas.some((etapa) => etapa?.type === "ByteLevel") && json.decoder?.type === "ByteLevel";
};

/**
 * Converte um token na forma interna em bytes, pelo mapa do GPT-2.
 *
 * @param {string} token O token como o vocabulário o guarda ("Ġcasa", por exemplo).
 * @returns {Uint8Array} Os bytes do token.
 * @throws {Error} Se um caractere não está no mapa: o vocabulário não é o que declarou.
 */
const bytesDoToken = (token) => {
  const caracteres = [...token];
  const bytes = new Uint8Array(caracteres.length);
  caracteres.forEach((caractere, indice) => {
    const byte = MAPA_DE_BYTES.get(caractere);
    if (byte === undefined) throw new Error("token fora do esquema byte-level");
    bytes[indice] = byte;
  });
  return bytes;
};

/**
 * Cria o adaptador de um vocabulário aberto.
 *
 * @param {ClasseTokenizer} Tokenizer A classe `Tokenizer` da `@huggingface/tokenizers`.
 * @param {TokenizerJson} json O `tokenizer.json` do modelo, já lido.
 * @returns {{ contar: (texto: string) => ResultadoDaContagem }} O adaptador.
 * @throws {Error} Se o vocabulário não declara o esquema byte-level.
 */
export const criarAdaptadorHuggingFace = (Tokenizer, json) => {
  if (!ehByteLevel(json)) throw new Error("vocabulário sem o esquema byte-level");

  // A configuração do modelo (`tokenizer_config.json`) fica vazia: a referência, a biblioteca
  // `tokenizers` do Python, conta só com o `tokenizer.json`, e a contagem precisa ser a dela.
  const tokenizador = new Tokenizer(json, {});

  return {
    contar: (texto) => {
      const { ids, tokens } = tokenizador.encode(texto, SEM_ESPECIAIS);
      return juntarPartes(Uint32Array.from(ids), tokens.map(bytesDoToken));
    },
  };
};
