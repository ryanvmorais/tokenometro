/**
 * @file O imposto do português: quanto o mesmo texto custa a mais em tokens.
 *
 * Duas contas sobre as contagens de um tokenizador (RF-09): quanto o português usa a mais que o
 * inglês (X) e quanto texto em português cabe a menos no mesmo limite de contexto (Y). As
 * porcentagens são inteiras e escritas em pt-BR (ADR-11): inteiros bastam para a decisão de quem
 * lê e não sugerem uma precisão que um texto curto não tem.
 *
 * Módulo puro, sem DOM: a página e os testes importam o mesmo arquivo.
 */

// @ts-check

/**
 * @typedef {"mais" | "menos" | "igual" | "incompleto"} Situacao
 */

/**
 * @typedef {object} Imposto
 * @property {Situacao} situacao Se o português usa mais, menos ou o mesmo número de tokens; ou
 *   `incompleto`, quando um dos campos está vazio.
 * @property {number} x Quanto o português usa a mais (ou a menos) que o inglês, em pontos
 *   percentuais inteiros e sem sinal; a `situacao` dá o sentido.
 * @property {number} y Quanto texto em português cabe a menos (ou a mais) no mesmo limite de
 *   contexto, em pontos percentuais inteiros e sem sinal.
 * @property {number} razao Tokens PT ÷ tokens EN, sem arredondar; `NaN` quando incompleto.
 */

// O formato das porcentagens e das contagens: separador de milhar com ponto, como se lê no Brasil.
const NUMERO = new Intl.NumberFormat("pt-BR");

// O sinal de menos tipográfico (U+2212): o hífen fica curto e desalinhado ao lado do "+".
const MENOS = "−";

/**
 * Calcula o imposto do português a partir das duas contagens.
 *
 * X = (PT ÷ EN − 1) × 100 e Y = (1 − EN ÷ PT) × 100, os dois arredondados ao inteiro mais
 * próximo, pelo valor absoluto: o arredondamento de um negativo puxaria para cima (−7,5 daria −7),
 * e o português com menos tokens mostraria um número diferente do mesmo caso com o sinal trocado.
 *
 * @param {number} tokensPt Quantidade de tokens do texto em português.
 * @param {number} tokensEn Quantidade de tokens do texto em inglês.
 * @returns {Imposto} A situação, X, Y e a razão.
 */
export const calcularImposto = (tokensPt, tokensEn) => {
  if (tokensPt === 0 || tokensEn === 0) {
    return { situacao: "incompleto", x: 0, y: 0, razao: Number.NaN };
  }
  const razao = tokensPt / tokensEn;
  const x = Math.round(Math.abs((razao - 1) * 100));
  const y = Math.round(Math.abs((1 - tokensEn / tokensPt) * 100));
  /** @type {Situacao} */
  const situacao = tokensPt > tokensEn ? "mais" : tokensPt < tokensEn ? "menos" : "igual";
  return { situacao, x, y, razao };
};

/**
 * Escreve uma porcentagem da frase. Uma diferença que arredonda a zero continua diferença: dizer
 * "0%" contradiria as contagens diferentes ao lado.
 *
 * @param {number} valor Pontos percentuais inteiros, sem sinal.
 * @returns {string} "13%", "1.240%" ou "menos de 1%".
 */
const porcentagem = (valor) => (valor === 0 ? "menos de 1%" : `${NUMERO.format(valor)}%`);

/**
 * Escreve a comparação dos dois textos, como o visitante a lê abaixo do mostrador.
 *
 * @param {Imposto} imposto O resultado de `calcularImposto`.
 * @returns {string} Uma ou duas frases: o que o português usa a mais ou a menos em tokens e o que
 *   isso faz com o limite de contexto.
 */
export const fraseDoImposto = (imposto) => {
  const x = porcentagem(imposto.x);
  const y = porcentagem(imposto.y);
  switch (imposto.situacao) {
    case "mais":
      return (
        `O português usa ${x} mais tokens que o inglês neste texto. ` +
        `No mesmo limite de contexto, cabe ${y} menos texto em português.`
      );
    case "menos":
      return (
        `O português usa ${x} menos tokens que o inglês neste texto. ` +
        `No mesmo limite de contexto, cabe ${y} mais texto em português.`
      );
    case "igual":
      return "O português e o inglês usam o mesmo número de tokens neste texto.";
    default:
      return (
        "Escreva ou cole um texto nos dois campos, ou escolha um exemplo, para ver quanto o " +
        "português custa a mais."
      );
  }
};

/**
 * Escreve a leitura curta do mostrador, com sinal: "+13%", "−8%" ou "0%".
 *
 * @param {Imposto} imposto O resultado de `calcularImposto`, fora da situação `incompleto`.
 * @returns {string} A porcentagem com sinal; "<1%" quando a diferença arredonda a zero.
 */
export const leituraDoImposto = (imposto) => {
  if (imposto.situacao === "igual") return "0%";
  if (imposto.x === 0) return "<1%";
  const sinal = imposto.situacao === "menos" ? MENOS : "+";
  return `${sinal}${NUMERO.format(imposto.x)}%`;
};

/**
 * Escreve um número inteiro em pt-BR, com o ponto de milhar.
 *
 * @param {number} valor O número.
 * @returns {string} "1.240", por exemplo.
 */
export const formatarNumero = (valor) => NUMERO.format(valor);

// A razão da tabela tem sempre duas casas ("1,13×", ADR-11): a coluna não muda de largura.
const RAZAO = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Escreve a razão PT ÷ EN, como a tabela a mostra.
 *
 * @param {number} razao Tokens PT ÷ tokens EN.
 * @returns {string} "1,13×", por exemplo.
 */
export const formatarRazao = (razao) => `${RAZAO.format(razao)}×`;
