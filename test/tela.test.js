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

import { CATALOGO, formatarMegabytes } from "../public/js/catalogo.js";
import { calcularImposto } from "../public/js/imposto.js";
import {
  agendarTokens,
  anunciarContagem,
  desenharClaude,
  desenharComparacao,
  desenharContagem,
  desenharFaixa,
  desenharMostrador,
  desenharSeletor,
  desenharTabela,
  desenharTokens,
  formatarData,
  larguraDaBarra,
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

// O espaço sem quebra que separa, para o leitor de tela, partes que a tela mostra separadas.
const ESPACO = "\u00a0";

/**
 * Lista o texto de cada `.so-leitor` dentro de um elemento.
 *
 * @param {ParentNode} raiz Onde buscar.
 * @returns {string[]} O texto de cada um, na ordem do documento.
 */
const soLeitor = (raiz) =>
  [...raiz.querySelectorAll(".so-leitor")].map((elemento) => elemento.textContent ?? "");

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

  it("com o mesmo conteúdo, não refaz os blocos (RNF-03)", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");
    const pedacos = simples(["Oi", ",", " Marina"]);

    desenharTokens(caixa, pedacos);
    const primeiro = caixa.firstElementChild;
    desenharTokens(caixa, pedacos);

    // Os mesmos nós: a página redesenha tudo a cada resposta de worker, e refazer uns 2.500
    // blocos sem mudança atrasava a contagem nova. (Comparar com `ok`: na falha, o `equal`
    // tentaria mostrar a diferença entre dois nós do documento inteiro.)
    assert.ok(caixa.firstElementChild === primeiro);
  });

  it("com conteúdo novo, mesmo de texto igual, refaz os blocos (controle)", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");

    desenharTokens(caixa, simples(["Oi", ",", " Marina"]));
    const primeiro = caixa.firstElementChild;
    desenharTokens(caixa, simples(["Oi", ",", " Marina"]));

    assert.ok(caixa.firstElementChild !== primeiro);
    assert.equal(caixa.children.length, 3);
  });

  it("refaz quando a caixa foi mudada por fora e volta ao conteúdo anterior", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");
    const pedacos = simples(["Oi"]);

    desenharTokens(caixa, pedacos);
    desenharTokens(caixa, "Os tokens deste texto aparecem aqui.");
    desenharTokens(caixa, pedacos);

    assert.equal(caixa.textContent, "Oi");
  });
});

