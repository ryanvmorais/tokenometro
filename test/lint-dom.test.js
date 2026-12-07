/**
 * @file Testes da regra de lint que proíbe transformar texto em HTML ou em código em `public/`.
 *
 * A página devolve na tela o texto que o visitante colou, e esse texto pode conter `<script>`.
 * A primeira camada de defesa é o lint recusar as formas de inserir HTML. O teste usa a API do
 * ESLint com a configuração real do repositório, sobre trechos que fingem ser um arquivo de
 * `public/js/`: se alguém afrouxar a regra, o portão deixa de pegar a forma proibida e este
 * teste falha.
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { ESLint } from "eslint";

// ---------------------------------------------------------------------------
// APOIO
// ---------------------------------------------------------------------------

// Raiz do repositório, para o ESLint achar o `eslint.config.mjs` de verdade.
const RAIZ = fileURLToPath(new URL("../", import.meta.url));

const eslint = new ESLint({ cwd: RAIZ });

/**
 * @param {string} codigo Trecho a analisar.
 * @param {string} [arquivo="public/js/x.js"] Caminho que o trecho finge ter.
 * @returns {Promise<string[]>} As regras que acusaram erro.
 */
const regrasQueFalham = async (codigo, arquivo = "public/js/x.js") => {
  const [resultado] = await eslint.lintText(codigo, { filePath: arquivo });
  return (resultado?.messages ?? [])
    .filter((mensagem) => mensagem.severity === 2)
    .map((mensagem) => mensagem.ruleId ?? "erro-de-sintaxe");
};

// ---------------------------------------------------------------------------
// FORMAS PROIBIDAS
// ---------------------------------------------------------------------------

describe("lint de public/: formas de inserir HTML ou código", () => {
  /** @type {Array<[string, string, string]>} Rótulo, trecho e regra esperada. */
  const casos = [
    ["innerHTML", "export const f = (el, t) => { el.innerHTML = t; };", "no-restricted-properties"],
    ["outerHTML", "export const f = (el, t) => { el.outerHTML = t; };", "no-restricted-properties"],
    [
      "insertAdjacentHTML",
      'export const f = (el, t) => { el.insertAdjacentHTML("beforeend", t); };',
      "no-restricted-properties",
    ],
    [
      "setHTMLUnsafe",
      "export const f = (el, t) => { el.setHTMLUnsafe(t); };",
      "no-restricted-properties",
    ],
    [
      "createContextualFragment",
      "export const f = (faixa, t) => faixa.createContextualFragment(t);",
      "no-restricted-properties",
    ],
    [
      "srcdoc",
      "export const f = (quadro, t) => { quadro.srcdoc = t; };",
      "no-restricted-properties",
    ],
    [
      "document.write",
      "export const f = (t) => { document.write(t); };",
      "no-restricted-properties",
    ],
    [
      "document.writeln",
      "export const f = (t) => { document.writeln(t); };",
      "no-restricted-properties",
    ],
    ["eval", "export const f = (t) => eval(t);", "no-eval"],
    ["new Function", "export const f = (t) => new Function(t);", "no-new-func"],
    ["setTimeout com texto", 'setTimeout("alert(1)", 10);', "no-implied-eval"],
  ];

  for (const [rotulo, trecho, regra] of casos) {
    it(`recusa ${rotulo}`, async () => {
      assert.deepEqual(await regrasQueFalham(trecho), [regra]);
    });
  }

  it("a recusa vale também em módulo de public/ fora de js/", async () => {
    const regras = await regrasQueFalham(
      "export const f = (el) => { el.innerHTML = ''; };",
      "public/x.js",
    );

    assert.deepEqual(regras, ["no-restricted-properties"]);
  });

  it("a recusa vale também em módulo com a extensão .mjs", async () => {
    const regras = await regrasQueFalham(
      "export const f = (el) => { el.innerHTML = ''; };",
      "public/js/x.mjs",
    );

    assert.deepEqual(regras, ["no-restricted-properties"]);
  });
});

// ---------------------------------------------------------------------------
// FORMAS PERMITIDAS
// ---------------------------------------------------------------------------

describe("lint de public/: o que é permitido", () => {
  it("aceita textContent e createElement", async () => {
    const trecho = `
      export const montar = (documento, texto) => {
        const p = documento.createElement("p");
        p.textContent = texto;
        return p;
      };
    `;

    assert.deepEqual(await regrasQueFalham(trecho), []);
  });

  it("não cobra a regra dos testes, que citam innerHTML em documentos de mentira", async () => {
    const trecho = "export const f = (el) => { el.innerHTML = ''; };";

    // O mesmo trecho é recusado em `public/`: a diferença é só o caminho do arquivo.
    assert.deepEqual(await regrasQueFalham(trecho, "public/js/x.js"), ["no-restricted-properties"]);
    assert.deepEqual(await regrasQueFalham(trecho, "test/x.js"), []);
  });
});
