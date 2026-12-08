/**
 * @file O controlador da página: campos, worker, espera de 150 ms e número de sequência.
 *
 * Abre o worker do `o200k_base` assim que a página carrega (RF-04), pede a contagem de cada campo
 * 150 ms depois da última mudança e descarta a resposta de um pedido velho (ADR-10). Com as duas
 * contagens, calcula o imposto e chama as funções de `tela.js`. O texto dos campos só vai ao
 * worker, que roda na mesma página: nenhuma requisição, log ou armazenamento o leva (RNF-01).
 */

// @ts-check

import { CATALOGO, formatarMegabytes } from "./catalogo.js";
import { EXEMPLOS } from "./exemplos.js";
import { calcularImposto } from "./imposto.js";
import { avisoDoLimite, contarCaracteres, LIMITE, limitarTexto } from "./limite.js";
import { contagemEmDia } from "./mensagens.js";
import { pedacosLegiveis } from "./pedacos.js";
import { desenharContagem, desenharFaixa, desenharTokens } from "./tela.js";

/** @typedef {import("./mensagens.js").Campo} Campo */
/** @typedef {import("./mensagens.js").RespostaDoWorker} RespostaDoWorker */
/** @typedef {import("./pedacos.js").Pedaco} Pedaco */

// A espera depois da última mudança: contar a cada tecla, num texto de 10.000 caracteres,
// enfileiraria trabalho que já nasce velho; 150 ms cabem nos 300 ms do RNF-03 (ADR-10).
const ESPERA_MS = 150;

// Os dois campos, na ordem da página: cada um tem a sua contagem, o seu `seq` e a sua espera.
/** @type {readonly Campo[]} */
const CAMPOS = ["pt", "en"];

// O tokenizador da abertura: o primeiro do catálogo (RF-04).
const [TOKENIZADOR] = CATALOGO;

// O que a caixa dos tokens diz enquanto não há tokens para mostrar.
const SEM_TOKENS = {
  vazio: "Os tokens deste texto aparecem aqui.",
  carregando: "Os tokens aparecem quando o vocabulário terminar de carregar.",
  erro: `Sem tokens: o ${TOKENIZADOR?.nome} não carregou.`,
};

/**
 * @typedef {object} ContagemDoCampo
 * @property {number} tokens Quantos tokens.
 * @property {Pedaco[]} pedacos Os pedaços legíveis.
 */

/**
 * @typedef {object} ElementosDoCampo
 * @property {HTMLTextAreaElement} texto A área de texto.
 * @property {HTMLElement} contagem A linha "69 tokens · 266 caracteres".
 * @property {HTMLElement} aviso O aviso do limite.
 * @property {HTMLElement} tokens A caixa dos tokens.
 */

/**
 * O estado da página. Só este módulo o lê e o muda.
 *
 * @type {{
 *   situacao: "carregando" | "carregado" | "erro",
 *   worker: Worker | null,
 *   seq: Record<Campo, number>,
 *   contagens: Record<Campo, ContagemDoCampo | null>,
 *   esperas: Record<Campo, ReturnType<typeof setTimeout> | undefined>,
 * }}
 */
const estado = {
  situacao: "carregando",
  worker: null,
  seq: { pt: 0, en: 0 },
  contagens: { pt: null, en: null },
  esperas: { pt: undefined, en: undefined },
};

/**
 * Busca um elemento que o `index.html` precisa ter.
 *
 * @template {Element} T
 * @param {string} seletor O seletor.
 * @returns {T} O elemento.
 * @throws {Error} Se o elemento não existe: o HTML e este módulo saíram de sincronia.
 */
const exigir = (seletor) => {
  const elemento = document.querySelector(seletor);
  if (elemento === null) throw new Error(`A página não tem ${seletor}.`);
  return /** @type {T} */ (elemento);
};

/** @type {Record<Campo, ElementosDoCampo>} */
const campos = {
  pt: {
    texto: exigir("#campo-pt"),
    contagem: exigir(".texto-pt .contagem"),
    aviso: exigir(".texto-pt .aviso"),
    tokens: exigir(".texto-pt .tokens"),
  },
  en: {
    texto: exigir("#campo-en"),
    contagem: exigir(".texto-en .contagem"),
    aviso: exigir(".texto-en .aviso"),
    tokens: exigir(".texto-en .tokens"),
  },
};
/** @type {HTMLElement} */
const faixa = exigir(".faixa");

