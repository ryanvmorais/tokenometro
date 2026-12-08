/**
 * @file O formato que os dois adaptadores devolvem: os bytes de todos os tokens em sequência e o
 * fim de cada um (ADR-5).
 *
 * Os adaptadores obtêm os bytes de cada token por caminhos diferentes; daqui para a frente, a
 * contagem é a mesma para os dois.
 */

// @ts-check

/**
 * @typedef {object} ResultadoDaContagem
 * @property {Uint32Array} ids Os ids dos tokens, na ordem do texto.
 * @property {Uint8Array} bytes Os bytes de todos os tokens, em sequência.
 * @property {Uint32Array} fronteiras O fim de cada token em `bytes`.
 */

/**
 * Junta os bytes de cada token num bloco só, anotando onde cada token termina.
 *
 * @param {Uint32Array} ids Os ids dos tokens.
 * @param {Uint8Array[]} partes Os bytes de cada token, na mesma ordem dos ids.
 * @returns {ResultadoDaContagem} Os ids, os bytes juntados e as fronteiras.
 */
export const juntarPartes = (ids, partes) => {
  const fronteiras = new Uint32Array(partes.length);
  let fim = 0;
  partes.forEach((parte, indice) => {
    fim += parte.length;
    fronteiras[indice] = fim;
  });

  const bytes = new Uint8Array(fim);
  partes.forEach((parte, indice) => bytes.set(parte, (fronteiras[indice] ?? 0) - parte.length));

  return { ids, bytes, fronteiras };
};
