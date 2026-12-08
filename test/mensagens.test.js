/**
 * @file Testes do protocolo do worker (`public/js/mensagens.js`).
 *
 * O protocolo carregar → carregado, contar → contagem, e o erro, com um adaptador de mentira
 * passado como parâmetro: o que se prova aqui é a troca de mensagens, não a tokenização (essa
 * está em `test/adaptadores.test.js`). Nenhuma resposta de erro leva o texto do visitante
 * (RNF-01), e a contagem de um pedido velho é descartada (ADR-10).
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { contagemEmDia, criarTratador, MOTIVOS } from "../public/js/mensagens.js";

/** @typedef {import("../public/js/mensagens.js").Adaptador} Adaptador */
/** @typedef {import("../public/js/mensagens.js").Contagem} Contagem */

// Texto escrito para o teste, que não pode aparecer em nenhuma mensagem de erro.
const TEXTO = "Revisei a proposta do cliente";

/**
 * Um adaptador de mentira: um token por caractere ASCII.
 *
 * @type {Adaptador}
 */
const ADAPTADOR = {
  contar: (texto) => ({
    bytes: new TextEncoder().encode(texto),
    fronteiras: Uint32Array.from(texto, (_, indice) => indice + 1),
  }),
};

/**
 * Um carregador que resolve com o adaptador de mentira e anota os ids pedidos.
 *
 * @returns {{ carregar: (id: string) => Promise<Adaptador>, pedidos: string[] }}
 */
const carregadorDeMentira = () => {
  /** @type {string[]} */
  const pedidos = [];
  return {
    pedidos,
    carregar: async (id) => {
      pedidos.push(id);
      return ADAPTADOR;
    },
  };
};

describe("criarTratador", () => {
  it("carregar responde carregado, com o id", async () => {
    const { carregar, pedidos } = carregadorDeMentira();
    const tratar = criarTratador(carregar);

    assert.deepEqual(await tratar({ tipo: "carregar", id: "o200k_base" }), {
      tipo: "carregado",
      id: "o200k_base",
    });
    assert.deepEqual(pedidos, ["o200k_base"]);
  });

  it("contar responde a contagem do adaptador, com o seq e o campo do pedido", async () => {
    const tratar = criarTratador(carregadorDeMentira().carregar);
    await tratar({ tipo: "carregar", id: "o200k_base" });

    const resposta = await tratar({ tipo: "contar", seq: 7, campo: "en", texto: "abc" });

    assert.deepEqual(resposta, {
      tipo: "contagem",
      seq: 7,
      campo: "en",
      id: "o200k_base",
      bytes: new TextEncoder().encode("abc"),
      fronteiras: Uint32Array.of(1, 2, 3),
    });
  });

  it("um contar enviado logo depois do carregar espera o carregamento", async () => {
    // A promessa nasce antes: o tratador só chama o carregador no tique seguinte.
    /** @type {(adaptador: Adaptador) => void} */
    let terminar = () => {};
    /** @type {Promise<Adaptador>} */
    const carregamento = new Promise((resolver) => {
      terminar = resolver;
    });
    const tratar = criarTratador(() => carregamento);

    const carregado = tratar({ tipo: "carregar", id: "o200k_base" });
    const contagem = tratar({ tipo: "contar", seq: 1, campo: "pt", texto: "ab" });
    terminar(ADAPTADOR);

    assert.equal((await carregado).tipo, "carregado");
    assert.equal((await contagem).tipo, "contagem");
  });

  it("falha no carregamento: erro com motivo fixo, sem a mensagem da exceção", async () => {
    const tratar = criarTratador(async () => {
      throw new Error(`falhou em ${TEXTO}`);
    });

    const resposta = await tratar({ tipo: "carregar", id: "o200k_base" });

    assert.deepEqual(resposta, { tipo: "erro", id: "o200k_base", motivo: MOTIVOS.carregar });
  });

  it("falha na contagem: o erro não leva o texto contado", async () => {
    const tratar = criarTratador(async () => ({
      contar: (texto) => {
        throw new Error(`não contou: ${texto}`);
      },
    }));
    await tratar({ tipo: "carregar", id: "o200k_base" });

    const resposta = await tratar({ tipo: "contar", seq: 1, campo: "pt", texto: TEXTO });

    assert.deepEqual(resposta, { tipo: "erro", id: "o200k_base", motivo: MOTIVOS.contar });
    assert.doesNotMatch(JSON.stringify(resposta), /proposta/);
  });

  it("contar sem carregar antes: erro", async () => {
    const tratar = criarTratador(carregadorDeMentira().carregar);

    const resposta = await tratar({ tipo: "contar", seq: 1, campo: "pt", texto: TEXTO });

    assert.equal(resposta.tipo, "erro");
    assert.doesNotMatch(JSON.stringify(resposta), /proposta/);
  });

  it("mensagem desconhecida: erro", async () => {
    const tratar = criarTratador(carregadorDeMentira().carregar);
    const mensagem = /** @type {any} */ ({ tipo: "apagar" });

    assert.deepEqual(await tratar(mensagem), {
      tipo: "erro",
      id: "",
      motivo: MOTIVOS.desconhecida,
    });
  });
});

describe("contagemEmDia", () => {
  /** @param {number} seq */
  const contagem = (seq) =>
    /** @type {Contagem} */ ({
      tipo: "contagem",
      seq,
      campo: "pt",
      id: "o200k_base",
      bytes: new Uint8Array(0),
      fronteiras: new Uint32Array(0),
    });

  it("a resposta do último pedido vale", () => {
    assert.equal(contagemEmDia(contagem(5), 5), true);
  });

  it("a resposta de um pedido mais antigo é descartada", () => {
    assert.equal(contagemEmDia(contagem(4), 5), false);
  });
});
