/**
 * @file As funções que desenham a página: tokens, contagem, mostrador, comparação, faixa,
 *   seletor e tabela.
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

import {
  calcularImposto,
  formatarNumero,
  formatarRazao,
  fraseDoImposto,
  leituraDoImposto,
} from "./imposto.js";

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
 * Cria o espaço que separa, para o leitor de tela, partes que a tela mostra separadas.
 *
 * Partes em `<span>` lado a lado, dentro de uma grade ou de um flex, chegam coladas ao leitor de
 * tela na leitura pelas setas ("OpenAIo200k_base"). O espaço comum entre elas some com o
 * leiaute; o sem quebra, num `.so-leitor`, fica, e não ocupa lugar na grade (`position:
 * absolute`).
 *
 * @param {Document} documento O documento dono do elemento.
 * @returns {HTMLElement} O `<span class="so-leitor">` com um espaço sem quebra.
 */
const separar = (documento) => criar(documento, "span", ["so-leitor"], "\u00a0");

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

// O último conteúdo desenhado em cada caixa de tokens. A lista de pedaços de uma contagem é
// criada uma vez, quando a resposta chega, então a mesma referência quer dizer o mesmo desenho.
/** @type {WeakMap<HTMLElement, Pedaco[] | string>} */
const desenhados = new WeakMap();

/**
 * Desenha os tokens de um campo, um bloco por pedaço, ou o aviso de que ainda não há tokens.
 *
 * Os blocos alternam duas cores e têm borda, para se separarem sem depender da cor (RF-06). O
 * pedaço que junta tokens de um caractere partido fica tracejado e diz quantos tokens são
 * (RF-07).
 *
 * Com o mesmo conteúdo da vez anterior (a mesma lista ou a mesma mensagem), a caixa fica como
 * está. A página redesenha tudo a cada resposta de worker, inclusive as que só mudam a tabela, e
 * com 10.000 caracteres a caixa tem uns 2.500 blocos: refazê-los sem mudança atrasava a contagem
 * nova em mais de 100 ms por resposta (RNF-03).
 *
 * @param {HTMLElement} caixa A caixa dos tokens do campo.
 * @param {Pedaco[] | string} conteudo Os pedaços, ou a mensagem que fica no lugar deles.
 * @returns {void}
 */
