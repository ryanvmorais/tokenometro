/**
 * @file Testes das funções de desenho (`public/js/tela.js`), num DOM simulado (ADR-6).
 *
 * O que se prova aqui é a estrutura que as funções montam: a marcação do visitante vira texto
 * (RF-08), o pedaço parcial fica marcado (RF-07), e o ponteiro e as barras ficam presos à escala,
 * com o valor real no número (ADR-15). Leiaute e cores são conferidos no navegador.
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseHTML } from "linkedom";

import { calcularImposto } from "../public/js/imposto.js";
import {
  desenharComparacao,
  desenharContagem,
  desenharFaixa,
  desenharMostrador,
  desenharTokens,
  posicaoDoPonteiro,
} from "../public/js/tela.js";

/** @typedef {import("../public/js/pedacos.js").Pedaco} Pedaco */

/**
 * Monta um documento com o trecho de HTML dado no corpo.
 *
 * @param {string} corpo O HTML do corpo.
 * @returns {Document} O documento.
 */
const documento = (corpo) =>
  parseHTML(`<!doctype html><html lang="pt-BR"><body>${corpo}</body></html>`).document;

/**
 * Busca um elemento que o teste sabe que existe.
 *
 * @param {ParentNode} raiz Onde buscar.
 * @param {string} seletor O seletor.
 * @returns {HTMLElement} O elemento.
 */
const achar = (raiz, seletor) => {
  const elemento = raiz.querySelector(seletor);
  assert.ok(elemento !== null, `sem ${seletor}`);
  return /** @type {HTMLElement} */ (elemento);
};

/**
 * Monta pedaços simples, um token cada.
 *
 * @param {string[]} textos Os textos.
 * @returns {Pedaco[]} Os pedaços.
 */
const simples = (textos) => textos.map((texto) => ({ texto, tokens: 1, parcial: false }));

// Marcação escrita para o teste: se virasse nó, rodaria código.
const MARCACAO = ['<script>alert("x")</script>', '<img src="x" onerror="alert(1)">'];

describe("desenharTokens", () => {
  it("um bloco por pedaço, na ordem, com as cores alternadas", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");

    desenharTokens(caixa, simples(["Oi", ",", " Marina"]));

    const blocos = [...caixa.children];
    assert.deepEqual(
      blocos.map((bloco) => bloco.className),
      ["tk tk-a", "tk tk-b", "tk tk-a"],
    );
    assert.equal(blocos[0]?.textContent, "Oi");
  });

  it("o espaço vira o sinal, escondido do leitor de tela, com o espaço real ao lado", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");

    desenharTokens(caixa, simples([" Marina", "\n", "\t"]));

    const [marina, quebra, tabulacao] = [...caixa.children];
    const sinal = achar(/** @type {Element} */ (marina), ".esp");
    assert.equal(sinal.textContent, "·");
    assert.equal(sinal.getAttribute("aria-hidden"), "true");
    assert.equal(achar(/** @type {Element} */ (marina), ".real").textContent, " ");
    assert.equal(marina?.lastChild?.textContent, "Marina");
    assert.equal(achar(/** @type {Element} */ (quebra), ".esp").textContent, "↵");
    assert.equal(achar(/** @type {Element} */ (quebra), ".real").textContent, "\n");
    assert.equal(achar(/** @type {Element} */ (tabulacao), ".esp").textContent, "→");
  });

  it("sem os sinais, os blocos refazem o texto", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");
    const textos = ["Obrig", "ado", " 🧾", "\n", "  fim"];

    desenharTokens(caixa, [
      ...simples(textos.slice(0, 2)),
      { texto: " 🧾", tokens: 3, parcial: true },
      ...simples(textos.slice(3)),
    ]);

    for (const descartado of caixa.querySelectorAll(".esp, small")) descartado.remove();
    assert.equal(caixa.textContent, textos.join(""));
  });

  it("o pedaço parcial fica tracejado e diz quantos tokens são", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");

    desenharTokens(caixa, [
      { texto: " Obrig", tokens: 1, parcial: false },
      { texto: " 🧾", tokens: 3, parcial: true },
    ]);

    const grupo = achar(caixa, ".tk-grupo");
    assert.equal(grupo.classList.contains("tk"), false);
    assert.equal(achar(grupo, ".esp").textContent, "·");
    assert.equal(achar(grupo, "small").textContent, "3 tokens");
    assert.match(grupo.textContent ?? "", /🧾/);
  });

  it("a marcação do visitante vira texto, letra por letra", () => {
    const doc = documento('<div class="tokens"></div>');
    const caixa = achar(doc, ".tokens");

    desenharTokens(caixa, simples(MARCACAO));

    assert.equal(caixa.querySelectorAll("script, img").length, 0);
    for (const sinal of caixa.querySelectorAll(".esp")) sinal.remove();
    assert.equal(caixa.textContent, MARCACAO.join(""));
  });

  it("controle: a mesma marcação por innerHTML, no mesmo documento, cria os elementos", () => {
    const doc = documento('<div class="tokens"></div>');
    const caixa = achar(doc, ".tokens");

    caixa.innerHTML = MARCACAO.join("");

    assert.equal(caixa.querySelectorAll("script, img").length, 2);
  });

  it("sem pedaços, a mensagem no lugar dos tokens", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");

    desenharTokens(caixa, "Os tokens deste texto aparecem aqui.");

    assert.equal(achar(caixa, ".tokens-vazio").textContent, "Os tokens deste texto aparecem aqui.");
    assert.equal(caixa.children.length, 1);
  });
});

