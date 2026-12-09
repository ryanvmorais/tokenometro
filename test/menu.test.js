/**
 * @file Testes do menu do celular (`public/js/menu.js`), num DOM simulado com um `matchMedia`
 *   injetado (RF-11, ADR-11).
 *
 * O `<details>` abre e fecha sozinho no navegador; o que se prova aqui é o que `ligarMenu`
 * acrescenta: o menu fecha com Esc (e o foco volta ao botão), com um clique num link, com um
 * clique fora, com o foco fora e quando a tela passa a ter 900 px. Cada caso tem o controle em que
 * o menu continua aberto. O linkedom não simula foco nem `KeyboardEvent`: o evento é um `Event`
 * com a tecla e o `relatedTarget` postos à mão, e o `focus()` do botão é espiado.
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseHTML } from "linkedom";

import { ligarMenu } from "../public/js/menu.js";

const HTML = `<!doctype html><html><body>
  <header><nav class="menu"><details>
    <summary class="menu-botao" aria-label="Menu">≡</summary>
    <ul class="menu-painel"><li><a href="#como-funciona">Como funciona</a></li></ul>
  </details></nav></header>
  <main><button type="button" id="fora">fora</button></main>
</body></html>`;

/**
 * Monta a página com o menu aberto e liga o script.
 *
 * @returns {{
 *   document: Document,
 *   window: Window & typeof globalThis,
 *   details: HTMLDetailsElement,
 *   resumo: HTMLElement,
 *   link: HTMLAnchorElement,
 *   fora: HTMLElement,
 *   focos: string[],
 *   mudarLargura: (casa: boolean) => void,
 *   consultas: string[],
 * }} a página, os elementos, os focos dados ao botão e um jeito de mudar a largura
 */
function montar() {
  const { document, window } = parseHTML(HTML);
  const details = /** @type {HTMLDetailsElement} */ (document.querySelector("details"));
  const resumo = /** @type {HTMLElement} */ (document.querySelector("summary"));
  const link = /** @type {HTMLAnchorElement} */ (document.querySelector(".menu-painel a"));
  const fora = /** @type {HTMLElement} */ (document.querySelector("#fora"));
  details.setAttribute("open", "");

  /** @type {string[]} */
  const focos = [];
  resumo.focus = () => {
    focos.push("summary");
  };

  /** @type {string[]} */
  const consultas = [];
  /** @type {((evento: { matches: boolean }) => void) | undefined} */
  let ouvinte;
  const janela = {
    document,
    /** @param {string} consulta */
    matchMedia: (consulta) => {
      consultas.push(consulta);
      return {
        matches: false,
        /**
         * @param {string} tipo
         * @param {(evento: { matches: boolean }) => void} funcao
         */
        addEventListener: (tipo, funcao) => {
          if (tipo === "change") ouvinte = funcao;
        },
      };
    },
  };
  ligarMenu(details, /** @type {any} */ (janela));

  return {
    document,
    window: /** @type {any} */ (window),
    details,
    resumo,
    link,
    fora,
    focos,
    consultas,
    mudarLargura: (casa) => ouvinte?.({ matches: casa }),
  };
}

/**
 * Cria um evento que sobe pela árvore, com as propriedades que o linkedom não põe sozinho.
 *
 * @param {Window & typeof globalThis} window a janela do documento simulado
 * @param {string} tipo o tipo do evento
 * @param {Record<string, unknown>} [extras] a tecla, o `relatedTarget`
 * @returns {Event} o evento
 */
function evento(window, tipo, extras = {}) {
  return Object.assign(new window.Event(tipo, { bubbles: true }), extras);
}

describe("ligarMenu: o que o <details> não faz sozinho (RF-11)", () => {
  it("fecha com Esc e devolve o foco ao botão; outra tecla não fecha", () => {
    const { window, details, link, focos } = montar();

    link.dispatchEvent(evento(window, "keydown", { key: "Enter" }));
    assert.equal(details.hasAttribute("open"), true);
    assert.deepEqual(focos, []);

    link.dispatchEvent(evento(window, "keydown", { key: "Escape" }));
    assert.equal(details.hasAttribute("open"), false);
    assert.deepEqual(focos, ["summary"]);
  });

  it("Esc com o menu fechado não mexe no foco", () => {
    const { window, document, details, focos } = montar();
    details.removeAttribute("open");

    document.body.dispatchEvent(evento(window, "keydown", { key: "Escape" }));
    assert.deepEqual(focos, []);
  });

  it("fecha com um clique num link do menu; o clique no painel fora de um link não fecha", () => {
    const { window, document, details, link } = montar();

    document.querySelector(".menu-painel")?.dispatchEvent(evento(window, "click"));
    assert.equal(details.hasAttribute("open"), true);

    link.dispatchEvent(evento(window, "click"));
    assert.equal(details.hasAttribute("open"), false);
  });

  it("fecha com um clique fora do menu; o clique dentro não fecha", () => {
    const { window, details, resumo, fora } = montar();

    resumo.dispatchEvent(evento(window, "click"));
    assert.equal(details.hasAttribute("open"), true);

    fora.dispatchEvent(evento(window, "click"));
    assert.equal(details.hasAttribute("open"), false);
  });

  it("fecha quando o foco sai do menu; o foco que fica dentro não fecha", () => {
    const { window, details, resumo, link, fora } = montar();

    resumo.dispatchEvent(evento(window, "focusout", { relatedTarget: link }));
    assert.equal(details.hasAttribute("open"), true);

    link.dispatchEvent(evento(window, "focusout", { relatedTarget: fora }));
    assert.equal(details.hasAttribute("open"), false);
  });

  it("o foco que sai sem destino (a janela perdeu o foco) não fecha", () => {
    const { window, details, link, fora } = montar();

    link.dispatchEvent(evento(window, "focusout", { relatedTarget: null }));
    assert.equal(details.hasAttribute("open"), true);

    // Controle: o mesmo evento com um destino fora do menu fecha.
    link.dispatchEvent(evento(window, "focusout", { relatedTarget: fora }));
    assert.equal(details.hasAttribute("open"), false);
  });

  it("fecha quando a tela passa a ter 900 px; ficar estreita não fecha", () => {
    const { details, consultas, mudarLargura } = montar();
    assert.deepEqual(consultas, ["(min-width: 900px)"]);

    mudarLargura(false);
    assert.equal(details.hasAttribute("open"), true);

    mudarLargura(true);
    assert.equal(details.hasAttribute("open"), false);
  });
});
