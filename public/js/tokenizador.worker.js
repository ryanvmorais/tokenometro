/**
 * @file O worker de um tokenizador (ADR-4).
 *
 * Cada tokenizador carrega e conta num worker próprio, para que montar um vocabulário grande não
 * trave a digitação (RNF-03) e para que encerrar o worker devolva a memória dele inteira. O
 * protocolo está em `mensagens.js`; aqui só se liga ele ao `message` do worker e se importa o
 * vocabulário do próprio site, pelo caminho do catálogo.
 */

// @ts-check

import { criarAdaptadorHuggingFace } from "./adaptadores/huggingface.js";
import { criarAdaptadorOpenAI } from "./adaptadores/openai.js";
import { criarAdaptadorTiktoken } from "./adaptadores/tiktoken.js";
import { buscarTokenizador } from "./catalogo.js";
import { criarTratador } from "./mensagens.js";

/** @typedef {import("./mensagens.js").Adaptador} Adaptador */
/** @typedef {import("./mensagens.js").PedidoAoWorker} PedidoAoWorker */
/** @typedef {import("./adaptadores/openai.js").ModuloOpenAI} ModuloOpenAI */
/** @typedef {import("./adaptadores/tiktoken.js").ModuloGptEncoding} ModuloGptEncoding */
/** @typedef {import("./adaptadores/tiktoken.js").ModuloPadroes} ModuloPadroes */
/** @typedef {import("./adaptadores/huggingface.js").ClasseTokenizer} ClasseTokenizer */

/**
 * O que o worker usa do próprio escopo. A tipagem do projeto é a da página (`lib: DOM`), em que
 * `self` é a janela, e o `postMessage` dela pede uma origem: aqui ele é o do worker.
 *
 * @typedef {object} EscopoDoWorker
 * @property {(mensagem: unknown, transferir?: Transferable[]) => void} postMessage
 * @property {() => void} close
 * @property {(tipo: "message", ouvinte: (evento: MessageEvent<PedidoAoWorker>) => void) => void}
 *   addEventListener
 */

const escopo = /** @type {EscopoDoWorker} */ (/** @type {unknown} */ (self));

/**
 * Importa o vocabulário de um tokenizador e monta o adaptador dele.
 *
 * @param {string} id O id do catálogo.
 * @returns {Promise<Adaptador>} O adaptador, pronto para contar.
 * @throws {Error} Se o id não está no catálogo, ou se o download ou a leitura falham.
 */
const carregarAdaptador = async (id) => {
  const tokenizador = buscarTokenizador(id);
  if (tokenizador === undefined) throw new Error("tokenizador fora do catálogo");
  // Os caminhos do catálogo partem da raiz do site, e este arquivo está em `js/`.
  /** @param {string} caminho */
  const doSite = (caminho) => new URL(`../${caminho}`, import.meta.url).href;
  const [modulo = "", vocabulario = ""] = tokenizador.arquivos;

  if (tokenizador.adaptador === "openai") {
    return criarAdaptadorOpenAI(/** @type {ModuloOpenAI} */ (await import(doSite(modulo))));
  }

  if (tokenizador.adaptador === "tiktoken") {
    // O `GptEncoding`, o módulo dos padrões de divisão e o arquivo de ranks, ao mesmo tempo.
    const [, padroes = "", ranks = ""] = tokenizador.arquivos;
    const [moduloEncoding, moduloPadroes, resposta] = await Promise.all([
      import(doSite(modulo)),
      import(doSite(padroes)),
      fetch(doSite(ranks)),
    ]);
    if (!resposta.ok) throw new Error(`vocabulário respondeu ${resposta.status}`);
    return criarAdaptadorTiktoken(
      /** @type {ModuloGptEncoding} */ (moduloEncoding),
      /** @type {ModuloPadroes} */ (moduloPadroes),
      await resposta.text(),
    );
  }

  // Modelo aberto: a biblioteca e o `tokenizer.json` chegam ao mesmo tempo.
  const [biblioteca, resposta] = await Promise.all([
    import(doSite(modulo)),
    fetch(doSite(vocabulario)),
  ]);
  if (!resposta.ok) throw new Error(`vocabulário respondeu ${resposta.status}`);
  return criarAdaptadorHuggingFace(
    /** @type {{ Tokenizer: ClasseTokenizer }} */ (biblioteca).Tokenizer,
    await resposta.json(),
  );
};

const tratar = criarTratador(carregarAdaptador);

escopo.addEventListener("message", async (evento) => {
  const resposta = await tratar(evento.data);
  if (resposta.tipo === "contagem") {
    // Os bytes passam para a página sem cópia: o worker não volta a usá-los.
    escopo.postMessage(resposta, [resposta.bytes.buffer, resposta.fronteiras.buffer]);
    return;
  }
  escopo.postMessage(resposta);
  if (resposta.tipo === "erro") escopo.close();
});
