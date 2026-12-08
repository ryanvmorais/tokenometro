/**
 * @file As funções que desenham a página: tokens, contagem, mostrador, comparação e faixa.
 *
 * Cada função recebe dados e um elemento e monta os nós só com `createElement`,
 * `createElementNS`, `textContent`, `setAttribute`, `classList` e `replaceChildren`. O texto do
 * visitante volta à tela token por token e pode conter `<script>`: ele nunca vira marcação
 * (RF-08), e a regra de lint de `public/**` barra os atalhos que a fariam.
 *
 * As classes e a estrutura seguem o desenho de referência; o estilo de cada uma está em
 * `css/pagina.css`.
 */

// @ts-check

import { fraseDoImposto, formatarNumero, leituraDoImposto } from "./imposto.js";

/** @typedef {import("./imposto.js").Imposto} Imposto */
/** @typedef {import("./pedacos.js").Pedaco} Pedaco */

// O espaço de nomes do SVG: sem ele, `createElementNS` cria elementos que o navegador não desenha.
const SVG = "http://www.w3.org/2000/svg";

// ---------------------------------------------------------------------------
// TOKENS
// ---------------------------------------------------------------------------

// Os caracteres invisíveis ganham um sinal no bloco (RF-07): sem ele, um token que é só um
// espaço seria um bloco vazio.
const SINAIS = new Map([
  [" ", "·"],
  ["\n", "↵"],
  ["\t", "→"],
]);

/**
 * Cria um elemento com classes e, se houver, texto.
 *
 * @param {Document} documento O documento dono do elemento.
 * @param {string} etiqueta O nome do elemento.
 * @param {string[]} [classes=[]] As classes.
 * @param {string} [texto] O texto, posto por `textContent`.
 * @returns {HTMLElement} O elemento.
 */
const criar = (documento, etiqueta, classes = [], texto) => {
  const elemento = documento.createElement(etiqueta);
  if (classes.length > 0) elemento.classList.add(...classes);
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
};

/**
 * Põe num bloco o texto de um pedaço, com o sinal de cada espaço, quebra de linha e tabulação.
 *
 * O sinal (`·`, `↵`, `→`) é o que se vê, escondido do leitor de tela; o caractere real fica ao
 * lado, fora da vista, para quem copia os tokens levar o texto de verdade (o CSS tira o sinal da
 * seleção).
 *
 * @param {HTMLElement} bloco O bloco do token.
 * @param {string} texto O texto do pedaço.
 * @returns {void}
 */
const preencherBloco = (bloco, texto) => {
  const documento = bloco.ownerDocument;
  let visivel = "";
  const fecharVisivel = () => {
    if (visivel !== "") bloco.append(documento.createTextNode(visivel));
    visivel = "";
  };

  for (const caractere of texto) {
    const sinal = SINAIS.get(caractere);
    if (sinal === undefined) {
      visivel += caractere;
      continue;
    }
    fecharVisivel();
    const marca = criar(documento, "span", ["esp"], sinal);
    marca.setAttribute("aria-hidden", "true");
    bloco.append(marca, criar(documento, "span", ["so-leitor", "real"], caractere));
  }
  fecharVisivel();
};

/**
 * Desenha os tokens de um campo, um bloco por pedaço, ou o aviso de que ainda não há tokens.
 *
 * Os blocos alternam duas cores e têm borda, para se separarem sem depender da cor (RF-06). O
 * pedaço que junta tokens de um caractere partido fica tracejado e diz quantos tokens são
 * (RF-07).
 *
 * @param {HTMLElement} caixa A caixa dos tokens do campo.
 * @param {Pedaco[] | string} conteudo Os pedaços, ou a mensagem que fica no lugar deles.
 * @returns {void}
 */
export const desenharTokens = (caixa, conteudo) => {
  const documento = caixa.ownerDocument;

  if (typeof conteudo === "string") {
    caixa.replaceChildren(criar(documento, "p", ["tokens-vazio"], conteudo));
    return;
  }

  const blocos = conteudo.map((pedaco, indice) => {
    if (pedaco.parcial) {
      const grupo = criar(documento, "span", ["tk-grupo"]);
      preencherBloco(grupo, pedaco.texto);
      grupo.append(criar(documento, "small", [], quantos(pedaco.tokens, "token")));
      return grupo;
    }
    const bloco = criar(documento, "span", ["tk", indice % 2 === 0 ? "tk-a" : "tk-b"]);
    preencherBloco(bloco, pedaco.texto);
    return bloco;
  });
  caixa.replaceChildren(...blocos);
};