export const desenharTokens = (caixa, conteudo) => {
  if (desenhados.get(caixa) === conteudo) return;
  desenhados.set(caixa, conteudo);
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

/**
 * Roda uma tarefa depois do próximo quadro pintado: o `requestAnimationFrame` chega antes da
 * pintura, e o `setTimeout` dentro dele, depois.
 *
 * @param {() => void} fazer A tarefa.
 * @returns {void}
 */
const depoisDaPintura = (fazer) => {
  requestAnimationFrame(() => setTimeout(fazer, 0));
};

// O conteúdo que cada caixa vai receber no próximo quadro. Uma caixa na lista já tem pedido.
/** @type {WeakMap<HTMLElement, Pedaco[] | string>} */
const pendentes = new WeakMap();

/**
 * Pede o desenho dos tokens de um campo para depois do próximo quadro pintado.
 *
 * A contagem, a faixa e a tabela mudam na hora, e os blocos vêm logo em seguida. Montar e
 * diagramar uns 2.500 blocos leva uns 100 ms, e no mesmo quadro isso atrasava o número novo além
 * dos 300 ms do RNF-03. Vários pedidos antes do quadro viram um desenho só, com o último
 * conteúdo; o que já está na caixa não pede nada.
 *
 * @param {HTMLElement} caixa A caixa dos tokens do campo.
 * @param {Pedaco[] | string} conteudo Os pedaços, ou a mensagem que fica no lugar deles.
 * @param {(fazer: () => void) => void} [agendar=depoisDaPintura] Quem roda o desenho depois;
 *   os testes passam um relógio próprio.
 * @returns {void}
 */
export const agendarTokens = (caixa, conteudo, agendar = depoisDaPintura) => {
  // Com pedido feito, só troca o conteúdo dele; sem pedido, o que já está na caixa fica.
  if (pendentes.has(caixa)) {
    pendentes.set(caixa, conteudo);
    return;
  }
  if (desenhados.get(caixa) === conteudo) return;
  pendentes.set(caixa, conteudo);
  agendar(() => {
    const ultimo = pendentes.get(caixa);
    pendentes.delete(caixa);
    if (ultimo !== undefined) desenharTokens(caixa, ultimo);
  });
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

/**
 * @typedef {object} AnuncioDaContagem
 * @property {string} chave Quem contou e qual pedido ("o200k_base:7"): o mesmo anúncio não é
 *   falado duas vezes, e o de outro tokenizador é, mesmo com o mesmo número.
 * @property {string} rotulo O campo, como a página o mostra: "Português" ou "Inglês".
 * @property {number} tokens Os tokens do texto contado.
 * @property {number} caracteres Os caracteres do mesmo texto.
 */

// A chave do último anúncio de cada região. Cada resposta de worker redesenha a página, e
// escrever de novo o mesmo texto faria o leitor de tela repeti-lo.
/** @type {WeakMap<HTMLElement, string>} */
const anunciados = new WeakMap();

/**
 * Anuncia ao leitor de tela a contagem de um campo: "Português: 70 tokens, 267 caracteres".
 *
 * A região é `aria-live` e fica fora da vista (`.so-leitor`). Ela só recebe a contagem em dia,
 * com os tokens e os caracteres do mesmo texto; enquanto a contagem não chega, fica vazia, e
 * esvaziar não é falado. A linha visível não é região viva: ela muda os caracteres a cada tecla
 * e os tokens só depois, e o leitor falava o número velho (RNF-06).
 *
 * @param {HTMLElement} regiao O `.anuncio` do campo.
 * @param {AnuncioDaContagem | null} anuncio A contagem em dia, ou `null` sem ela.
 * @returns {void}
 */
export const anunciarContagem = (regiao, anuncio) => {
  if (anuncio === null) {
    anunciados.delete(regiao);
    if (regiao.childNodes.length > 0) regiao.replaceChildren();
    return;
  }
  if (anunciados.get(regiao) === anuncio.chave) return;
  anunciados.set(regiao, anuncio.chave);
  const { rotulo, tokens, caracteres } = anuncio;
  regiao.replaceChildren(
    `${rotulo}: ${quantos(tokens, "token")}, ${quantos(caracteres, "caractere")}`,
  );
};

// ---------------------------------------------------------------------------
// MOSTRADOR
// ---------------------------------------------------------------------------

// A geometria do desenho de referência: SVG de 288 × 142, eixo em (144, 116). O arco é um
// semicírculo de raio 92, e as marcas, que apontam para o eixo, ficam perpendiculares a ele.
// A escala vai de 0% (à esquerda) a +100% (à direita), 1,8° por ponto a partir do eixo.
const CENTRO_X = 144;
const CENTRO_Y = 116;
const RAIO = 92;
// As marcas da escala começam 8 unidades fora do arco, com 12 (longas) ou 6 (curtas) de
// comprimento.
const AFASTAMENTO_DAS_MARCAS = 8;
// O ponteiro sai de 14 unidades atrás do eixo e para a 50 dele, antes do "+50%".
const CAUDA_DO_PONTEIRO = 14;
const PONTA_DO_PONTEIRO = 50;
// Os três rótulos da escala: x, y, âncora do texto e rótulo. O "0%" e o "+100%" ficam centrados
// embaixo das pontas do arco, abaixo da linha do eixo, onde o ponteiro nunca chega.
/** @type {readonly [string, string, string, string][]} */
const ROTULOS = [
  ["52.0", "136.0", "middle", "0%"],
  ["144.0", "54.0", "middle", "+50%"],
  ["236.0", "136.0", "middle", "+100%"],
];

/**
 * Diz o ângulo de um ponto da escala, a partir do eixo: 180° no zero, 0° no +100%.
 *
 * @param {number} porcentagem De 0 a 100.
 * @returns {number} O ângulo, em radianos.
 */
const anguloDa = (porcentagem) => Math.PI * (1 - porcentagem / 100);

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
  const [inicioX, inicioY] = ponto(0, RAIO);
  const [fimX, fimY] = ponto(100, RAIO);
  const arco = `M ${Number(inicioX)} ${Number(inicioY)} A ${RAIO} ${RAIO} 0 0 1`;
  /** @type {SVGElement[]} */
  const nos = [
    criarSvg(documento, "path", {
      class: "arco-fundo",
      d: `${arco} ${Number(fimX)} ${Number(fimY)}`,
    }),
  ];

  const posicao = imposto === null ? 0 : posicaoDoPonteiro(imposto);
  if (posicao > 0) {
    const [valorX, valorY] = ponto(posicao, RAIO);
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
    const [x1, y1] = ponto(marca * 10, RAIO + AFASTAMENTO_DAS_MARCAS);
    const [x2, y2] = ponto(marca * 10, RAIO + AFASTAMENTO_DAS_MARCAS + (longa ? 12 : 6));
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
 * @property {string | null} exemplo O nome do exemplo que está nos dois campos ("E-mail"), ou
 *   `null` quando o texto é do visitante. Só é lido em `pronto`.
 */

/**
 * Escreve a legenda das barras: de que exemplo e de que tokenizador vêm os números (RF-18). Sem
 * leitura, ela fica sem filhos; a altura da linha é guardada pelo CSS (ADR-17).
 *
 * @param {HTMLElement} elemento A `.legenda-exemplo`.
 * @param {EstadoDaFaixa} estado O estado da faixa.
 * @param {boolean} comLeitura Se há imposto para mostrar.
 * @returns {void}
 */
const desenharLegendaDoExemplo = (elemento, estado, comLeitura) => {
  if (!comLeitura) {
    elemento.replaceChildren();
    return;
  }
  const documento = elemento.ownerDocument;
  const nome = documento.createElement("b");
  nome.textContent = estado.exemplo ?? "Seu texto";
  const final = documento.createTextNode(` · ${estado.tokenizador}`);
  if (estado.exemplo === null) {
    elemento.replaceChildren(nome, final);
  } else {
    elemento.replaceChildren(documento.createTextNode("Exemplo: "), nome, final);
  }
};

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
  const legendaDoExemplo = /** @type {HTMLElement | null} */ (
    faixa.querySelector(".legenda-exemplo")
  );
  if (legendaDoExemplo !== null)
    desenharLegendaDoExemplo(legendaDoExemplo, estado, imposto !== null);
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

// ---------------------------------------------------------------------------
// SELETOR
// ---------------------------------------------------------------------------

/**
 * @typedef {"livre" | "carregando" | "carregado" | "erro"} SituacaoDoTokenizador
 */

/**
 * @typedef {object} OpcaoDoSeletor
 * @property {string} id O id do tokenizador, valor do rádio.
 * @property {string} familia Quem publica ("OpenAI").
 * @property {string} nome O nome mostrado.
 * @property {string} modelos Os modelos que o usam.
 * @property {string} tamanho O tamanho do download, já escrito ("1,0 MB").
 * @property {SituacaoDoTokenizador} situacao Em que pé está o vocabulário nesta visita.
 * @property {boolean} marcada Se é o tokenizador escolhido.
 * @property {string | null} selo O selo que a licença exige junto da opção, ou `null`.
 */

/**
 * Escreve a linha de apoio de um cartão: os modelos e o estado do vocabulário.
 *
 * @param {OpcaoDoSeletor} opcao A opção.
 * @returns {string} "GPT-4o, GPT-4.1 e GPT-5 · 1,0 MB para baixar", por exemplo.
 */
const apoioDaOpcao = (opcao) => {
  const estado = {
    livre: `${opcao.tamanho} para baixar`,
    carregando: `carregando ${opcao.tamanho}…`,
    carregado: "carregado",
    erro: "não carregou",
  }[opcao.situacao];
  return `${opcao.modelos} · ${estado}`;
};

/**
 * Cria o cartão de uma opção: o rádio, a família, o nome, o apoio e, se houver, o selo.
 *
 * @param {Document} documento O documento dono do cartão.
 * @param {OpcaoDoSeletor} opcao A opção.
 * @returns {HTMLElement} O `<label class="opcao">`.
 */
const criarCartao = (documento, opcao) => {
  const cartao = criar(documento, "label", ["opcao"]);
  const radio = criar(documento, "input");
  radio.setAttribute("type", "radio");
  radio.setAttribute("name", "tokenizador");
  radio.setAttribute("value", opcao.id);
  cartao.append(
    radio,
    criar(documento, "span", ["opcao-familia"], opcao.familia),
    separar(documento),
    criar(documento, "span", ["opcao-nome"], opcao.nome),
    separar(documento),
    criar(documento, "span", ["opcao-apoio"]),
  );
  if (opcao.selo !== null) {
    cartao.append(separar(documento), criar(documento, "span", ["selo"], opcao.selo));
  }
  return cartao;
};

/**
 * Desenha o seletor de tokenizador: um cartão por opção, com o escolhido marcado e o estado do
 * vocabulário de cada um (RF-03, RF-05).
 *
 * Os cartões nascem uma vez e depois só mudam: refazê-los a cada carregamento tiraria o foco de
 * quem percorre os rádios pelas setas do teclado.
 *
 * @param {HTMLElement} opcoes O `.opcoes` dentro do `<fieldset class="seletor">`.
 * @param {OpcaoDoSeletor[]} lista As opções, na ordem do catálogo.
 * @returns {void}
 */
export const desenharSeletor = (opcoes, lista) => {
  const documento = opcoes.ownerDocument;
  const valores = [...opcoes.querySelectorAll("input")].map((radio) => radio.value);
  if (valores.join() !== lista.map((opcao) => opcao.id).join()) {
    opcoes.replaceChildren(...lista.map((opcao) => criarCartao(documento, opcao)));
  }

  opcoes.querySelectorAll(".opcao").forEach((cartao, indice) => {
    const opcao = lista[indice];
    if (opcao === undefined) return;
    cartao.setAttribute("data-marcada", opcao.marcada ? "sim" : "nao");
    const radio = cartao.querySelector("input");
    if (radio !== null) radio.checked = opcao.marcada;
    const apoio = cartao.querySelector(".opcao-apoio");
    const texto = apoioDaOpcao(opcao);
    if (apoio !== null && apoio.textContent !== texto) apoio.textContent = texto;
  });
};

// ---------------------------------------------------------------------------
// TABELA
// ---------------------------------------------------------------------------

/**
 * @typedef {object} LinhaDaTabela
 * @property {string} nome O nome do tokenizador.
 * @property {string} familia Quem publica.
 * @property {string} modelos Os modelos que o usam.
 * @property {number} pt Os tokens do texto em português.
 * @property {number} en Os tokens do texto em inglês.
 */

// A barra da tabela vai de 0 a +50% (ADR-15): fora disso, ela para na ponta, e o número mostra
// o valor real.
const TETO_DA_BARRA = 50;

// O que a tabela diz enquanto nenhum tokenizador carregado tem os dois textos contados.
const TABELA_VAZIA = "Cada tokenizador que você carregar entra aqui, com os dois textos contados.";

/**
 * Diz a largura da barra do imposto, presa à escala de 0 a +50% (ADR-15).
 *
 * @param {Imposto} imposto O imposto, fora da situação `incompleto`.
 * @returns {number} De 0 a 100, em porcentagem do trilho.
 */
export const larguraDaBarra = (imposto) =>
  imposto.situacao === "mais" ? (Math.min(imposto.x, TETO_DA_BARRA) / TETO_DA_BARRA) * 100 : 0;

/**
 * Cria o trilho da barra do imposto, escondido do leitor de tela: o número ao lado já diz o valor.
 *
 * @param {Document} documento O documento dono do trilho.
 * @param {number} largura A largura da barra, de 0 a 100.
 * @returns {HTMLElement} O `.bala-trilho` com o `.bala-valor` dentro.
 */
const criarTrilho = (documento, largura) => {
  const trilho = criar(documento, "span", ["bala-trilho"]);
  trilho.setAttribute("aria-hidden", "true");
  const valor = criar(documento, "span", ["bala-valor"]);
  // A largura vai pelo CSSOM: a CSP barra o atributo `style`.
  valor.style.width = `${largura}%`;
  trilho.append(valor);
  return trilho;
};

/**
 * Cria o cabeçalho da tabela, com a escala da barra na coluna do imposto.
 *
 * @param {Document} documento O documento dono do cabeçalho.
 * @returns {HTMLElement} O `<thead>`.
 */
const criarCabecalho = (documento) => {
  const escala = criar(documento, "span", ["escala"]);
  escala.setAttribute("aria-hidden", "true");
  escala.append(...["0", "+25%", "+50%"].map((marca) => criar(documento, "span", [], marca)));
  const imposto = criar(documento, "th", ["col-barra"]);
  imposto.append(criar(documento, "span", ["escala-rotulo"], "Imposto"), escala);

  const colunas = [
    criar(documento, "th", [], "Tokenizador"),
    criar(documento, "th", ["num"], "PT"),
    criar(documento, "th", ["num"], "EN"),
    criar(documento, "th", ["num", "col-razao"], "PT ÷ EN"),
    imposto,
  ];
  for (const coluna of colunas) coluna.setAttribute("scope", "col");
  const linha = criar(documento, "tr");
  linha.append(...colunas);
  const cabecalho = criar(documento, "thead");
  cabecalho.append(linha);
  return cabecalho;
};

/**
 * Cria as duas linhas de um tokenizador: a dos números e, para o celular, a da barra em largura
 * total, escondida do leitor de tela.
 *
 * @param {Document} documento O documento dono das linhas.
 * @param {LinhaDaTabela} dados O tokenizador e as contagens.
 * @param {Imposto} imposto O imposto das contagens.
 * @returns {HTMLElement[]} As duas `<tr>`.
 */
const criarLinhas = (documento, dados, imposto) => {
  const largura = larguraDaBarra(imposto);

  const apoio = criar(documento, "span", ["linha-apoio"], dados.familia);
  apoio.append(criar(documento, "span", ["so-desktop"], ` · ${dados.modelos}`));
  const nome = criar(documento, "th", []);
  nome.setAttribute("scope", "row");
  nome.append(criar(documento, "span", ["linha-nome"], dados.nome), separar(documento), apoio);

  const bala = criar(documento, "span", ["bala"]);
  bala.append(
    criarTrilho(documento, largura),
    criar(documento, "span", ["num", "bala-numero"], leituraDoImposto(imposto)),
  );
  const barra = criar(documento, "td", ["col-barra"]);
  barra.append(bala);

  const numeros = criar(documento, "tr");
  numeros.append(
    nome,
    criar(documento, "td", ["num"], formatarNumero(dados.pt)),
    criar(documento, "td", ["num"], formatarNumero(dados.en)),
    criar(documento, "td", ["num", "col-razao"], formatarRazao(imposto.razao)),
    barra,
  );

  const sozinha = criar(documento, "td", []);
  sozinha.setAttribute("colspan", "5");
  sozinha.append(criarTrilho(documento, largura));
  const linhaDaBarra = criar(documento, "tr", ["linha-bala"]);
  linhaDaBarra.setAttribute("aria-hidden", "true");
  linhaDaBarra.append(sozinha);

  return [numeros, linhaDaBarra];
};

/**
 * Desenha a tabela dos tokenizadores carregados (RF-10): uma linha por tokenizador com os dois
 * textos contados, com PT, EN, PT ÷ EN e o imposto. Sem nenhum, a frase no lugar da tabela.
 *
 * O título e o apoio (`.resumo-topo`) ficam como estão; o resto da seção é refeito.
 *
 * @param {HTMLElement} resumo A `<section class="resumo">`.
 * @param {LinhaDaTabela[]} linhas Os tokenizadores carregados, com as contagens.
 * @returns {void}
 */
export const desenharTabela = (resumo, linhas) => {
  const documento = resumo.ownerDocument;
  const topo = resumo.querySelector(".resumo-topo");
  const contadas = linhas
    .map((dados) => ({ dados, imposto: calcularImposto(dados.pt, dados.en) }))
    .filter(({ imposto }) => imposto.situacao !== "incompleto");

  /** @type {HTMLElement} */
  let conteudo;
  if (contadas.length === 0) {
    conteudo = criar(documento, "p", ["contagem"], TABELA_VAZIA);
  } else {
    const corpo = criar(documento, "tbody");
    for (const { dados, imposto } of contadas)
      corpo.append(...criarLinhas(documento, dados, imposto));
    conteudo = criar(documento, "table");
    conteudo.append(criarCabecalho(documento), corpo);
  }
  resumo.replaceChildren(...(topo === null ? [] : [topo]), conteudo);
};

// ---------------------------------------------------------------------------
// QUADRO DO CLAUDE
// ---------------------------------------------------------------------------

/** @typedef {import("./claude.js").EstadoDoClaude} EstadoDoClaude */

// O sinal da estimativa, antes de cada número estimado (RF-06).
const APROXIMADO = "≈";

/**
 * Escreve uma data `AAAA-MM-DD` como se lê no Brasil.
 *
 * @param {string} data A data.
 * @returns {string} "08/12/2026", por exemplo.
 */
export const formatarData = (data) => data.split("-").reverse().join("/");

/**
 * Escreve a situação do quadro, a primeira linha dele.
 *
 * @param {EstadoDoClaude} estado O estado do quadro.
 * @returns {string} De onde vêm os números, ou por que não há números.
 */
const situacaoDoClaude = ({ estado, data, margem }) => {
  if (estado === "estimado" || estado === "espera") {
    return `estimativa no seu navegador · margem ±${formatarNumero(margem)}%`;
  }
  return `medido pela API da Anthropic em ${formatarData(data)}`;
};

/**
 * Escreve a nota abaixo das gerações, ou nada. Só a espera tem nota: o que é medido e o que é
 * estimado, a seção explica nos itens dela (RF-24 da spec 001).
 *
 * @param {EstadoDoClaude} estado O estado do quadro.
 * @returns {string | null} A nota, ou `null` quando o quadro não a tem.
 */
const notaDoClaude = ({ estado }) =>
  estado === "espera" ? "A estimativa aparece quando o o200k_base terminar de carregar." : null;

/**
 * Cria a linha de uma geração: o nome, o imposto e as barras PT × EN.
 *
 * @param {Document} documento O documento.
 * @param {import("./claude.js").GeracaoNoQuadro} geracao A geração.
 * @param {boolean} estimado Se os números levam o "≈".
 * @returns {HTMLElement} O `.claude-geracao`.
 */
const criarGeracao = (documento, geracao, estimado) => {
  const sinal = estimado ? APROXIMADO : "";
  const topo = criar(documento, "p", ["claude-geracao-topo"]);
  topo.append(
    criar(documento, "span", ["claude-geracao-nome"], geracao.nome),
    separar(documento),
    criar(documento, "b", ["claude-imposto"], sinal + leituraDoImposto(geracao.imposto)),
  );

  const bloco = criar(documento, "div", ["claude-geracao"]);
  bloco.append(topo);
  for (const rotulo of ["Português", "Inglês"]) {
    const trilho = criar(documento, "span", ["comp-trilho"]);
    trilho.setAttribute("aria-hidden", "true");
    const linha = criar(documento, "div", ["comp-linha"]);
    linha.append(
      criar(documento, "span", ["comp-rotulo"], rotulo),
      trilho,
      criar(documento, "b", ["comp-numero"]),
    );
    bloco.append(linha);
  }

  // As barras e os números saem do mesmo desenho da faixa; o "≈" entra depois, no número.
  desenharComparacao(bloco, { pt: geracao.pt, en: geracao.en });
  if (estimado) {
    for (const numero of bloco.querySelectorAll(".comp-numero")) {
      numero.textContent = APROXIMADO + (numero.textContent ?? "");
    }
  }
  return bloco;
};

/**
 * Desenha a seção do Claude (RF-05 e RF-06 da spec 003, RF-24 da 001): o quadro, com a situação,
 * as gerações com as barras e a nota, ou, com um campo vazio, a frase no lugar dele. A seção
 * fica sempre à vista: um título que some e volta atrapalha quem navega por títulos (ADR-21 da
 * 001). Todo texto entra por `textContent`.
 *
 * @param {HTMLElement} secao O `.claude`, com a frase (`.contagem`, filha direta) e o
 *   `.claude-quadro`, que tem `.claude-situacao`, `.claude-geracoes` e `.claude-nota`.
 * @param {EstadoDoClaude} estado O que mostrar, de `estadoDoClaude`.
 * @returns {void}
 */
export const desenharClaude = (secao, estado) => {
  const quadro = /** @type {HTMLElement | null} */ (secao.querySelector(".claude-quadro"));
  const frase = /** @type {HTMLElement | null} */ (secao.querySelector(".claude > .contagem"));
  const oculto = estado.estado === "oculto";
  if (frase !== null) frase.hidden = !oculto;
  if (quadro === null) return;
  quadro.hidden = oculto;
  if (oculto) return;

  const documento = quadro.ownerDocument;
  const situacao = quadro.querySelector(".claude-situacao");
  if (situacao !== null) situacao.textContent = situacaoDoClaude(estado);

  const geracoes = /** @type {HTMLElement | null} */ (quadro.querySelector(".claude-geracoes"));
  if (geracoes !== null) {
    const estimado = estado.estado === "estimado";
    geracoes.replaceChildren(
      ...estado.geracoes.map((geracao) => criarGeracao(documento, geracao, estimado)),
    );
    geracoes.hidden = estado.geracoes.length === 0;
  }

  const nota = /** @type {HTMLElement | null} */ (quadro.querySelector(".claude-nota"));
  if (nota !== null) {
    const texto = notaDoClaude(estado);
    nota.textContent = texto ?? "";
    nota.hidden = texto === null;
  }
};
