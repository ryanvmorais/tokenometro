/**
 * @file O texto legível de cada token, a partir dos bytes (RF-06, RF-07, ADR-5).
 *
 * Os tokenizadores trabalham sobre os bytes UTF-8 do texto, e um token pode terminar no meio de
 * um caractere: o 🧾 vira três tokens no `o200k_base`, e nenhum deles, sozinho, é um caractere.
 * Aqui os bytes são decodificados token a token, e os tokens que partem um caractere se juntam
 * num pedaço só, marcado como parcial, até o caractere fechar.
 *
 * Módulo puro, sem DOM: a página e os testes importam o mesmo arquivo.
 */

// @ts-check

/**
 * @typedef {object} Pedaco
 * @property {string} texto O texto legível, com os espaços, quebras de linha e tabulações reais.
 * @property {number} tokens Quantos tokens formam o pedaço: 1, ou mais quando um caractere foi
 *   partido entre eles.
 * @property {boolean} parcial Se o pedaço junta tokens que, sozinhos, não formam um caractere.
 */

// `fatal` faz a decodificação de um token partido falhar em vez de trocar os bytes soltos por
// "�": a falha é o sinal de que o próximo token completa o caractere.
const ESTRITO = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
// Só para o fim de um texto que termina no meio de um caractere, que um tokenizador não produz a
// partir de um texto válido: os bytes que sobrarem viram "�", e o texto ainda aparece.
const TOLERANTE = new TextDecoder("utf-8", { ignoreBOM: true });

/**
 * Decodifica um trecho de bytes, ou diz que ele parte um caractere.
 *
 * @param {Uint8Array} trecho Os bytes de um ou mais tokens seguidos.
 * @returns {string | null} O texto, ou `null` se o trecho termina (ou começa) no meio de um
 *   caractere.
 */
const decodificar = (trecho) => {
  try {
    return ESTRITO.decode(trecho);
  } catch {
    return null;
  }
};

/**
 * Converte os bytes dos tokens em pedaços legíveis, na ordem do texto.
 *
 * Juntar o `texto` de todos os pedaços refaz o texto que foi contado (RF-06).
 *
 * @param {Uint8Array} bytes Os bytes de todos os tokens, em sequência.
 * @param {Uint32Array} fronteiras O fim de cada token em `bytes`; o primeiro começa em 0.
 * @returns {Pedaco[]} Um pedaço por token, ou um por grupo de tokens que parte um caractere.
 */
export const pedacosLegiveis = (bytes, fronteiras) => {
  /** @type {Pedaco[]} */
  const pedacos = [];
  let inicio = 0;
  let juntos = 0;

  for (const fim of fronteiras) {
    juntos += 1;
    const texto = decodificar(bytes.subarray(inicio, fim));
    if (texto === null) continue;
    pedacos.push({ texto, tokens: juntos, parcial: juntos > 1 });
    inicio = fim;
    juntos = 0;
  }

  if (juntos > 0) {
    const ultimo = fronteiras[fronteiras.length - 1] ?? inicio;
    pedacos.push({
      texto: TOLERANTE.decode(bytes.subarray(inicio, ultimo)),
      tokens: juntos,
      parcial: true,
    });
  }

  return pedacos;
};