// ---------------------------------------------------------------------------
// CONTAGEM DO CAMPO
// ---------------------------------------------------------------------------

/**
 * Escreve uma quantidade com o substantivo no singular ou no plural.
 *
 * @param {number} quantidade A quantidade.
 * @param {string} singular "token", "caractere".
 * @returns {string} "1 token", "1.240 tokens".
 */
const quantos = (quantidade, singular) =>
  `${formatarNumero(quantidade)} ${quantidade === 1 ? singular : `${singular}s`}`;

/**
 * Desenha a linha de contagem de um campo: "**69 tokens** · 266 caracteres".
 *
 * @param {HTMLElement} linha O parágrafo da contagem.
 * @param {number | null} tokens Os tokens, ou `null` enquanto não há contagem.
 * @param {number} caracteres Os caracteres do campo, em pontos de código.
 * @returns {void}
 */
export const desenharContagem = (linha, tokens, caracteres) => {
  const forte = tokens === null ? "— tokens" : quantos(tokens, "token");
  const resto = ` · ${quantos(caracteres, "caractere")}`;
  // A linha fica numa região `aria-live`: trocar os nós pelo mesmo texto faria o leitor de tela
  // repetir o anúncio.
  if (linha.textContent === forte + resto) return;
  linha.replaceChildren(criar(linha.ownerDocument, "strong", [], forte), resto);
};

// ---------------------------------------------------------------------------
// MOSTRADOR
// ---------------------------------------------------------------------------

// A geometria do desenho de referência: SVG de 288 × 142, eixo em (144, 116). O arco é meia-elipse
// de 116 × 92, mais larga que alta: assim os rótulos das pontas ficam fora do caminho do ponteiro.
// A escala vai de 0% (à esquerda) a +100% (à direita), 1,8° por ponto a partir do eixo.
const CENTRO_X = 144;
const CENTRO_Y = 116;
const RAIO_X = 116;
const RAIO_Y = 92;
// As marcas da escala começam 8 unidades fora do arco, com 12 (longas) ou 6 (curtas) de
// comprimento.
const AFASTAMENTO_DAS_MARCAS = 8;
// O ponteiro sai de 14 unidades atrás do eixo e para a 50 dele, antes dos rótulos.
const CAUDA_DO_PONTEIRO = 14;
const PONTA_DO_PONTEIRO = 50;
// Os três rótulos da escala, dentro do arco: x, y, âncora do texto e rótulo.
/** @type {readonly [string, string, string, string][]} */
const ROTULOS = [
  ["50.0", "120.0", "start", "0%"],
  ["144.0", "54.0", "middle", "+50%"],
  ["238.0", "120.0", "end", "+100%"],
];

/**
 * Diz o ângulo de um ponto da escala, a partir do eixo: 180° no zero, 0° no +100%.
 *
 * @param {number} porcentagem De 0 a 100.
 * @returns {number} O ângulo, em radianos.
 */
const anguloDa = (porcentagem) => Math.PI * (1 - porcentagem / 100);

/**
 * Diz a distância do eixo até o arco, no ângulo de um ponto da escala.
 *
 * @param {number} porcentagem De 0 a 100.
 * @returns {number} A distância, em unidades do SVG.
 */
const raioDoArco = (porcentagem) => {
  const angulo = anguloDa(porcentagem);
  return (RAIO_X * RAIO_Y) / Math.hypot(RAIO_Y * Math.cos(angulo), RAIO_X * Math.sin(angulo));
};

/**
 * Diz onde fica um ponto da escala.
 *
 * @param {number} porcentagem De 0 a 100.
 * @param {number} raio A distância do eixo.
 * @returns {[string, string]} As coordenadas x e y, com uma casa, como o SVG as recebe.
 */
