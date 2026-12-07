/**
 * @file Testes das regras de lint de `public/`: nada de transformar texto em HTML ou em código,
 * nem de guardá-lo no navegador, também nos workers.
 *
 * A página devolve na tela o texto que o visitante colou, e esse texto pode conter `<script>`.
 * A primeira camada de defesa é o lint recusar as formas de inserir HTML; a guarda do que fica
 * no navegador é ele recusar o armazenamento (`localStorage`, `indexedDB`, cookie). O teste usa
 * a API do ESLint com a configuração real do repositório, sobre trechos que fingem ser um
 * arquivo de `public/js/`: se alguém afrouxar a regra, o portão deixa de pegar a forma proibida
 * e este teste falha.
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
// ARMAZENAMENTO DO NAVEGADOR
// ---------------------------------------------------------------------------

describe("lint de public/: armazenamento do navegador", () => {
  // Um caso por nome barrado, na lista escrita aqui (e não importada da configuração): tirar um
  // nome da regra derruba o caso dele. O objeto é um parâmetro, para que o mesmo trecho, fora de
  // `public/`, não esbarre no `no-undef` e sirva de controle positivo.
  /** @type {Array<[string, string]>} Nome e trecho que o acessa a partir de um objeto. */
  const PELO_OBJETO = [
    ["localStorage", 'export const f = (janela, t) => janela.localStorage.setItem("t", t);'],
    ["sessionStorage", 'export const f = (janela, t) => janela.sessionStorage.setItem("t", t);'],
    ["indexedDB", 'export const f = (janela) => janela.indexedDB.open("textos");'],
    ["cookie", "export const f = (doc, t) => { doc.cookie = t; };"],
    ["caches", 'export const f = (janela) => janela.caches.open("textos");'],
    ["cookieStore", 'export const f = (janela, t) => janela.cookieStore.set("t", t);'],
  ];

  for (const [nome, trecho] of PELO_OBJETO) {
    it(`recusa ${nome} acessado a partir de um objeto`, async () => {
      assert.deepEqual(await regrasQueFalham(trecho), ["no-restricted-properties"]);
    });

    it(`aceita o mesmo acesso a ${nome} fora de public/`, async () => {
      assert.deepEqual(await regrasQueFalham(trecho, "test/x.js"), []);
    });
  }

  /** @type {Array<[string, string, string]>} Rótulo, trecho e regra esperada. */
  const OUTRAS_FORMAS = [
    [
      "localStorage solto",
      'export const f = (t) => localStorage.setItem("t", t);',
      "no-restricted-globals",
    ],
    [
      "sessionStorage solto",
      'export const f = (t) => sessionStorage.setItem("t", t);',
      "no-restricted-globals",
    ],
    [
      "indexedDB solto",
      'export const f = () => indexedDB.open("textos");',
      "no-restricted-globals",
    ],
    ["caches solto", 'export const f = () => caches.open("textos");', "no-restricted-globals"],
    [
      "cookieStore solto",
      'export const f = (t) => cookieStore.set("t", t);',
      "no-restricted-globals",
    ],
    [
      "document.cookie",
      "export const f = (t) => { document.cookie = t; };",
      "no-restricted-properties",
    ],
    [
      "window.localStorage",
      "export const f = () => window.localStorage.clear();",
      "no-restricted-properties",
    ],
    [
      "localStorage desestruturado",
      "const { localStorage: guardado } = window;\nexport default guardado;",
      "no-restricted-properties",
    ],
  ];

  for (const [rotulo, trecho, regra] of OUTRAS_FORMAS) {
    it(`recusa ${rotulo}`, async () => {
      assert.deepEqual(await regrasQueFalham(trecho), [regra]);
    });
  }

  it("aceita uma variável local com o nome de um armazenamento", async () => {
    // A regra barra o global, não o nome: uma variável própria não guarda nada no navegador.
    const trecho =
      "export const f = () => { const localStorage = new Map(); return localStorage; };";

    assert.deepEqual(await regrasQueFalham(trecho), []);
  });
});

// ---------------------------------------------------------------------------
// WORKERS
// ---------------------------------------------------------------------------

describe("lint de public/: os workers", () => {
  it("conhece os globais do worker, que a página não tem", async () => {
    const trecho = 'self.onmessage = () => { importScripts("x.js"); };';

    assert.deepEqual(await regrasQueFalham(trecho, "public/js/x.worker.js"), []);
    // Controle: o mesmo trecho numa página acusa o `importScripts`, que só o worker conhece.
    assert.deepEqual(await regrasQueFalham(trecho, "public/js/x.js"), ["no-undef"]);
  });

  for (const arquivo of ["public/js/x.worker.js", "public/js/x.worker.mjs"]) {
    it(`não deixa ${arquivo} usar document, que não existe no worker`, async () => {
      const trecho = 'export const f = () => document.createElement("p");';

      assert.deepEqual(await regrasQueFalham(trecho, arquivo), ["no-undef"]);
      // Controle: na página, o mesmo trecho passa.
      assert.deepEqual(await regrasQueFalham(trecho, "public/js/x.js"), []);
    });
  }

  /** @type {Array<[string, string, string]>} Rótulo, trecho e regra esperada. */
  const PROIBIDAS_NO_WORKER = [
    ["innerHTML", "export const f = (el, t) => { el.innerHTML = t; };", "no-restricted-properties"],
    ["eval", "export const f = (t) => eval(t);", "no-eval"],
    [
      "indexedDB solto",
      'export const f = () => indexedDB.open("textos");',
      "no-restricted-globals",
    ],
    [
      "self.indexedDB",
      'export const f = () => self.indexedDB.open("textos");',
      "no-restricted-properties",
    ],
    // O Cache API também existe no worker, que poderia guardar nele a resposta com o texto.
    ["caches solto", 'export const f = () => caches.open("textos");', "no-restricted-globals"],
  ];

  for (const [rotulo, trecho, regra] of PROIBIDAS_NO_WORKER) {
    it(`recusa ${rotulo} no worker, como na página`, async () => {
      assert.deepEqual(await regrasQueFalham(trecho, "public/js/tokenizador.worker.js"), [regra]);
    });
  }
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