// ---------------------------------------------------------------------------
// DESENHO
// ---------------------------------------------------------------------------

/**
 * Desenha a contagem e os tokens de um campo, conforme o estado.
 *
 * @param {Campo} campo O campo.
 * @returns {void}
 */
const desenharCampo = (campo) => {
  const { texto, contagem, tokens } = campos[campo];
  const caracteres = contarCaracteres(texto.value);
  const atual = estado.contagens[campo];

  if (texto.value === "") {
    desenharContagem(contagem, 0, 0);
    desenharTokens(tokens, SEM_TOKENS.vazio);
  } else if (estado.situacao !== "carregado") {
    desenharContagem(contagem, null, caracteres);
    desenharTokens(tokens, SEM_TOKENS[estado.situacao]);
  } else if (atual !== null) {
    desenharContagem(contagem, atual.tokens, caracteres);
    desenharTokens(tokens, atual.pedacos);
  }
};

/**
 * Desenha a faixa com o imposto, ou com o estado do vocabulário.
 *
 * @returns {void}
 */
const desenharAbertura = () => {
  const base = {
    tokenizador: TOKENIZADOR?.nome ?? "",
    tamanho: formatarMegabytes(TOKENIZADOR?.bytesDownload ?? 0),
    tokens: null,
    imposto: null,
  };
  if (estado.situacao !== "carregado") {
    desenharFaixa(faixa, { ...base, situacao: estado.situacao });
    return;
  }
  const { pt, en } = estado.contagens;
  // Um campo ainda sem resposta: a faixa fica como estava até a contagem chegar.
  if (pt === null || en === null) return;
  const tokens = { pt: pt.tokens, en: en.tokens };
  desenharFaixa(faixa, {
    ...base,
    situacao: "pronto",
    tokens,
    imposto: calcularImposto(tokens.pt, tokens.en),
  });
};

// ---------------------------------------------------------------------------
// CONTAGEM
// ---------------------------------------------------------------------------

/**
 * Pede a contagem de um campo ao worker, ou a resolve aqui se o campo está vazio.
 *
 * Cada pedido leva um `seq` maior que o anterior do mesmo campo; o campo vazio também avança o
 * `seq`, para que uma resposta ainda a caminho não desenhe um texto que já foi apagado.
 *
 * @param {Campo} campo O campo.
 * @returns {void}
 */
const contar = (campo) => {
  clearTimeout(estado.esperas[campo]);
  const texto = campos[campo].texto.value;
  estado.seq[campo] += 1;

  if (texto === "") {
    estado.contagens[campo] = { tokens: 0, pedacos: [] };
  } else if (estado.situacao === "carregado" && estado.worker !== null) {
    estado.worker.postMessage({ tipo: "contar", seq: estado.seq[campo], campo, texto });
    return;
  }
  // Sem vocabulário ainda: o campo é contado quando ele chegar (`receber`, "carregado").
  desenharCampo(campo);
  desenharAbertura();
};

/**
 * Agenda a contagem de um campo para 150 ms depois da última mudança.
 *
 * @param {Campo} campo O campo.
 * @returns {void}
 */
const agendar = (campo) => {
  clearTimeout(estado.esperas[campo]);
  estado.esperas[campo] = setTimeout(() => contar(campo), ESPERA_MS);
};

/**
 * Encerra o worker e mostra que o vocabulário não carregou.
 *
 * @param {string} motivo Um texto fixo para o console; nunca o texto do visitante.
 * @returns {void}
 */
const falhar = (motivo) => {
  console.warn(`Tokenômetro: ${motivo}.`);
  estado.worker?.terminate();
  estado.worker = null;
  estado.situacao = "erro";
  estado.contagens = { pt: null, en: null };
  for (const campo of CAMPOS) desenharCampo(campo);
  desenharAbertura();
};

/**
 * Trata uma resposta do worker.
 *
 * @param {MessageEvent<RespostaDoWorker>} evento A mensagem.
 * @returns {void}
 */
const receber = ({ data: resposta }) => {
  switch (resposta.tipo) {
    case "carregado":
      estado.situacao = "carregado";
      // O que foi escrito durante o carregamento é contado agora (RF-04).
      for (const campo of CAMPOS) contar(campo);
      return;
    case "erro":
      falhar(resposta.motivo);
      return;
    case "contagem": {
      if (!contagemEmDia(resposta, estado.seq[resposta.campo])) return;
      estado.contagens[resposta.campo] = {
        tokens: resposta.fronteiras.length,
        pedacos: pedacosLegiveis(resposta.bytes, resposta.fronteiras),
      };
      desenharCampo(resposta.campo);
      desenharAbertura();
      return;
    }
    default:
  }
};