const ponto = (porcentagem, raio) => {
  const angulo = anguloDa(porcentagem);
  return [
    (CENTRO_X + raio * Math.cos(angulo)).toFixed(1),
    (CENTRO_Y - raio * Math.sin(angulo)).toFixed(1),
  ];
};

/**
 * Cria um elemento SVG com atributos.
 *
 * @param {Document} documento O documento dono do elemento.
 * @param {string} etiqueta O nome do elemento.
 * @param {Record<string, string>} atributos Os atributos.
 * @returns {SVGElement} O elemento.
 */
const criarSvg = (documento, etiqueta, atributos) => {
  const elemento = /** @type {SVGElement} */ (documento.createElementNS(SVG, etiqueta));
  for (const [nome, valor] of Object.entries(atributos)) elemento.setAttribute(nome, valor);
  return elemento;
};

/**
 * Diz onde o ponteiro para: preso entre 0% e +100% (ADR-15). Com o português usando menos ou o
 * mesmo número de tokens, ele fica no zero; o número ao lado mostra o valor real.
 *
 * @param {Imposto} imposto O imposto calculado.
 * @returns {number} De 0 a 100.
 */
export const posicaoDoPonteiro = (imposto) =>
  imposto.situacao === "mais" ? Math.min(imposto.x, 100) : 0;

/**
 * Desenha o mostrador do imposto: o arco, as onze marcas, os rótulos e o ponteiro.
 *
 * Sem imposto (campo vazio, vocabulário carregando ou com erro), o ponteiro fica parado na
 * horizontal, à esquerda, sem o arco do valor.
 *
 * @param {SVGSVGElement} svg O `<svg class="mostrador">`.
 * @param {Imposto | null} imposto O imposto, ou `null` quando não há leitura.
 * @returns {void}
 */
export const desenharMostrador = (svg, imposto) => {
  const documento = svg.ownerDocument;
  const [inicioX, inicioY] = ponto(0, raioDoArco(0));
  const [fimX, fimY] = ponto(100, raioDoArco(100));
  const arco = `M ${Number(inicioX)} ${Number(inicioY)} A ${RAIO_X} ${RAIO_Y} 0 0 1`;
  /** @type {SVGElement[]} */
  const nos = [
    criarSvg(documento, "path", {
      class: "arco-fundo",
      d: `${arco} ${Number(fimX)} ${Number(fimY)}`,
    }),
  ];

  const posicao = imposto === null ? 0 : posicaoDoPonteiro(imposto);
  if (posicao > 0) {
    const [valorX, valorY] = ponto(posicao, raioDoArco(posicao));
    nos.push(
      criarSvg(documento, "path", {
        class: "arco-valor",
        d: `${arco} ${valorX} ${valorY}`,
      }),
    );
  }

  // As marcas a cada 10%: longas nas dezenas pares, curtas e em laranja nas ímpares.
  for (let marca = 0; marca <= 10; marca += 1) {
    const longa = marca % 2 === 0;
    const base = raioDoArco(marca * 10);
    const [x1, y1] = ponto(marca * 10, base + AFASTAMENTO_DAS_MARCAS);
    const [x2, y2] = ponto(marca * 10, base + (AFASTAMENTO_DAS_MARCAS + (longa ? 12 : 6)));
    nos.push(
      criarSvg(documento, "line", {
        class: longa ? "marca" : "marca marca-sinal",
        x1,
        y1,
        x2,
        y2,
      }),
    );
  }

  for (const [x, y, ancora, rotulo] of ROTULOS) {
    const texto = criarSvg(documento, "text", { x, y, "text-anchor": ancora });
    texto.textContent = rotulo;
    nos.push(texto);
  }

  const [x1, y1] = ponto(posicao, -CAUDA_DO_PONTEIRO);
  const [x2, y2] = ponto(posicao, PONTA_DO_PONTEIRO);
  const agulha = criarSvg(
    documento,
    "line",
    // Parado, o ponteiro tem as coordenadas inteiras do desenho de referência.
    imposto === null
      ? { class: "agulha agulha-parada", x1: "158", y1: "116", x2: "94", y2: "116" }
      : { class: "agulha", x1, y1, x2, y2 },
  );
  nos.push(
    agulha,
    criarSvg(documento, "circle", {
      class: "eixo",
      cx: String(CENTRO_X),
      cy: String(CENTRO_Y),
      r: "9",
    }),
    criarSvg(documento, "circle", {
      class: "eixo-centro",
      cx: String(CENTRO_X),
      cy: String(CENTRO_Y),
      r: "3",
    }),
  );

  svg.setAttribute(
    "aria-label",
    imposto === null
      ? "Medidor do imposto do português sem leitura"
      : `Medidor do imposto do português apontando ${leituraDoImposto(imposto)}`,
  );
  const anterior = Number(svg.dataset.posicao ?? 0);
  svg.dataset.posicao = String(posicao);
  svg.replaceChildren(...nos);
  girarAgulha(agulha, posicao - anterior);
};