describe("desenharContagem", () => {
  it("tokens em negrito e caracteres, no plural", () => {
    const linha = achar(documento('<p class="contagem"></p>'), ".contagem");

    desenharContagem(linha, 69, 266);

    assert.equal(achar(linha, "strong").textContent, "69 tokens");
    assert.equal(linha.textContent, "69 tokens · 266 caracteres");
  });

  it("no singular e com o milhar", () => {
    const linha = achar(documento('<p class="contagem"></p>'), ".contagem");

    desenharContagem(linha, 1, 1);
    assert.equal(linha.textContent, "1 token · 1 caractere");

    desenharContagem(linha, 2489, 10000);
    assert.equal(linha.textContent, "2.489 tokens · 10.000 caracteres");
  });

  it("sem contagem ainda: um traço no lugar dos tokens", () => {
    const linha = achar(documento('<p class="contagem"></p>'), ".contagem");

    desenharContagem(linha, null, 266);

    assert.equal(linha.textContent, "— tokens · 266 caracteres");
  });
});

describe("desenharMostrador", () => {
  const svg = () =>
    /** @type {SVGSVGElement} */ (
      /** @type {unknown} */ (achar(documento('<svg class="mostrador"></svg>'), ".mostrador"))
    );

  /**
   * @param {SVGSVGElement} mostrador
   * @returns {string[]} As coordenadas do ponteiro.
   */
  const agulha = (mostrador) => {
    const linha = achar(mostrador, ".agulha");
    return ["x1", "y1", "x2", "y2"].map((nome) => linha.getAttribute(nome) ?? "");
  };

  it("+13%: o arco e o ponteiro do desenho de referência", () => {
    const mostrador = svg();

    desenharMostrador(mostrador, calcularImposto(69, 61));

    assert.equal(
      achar(mostrador, ".arco-fundo").getAttribute("d"),
      "M 28 116 A 92 92 0 0 1 212 116",
    );
    assert.equal(
      achar(mostrador, ".arco-valor").getAttribute("d"),
      "M 28 116 A 92 92 0 0 1 35.6 79.5",
    );
    assert.deepEqual(agulha(mostrador), ["132.8", "121.6", "48.4", "85.0"]);
    assert.equal(mostrador.querySelectorAll(".marca").length, 11);
    assert.equal(mostrador.querySelectorAll(".marca-sinal").length, 5);
    assert.equal(
      mostrador.getAttribute("aria-label"),
      "Medidor do imposto do português apontando +13%",
    );
  });

  it("acima de +100%: o ponteiro para no fim da escala", () => {
    const mostrador = svg();
    const imposto = calcularImposto(240, 100);

    desenharMostrador(mostrador, imposto);

    assert.equal(imposto.x, 140);
    assert.equal(posicaoDoPonteiro(imposto), 100);
    assert.deepEqual(agulha(mostrador).slice(2), ["198.0", "116.0"]);
    assert.match(mostrador.getAttribute("aria-label") ?? "", /\+140%/);
  });

  it("português com menos tokens: o ponteiro no zero, sem arco", () => {
    const mostrador = svg();

    desenharMostrador(mostrador, calcularImposto(50, 54));

    assert.equal(mostrador.querySelector(".arco-valor"), null);
    assert.deepEqual(agulha(mostrador), ["134.0", "116.0", "42.0", "116.0"]);
    assert.equal(achar(mostrador, ".agulha").getAttribute("class"), "agulha");
  });

  it("sem leitura: o ponteiro parado, sem arco", () => {
    const mostrador = svg();

    desenharMostrador(mostrador, null);

    assert.equal(mostrador.querySelector(".arco-valor"), null);
    assert.equal(achar(mostrador, ".agulha").getAttribute("class"), "agulha agulha-parada");
    assert.equal(
      mostrador.getAttribute("aria-label"),
      "Medidor do imposto do português sem leitura",
    );
  });
});

