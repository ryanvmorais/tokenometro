/**
 * @file Testes do texto legível de cada token (`public/js/pedacos.js`).
 *
 * Os tokens entram como bytes, como os adaptadores os devolvem. Os casos são os do RF-06 e do
 * RF-07: o texto legível, o caractere partido em vários tokens, o espaço, a quebra de linha e a
 * tabulação, e a junção dos pedaços que refaz o texto. Os bytes do 🧾 partido são os que o
 * `o200k_base` devolve para " 🧾" no fim do e-mail de exemplo.
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pedacosLegiveis } from "../public/js/pedacos.js";

const UTF8 = new TextEncoder();

/**
 * Monta os bytes e as fronteiras a partir de uma lista de tokens.
 *
 * @param {(string | number[])[]} tokens Cada token como texto ou como os bytes dele.
 * @returns {[Uint8Array, Uint32Array]} Os bytes em sequência e o fim de cada token.
 */
const montar = (tokens) => {
  const partes = tokens.map((token) =>
    typeof token === "string" ? UTF8.encode(token) : Uint8Array.from(token),
  );
  const bytes = new Uint8Array(partes.reduce((soma, parte) => soma + parte.length, 0));
  const fronteiras = new Uint32Array(partes.length);
  let fim = 0;
  partes.forEach((parte, indice) => {
    bytes.set(parte, fim);
    fim += parte.length;
    fronteiras[indice] = fim;
  });
  return [bytes, fronteiras];
};

describe("pedacosLegiveis", () => {
  it("um pedaço por token, com o texto legível", () => {
    const pedacos = pedacosLegiveis(...montar(["Oi", ",", " Marina", " três"]));

    assert.deepEqual(pedacos, [
      { texto: "Oi", tokens: 1, parcial: false },
      { texto: ",", tokens: 1, parcial: false },
      { texto: " Marina", tokens: 1, parcial: false },
      { texto: " três", tokens: 1, parcial: false },
    ]);
  });

  it("o emoji partido em três tokens vira um pedaço parcial", () => {
    // " 🧾" = 20 F0 9F A7 BE, partido como o o200k_base parte: [20 F0 9F] [A7] [BE].
    const pedacos = pedacosLegiveis(
      ...montar([" Obrig", "ado", [0x20, 0xf0, 0x9f], [0xa7], [0xbe]]),
    );

    assert.deepEqual(pedacos.at(-1), { texto: " 🧾", tokens: 3, parcial: true });
    assert.equal(pedacos.length, 3);
  });

  it("o acento partido entre dois tokens junta os dois", () => {
    // "é" = C3 A9.
    const pedacos = pedacosLegiveis(...montar(["caf", [0xc3], [0xa9], "!"]));

    assert.deepEqual(pedacos, [
      { texto: "caf", tokens: 1, parcial: false },
      { texto: "é", tokens: 2, parcial: true },
      { texto: "!", tokens: 1, parcial: false },
    ]);
  });

  it("espaço, quebra de linha e tabulação ficam no texto do pedaço", () => {
    const pedacos = pedacosLegiveis(...montar([" a", "\n", "\t", "  b"]));

    assert.deepEqual(
      pedacos.map((pedaco) => pedaco.texto),
      [" a", "\n", "\t", "  b"],
    );
  });

  it("juntar os pedaços refaz o texto", () => {
    const texto = "Obrigado 🧾\n\tção é 15h";
    // Um token por byte: o caso que mais parte caracteres.
    const pedacos = pedacosLegiveis(...montar(Array.from(UTF8.encode(texto), (byte) => [byte])));

    assert.equal(pedacos.map((pedaco) => pedaco.texto).join(""), texto);
    assert.equal(
      pedacos.reduce((soma, pedaco) => soma + pedaco.tokens, 0),
      UTF8.encode(texto).length,
    );
  });

  it("bytes que terminam no meio de um caractere ainda aparecem, marcados", () => {
    const pedacos = pedacosLegiveis(...montar(["a", [0xf0, 0x9f]]));

    assert.deepEqual(pedacos, [
      { texto: "a", tokens: 1, parcial: false },
      { texto: "�", tokens: 1, parcial: true },
    ]);
  });

  it("nenhum token, nenhum pedaço", () => {
    assert.deepEqual(pedacosLegiveis(new Uint8Array(0), new Uint32Array(0)), []);
  });
});