/**
 * Anima o ponteiro desde a posição anterior, em 300 ms, só para quem não pediu menos movimento.
 *
 * O ponteiro já nasce na posição nova, com as coordenadas do desenho; a animação o gira de volta
 * à posição anterior e o traz até ela. Sem animação (pedido do sistema, ou um DOM sem
 * `matchMedia`, como o dos testes), ele só aparece no lugar.
 *
 * @param {SVGElement} agulha O ponteiro recém-desenhado.
 * @param {number} diferenca Quantos pontos percentuais ele andou; positivo é para a direita.
 * @returns {void}
 */
const girarAgulha = (agulha, diferenca) => {
  const janela = agulha.ownerDocument.defaultView;
  const animar = janela?.matchMedia?.("(prefers-reduced-motion: no-preference)").matches;
  if (!animar || diferenca === 0 || typeof agulha.animate !== "function") return;
  // A escala tem 180° para 100 pontos; no SVG, o giro positivo é no sentido horário.
  const origem = `${CENTRO_X}px ${CENTRO_Y}px`;
  agulha.animate(
    [
      { transform: `rotate(${-diferenca * 1.8}deg)`, transformOrigin: origem },
      { transform: "rotate(0deg)", transformOrigin: origem },
    ],
    { duration: 300, easing: "ease-out" },
  );
};

// ---------------------------------------------------------------------------
// COMPARAÇÃO E FAIXA
// ---------------------------------------------------------------------------

/**
 * Desenha as barras PT × EN da faixa: a mais longa ocupa o trilho inteiro, a outra é
 * proporcional, e a parte que só a mais longa tem fica hachurada (ADR-15).
 *
 * @param {HTMLElement} comparacao O grupo `.comparacao`, com uma `.comp-linha` por idioma, na
 *   ordem PT, EN.
 * @param {{ pt: number, en: number } | null} tokens As duas contagens, ou `null` sem leitura.
 * @returns {void}
 */
export const desenharComparacao = (comparacao, tokens) => {
  const documento = comparacao.ownerDocument;
  const linhas = comparacao.querySelectorAll(".comp-linha");
  const contagens = tokens === null ? [null, null] : [tokens.pt, tokens.en];
  const maior = tokens === null ? 0 : Math.max(tokens.pt, tokens.en);
  const menor = tokens === null ? 0 : Math.min(tokens.pt, tokens.en);

  linhas.forEach((linha, indice) => {
    const trilho = linha.querySelector(".comp-trilho");
    const numero = linha.querySelector(".comp-numero");
    const contagem = contagens[indice] ?? null;
    if (numero !== null) numero.textContent = contagem === null ? "—" : formatarNumero(contagem);
    if (trilho === null) return;
    if (contagem === null || maior === 0) {
      trilho.replaceChildren();
      return;
    }

    // As larguras são proporções do trilho, postas pelo CSSOM: a CSP barra o atributo `style`.
    const base = criar(documento, "span", ["comp-base"]);
    base.style.width = `${(menor / maior) * 100}%`;
    if (contagem === maior && maior !== menor) {
      const excesso = criar(documento, "span", ["comp-excesso"]);
      excesso.style.width = `${((maior - menor) / maior) * 100}%`;
      trilho.replaceChildren(base, excesso);
    } else {
      trilho.replaceChildren(base);
    }
  });
};