// O grupo da comparação como o `index.html` o traz.
const COMPARACAO = `<div class="comparacao">
  <div class="comp-linha"><span class="comp-trilho"></span><b class="comp-numero"></b></div>
  <div class="comp-linha"><span class="comp-trilho"></span><b class="comp-numero"></b></div>
</div>`;

describe("desenharComparacao", () => {
  /**
   * @param {HTMLElement} comparacao
   * @returns {{ numero: string, larguras: string[], classes: string[] }[]} O que cada linha tem.
   */
  const linhas = (comparacao) =>
    [...comparacao.querySelectorAll(".comp-linha")].map((linha) => {
      const partes = [...achar(linha, ".comp-trilho").children].map(
        (parte) => /** @type {HTMLElement} */ (parte),
      );
      return {
        numero: achar(linha, ".comp-numero").textContent ?? "",
        larguras: partes.map((parte) => parte.style.width),
        classes: partes.map((parte) => parte.className),
      };
    });

  it("o português mais longo: o trilho inteiro, com o excesso hachurado", () => {
    const comparacao = achar(documento(COMPARACAO), ".comparacao");

    desenharComparacao(comparacao, { pt: 69, en: 61 });

    const [pt, en] = linhas(comparacao);
    assert.equal(pt?.numero, "69");
    assert.deepEqual(pt?.classes, ["comp-base", "comp-excesso"]);
    assert.equal(Number.parseFloat(pt?.larguras[0] ?? "").toFixed(1), "88.4");
    assert.equal(Number.parseFloat(pt?.larguras[1] ?? "").toFixed(1), "11.6");
    assert.equal(en?.numero, "61");
    assert.deepEqual(en?.classes, ["comp-base"]);
    assert.equal(Number.parseFloat(en?.larguras[0] ?? "").toFixed(1), "88.4");
  });

  it("o inglês mais longo: o excesso passa para o inglês", () => {
    const comparacao = achar(documento(COMPARACAO), ".comparacao");

    desenharComparacao(comparacao, { pt: 50, en: 54 });

    const [pt, en] = linhas(comparacao);
    assert.deepEqual(pt?.classes, ["comp-base"]);
    assert.deepEqual(en?.classes, ["comp-base", "comp-excesso"]);
  });

  it("contagens iguais: as duas barras inteiras, sem excesso", () => {
    const comparacao = achar(documento(COMPARACAO), ".comparacao");

    desenharComparacao(comparacao, { pt: 61, en: 61 });

    for (const linha of linhas(comparacao)) {
      assert.deepEqual(linha.classes, ["comp-base"]);
      assert.equal(linha.larguras[0], "100%");
    }
  });

  it("sem leitura: trilhos vazios e traço no número", () => {
    const comparacao = achar(documento(COMPARACAO), ".comparacao");
    desenharComparacao(comparacao, { pt: 69, en: 61 });

    desenharComparacao(comparacao, null);

    for (const linha of linhas(comparacao)) {
      assert.equal(linha.numero, "—");
      assert.deepEqual(linha.classes, []);
    }
  });
});

