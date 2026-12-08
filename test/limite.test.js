/**
 * @file Testes do limite de caracteres (`public/js/limite.js`).
 *
 * O corte em 10.000 pontos de código, a conta do que ficou de fora e o emoji na fronteira, que
 * ocupa duas unidades de UTF-16 e não pode ficar partido no campo (RF-02).
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { avisoDoLimite, contarCaracteres, LIMITE, limitarTexto } from "../public/js/limite.js";

// Um caractere fora do plano básico: duas unidades de UTF-16, um ponto de código.
const EMOJI = "🧾";

describe("contarCaracteres", () => {
  it("conta pontos de código: o emoji vale um", () => {
    assert.equal(contarCaracteres(`a${EMOJI}b`), 3);
    assert.equal(`a${EMOJI}b`.length, 4);
    assert.equal(contarCaracteres(""), 0);
  });
});

describe("limitarTexto", () => {
  it("o limite é de 10.000 caracteres", () => {
    assert.equal(LIMITE, 10_000);
  });

  it("texto no limite passa inteiro", () => {
    const texto = "a".repeat(LIMITE);

    assert.deepEqual(limitarTexto(texto), { texto, cortados: 0 });
  });

  it("corta em 10.000 e conta o que ficou de fora", () => {
    const resultado = limitarTexto("a".repeat(LIMITE + 1240));

    assert.equal(resultado.texto.length, LIMITE);
    assert.equal(resultado.cortados, 1240);
  });

  it("um caractere a mais fica de fora", () => {
    const resultado = limitarTexto("a".repeat(LIMITE) + "b");

    assert.equal(resultado.texto, "a".repeat(LIMITE));
    assert.equal(resultado.cortados, 1);
  });

  it("emoji na fronteira: entra inteiro ou fica inteiro de fora", () => {
    const antes = "a".repeat(LIMITE - 1);

    // O emoji é o 10.000º caractere: entra, com as duas unidades.
    const dentro = limitarTexto(`${antes}${EMOJI}b`);
    assert.equal(dentro.texto, `${antes}${EMOJI}`);
    assert.equal(dentro.cortados, 1);

    // O emoji é o 10.001º: sai inteiro, e conta um caractere.
    const fora = limitarTexto(`${antes}b${EMOJI}`);
    assert.equal(fora.texto, `${antes}b`);
    assert.equal(fora.cortados, 1);
  });

  it("texto feito só de emojis conta pontos de código, não unidades", () => {
    const resultado = limitarTexto(EMOJI.repeat(LIMITE + 3));

    assert.equal(contarCaracteres(resultado.texto), LIMITE);
    assert.equal(resultado.cortados, 3);
  });

  it("aceita o espaço que sobra no campo como limite", () => {
    assert.deepEqual(limitarTexto("abcdef", 4), { texto: "abcd", cortados: 2 });
    assert.deepEqual(limitarTexto("abc", 0), { texto: "", cortados: 3 });
    assert.deepEqual(limitarTexto("abc", -2), { texto: "", cortados: 3 });
  });
});

describe("avisoDoLimite", () => {
  it("o aviso do desenho de referência", () => {
    assert.equal(
      avisoDoLimite(1240),
      "Este campo aceita até 10.000 caracteres: 1.240 ficaram de fora.",
    );
  });

  it("um caractere de fora, no singular", () => {
    assert.equal(avisoDoLimite(1), "Este campo aceita até 10.000 caracteres: 1 ficou de fora.");
  });
});