/**
 * @typedef {object} EstadoDaFaixa
 * @property {"pronto" | "vazio" | "carregando" | "erro"} situacao O que a faixa mostra.
 * @property {string} tokenizador O nome do tokenizador escolhido.
 * @property {string} tamanho O tamanho do download, já escrito ("1,0 MB").
 * @property {{ pt: number, en: number } | null} tokens As duas contagens, só em `pronto`.
 * @property {Imposto | null} imposto O imposto, só em `pronto`.
 */

/**
 * Escreve a legenda do mostrador, abaixo da leitura.
 *
 * @param {EstadoDaFaixa} estado O estado da faixa.
 * @returns {string} "a mais em português · o200k_base", por exemplo.
 */
const legenda = (estado) => {
  if (estado.imposto === null) return `${estado.tokenizador} sem leitura`;
  const lado = {
    mais: "a mais em português",
    menos: "a menos em português",
    igual: "de diferença",
    incompleto: "",
  }[estado.imposto.situacao];
  return `${lado} · ${estado.tokenizador}`;
};

/**
 * Escreve a frase da faixa, que os leitores de tela anunciam quando muda.
 *
 * @param {EstadoDaFaixa} estado O estado da faixa.
 * @returns {string} A frase do imposto, ou a do carregamento ou do erro.
 */
const fraseDaFaixa = (estado) => {
  switch (estado.situacao) {
    case "carregando":
      return (
        `Carregando o vocabulário do ${estado.tokenizador} (${estado.tamanho}). ` +
        "A leitura aparece assim que ele terminar."
      );
    case "erro":
      return (
        `O ${estado.tokenizador} não carregou. Confira a conexão e tente de novo; os outros ` +
        "tokenizadores continuam funcionando."
      );
    default:
      return fraseDoImposto(
        estado.imposto ?? { situacao: "incompleto", x: 0, y: 0, razao: Number.NaN },
      );
  }
};

// A leitura grande de cada situação sem imposto.
const LEITURA_SEM_IMPOSTO = { vazio: "Livre", carregando: "Aguarde", erro: "Falha" };

/**
 * Desenha a faixa: a comparação PT × EN, o mostrador, a leitura, a legenda, a frase e o botão de
 * tentar de novo.
 *
 * @param {HTMLElement} faixa A `<section class="faixa">`.
 * @param {EstadoDaFaixa} estado O que mostrar.
 * @returns {void}
 */
export const desenharFaixa = (faixa, estado) => {
  // Sem os dois textos não há imposto: a faixa fica como vazia, mesmo com o vocabulário pronto.
  const imposto =
    estado.situacao === "pronto" && estado.imposto?.situacao !== "incompleto"
      ? (estado.imposto ?? null)
      : null;
  const situacao = estado.situacao === "pronto" && imposto === null ? "vazio" : estado.situacao;

  const comparacao = /** @type {HTMLElement | null} */ (faixa.querySelector(".comparacao"));
  if (comparacao !== null) desenharComparacao(comparacao, imposto === null ? null : estado.tokens);
  const mostrador = /** @type {SVGSVGElement | null} */ (faixa.querySelector(".mostrador"));
  if (mostrador !== null) desenharMostrador(mostrador, imposto);

  /**
   * @param {string} seletor
   * @param {string} texto
   */
  const escrever = (seletor, texto) => {
    const elemento = faixa.querySelector(seletor);
    if (elemento !== null && elemento.textContent !== texto) elemento.textContent = texto;
  };
  escrever(
    ".leitura-grande",
    // Sem imposto, a situação já não é `pronto` (virou `vazio` acima).
    imposto === null
      ? LEITURA_SEM_IMPOSTO[/** @type {"vazio" | "carregando" | "erro"} */ (situacao)]
      : leituraDoImposto(imposto),
  );
  escrever(".leitura-legenda", legenda({ ...estado, imposto }));
  escrever(".frase-imposto", fraseDaFaixa({ ...estado, situacao, imposto }));

  const tentar = /** @type {HTMLElement | null} */ (faixa.querySelector(".botao-tentar"));
  if (tentar !== null) tentar.hidden = situacao !== "erro";
};
