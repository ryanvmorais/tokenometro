/**
 * @file Adaptador dos encodings da OpenAI (`o200k_base`, `cl100k_base`) pelo `gpt-tokenizer`.
 *
 * Recebe o módulo de um encoding já importado e conta com ele, devolvendo os ids e os bytes de
 * cada token (ADR-2, ADR-5). O módulo vem de fora porque o caminho muda com o lugar: o worker o
 * importa de `vendor/`, servido pelo site, e os testes, de `node_modules`. O adaptador em si não
 * carrega nada.
 *
 * Os bytes de cada token saem do `decodeNativeGenerator`, que o pacote não expõe na API pública:
 * a API pública só devolve texto, e um token que parte um caractere vira "�" nela. Se uma versão
 * nova mudar esse método, o teste de ida e volta dos bytes acusa (`test/adaptadores.test.js`).
 */

// @ts-check

/**
 * @typedef {object} ResultadoDaContagem
 * @property {Uint32Array} ids Os ids dos tokens, na ordem do texto.
 * @property {Uint8Array} bytes Os bytes de todos os tokens, em sequência.
 * @property {Uint32Array} fronteiras O fim de cada token em `bytes`.
 */

/**
 * O que o adaptador usa do módulo de um encoding do `gpt-tokenizer`.
 *
 * @typedef {object} ModuloOpenAI
 * @property {(texto: string, opcoes?: { disallowedSpecial?: Set<string> }) => number[]} encode
 *   Os ids do texto.
 * @property {{ bytePairEncodingCoreProcessor: {
 *   decodeNativeGenerator: (ids: Iterable<number>) => Iterable<string | Uint8Array>
 * } }} default A instância do encoding, com o decodificador de bytes.
 */

// Os nomes dos tokens especiais (`<|endoftext|>`) são texto comum quando o visitante os
// escreve: sem esta opção, o `encode` lança um erro, e a contagem quebraria com um texto colado.
// É o que o `encode_ordinary` do `tiktoken` faz, e os ids de referência saem dele.
const SEM_ESPECIAIS = { disallowedSpecial: new Set() };

// Um codificador só, reaproveitado em toda contagem: os bytes do texto saem dele em UTF-8.
const UTF8 = new TextEncoder();

/**
 * Cria o adaptador de um encoding da OpenAI.
 *
 * @param {ModuloOpenAI} modulo O módulo do encoding (`esm/encoding/o200k_base.js`, por exemplo).
 * @returns {{ contar: (texto: string) => ResultadoDaContagem }} O adaptador.
 */
export const criarAdaptadorOpenAI = (modulo) => {
  const decodificador = modulo.default.bytePairEncodingCoreProcessor;

  return {
    contar: (texto) => {
      const ids = Uint32Array.from(modulo.encode(texto, SEM_ESPECIAIS));

      // Cada token vem como texto (o caso comum) ou como bytes (quando parte um caractere).
      const partes = Array.from(decodificador.decodeNativeGenerator(ids), (parte) =>
        typeof parte === "string" ? UTF8.encode(parte) : parte,
      );

      const fronteiras = new Uint32Array(partes.length);
      let fim = 0;
      partes.forEach((parte, indice) => {
        fim += parte.length;
        fronteiras[indice] = fim;
      });

      const bytes = new Uint8Array(fim);
      partes.forEach((parte, indice) => bytes.set(parte, (fronteiras[indice] ?? 0) - parte.length));

      return { ids, bytes, fronteiras };
    },
  };
};
