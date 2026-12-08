/**
 * @file Testes do imposto do português (`public/js/imposto.js`).
 *
 * As fórmulas do RF-09 e as frases de cada situação: mais, menos, igual, campo vazio e a
 * diferença que arredonda a zero (ADR-11). Os números do e-mail de exemplo (69 tokens contra 61
 * no `o200k_base`) são os do desenho de referência.
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  calcularImposto,
  formatarNumero,
  formatarRazao,
  fraseDoImposto,
  leituraDoImposto,
} from "../public/js/imposto.js";

describe("calcularImposto", () => {
  it("português com mais tokens: X e Y pelas fórmulas do RF-09", () => {
    const imposto = calcularImposto(69, 61);

    // X = (69 ÷ 61 − 1) × 100 = 13,1; Y = (1 − 61 ÷ 69) × 100 = 11,6.
    assert.equal(imposto.situacao, "mais");
    assert.equal(imposto.x, 13);
    assert.equal(imposto.y, 12);
    assert.equal(imposto.razao, 69 / 61);
  });

  it("português com menos tokens: os mesmos cálculos, sem sinal", () => {
    const imposto = calcularImposto(50, 54);

    // X = (50 ÷ 54 − 1) × 100 = −7,4; Y = (1 − 54 ÷ 50) × 100 = −8.
    assert.equal(imposto.situacao, "menos");
    assert.equal(imposto.x, 7);
    assert.equal(imposto.y, 8);
  });

  it("arredonda pelo valor absoluto: −12,5 vira 13, como +12,5", () => {
    // 9 ÷ 8 = 1,125 e 7 ÷ 8 = 0,875, exatos em binário: X de +12,5 e de −12,5.
    assert.equal(calcularImposto(9, 8).x, 13);
    assert.equal(calcularImposto(7, 8).x, 13);
  });

  it("contagens iguais", () => {
    assert.deepEqual(calcularImposto(61, 61), { situacao: "igual", x: 0, y: 0, razao: 1 });
  });

  it("um dos campos vazio deixa a comparação incompleta", () => {
    /** @type {[number, number][]} */
    const pares = [
      [0, 61],
      [69, 0],
      [0, 0],
    ];
    for (const [pt, en] of pares) {
      const imposto = calcularImposto(pt, en);
      assert.equal(imposto.situacao, "incompleto", `${pt} × ${en}`);
      assert.ok(Number.isNaN(imposto.razao));
    }
  });
});

describe("fraseDoImposto", () => {
  it("mais tokens: a frase do desenho de referência", () => {
    assert.equal(
      fraseDoImposto(calcularImposto(69, 61)),
      "O português usa 13% mais tokens que o inglês neste texto. No mesmo limite de contexto, " +
        "cabe 12% menos texto em português.",
    );
  });

  it("menos tokens: as frases dizem o contrário", () => {
    assert.equal(
      fraseDoImposto(calcularImposto(50, 54)),
      "O português usa 7% menos tokens que o inglês neste texto. No mesmo limite de contexto, " +
        "cabe 8% mais texto em português.",
    );
  });

  it("contagens iguais: o mesmo número de tokens, sem porcentagem", () => {
    const frase = fraseDoImposto(calcularImposto(61, 61));

    assert.equal(frase, "O português e o inglês usam o mesmo número de tokens neste texto.");
    assert.doesNotMatch(frase, /%/);
  });

  it("diferença que arredonda a zero: menos de 1%", () => {
    // 1001 ÷ 1000: X = 0,1 e Y = 0,1.
    assert.equal(
      fraseDoImposto(calcularImposto(1001, 1000)),
      "O português usa menos de 1% mais tokens que o inglês neste texto. No mesmo limite de " +
        "contexto, cabe menos de 1% menos texto em português.",
    );
  });

  it("campo vazio: pede os dois textos, sem porcentagem", () => {
    const frase = fraseDoImposto(calcularImposto(0, 61));

    assert.match(frase, /nos dois campos/);
    assert.doesNotMatch(frase, /%/);
  });

  it("porcentagem acima de mil com o ponto de milhar", () => {
    // 2241 ÷ 100: X = 2141%.
    assert.match(fraseDoImposto(calcularImposto(2241, 100)), /usa 2\.141% mais/);
  });
});

describe("leituraDoImposto", () => {
  it("com o sinal de cada lado", () => {
    assert.equal(leituraDoImposto(calcularImposto(69, 61)), "+13%");
    assert.equal(leituraDoImposto(calcularImposto(50, 54)), "−7%");
    assert.equal(leituraDoImposto(calcularImposto(61, 61)), "0%");
    assert.equal(leituraDoImposto(calcularImposto(1001, 1000)), "<1%");
  });
});

describe("formatarNumero", () => {
  it("separa o milhar com ponto", () => {
    assert.equal(formatarNumero(10000), "10.000");
    assert.equal(formatarNumero(69), "69");
  });
});

describe("formatarRazao", () => {
  it("duas casas sempre, com vírgula e o sinal de vezes", () => {
    assert.equal(formatarRazao(69 / 61), "1,13×");
    assert.equal(formatarRazao(1), "1,00×");
    assert.equal(formatarRazao(1.5), "1,50×");
    assert.equal(formatarRazao(50 / 54), "0,93×");
  });
});
