/**
 * @file O protocolo entre a página e o worker de um tokenizador (ADR-4).
 *
 * A lógica do worker mora aqui, numa função pura que recebe a mensagem e devolve a resposta: o
 * worker só a liga ao `onmessage` (`tokenizador.worker.js`). Assim o protocolo é testado sem
 * worker de verdade, com um adaptador de mentira.
 *
 * | De → para       | Mensagem                                                  |
 * | --------------- | --------------------------------------------------------- |
 * | página → worker | `{ tipo: "carregar", id }`                                |
 * | worker → página | `{ tipo: "carregado", id }`                               |
 * | worker → página | `{ tipo: "erro", id, motivo }`                            |
 * | página → worker | `{ tipo: "contar", seq, campo, texto }`                   |
 * | worker → página | `{ tipo: "contagem", seq, campo, id, bytes, fronteiras }` |
 *
 * Um erro encerra o worker: a página o trata como o tokenizador que não carregou. O `motivo` é um
 * texto fixo, para o console; nunca leva o texto do visitante nem a mensagem de uma exceção, que
 * pode citar o texto (RNF-01).
 */

// @ts-check

/** @typedef {"pt" | "en"} Campo */

/**
 * @typedef {object} ResultadoDaContagem
 * @property {Uint8Array} bytes Os bytes de todos os tokens, em sequência.
 * @property {Uint32Array} fronteiras O fim de cada token em `bytes`.
 */

/**
 * @typedef {object} Adaptador
 * @property {(texto: string) => ResultadoDaContagem} contar Conta um texto.
 */

/**
 * @typedef {{ tipo: "carregar", id: string }
 *   | { tipo: "contar", seq: number, campo: Campo, texto: string }} PedidoAoWorker
 */

/**
 * @typedef {object} Contagem
 * @property {"contagem"} tipo
 * @property {number} seq O número do pedido, repetido para a página descartar a resposta velha.
 * @property {Campo} campo O campo contado.
 * @property {string} id O tokenizador que contou.
 * @property {Uint8Array} bytes Os bytes de todos os tokens, em sequência.
 * @property {Uint32Array} fronteiras O fim de cada token em `bytes`.
 */

/**
 * @typedef {{ tipo: "carregado", id: string }
 *   | { tipo: "erro", id: string, motivo: string }
 *   | Contagem} RespostaDoWorker
 */

// Os motivos de erro, fixos: nenhum deles cita o texto do visitante.
export const MOTIVOS = Object.freeze({
  carregar: "o vocabulário não carregou",
  contar: "a contagem falhou",
  semTokenizador: "pedido de contagem antes do vocabulário carregar",
  desconhecida: "mensagem desconhecida",
});

/**
 * Cria a função que responde às mensagens de um worker.
 *
 * As mensagens são respondidas na ordem em que chegam: um `contar` que chega enquanto o
 * vocabulário ainda carrega espera o fim do carregamento, em vez de responder com erro.
 *
 * @param {(id: string) => Promise<Adaptador>} carregarAdaptador Carrega o vocabulário e monta o
 *   adaptador; o worker passa o que importa de `vendor/`, e os testes, um de mentira.
 * @returns {(mensagem: PedidoAoWorker) => Promise<RespostaDoWorker>} A função que responde.
 */
export const criarTratador = (carregarAdaptador) => {
  /** @type {{ id: string, adaptador: Adaptador } | null} */
  let carregado = null;
  /** @type {Promise<unknown>} */
  let fila = Promise.resolve();

  /**
   * @param {PedidoAoWorker} mensagem
   * @returns {Promise<RespostaDoWorker>}
   */
  const responder = async (mensagem) => {
    if (mensagem?.tipo === "carregar") {
      try {
        carregado = { id: mensagem.id, adaptador: await carregarAdaptador(mensagem.id) };
        return { tipo: "carregado", id: mensagem.id };
      } catch {
        return { tipo: "erro", id: mensagem.id, motivo: MOTIVOS.carregar };
      }
    }

    if (mensagem?.tipo === "contar") {
      if (carregado === null) return { tipo: "erro", id: "", motivo: MOTIVOS.semTokenizador };
      try {
        const { bytes, fronteiras } = carregado.adaptador.contar(mensagem.texto);
        const { seq, campo } = mensagem;
        return { tipo: "contagem", seq, campo, id: carregado.id, bytes, fronteiras };
      } catch {
        return { tipo: "erro", id: carregado.id, motivo: MOTIVOS.contar };
      }
    }

    return { tipo: "erro", id: carregado?.id ?? "", motivo: MOTIVOS.desconhecida };
  };

  return (mensagem) => {
    const resposta = fila.then(() => responder(mensagem));
    fila = resposta;
    return resposta;
  };
};

/**
 * Diz se uma contagem ainda vale: uma resposta a um pedido mais antigo que o último enviado
 * chegou atrasada e desenharia um texto que já mudou (ADR-10).
 *
 * @param {Contagem} contagem A resposta do worker.
 * @param {number} ultimoSeq O `seq` do último pedido enviado para o mesmo campo.
 * @returns {boolean} `true` se a contagem é a do último pedido.
 */
export const contagemEmDia = (contagem, ultimoSeq) => contagem.seq >= ultimoSeq;
