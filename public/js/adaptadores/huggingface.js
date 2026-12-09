/**
 * @file Adaptador dos modelos abertos com `tokenizer.json` (Qwen4, Mistral Large 4, Gemma 4) pela
 * `@huggingface/tokenizers`.
 *
 * Recebe a classe `Tokenizer` da biblioteca e o `tokenizer.json` já lido, e conta sem tokens
 * especiais (ADR-3), devolvendo os ids e os bytes de cada token (ADR-5). Como no adaptador da
 * OpenAI, a biblioteca e o vocabulário vêm de fora: o worker os busca no próprio site, e os
 * testes os leem do disco.
 *
 * A biblioteca devolve cada token na forma interna do vocabulário, e não em bytes, e a forma
 * depende do esquema que o `tokenizer.json` declara (ADR-5 da spec 003). São dois:
 *
 * - **byte-level** (Qwen4, Mistral Large 4): cada byte vira um caractere pelo mapa do GPT-2. Os
 *   bytes visíveis do latim ficam como são, e os outros (espaço, quebra de linha, controle) passam
 *   para depois do U+0100, como o "Ġ" do espaço. O adaptador desfaz esse mapa. Os tokens
 *   acrescentados ao vocabulário (`added_tokens`, como `<|im_start|>`) são guardados como foram
 *   escritos, sem passar pelo mapa; nos dois vocabulários, todos são ASCII visível, que o mapa
 *   deixa como está, e o teste confere isso token a token. Um caractere fora do mapa é um erro, e
 *   não um byte inventado.
 * - **o do Gemma** (Gemma 4): o espaço vira "▁" antes da contagem, e o caractere que não está no
 *   vocabulário vira tokens de byte, escritos `<0xNN>`. O token de byte é o byte `NN`; os
 *   outros são o próprio texto, com "▁" de volta a espaço, em UTF-8. Um "▁" escrito pelo
 *   visitante também volta como espaço, como no decodificador do próprio Gemma: o vocabulário não
 *   distingue os dois.
 *
 * Um `tokenizer.json` que não declara nenhum dos dois é recusado ao montar o adaptador, em vez de
 * mostrar tokens trocados. O teste de ida e volta dos bytes prova o esquema de cada vocabulário
 * (`test/adaptadores.test.js`).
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
 * @property {EtapaDoTokenizerJson | null} [normalizer]
 * @property {EtapaDoTokenizerJson | null} [pre_tokenizer]
 * @property {EtapaDoTokenizerJson | null} [decoder]
 */

/**
 * Uma etapa do `tokenizer.json` (normalizador, pré-tokenizador ou decodificador), com os campos
 * que o adaptador lê para reconhecer o esquema.
 *
 * @typedef {object} EtapaDoTokenizerJson
 * @property {string} [type] O tipo da etapa, como `ByteLevel` ou `Replace`.
 * @property {EtapaDoTokenizerJson[]} [pretokenizers] As etapas de um pré-tokenizador `Sequence`.
 * @property {EtapaDoTokenizerJson[]} [decoders] As etapas de um decodificador `Sequence`.
 * @property {{ String?: string }} [pattern] O que um `Replace` ou um `Split` procura.
 * @property {string} [content] O que um `Replace` põe no lugar.
 * @property {string} [behavior] O que um `Split` faz com o trecho que divide.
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

// O sinal do espaço no esquema do Gemma (U+2581, "LOWER ONE EIGHTH BLOCK").
const SINAL_DO_ESPACO = "▁";

/**
 * Diz se uma etapa é um `Replace` de um texto fixo por outro.
 *
 * @param {EtapaDoTokenizerJson | null | undefined} etapa A etapa.
 * @param {string} de O texto procurado.
 * @param {string} para O texto posto no lugar.
 * @returns {boolean} `true` se a etapa troca `de` por `para`, e nada mais.
 */
const ehTroca = (etapa, de, para) =>
  etapa?.type === "Replace" && etapa.pattern?.String === de && etapa.content === para;

// Os comportamentos do `Split` que guardam o trecho dividido: o `Removed` o tiraria do texto, e
// os bytes dos tokens já não refariam o que foi escrito.
const DIVISOES_QUE_GUARDAM = new Set([
  "Isolated",
  "MergedWithPrevious",
  "MergedWithNext",
  "Contiguous",
]);

// As etapas que o decodificador do esquema do Gemma pode ter: o `Fuse` só junta textos, e
// qualquer outra (como o `Strip`, que tira o espaço do começo) mudaria o texto.
const DECODIFICADORES_DO_GEMMA = new Set(["Replace", "ByteFallback", "Fuse"]);