/**
 * Abre o worker do tokenizador e pede o vocabulário.
 *
 * @returns {void}
 */
const abrirWorker = () => {
  estado.worker?.terminate();
  estado.situacao = "carregando";
  estado.contagens = { pt: null, en: null };
  for (const campo of CAMPOS) desenharCampo(campo);
  desenharAbertura();

  const worker = new Worker(new URL("./tokenizador.worker.js", import.meta.url), {
    type: "module",
  });
  worker.addEventListener("message", receber);
  // O erro de um worker de módulo (o arquivo não carregou, um import falhou) chega aqui, e não
  // como mensagem.
  worker.addEventListener("error", () => falhar("o worker não abriu"));
  worker.addEventListener("messageerror", () => falhar("a resposta do worker não chegou"));
  estado.worker = worker;
  worker.postMessage({ tipo: "carregar", id: TOKENIZADOR?.id });
};

// ---------------------------------------------------------------------------
// LIMITE DE CARACTERES
// ---------------------------------------------------------------------------

/**
 * Mostra ou esconde o aviso do limite de um campo.
 *
 * @param {Campo} campo O campo.
 * @param {number} cortados Quantos caracteres ficaram de fora; 0 esconde o aviso.
 * @returns {void}
 */
const avisar = (campo, cortados) => {
  const { aviso } = campos[campo];
  if (cortados > 0) aviso.textContent = avisoDoLimite(cortados);
  aviso.hidden = cortados === 0;
};

/**
 * Barra, antes de entrar, o que passaria do limite, e insere só a parte que cabe (RF-02).
 *
 * O `maxlength` não serve: ele conta unidades de UTF-16, e um texto colado com emojis seria
 * cortado em silêncio, sem o aviso de quanto ficou de fora.
 *
 * @param {Campo} campo O campo.
 * @param {InputEvent} evento O `beforeinput`.
 * @returns {void}
 */
const limitarAntes = (campo, evento) => {
  // A composição de um IME não pode ser cancelada: inserir a parte que cabe a duplicaria. Ela
  // fica com o corte de `mudou`, depois do `input`.
  if (!evento.cancelable || !evento.inputType.startsWith("insert")) return;
  const { texto } = campos[campo];
  const inserido =
    evento.data ??
    evento.dataTransfer?.getData("text/plain") ??
    (evento.inputType === "insertLineBreak" ? "\n" : "");
  const { selectionStart: inicio, selectionEnd: fim, value } = texto;
  const fica = contarCaracteres(value) - contarCaracteres(value.slice(inicio, fim));
  const { texto: cabe, cortados } = limitarTexto(inserido, LIMITE - fica);
  if (cortados === 0) return;

  evento.preventDefault();
  if (cabe !== "") {
    texto.setRangeText(cabe, inicio, fim, "end");
    texto.dispatchEvent(new Event("input", { bubbles: true }));
  }
  avisar(campo, cortados);
};

/**
 * Depois de cada mudança: o corte de segurança, o aviso e a contagem agendada.
 *
 * O corte aqui pega o que o `beforeinput` não pode barrar (a composição de um teclado de
 * celular ou de um IME).
 *
 * @param {Campo} campo O campo.
 * @returns {void}
 */
const mudou = (campo) => {
  const { texto } = campos[campo];
  const limitado = limitarTexto(texto.value);
  if (limitado.cortados > 0) {
    texto.value = limitado.texto;
    avisar(campo, limitado.cortados);
  } else if (contarCaracteres(texto.value) < LIMITE) {
    avisar(campo, 0);
  }
  agendar(campo);
};

// ---------------------------------------------------------------------------
// INÍCIO
// ---------------------------------------------------------------------------

const [ABERTURA] = EXEMPLOS;
for (const campo of CAMPOS) {
  const { texto } = campos[campo];
  // A página abre com o e-mail, o exemplo do desenho de referência.
  texto.value = ABERTURA?.[campo] ?? "";
  texto.addEventListener("beforeinput", (evento) => limitarAntes(campo, evento));
  texto.addEventListener("input", () => mudou(campo));
}
exigir(".botao-tentar").addEventListener("click", abrirWorker);
abrirWorker();