// A faixa como o `index.html` a traz, só com o que `desenharFaixa` toca.
const FAIXA = `<section class="faixa">${COMPARACAO}
  <svg class="mostrador"></svg>
  <p class="leitura-grande"></p><p class="leitura-legenda"></p><p class="frase-imposto"></p>
  <button class="botao-tentar" hidden>Tentar de novo</button>
</section>`;

describe("desenharFaixa", () => {
  /** @param {HTMLElement} faixa */
  const textos = (faixa) =>
    [".leitura-grande", ".leitura-legenda", ".frase-imposto"].map(
      (seletor) => achar(faixa, seletor).textContent,
    );

  const BASE = { tokenizador: "o200k_base", tamanho: "1,0 MB", tokens: null, imposto: null };

  it("pronto: a leitura, a legenda e a frase do desenho de referência", () => {
    const faixa = achar(documento(FAIXA), ".faixa");

    desenharFaixa(faixa, {
      ...BASE,
      situacao: "pronto",
      tokens: { pt: 69, en: 61 },
      imposto: calcularImposto(69, 61),
    });

    assert.deepEqual(textos(faixa), [
      "+13%",
      "a mais em português · o200k_base",
      "O português usa 13% mais tokens que o inglês neste texto. No mesmo limite de contexto, " +
        "cabe 12% menos texto em português.",
    ]);
    assert.equal(achar(faixa, ".botao-tentar").hidden, true);
  });

  it("pronto, com um campo vazio: a faixa fica como vazia", () => {
    const faixa = achar(documento(FAIXA), ".faixa");

    desenharFaixa(faixa, {
      ...BASE,
      situacao: "pronto",
      tokens: { pt: 0, en: 61 },
      imposto: calcularImposto(0, 61),
    });

    const [leitura, legenda, frase] = textos(faixa);
    assert.equal(leitura, "Livre");
    assert.equal(legenda, "o200k_base sem leitura");
    assert.match(frase ?? "", /nos dois campos/);
    assert.equal(achar(faixa, ".comp-numero").textContent, "—");
  });

  it("carregando: aguarde, com o tamanho do download", () => {
    const faixa = achar(documento(FAIXA), ".faixa");

    desenharFaixa(faixa, { ...BASE, situacao: "carregando" });

    assert.deepEqual(textos(faixa), [
      "Aguarde",
      "o200k_base sem leitura",
      "Carregando o vocabulário do o200k_base (1,0 MB). A leitura aparece assim que ele terminar.",
    ]);
  });

  it("erro: falha, com o botão de tentar de novo", () => {
    const faixa = achar(documento(FAIXA), ".faixa");

    desenharFaixa(faixa, { ...BASE, situacao: "erro" });

    const [leitura, , frase] = textos(faixa);
    assert.equal(leitura, "Falha");
    assert.match(frase ?? "", /^O o200k_base não carregou\./);
    assert.equal(achar(faixa, ".botao-tentar").hidden, false);
  });
});