/**
 * Diz se o `tokenizer.json` declara o esquema do Gemma: o normalizador que troca o espaço por "▁"
 * e nada mais; o pré-tokenizador `Split`, que guarda o texto; e o decodificador em
 * sequência com o `Replace` de "▁" por espaço e o `ByteFallback`, mais o `Fuse` quando houver.
 *
 * Um vocabulário que põe um "▁" a mais no começo do texto (o `Prepend` no normalizador, ou o
 * `Metaspace`) não é deste esquema: a ida e volta dos bytes ganharia um espaço.
 *
 * @param {TokenizerJson} json O vocabulário.
 * @returns {boolean} `true` se os tokens são texto com "▁" no lugar do espaço e tokens de byte.
 */
export const ehEsquemaDoGemma = (json) => {
  const pre = json.pre_tokenizer;
  const decodificadores = json.decoder?.type === "Sequence" ? (json.decoder.decoders ?? []) : [];
  return (
    ehTroca(json.normalizer, " ", SINAL_DO_ESPACO) &&
    pre?.type === "Split" &&
    DIVISOES_QUE_GUARDAM.has(pre.behavior ?? "") &&
    decodificadores.every((etapa) => DECODIFICADORES_DO_GEMMA.has(etapa.type ?? "")) &&
    decodificadores.filter((etapa) => etapa.type === "Replace").length === 1 &&
    decodificadores.some((etapa) => ehTroca(etapa, SINAL_DO_ESPACO, " ")) &&
    decodificadores.some((etapa) => etapa.type === "ByteFallback")
  );
};

/**
 * Converte um token byte-level em bytes, pelo mapa do GPT-2.
 *
 * @param {string} token O token como o vocabulário o guarda ("Ġcasa", por exemplo).
 * @returns {Uint8Array} Os bytes do token.
 * @throws {Error} Se um caractere não está no mapa: o vocabulário não é o que declarou.
 */
const bytesDoTokenByteLevel = (token) => {
  const caracteres = [...token];
  const bytes = new Uint8Array(caracteres.length);
  caracteres.forEach((caractere, indice) => {
    const byte = MAPA_DE_BYTES.get(caractere);
    if (byte === undefined) throw new Error("token fora do esquema byte-level");
    bytes[indice] = byte;
  });
  return bytes;
};

// O token de byte do esquema do Gemma: `<0x0A>`, com os dois dígitos em maiúsculas.
const TOKEN_DE_BYTE = /^<0x([0-9A-F]{2})>$/;

const UTF8 = new TextEncoder();

/**
 * Converte um token do esquema do Gemma em bytes: o token de byte é o byte que ele escreve, e os
 * outros são o texto, com "▁" de volta a espaço, em UTF-8.
 *
 * @param {string} token O token como o vocabulário o guarda ("▁casa" ou `<0xEA>`, por exemplo).
 * @returns {Uint8Array} Os bytes do token.
 */
const bytesDoTokenDoGemma = (token) => {
  const byte = TOKEN_DE_BYTE.exec(token);
  if (byte) return Uint8Array.of(Number.parseInt(/** @type {string} */ (byte[1]), 16));
  return UTF8.encode(token.replaceAll(SINAL_DO_ESPACO, " "));
};

/**
 * Escolhe, pelo esquema que o `tokenizer.json` declara, como os tokens viram bytes.
 *
 * @param {TokenizerJson} json O vocabulário.
 * @returns {(token: string) => Uint8Array} A conversão do esquema.
 * @throws {Error} Se o vocabulário não declara nenhum dos dois esquemas.
 */
const conversaoDoEsquema = (json) => {
  if (ehByteLevel(json)) return bytesDoTokenByteLevel;
  if (ehEsquemaDoGemma(json)) return bytesDoTokenDoGemma;
  throw new Error("vocabulário sem esquema conhecido (byte-level ou o do Gemma)");
};

/**
 * Cria o adaptador de um vocabulário aberto.
 *
 * @param {ClasseTokenizer} Tokenizer A classe `Tokenizer` da `@huggingface/tokenizers`.
 * @param {TokenizerJson} json O `tokenizer.json` do modelo, já lido.
 * @returns {{ contar: (texto: string) => ResultadoDaContagem }} O adaptador.
 * @throws {Error} Se o vocabulário não declara nenhum dos dois esquemas.
 */
export const criarAdaptadorHuggingFace = (Tokenizer, json) => {
  const bytesDoToken = conversaoDoEsquema(json);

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