describe("agendarTokens", () => {
  /**
   * Um agendador de mentira: guarda as tarefas, e o teste decide quando o quadro "pintou".
   *
   * @returns {{ agendar: (fazer: () => void) => void, pintar: () => void, quantas: () => number }}
   *   O agendador, a função que roda o que estava esperando e a contagem de pedidos.
   */
  const agendadorDeTeste = () => {
    /** @type {(() => void)[]} */
    let fila = [];
    let pedidos = 0;
    return {
      agendar: (fazer) => {
        pedidos += 1;
        fila.push(fazer);
      },
      pintar: () => {
        const agora = fila;
        fila = [];
        for (const fazer of agora) fazer();
      },
      quantas: () => pedidos,
    };
  };

  it("deixa os blocos para depois do quadro: a contagem aparece antes (RNF-03)", () => {
    const caixa = achar(documento('<div class="tokens"><p>antes</p></div>'), ".tokens");
    const relogio = agendadorDeTeste();

    agendarTokens(caixa, simples(["Oi", ",", " Marina"]), relogio.agendar);
    assert.equal(caixa.textContent, "antes");

    relogio.pintar();
    assert.equal(caixa.children.length, 3);
  });

  it("vários pedidos antes do quadro desenham uma vez só, o último", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");
    const relogio = agendadorDeTeste();

    agendarTokens(caixa, simples(["a"]), relogio.agendar);
    agendarTokens(caixa, simples(["b", "c"]), relogio.agendar);
    agendarTokens(caixa, "Os tokens deste texto aparecem aqui.", relogio.agendar);
    relogio.pintar();

    assert.equal(relogio.quantas(), 1);
    assert.equal(achar(caixa, ".tokens-vazio").textContent, "Os tokens deste texto aparecem aqui.");
  });

  it("o conteúdo que já está na caixa não agenda nada", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");
    const relogio = agendadorDeTeste();
    const pedacos = simples(["Oi"]);

    desenharTokens(caixa, pedacos);
    agendarTokens(caixa, pedacos, relogio.agendar);

    assert.equal(relogio.quantas(), 0);
  });

  it("depois de um pedido sem mudança, o conteúdo novo ainda é desenhado", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");
    const relogio = agendadorDeTeste();
    const pedacos = simples(["Oi"]);

    desenharTokens(caixa, pedacos);
    agendarTokens(caixa, pedacos, relogio.agendar);
    agendarTokens(caixa, simples(["Oi", "!"]), relogio.agendar);
    relogio.pintar();

    assert.equal(caixa.children.length, 2);
  });

  it("um pedido que volta ao conteúdo da caixa cancela o anterior", () => {
    const caixa = achar(documento('<div class="tokens"></div>'), ".tokens");
    const relogio = agendadorDeTeste();
    const pedacos = simples(["Oi"]);

    desenharTokens(caixa, pedacos);
    agendarTokens(caixa, simples(["velho"]), relogio.agendar);
    agendarTokens(caixa, pedacos, relogio.agendar);
    relogio.pintar();

    assert.equal(caixa.textContent, "Oi");
  });

  it("cada caixa tem o seu pedido", () => {
    const doc = documento('<div class="tokens pt"></div><div class="tokens en"></div>');
    const relogio = agendadorDeTeste();

    agendarTokens(achar(doc, ".pt"), simples(["Oi"]), relogio.agendar);
    agendarTokens(achar(doc, ".en"), simples(["Hi", "!"]), relogio.agendar);
    relogio.pintar();

    assert.equal(relogio.quantas(), 2);
    assert.deepEqual(
      [achar(doc, ".pt").children.length, achar(doc, ".en").children.length],
      [1, 2],
    );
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

describe("anunciarContagem", () => {
  const regiao = () =>
    achar(documento('<p class="so-leitor anuncio" aria-live="polite"></p>'), ".anuncio");

  /**
   * Monta um anúncio do campo em português.
   *
   * @param {string} chave Quem contou e qual pedido.
   * @param {number} tokens Os tokens.
   * @param {number} caracteres Os caracteres.
   * @returns {import("../public/js/tela.js").AnuncioDaContagem} O anúncio.
   */
  const anuncio = (chave, tokens, caracteres) => ({
    chave,
    rotulo: "Português",
    tokens,
    caracteres,
  });

  it("diz o campo, os tokens e os caracteres, no singular e com o milhar", () => {
    const linha = regiao();

    anunciarContagem(linha, anuncio("a:1", 70, 267));
    assert.equal(linha.textContent, "Português: 70 tokens, 267 caracteres");

    anunciarContagem(linha, { ...anuncio("a:2", 1, 1), rotulo: "Inglês" });
    assert.equal(linha.textContent, "Inglês: 1 token, 1 caractere");

    anunciarContagem(linha, anuncio("a:3", 2489, 10000));
    assert.equal(linha.textContent, "Português: 2.489 tokens, 10.000 caracteres");
  });

  it("a mesma chave não anuncia de novo; controle: outra chave, com o mesmo número, anuncia", () => {
    const linha = regiao();
    anunciarContagem(linha, anuncio("o200k_base:7", 70, 267));
    const anunciado = linha.firstChild;

    // Cada resposta de worker redesenha a página: o mesmo pedido não pode ser falado de novo.
    anunciarContagem(linha, anuncio("o200k_base:7", 70, 267));
    assert.equal(linha.firstChild, anunciado);

    // Outro tokenizador com a mesma contagem: o texto é o mesmo, mas o nó é novo e é falado.
    anunciarContagem(linha, anuncio("cl100k_base:7", 70, 267));
    assert.notEqual(linha.firstChild, anunciado);
    assert.equal(linha.textContent, "Português: 70 tokens, 267 caracteres");
  });

  it("sem contagem em dia, esvazia; a mesma chave, depois, volta a ser anunciada", () => {
    const linha = regiao();
    anunciarContagem(linha, anuncio("o200k_base:7", 70, 267));

    anunciarContagem(linha, null);
    assert.equal(linha.textContent, "");
    assert.equal(linha.childNodes.length, 0);

    anunciarContagem(linha, anuncio("o200k_base:7", 70, 267));
    assert.equal(linha.textContent, "Português: 70 tokens, 267 caracteres");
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
      "M 52 116 A 92 92 0 0 1 236 116",
    );
    assert.equal(
      achar(mostrador, ".arco-valor").getAttribute("d"),
      "M 52 116 A 92 92 0 0 1 59.6 79.5",
    );
    assert.deepEqual(agulha(mostrador), ["156.8", "121.6", "98.1", "96.1"]);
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
    assert.deepEqual(agulha(mostrador).slice(2), ["194.0", "116.0"]);
    assert.match(mostrador.getAttribute("aria-label") ?? "", /\+140%/);
  });

  it("português com menos tokens: o ponteiro no zero, sem arco", () => {
    const mostrador = svg();

    desenharMostrador(mostrador, calcularImposto(50, 54));

    assert.equal(mostrador.querySelector(".arco-valor"), null);
    assert.deepEqual(agulha(mostrador), ["158.0", "116.0", "94.0", "116.0"]);
    assert.equal(achar(mostrador, ".agulha").getAttribute("class"), "agulha");
  });

  it("sem leitura: o ponteiro parado, sem arco", () => {
    const mostrador = svg();

    desenharMostrador(mostrador, null);

    assert.equal(mostrador.querySelector(".arco-valor"), null);
    assert.equal(achar(mostrador, ".agulha").getAttribute("class"), "agulha agulha-parada");
    assert.deepEqual(agulha(mostrador), ["158", "116", "94", "116"]);
    assert.equal(
      mostrador.getAttribute("aria-label"),
      "Medidor do imposto do português sem leitura",
    );
  });

  // Semicírculo: cada marca começa 8 unidades fora do arco de raio 92 e aponta para o eixo, então
  // fica perpendicular ao arco. A coordenada tem uma casa: a folga de 0,1 cobre o arredondamento.
  it("o arco é um semicírculo: toda marca começa a 100 unidades do eixo", () => {
    const mostrador = svg();

    desenharMostrador(mostrador, null);

    for (const marca of mostrador.querySelectorAll(".marca")) {
      const x = Number(marca.getAttribute("x1")) - 144;
      const y = Number(marca.getAttribute("y1")) - 116;
      assert.ok(Math.abs(Math.hypot(x, y) - 100) <= 0.1, `marca em (${x + 144}, ${y + 116})`);
    }
  });

  it('"0%" e "+100%" ficam centrados embaixo das pontas do arco', () => {
    const mostrador = svg();

    desenharMostrador(mostrador, null);

    const rotulos = Object.fromEntries(
      [...mostrador.querySelectorAll("text")].map((texto) => [
        texto.textContent,
        ["x", "y", "text-anchor"].map((nome) => texto.getAttribute(nome)),
      ]),
    );
    assert.deepEqual(rotulos["0%"], ["52.0", "136.0", "middle"]);
    assert.deepEqual(rotulos["+100%"], ["236.0", "136.0", "middle"]);
    assert.deepEqual(rotulos["+50%"], ["144.0", "54.0", "middle"]);
  });

  // A caixa de cada rótulo sai das coordenadas do texto, com folga: até 7 unidades por caractere
  // (o Chivo Mono de 11 tem 6,8) e a altura da linha, de 11 acima a 3 abaixo da base. A ponta do
  // ponteiro tem traço 4, arredondado: o desenho passa 2 unidades da linha. A linha é medida em
  // pontos a cada unidade, da cauda à ponta: um rótulo pode ficar no meio dela, não só na ponta.
  it("o ponteiro não cobre nenhum rótulo da escala, parado nem em ponto nenhum", () => {
    const casos = [
      null,
      ...Array.from({ length: 11 }, (_, i) => calcularImposto(100 + i * 10, 100)),
    ];
    for (const imposto of casos) {
      const mostrador = svg();
      desenharMostrador(mostrador, imposto);
      const [caudaX, caudaY, pontaX, pontaY] = /** @type {[number, number, number, number]} */ (
        agulha(mostrador).map(Number)
      );
      const passos = Math.ceil(Math.hypot(pontaX - caudaX, pontaY - caudaY));
      const pontos = Array.from(
        { length: passos + 1 },
        (_, i) =>
          /** @type {[number, number]} */ ([
            caudaX + ((pontaX - caudaX) * i) / passos,
            caudaY + ((pontaY - caudaY) * i) / passos,
          ]),
      );

      for (const rotulo of mostrador.querySelectorAll("text")) {
        const x = Number(rotulo.getAttribute("x"));
        const y = Number(rotulo.getAttribute("y"));
        const largura = 7 * (rotulo.textContent ?? "").length;
        const ancora = rotulo.getAttribute("text-anchor");
        const esquerda = ancora === "start" ? x : ancora === "end" ? x - largura : x - largura / 2;
        const distancia = Math.min(
          ...pontos.map(([px, py]) =>
            Math.hypot(
              Math.max(esquerda - px, 0, px - (esquerda + largura)),
              Math.max(y - 11 - py, 0, py - (y + 3)),
            ),
          ),
        );
        assert.ok(
          distancia > 2,
          `o ponteiro até (${pontaX}, ${pontaY}) cobre o rótulo "${rotulo.textContent}"`,
        );
      }
    }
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

// A faixa como o `index.html` a traz, só com o que `desenharFaixa` toca: a comparação começa pela
// legenda das barras, vazia.
const FAIXA = `<section class="faixa">${COMPARACAO.replace(
  '<div class="comparacao">',
  '<div class="comparacao"><p class="legenda-exemplo"></p>',
)}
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

  const BASE = {
    tokenizador: "o200k_base",
    tamanho: "1,0 MB",
    tokens: null,
    imposto: null,
    exemplo: null,
  };

  /**
   * @param {string | null} exemplo O nome do exemplo, ou `null` para o texto do visitante.
   * @param {string} [tokenizador] O nome do tokenizador.
   * @returns {import("../public/js/tela.js").EstadoDaFaixa} A faixa pronta com o e-mail.
   */
  const pronta = (exemplo, tokenizador = "o200k_base") => ({
    ...BASE,
    tokenizador,
    situacao: "pronto",
    tokens: { pt: 69, en: 61 },
    imposto: calcularImposto(69, 61),
    exemplo,
  });

  /** @param {HTMLElement} faixa */
  const legendaDoExemplo = (faixa) => {
    const legenda = achar(faixa, ".legenda-exemplo");
    return {
      texto: legenda.textContent,
      nomes: [...legenda.querySelectorAll("b")].map((b) => b.textContent),
      filhos: legenda.childNodes.length,
    };
  };

  it("pronto com um exemplo: a legenda diz o exemplo, com o nome em negrito, e o tokenizador (RF-18)", () => {
    const faixa = achar(documento(FAIXA), ".faixa");

    desenharFaixa(faixa, pronta("E-mail"));

    assert.deepEqual(legendaDoExemplo(faixa), {
      texto: "Exemplo: E-mail · o200k_base",
      nomes: ["E-mail"],
      filhos: 3,
    });
  });

  it("pronto com o texto do visitante: a legenda diz seu texto, sem o texto dele (RF-18)", () => {
    const faixa = achar(documento(FAIXA), ".faixa");

    desenharFaixa(faixa, pronta(null));

    assert.deepEqual(legendaDoExemplo(faixa), {
      texto: "Seu texto · o200k_base",
      nomes: ["Seu texto"],
      filhos: 2,
    });
  });

  it("pronto com outro tokenizador: a legenda leva o nome dele (RF-18)", () => {
    const faixa = achar(documento(FAIXA), ".faixa");

    desenharFaixa(faixa, pronta("Contrato", "Mistral Large 4"));

    assert.equal(legendaDoExemplo(faixa).texto, "Exemplo: Contrato · Mistral Large 4");
  });

  it("a legenda é refeita a cada estado, sem sobra do anterior (RF-18)", () => {
    const faixa = achar(documento(FAIXA), ".faixa");

    desenharFaixa(faixa, pronta("E-mail"));
    desenharFaixa(faixa, pronta(null));
    assert.deepEqual(legendaDoExemplo(faixa).nomes, ["Seu texto"]);
    assert.equal(legendaDoExemplo(faixa).texto, "Seu texto · o200k_base");

    desenharFaixa(faixa, pronta("E-mail", "Gemma 4"));
    assert.equal(legendaDoExemplo(faixa).texto, "Exemplo: E-mail · Gemma 4");
  });

  // O controle positivo de cada caso é a mesma faixa, pronta, com a legenda escrita: sem ele, a
  // legenda vazia poderia ser só a que o HTML traz.
  for (const [caso, estado] of /** @type {const} */ ([
    [
      "um campo vazio",
      { ...pronta("E-mail"), tokens: { pt: 0, en: 61 }, imposto: calcularImposto(0, 61) },
    ],
    ["carregando", { ...BASE, situacao: "carregando", exemplo: "E-mail" }],
    ["erro", { ...BASE, situacao: "erro", exemplo: "E-mail" }],
  ])) {
    it(`sem leitura (${caso}): a legenda fica sem filhos (RF-18)`, () => {
      const faixa = achar(documento(FAIXA), ".faixa");
      desenharFaixa(faixa, pronta("E-mail"));
      assert.equal(legendaDoExemplo(faixa).filhos, 3);

      desenharFaixa(faixa, /** @type {import("../public/js/tela.js").EstadoDaFaixa} */ (estado));

      assert.deepEqual(legendaDoExemplo(faixa), { texto: "", nomes: [], filhos: 0 });
    });
  }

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

describe("desenharSeletor", () => {
  /** @typedef {import("../public/js/tela.js").OpcaoDoSeletor} OpcaoDoSeletor */

  const opcoes = () => achar(documento('<div class="opcoes"></div>'), ".opcoes");

  /**
   * @param {Partial<OpcaoDoSeletor>} campos
   * @returns {OpcaoDoSeletor}
   */
  const opcao = (campos) => ({
    id: "o200k_base",
    familia: "OpenAI",
    nome: "o200k_base",
    modelos: "GPT-4o, GPT-4.1 e GPT-5",
    tamanho: "1,0 MB",
    situacao: "livre",
    marcada: false,
    selo: null,
    ...campos,
  });

  const duas = () => [
    opcao({ situacao: "carregado", marcada: true }),
    opcao({
      id: "cl100k_base",
      nome: "cl100k_base",
      modelos: "GPT-4 e GPT-3.5",
      tamanho: "0,4 MB",
    }),
  ];

  /**
   * @param {HTMLElement} caixa
   * @returns {HTMLInputElement[]}
   */
  const radios = (caixa) =>
    /** @type {HTMLInputElement[]} */ ([...caixa.querySelectorAll("input")]);

  it("um cartão por opção, na ordem, com o escolhido marcado", () => {
    const caixa = opcoes();

    desenharSeletor(caixa, duas());

    assert.deepEqual(
      radios(caixa).map((radio) => [radio.type, radio.name, radio.value, radio.checked]),
      [
        ["radio", "tokenizador", "o200k_base", true],
        ["radio", "tokenizador", "cl100k_base", false],
      ],
    );
    assert.deepEqual(
      [...caixa.querySelectorAll(".opcao")].map((cartao) => cartao.getAttribute("data-marcada")),
      ["sim", "nao"],
    );
    assert.deepEqual(
      [...caixa.querySelectorAll(".opcao-familia, .opcao-nome")].map((el) => el.textContent),
      ["OpenAI", "o200k_base", "OpenAI", "cl100k_base"],
    );
  });

  it("o apoio diz os modelos e o estado do vocabulário", () => {
    const caixa = opcoes();
    /** @type {[OpcaoDoSeletor["situacao"], string][]} */
    const casos = [
      ["livre", "GPT-4o, GPT-4.1 e GPT-5 · 1,0 MB para baixar"],
      ["carregando", "GPT-4o, GPT-4.1 e GPT-5 · carregando 1,0 MB…"],
      ["carregado", "GPT-4o, GPT-4.1 e GPT-5 · carregado"],
      ["erro", "GPT-4o, GPT-4.1 e GPT-5 · não carregou"],
    ];

    for (const [situacao, apoio] of casos) {
      desenharSeletor(caixa, [opcao({ situacao })]);
      assert.equal(achar(caixa, ".opcao-apoio").textContent, apoio);
    }
  });

  it("redesenhar muda os cartões sem trocar os rádios: o foco fica onde estava", () => {
    const caixa = opcoes();
    desenharSeletor(caixa, duas());
    const antes = radios(caixa);

    /** @type {OpcaoDoSeletor[]} */
    const depois = duas().map((item, indice) => ({
      ...item,
      marcada: indice === 1,
      situacao: indice === 1 ? "carregando" : "carregado",
    }));
    desenharSeletor(caixa, depois);

    assert.deepEqual(radios(caixa), antes);
    assert.deepEqual(
      antes.map((radio) => radio.checked),
      [false, true],
    );
    assert.equal(
      caixa.querySelectorAll(".opcao-apoio")[1]?.textContent,
      "GPT-4 e GPT-3.5 · carregando 0,4 MB…",
    );
  });

  it("as partes do cartão chegam separadas ao leitor de tela, também o selo", () => {
    const caixa = opcoes();

    desenharSeletor(caixa, [opcao({}), opcao({ id: "outro", selo: "Selo da licença" })]);

    assert.deepEqual(
      [...caixa.querySelectorAll(".opcao")].map((cartao) => cartao.textContent),
      [
        `OpenAI${ESPACO}o200k_base${ESPACO}GPT-4o, GPT-4.1 e GPT-5 · 1,0 MB para baixar`,
        `OpenAI${ESPACO}o200k_base${ESPACO}GPT-4o, GPT-4.1 e GPT-5 · 1,0 MB para baixar` +
          `${ESPACO}Selo da licença`,
      ],
    );
    assert.deepEqual(soLeitor(caixa), [ESPACO, ESPACO, ESPACO, ESPACO, ESPACO]);
  });

  it("o selo aparece só no cartão que o tem", () => {
    const caixa = opcoes();

    desenharSeletor(caixa, [opcao({}), opcao({ id: "outro", selo: "Selo da licença" })]);

    const selos = [...caixa.querySelectorAll(".opcao")].map(
      (cartao) => cartao.querySelector(".selo")?.textContent ?? null,
    );
    assert.deepEqual(selos, [null, "Selo da licença"]);
  });

  it("com o catálogo real, o selo fica só junto do Llama 4, também depois de ele carregar", () => {
    const caixa = opcoes();
    /** @param {(id: string) => OpcaoDoSeletor["situacao"]} situacao */
    const doCatalogo = (situacao) =>
      CATALOGO.map((entrada) =>
        opcao({
          id: entrada.id,
          familia: entrada.familia,
          nome: entrada.nome,
          modelos: entrada.modelos,
          tamanho: formatarMegabytes(entrada.bytesDownload),
          situacao: situacao(entrada.id),
          marcada: entrada.id === "llama-4",
          selo: entrada.selo,
        }),
      );
    /** @returns {[string, string | null][]} */
    const selos = () =>
      [...caixa.querySelectorAll(".opcao")].map((cartao) => [
        cartao.querySelector(".opcao-nome")?.textContent ?? "",
        cartao.querySelector(".selo")?.textContent ?? null,
      ]);
    const esperado = [
      ["o200k_base", null],
      ["cl100k_base", null],
      ["Llama 4", "Built with Llama"],
      ["Qwen4", null],
      ["Mistral Large 4", null],
      ["Gemma 4", null],
    ];

    desenharSeletor(
      caixa,
      doCatalogo(() => "livre"),
    );
    assert.deepEqual(selos(), esperado);

    desenharSeletor(
      caixa,
      doCatalogo((id) => (id === "llama-4" ? "carregado" : "livre")),
    );
    assert.deepEqual(selos(), esperado);
  });
});

describe("desenharTabela", () => {
  const resumo = () =>
    achar(
      documento(
        '<section class="resumo"><div class="resumo-topo"><h2>Tokenizadores carregados</h2></div></section>',
      ),
      ".resumo",
    );

  /** @typedef {import("../public/js/tela.js").LinhaDaTabela} LinhaDaTabela */

  /** @type {LinhaDaTabela} */
  const O200K = { nome: "o200k_base", familia: "OpenAI", modelos: "GPT-4o", pt: 69, en: 61 };
  /** @type {LinhaDaTabela} */
  const CL100K = { nome: "cl100k_base", familia: "OpenAI", modelos: "GPT-4", pt: 83, en: 62 };

  /**
   * @param {HTMLElement} secao
   * @returns {string[][]} O texto de cada célula das linhas de números.
   */
  const celulas = (secao) =>
    [...secao.querySelectorAll("tbody tr:not(.linha-bala)")].map((linha) =>
      [...linha.children].map((celula) => celula.textContent ?? ""),
    );

  /**
   * @param {HTMLElement} secao
   * @returns {string[]} A largura de cada barra, na ordem do documento.
   */
  const larguras = (secao) =>
    [...secao.querySelectorAll(".bala-valor")].map(
      (barra) => /** @type {HTMLElement} */ (barra).style.width,
    );

  it("uma linha por tokenizador, com PT, EN, PT ÷ EN e o imposto", () => {
    const secao = resumo();

    desenharTabela(secao, [O200K]);

    assert.deepEqual(celulas(secao), [
      [`o200k_base${ESPACO}OpenAI · GPT-4o`, "69", "61", "1,13×", "+13%"],
    ]);
    // O espaço entre o nome e o apoio fica só para o leitor de tela: a tela os mostra em linhas.
    assert.deepEqual(soLeitor(achar(secao, "tbody th")), [ESPACO]);
    // A barra aparece duas vezes: na coluna (desktop) e na linha própria (celular).
    assert.deepEqual(larguras(secao), ["26%", "26%"]);
    assert.equal(achar(secao, ".linha-bala").getAttribute("aria-hidden"), "true");
    assert.equal(achar(secao, ".resumo-topo h2").textContent, "Tokenizadores carregados");
  });

  it("só os carregados; controle: o mesmo tokenizador, depois de carregado, aparece", () => {
    const secao = resumo();

    desenharTabela(secao, [O200K]);
    assert.ok(!(secao.textContent ?? "").includes("cl100k_base"));

    desenharTabela(secao, [O200K, CL100K]);
    assert.deepEqual(
      celulas(secao).map(([nome]) => nome),
      [`o200k_base${ESPACO}OpenAI · GPT-4o`, `cl100k_base${ESPACO}OpenAI · GPT-4`],
    );
    assert.deepEqual(celulas(secao)[1]?.slice(1), ["83", "62", "1,34×", "+34%"]);
  });

  it("acima de +50%: a barra para no fim, e o número mostra o valor real", () => {
    const secao = resumo();

    desenharTabela(secao, [{ ...O200K, pt: 240, en: 100 }]);

    assert.deepEqual(larguras(secao), ["100%", "100%"]);
    assert.equal(achar(secao, ".bala-numero").textContent, "+140%");
  });

  it("português com menos tokens: barra vazia, número com o sinal de menos", () => {
    const secao = resumo();

    desenharTabela(secao, [{ ...O200K, pt: 50, en: 54 }]);

    assert.deepEqual(larguras(secao), ["0%", "0%"]);
    assert.equal(achar(secao, ".bala-numero").textContent, "−7%");
  });

  it("sem os dois textos contados: a frase no lugar da tabela", () => {
    const secao = resumo();

    desenharTabela(secao, [{ ...O200K, en: 0 }]);

    assert.equal(secao.querySelector("table"), null);
    assert.equal(
      achar(secao, "p.contagem").textContent,
      "Cada tokenizador que você carregar entra aqui, com os dois textos contados.",
    );
    assert.equal(achar(secao, ".resumo-topo h2").textContent, "Tokenizadores carregados");
  });

  it("a escala da barra: 0 a +50%", () => {
    assert.equal(larguraDaBarra(calcularImposto(125, 100)), 50);
    assert.equal(larguraDaBarra(calcularImposto(150, 100)), 100);
    assert.equal(larguraDaBarra(calcularImposto(100, 100)), 0);
  });
});

describe("desenharClaude", () => {
  // A seção como o `index.html` a traz: a frase à vista e o quadro escondido (ADR-21).
  const SECAO =
    '<section class="claude" id="claude"><h2>Claude</h2><ul class="claude-itens"><li>x</li></ul>' +
    '<p class="contagem">Escolha um exemplo.</p><div class="claude-quadro" hidden>' +
    '<div class="claude-cabeca"><span class="claude-situacao"></span></div>' +
    '<div class="claude-geracoes"></div><p class="claude-nota" hidden></p></div></section>';

  /**
   * Acha a seção num documento novo.
   *
   * @returns {{ secao: HTMLElement, quadro: HTMLElement, frase: HTMLElement }} A seção, o quadro
   *   e a frase do campo vazio.
   */
  const montar = () => {
    const secao = achar(documento(SECAO), ".claude");
    return {
      secao,
      quadro: achar(secao, ".claude-quadro"),
      frase: achar(secao, ".claude > .contagem"),
    };
  };

  /**
   * Monta um estado do quadro.
   *
   * @param {import("../public/js/claude.js").SituacaoDoClaude} estado A situação.
   * @param {[string, number, number][]} [geracoes] Nome, PT e EN de cada geração.
   * @returns {import("../public/js/claude.js").EstadoDoClaude} O estado.
   */
  const estadoDoQuadro = (estado, geracoes = []) => ({
    estado,
    data: "2026-12-08",
    margem: 15,
    geracoes: geracoes.map(([nome, pt, en]) => ({
      nome,
      pt,
      en,
      imposto: calcularImposto(pt, en),
    })),
  });

  /**
   * Lê o que o quadro mostra: a situação, cada geração (nome, imposto e números) e a nota.
   *
   * @param {HTMLElement} quadro O quadro.
   * @returns {object} O texto de cada parte.
   */
  const ler = (quadro) => ({
    situacao: achar(quadro, ".claude-situacao").textContent,
    geracoes: [...quadro.querySelectorAll(".claude-geracao")].map((geracao) => [
      achar(geracao, ".claude-geracao-nome").textContent,
      achar(geracao, ".claude-imposto").textContent,
      [...geracao.querySelectorAll(".comp-linha")].map((linha) => [
        achar(linha, ".comp-rotulo").textContent,
        achar(linha, ".comp-numero").textContent,
      ]),
    ]),
    geracoesVisiveis: !achar(quadro, ".claude-geracoes").hidden,
    nota: achar(quadro, ".claude-nota").hidden ? null : achar(quadro, ".claude-nota").textContent,
  });

  it("com um campo vazio, a seção fica à vista, com a frase no lugar do quadro (RF-24)", () => {
    const { secao, quadro, frase } = montar();
    // Antes, um estado com números: o oculto precisa trocar o quadro pela frase de novo.
    desenharClaude(secao, estadoDoQuadro("medido", [["Nova", 12, 10]]));

    desenharClaude(secao, estadoDoQuadro("oculto"));
    assert.deepEqual([secao.hidden, frase.hidden, quadro.hidden], [false, false, true]);
  });

  it("com os números medidos, o quadro aparece no lugar da frase, sem o ≈", () => {
    const { secao, quadro, frase } = montar();
    desenharClaude(secao, estadoDoQuadro("medido", [["Claude 4.7 em diante", 121, 92]]));

    assert.deepEqual([secao.hidden, frase.hidden, quadro.hidden], [false, true, false]);
    assert.deepEqual(ler(quadro), {
      situacao: "medido pela API da Anthropic em 08/12/2026",
      geracoes: [
        [
          "Claude 4.7 em diante",
          "+32%",
          [
            ["Português", "121"],
            ["Inglês", "92"],
          ],
        ],
      ],
      geracoesVisiveis: true,
      nota: null,
    });
  });

  it("desenha as barras de cada geração como a comparação da faixa", () => {
    const { secao, quadro } = montar();
    desenharClaude(secao, estadoDoQuadro("medido", [["Nova", 120, 90]]));

    const [pt, en] = quadro.querySelectorAll(".comp-linha");
    assert.equal(
      achar(/** @type {Element} */ (pt), ".comp-trilho").getAttribute("aria-hidden"),
      "true",
    );
    assert.equal(achar(/** @type {Element} */ (pt), ".comp-base").style.width, "75%");
    assert.equal(achar(/** @type {Element} */ (pt), ".comp-excesso").style.width, "25%");
    assert.equal(en?.querySelector(".comp-excesso"), null);
  });

  it("põe o ≈ em cada número estimado, com a margem e sem nota: a seção explica (RF-24)", () => {
    const { secao, quadro, frase } = montar();
    desenharClaude(
      secao,
      estadoDoQuadro("estimado", [
        ["Nova", 1240, 1000],
        ["Antiga", 9, 10],
      ]),
    );

    assert.deepEqual(ler(quadro), {
      situacao: "estimativa no seu navegador · margem ±15%",
      geracoes: [
        [
          "Nova",
          "≈+24%",
          [
            ["Português", "≈1.240"],
            ["Inglês", "≈1.000"],
          ],
        ],
        [
          "Antiga",
          "≈−10%",
          [
            ["Português", "≈9"],
            ["Inglês", "≈10"],
          ],
        ],
      ],
      geracoesVisiveis: true,
      nota: null,
    });
    assert.deepEqual([frase.hidden, quadro.hidden], [true, false]);
  });

  it("na espera do o200k_base, esconde as gerações e diz o motivo na nota", () => {
    const { secao, quadro, frase } = montar();
    // Antes, um estado com números: o seguinte precisa apagá-los.
    desenharClaude(secao, estadoDoQuadro("medido", [["Nova", 12, 10]]));

    desenharClaude(secao, estadoDoQuadro("espera"));
    assert.deepEqual([frase.hidden, quadro.hidden], [true, false]);
    assert.deepEqual(ler(quadro), {
      situacao: "estimativa no seu navegador · margem ±15%",
      geracoes: [],
      geracoesVisiveis: false,
      nota: "A estimativa aparece quando o o200k_base terminar de carregar.",
    });
  });

  it("o nome da geração e o imposto chegam separados ao leitor de tela", () => {
    const { secao, quadro } = montar();

    desenharClaude(
      secao,
      estadoDoQuadro("medido", [
        ["Nova", 120, 90],
        ["Antiga", 9, 10],
      ]),
    );

    assert.deepEqual(
      [...quadro.querySelectorAll(".claude-geracao-topo")].map((topo) => topo.textContent),
      [`Nova${ESPACO}+33%`, `Antiga${ESPACO}−10%`],
    );
    assert.deepEqual(soLeitor(achar(quadro, ".claude-geracoes")), [ESPACO, ESPACO]);
  });

  it("escreve o nome da geração como texto, nunca como marcação", () => {
    const { secao, quadro } = montar();
    for (const marcacao of MARCACAO) {
      desenharClaude(secao, estadoDoQuadro("medido", [[marcacao, 2, 1]]));
      assert.equal(achar(quadro, ".claude-geracao-nome").textContent, marcacao);
      assert.equal(quadro.querySelector("script, img"), null);
    }
  });

  it("escreve a data no formato brasileiro", () => {
    assert.equal(formatarData("2026-12-08"), "08/12/2026");
  });
});
