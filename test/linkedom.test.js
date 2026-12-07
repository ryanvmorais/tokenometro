/**
 * @file Teste mínimo do DOM simulado que os testes da tela usam.
 *
 * O `linkedom` monta um documento sem navegador, e os testes de `public/js/tela.js` vão conferir
 * nele os nós que a página cria. Este teste prova a montagem e o comportamento de que esses
 * testes dependem: texto posto por `textContent` continua texto, mesmo quando parece marcação.
 * Se uma versão nova do `linkedom` mudar isso, o erro aparece aqui, e não espalhado pela tela.
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseHTML } from "linkedom";

// Texto escrito para o teste: uma imagem que, se virasse nó, rodaria código no `onerror`.
const MARCACAO = '<img src="x" onerror="alert(1)"> e mais texto';

describe("linkedom: o documento dos testes", () => {
  it("monta um documento a partir do HTML", () => {
    const { document } = parseHTML(
      '<!doctype html><html lang="pt-BR"><body><main></main></body></html>',
    );

    assert.equal(document.documentElement.getAttribute("lang"), "pt-BR");
    assert.equal(document.querySelector("main")?.tagName, "MAIN");
  });

  it("guarda como texto a marcação posta por textContent", () => {
    const { document } = parseHTML("<!doctype html><html><body></body></html>");
    const paragrafo = document.createElement("p");

    paragrafo.textContent = MARCACAO;

    assert.equal(paragrafo.children.length, 0);
    assert.equal(paragrafo.textContent, MARCACAO);
  });

  it("controle: a mesma marcação posta por innerHTML vira nó", () => {
    const { document } = parseHTML("<!doctype html><html><body></body></html>");
    const paragrafo = document.createElement("p");

    paragrafo.innerHTML = MARCACAO;

    assert.equal(paragrafo.children.length, 1);
    assert.equal(paragrafo.children[0]?.tagName, "IMG");
  });
});
