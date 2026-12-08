/**
 * @file O limite de 10.000 caracteres por campo (RF-02).
 *
 * A conta é em pontos de código, e não em unidades de UTF-16 (o `length` das strings): um emoji
 * ocupa duas unidades, e cortar entre elas deixaria meio caractere no campo. Contar em pontos de
 * código também faz o limite bater com o número de caracteres que a página mostra.
 *
 * Módulo puro, sem DOM: a página e os testes importam o mesmo arquivo.
 */

// @ts-check

import { formatarNumero } from "./imposto.js";

// O teto de cada campo: folga para um texto longo de verdade, e a contagem continua dentro dos
// 300 ms do RNF-03 num computador comum.
export const LIMITE = 10_000;

/**
 * @typedef {object} TextoLimitado
 * @property {string} texto O texto até o limite, sem partir um caractere.
 * @property {number} cortados Quantos caracteres ficaram de fora.
 */

/**
 * Conta os caracteres de um texto, em pontos de código.
 *
 * @param {string} texto O texto.
 * @returns {number} A quantidade de caracteres; um emoji conta um.
 */
export const contarCaracteres = (texto) => Array.from(texto).length;

/**
 * Corta um texto no limite, contado em pontos de código.
 *
 * @param {string} texto O texto colado ou digitado.
 * @param {number} [limite=LIMITE] Quantos caracteres cabem; a página passa o que sobra no campo
 *   quando o texto entra no meio de outro.
 * @returns {TextoLimitado} O texto que cabe e quantos caracteres ficaram de fora.
 */
export const limitarTexto = (texto, limite = LIMITE) => {
  const cabe = Math.max(0, limite);
  let caracteres = 0;
  let fim = 0;
  for (const caractere of texto) {
    if (caracteres === cabe) {
      return { texto: texto.slice(0, fim), cortados: contarCaracteres(texto.slice(fim)) };
    }
    caracteres += 1;
    fim += caractere.length;
  }
  return { texto, cortados: 0 };
};

/**
 * Escreve o aviso de que parte do texto ficou de fora.
 *
 * @param {number} cortados Quantos caracteres ficaram de fora; mais que zero.
 * @returns {string} O aviso, com o número em pt-BR e o verbo no singular ou no plural.
 */
export const avisoDoLimite = (cortados) => {
  const ficaram = cortados === 1 ? "ficou" : "ficaram";
  return (
    `Este campo aceita até ${formatarNumero(LIMITE)} caracteres: ` +
    `${formatarNumero(cortados)} ${ficaram} de fora.`
  );
};
