/**
 * @file O controlador da página: campos, seletor, exemplos, workers, espera de 150 ms e número de
 *   sequência.
 *
 * Abre o worker do `o200k_base` assim que a página carrega (RF-04) e o de cada outro tokenizador
 * quando ele é escolhido (RF-05). Pede a contagem de cada campo 150 ms depois da última mudança,
 * a todos os tokenizadores já carregados, para a tabela ficar em dia (RF-10), e descarta a
 * resposta de um pedido velho (ADR-10). Com as duas contagens do escolhido, calcula o imposto e
 * chama as funções de `tela.js`. O quadro do Claude sai da medição gravada e, no texto editado, das
 * contagens do `o200k_base` (`claude.js`, spec 003). O texto dos campos só vai aos workers, que
 * rodam na mesma página: nenhuma requisição, log ou armazenamento o leva (RNF-01).
 */

// @ts-check

import { CATALOGO, formatarMegabytes } from "./catalogo.js";
import { estadoDoClaude, exemploDosCampos } from "./claude.js";
import { EXEMPLOS } from "./exemplos.js";
import { calcularImposto } from "./imposto.js";
import { avisoDoLimite, contarCaracteres, LIMITE, limitarTexto } from "./limite.js";
import { contagemEmDia } from "./mensagens.js";
import { MEDICAO_CLAUDE } from "./medicao-claude.js";
import { ligarMenu } from "./menu.js";
import { pedacosLegiveis } from "./pedacos.js";
import {
  agendarTokens,
  anunciarContagem,
  desenharClaude,
  desenharContagem,
  desenharFaixa,
  desenharSeletor,
  desenharTabela,
} from "./tela.js";

/** @typedef {import("./catalogo.js").Tokenizador} Tokenizador */
/** @typedef {import("./mensagens.js").Campo} Campo */
/** @typedef {import("./mensagens.js").RespostaDoWorker} RespostaDoWorker */
/** @typedef {import("./pedacos.js").Pedaco} Pedaco */
/** @typedef {import("./tela.js").SituacaoDoTokenizador} SituacaoDoTokenizador */

// A espera depois da última mudança: contar a cada tecla, num texto de 10.000 caracteres,
// enfileiraria trabalho que já nasce velho; 150 ms cabem nos 300 ms do RNF-03 (ADR-10).
const ESPERA_MS = 150;

// Os dois campos, na ordem da página: cada um tem a sua contagem, o seu `seq` e a sua espera.
/** @type {readonly Campo[]} */
const CAMPOS = ["pt", "en"];

/**
 * @typedef {object} ContagemDoCampo
 * @property {number} tokens Quantos tokens.
 * @property {Pedaco[]} pedacos Os pedaços legíveis.
 * @property {number} seq O `seq` do pedido que a gerou: igual ao do campo, ela é do texto atual.
 */

/**
 * @typedef {object} EstadoDoTokenizador
 * @property {Tokenizador} entrada A entrada do catálogo.
 * @property {SituacaoDoTokenizador} situacao Em que pé está o vocabulário nesta visita.
 * @property {Worker | null} worker O worker, depois de aberto.
 * @property {Record<Campo, ContagemDoCampo | null>} contagens A última contagem de cada campo
 *   por este tokenizador; `null` enquanto ela não chega.
 */

/**
 * @typedef {object} ElementosDoCampo
 * @property {HTMLTextAreaElement} texto A área de texto.
 * @property {string} rotulo O nome do campo, como o `<label>` o mostra.
 * @property {HTMLElement} contagem A linha "69 tokens · 266 caracteres".
 * @property {HTMLElement} anuncio A região que anuncia a contagem ao leitor de tela.
 * @property {HTMLElement} aviso O aviso do limite.
 * @property {HTMLElement} tokens A caixa dos tokens.
 */

/**
 * O estado da página. Só este módulo o lê e o muda. O `seq` é por campo e vale para todos os
 * tokenizadores: um pedido leva o mesmo número a cada worker, e cada resposta é conferida contra
 * ele.
 *
 * @type {{
 *   escolhido: EstadoDoTokenizador,
 *   tokenizadores: EstadoDoTokenizador[],
 *   seq: Record<Campo, number>,
 *   esperas: Record<Campo, ReturnType<typeof setTimeout> | undefined>,
 * }}
 */
const estado = (() => {
  const tokenizadores = CATALOGO.map((entrada) => ({
    entrada,
    situacao: /** @type {SituacaoDoTokenizador} */ ("livre"),
    worker: null,
    contagens: { pt: null, en: null },
  }));
  const [primeiro] = tokenizadores;
  if (primeiro === undefined) throw new Error("O catálogo está vazio.");
  // O da abertura é o primeiro do catálogo (RF-04).
  return {
    escolhido: primeiro,
    tokenizadores,
    seq: { pt: 0, en: 0 },
    esperas: { pt: undefined, en: undefined },
  };
})();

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
    rotulo: "Português",
    contagem: exigir(".texto-pt .contagem"),
    anuncio: exigir(".texto-pt .anuncio"),
    aviso: exigir(".texto-pt .aviso"),
    tokens: exigir(".texto-pt .tokens"),
  },
  en: {
    texto: exigir("#campo-en"),
    rotulo: "Inglês",
    contagem: exigir(".texto-en .contagem"),
    anuncio: exigir(".texto-en .anuncio"),
    aviso: exigir(".texto-en .aviso"),
    tokens: exigir(".texto-en .tokens"),
  },
};
/** @type {HTMLElement} */
const faixa = exigir(".faixa");
/** @type {HTMLElement} */
const opcoes = exigir(".seletor .opcoes");
/** @type {HTMLElement} */
const resumo = exigir(".resumo");
/** @type {HTMLElement} */
const quadroDoClaude = exigir(".claude-quadro");
/** @type {HTMLButtonElement[]} */
const botoesDeExemplo = [...document.querySelectorAll(".botoes-exemplo .botao")].map(
  (botao) => /** @type {HTMLButtonElement} */ (botao),
);

// ---------------------------------------------------------------------------
// DESENHO
// ---------------------------------------------------------------------------

/**
 * Diz o que a caixa dos tokens mostra enquanto não há tokens do escolhido.
 *
 * @param {"vazio" | "carregando" | "erro"} motivo Por que não há tokens.
 * @returns {string} A frase.
 */
const semTokens = (motivo) =>
  ({
    vazio: "Os tokens deste texto aparecem aqui.",
    carregando: "Os tokens aparecem quando o vocabulário terminar de carregar.",
    erro: `Sem tokens: o ${estado.escolhido.entrada.nome} não carregou.`,
  })[motivo];

/**
 * Desenha a contagem e os tokens de um campo pelo tokenizador escolhido. Sem contagem dele, o
 * campo mostra o estado, nunca a contagem de outro tokenizador (RF-05). A contagem muda na hora,
 * e os blocos, depois do próximo quadro (`agendarTokens`, RNF-03). O leitor de tela ouve a
 * contagem só quando ela é do texto atual (`anunciarContagem`, RNF-06).
 *
 * @param {Campo} campo O campo.
 * @returns {void}
 */
const desenharCampo = (campo) => {
  const { texto, rotulo, contagem, anuncio, tokens } = campos[campo];
  const { entrada, situacao, contagens } = estado.escolhido;
  const caracteres = contarCaracteres(texto.value);
  const atual = contagens[campo];
  const seq = estado.seq[campo];
  // Uma mudança à espera dos 150 ms ainda não foi contada: até ela ser, nada é anunciado.
  const semEspera = estado.esperas[campo] === undefined;

  if (texto.value === "") {
    desenharContagem(contagem, 0, 0);
    agendarTokens(tokens, semTokens("vazio"));
    // O campo vazio tem 0 tokens em qualquer tokenizador: a chave não leva o nome dele, e trocar
    // de tokenizador não repete o anúncio.
    anunciarContagem(
      anuncio,
      semEspera ? { chave: `vazio:${seq}`, rotulo, tokens: 0, caracteres: 0 } : null,
    );
  } else if (situacao !== "carregado") {
    desenharContagem(contagem, null, caracteres);
    agendarTokens(tokens, semTokens(situacao === "erro" ? "erro" : "carregando"));
    // O estado do vocabulário já é anunciado pela frase da faixa.
    anunciarContagem(anuncio, null);
  } else if (atual !== null) {
    desenharContagem(contagem, atual.tokens, caracteres);
    agendarTokens(tokens, atual.pedacos);
    // A linha visível pode juntar os tokens do texto anterior aos caracteres do atual; o anúncio
    // espera a contagem do texto atual.
    const emDia = semEspera && atual.seq === seq;
    anunciarContagem(
      anuncio,
      emDia ? { chave: `${entrada.id}:${seq}`, rotulo, tokens: atual.tokens, caracteres } : null,
    );
  } else {
    anunciarContagem(anuncio, null);
  }
};

/**
 * Desenha a faixa com o imposto do escolhido, ou com o estado do vocabulário dele.
 *
 * @returns {void}
 */
const desenharAbertura = () => {
  const { entrada, situacao, contagens } = estado.escolhido;
  const base = {
    tokenizador: entrada.nome,
    tamanho: formatarMegabytes(entrada.bytesDownload),
    tokens: null,
    imposto: null,
    exemplo: null,
  };
  if (situacao !== "carregado") {
    desenharFaixa(faixa, { ...base, situacao: situacao === "erro" ? "erro" : "carregando" });
    return;
  }
  const { pt, en } = contagens;
  // Um campo ainda sem resposta: a faixa fica como estava até a contagem chegar.
  if (pt === null || en === null) return;
  const tokens = { pt: pt.tokens, en: en.tokens };
  desenharFaixa(faixa, {
    ...base,
    situacao: "pronto",
    tokens,
    imposto: calcularImposto(tokens.pt, tokens.en),
    // O mesmo critério do quadro do Claude: os dois campos iguais, caractere por caractere, aos
    // de um exemplo (ADR-16).
    exemplo:
      exemploDosCampos({ pt: campos.pt.texto.value, en: campos.en.texto.value }, EXEMPLOS)?.nome ??
      null,
  });
};

/**
 * Desenha o seletor, com o escolhido marcado e o estado de cada vocabulário.
 *
 * @returns {void}
 */
const desenharOpcoes = () => {
  desenharSeletor(
    opcoes,
    estado.tokenizadores.map(({ entrada, situacao }) => ({
      id: entrada.id,
      familia: entrada.familia,
      nome: entrada.nome,
      modelos: entrada.modelos,
      tamanho: formatarMegabytes(entrada.bytesDownload),
      situacao,
      marcada: entrada.id === estado.escolhido.entrada.id,
      selo: entrada.selo,
    })),
  );
};

/**
 * Desenha a tabela com os tokenizadores carregados que já contaram os dois campos (RF-10).
 *
 * @returns {void}
 */
const desenharResumo = () => {
  desenharTabela(
    resumo,
    estado.tokenizadores.flatMap(({ entrada, situacao, contagens: { pt, en } }) =>
      situacao === "carregado" && pt !== null && en !== null
        ? [
            {
              nome: entrada.nome,
              familia: entrada.familia,
              modelos: entrada.modelos,
              pt: pt.tokens,
              en: en.tokens,
            },
          ]
        : [],
    ),
  );
};

/**
 * Desenha o quadro do Claude (RF-05, RF-06). A estimativa usa o o200k_base, carregado na abertura
 * e mantido vivo quando outro tokenizador é escolhido, seja qual for o escolhido.
 *
 * @returns {void}
 */
const desenharQuadroDoClaude = () => {
  const o200k = estado.tokenizadores.find(({ entrada }) => entrada.id === "o200k_base");
  const pt = o200k?.contagens.pt ?? null;
  const en = o200k?.contagens.en ?? null;
  const contagens =
    o200k?.situacao === "carregado" && pt !== null && en !== null
      ? { pt: pt.tokens, en: en.tokens }
      : null;
  const textos = { pt: campos.pt.texto.value, en: campos.en.texto.value };
  desenharClaude(quadroDoClaude, estadoDoClaude(textos, contagens, MEDICAO_CLAUDE, EXEMPLOS));
};

/**
 * Desenha tudo o que depende do escolhido e dos estados: campos, faixa, seletor, quadro do Claude
 * e tabela.
 *
 * @returns {void}
 */
const desenharTudo = () => {
  for (const campo of CAMPOS) desenharCampo(campo);
  desenharAbertura();
  desenharOpcoes();
  desenharQuadroDoClaude();
  desenharResumo();
};

// ---------------------------------------------------------------------------
// CONTAGEM
// ---------------------------------------------------------------------------

/**
 * Pede a um tokenizador carregado a contagem de um campo, com o `seq` atual do campo, ou a
 * resolve aqui se o campo está vazio.
 *
 * @param {EstadoDoTokenizador} tokenizador O tokenizador.
 * @param {Campo} campo O campo.
 * @returns {void}
 */
const pedirContagem = (tokenizador, campo) => {
  const texto = campos[campo].texto.value;
  if (texto === "") {
    tokenizador.contagens[campo] = { tokens: 0, pedacos: [], seq: estado.seq[campo] };
    return;
  }
  if (tokenizador.situacao !== "carregado" || tokenizador.worker === null) return;
  tokenizador.worker.postMessage({ tipo: "contar", seq: estado.seq[campo], campo, texto });
};

/**
 * Conta um campo com todos os tokenizadores carregados.
 *
 * Cada pedido leva um `seq` maior que o anterior do mesmo campo; o campo vazio também avança o
 * `seq`, para que uma resposta ainda a caminho não desenhe um texto que já foi apagado. Quem ainda
 * carrega conta o campo quando terminar (`receber`, "carregado").
 *
 * @param {Campo} campo O campo.
 * @returns {void}
 */
const contar = (campo) => {
  clearTimeout(estado.esperas[campo]);
  // Sem espera pendente, o anúncio sabe que a próxima contagem é do texto atual.
  estado.esperas[campo] = undefined;
  estado.seq[campo] += 1;
  for (const tokenizador of estado.tokenizadores) pedirContagem(tokenizador, campo);
  desenharTudo();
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
 * Encerra o worker de um tokenizador e mostra que o vocabulário dele não carregou.
 *
 * @param {EstadoDoTokenizador} tokenizador O tokenizador.
 * @param {string} motivo Um texto fixo para o console; nunca o texto do visitante.
 * @returns {void}
 */
const falhar = (tokenizador, motivo) => {
  console.warn(`Tokenômetro: ${tokenizador.entrada.nome}: ${motivo}.`);
  tokenizador.worker?.terminate();
  tokenizador.worker = null;
  tokenizador.situacao = "erro";
  tokenizador.contagens = { pt: null, en: null };
  desenharTudo();
};

/**
 * Cria o tratador das respostas do worker de um tokenizador.
 *
 * @param {EstadoDoTokenizador} tokenizador O dono do worker.
 * @returns {(evento: MessageEvent<RespostaDoWorker>) => void} O tratador.
 */
const receber =
  (tokenizador) =>
  ({ data: resposta }) => {
    switch (resposta.tipo) {
      case "carregado":
        tokenizador.situacao = "carregado";
        // O que foi escrito durante o carregamento é contado agora (RF-04, RF-05).
        for (const campo of CAMPOS) pedirContagem(tokenizador, campo);
        desenharTudo();
        return;
      case "erro":
        falhar(tokenizador, resposta.motivo);
        return;
      case "contagem": {
        if (!contagemEmDia(resposta, estado.seq[resposta.campo])) return;
        tokenizador.contagens[resposta.campo] = {
          tokens: resposta.fronteiras.length,
          pedacos: pedacosLegiveis(resposta.bytes, resposta.fronteiras),
          seq: resposta.seq,
        };
        desenharTudo();
        return;
      }
      default:
    }
  };

/**
 * Abre o worker de um tokenizador e pede o vocabulário. Também serve para tentar de novo depois
 * de um erro.
 *
 * @param {EstadoDoTokenizador} tokenizador O tokenizador.
 * @returns {void}
 */
const abrirWorker = (tokenizador) => {
  tokenizador.worker?.terminate();
  tokenizador.situacao = "carregando";
  tokenizador.contagens = { pt: null, en: null };
  desenharTudo();

  const worker = new Worker(new URL("./tokenizador.worker.js", import.meta.url), {
    type: "module",
  });
  worker.addEventListener("message", receber(tokenizador));
  // O erro de um worker de módulo (o arquivo não carregou, um import falhou) chega aqui, e não
  // como mensagem.
  worker.addEventListener("error", () => falhar(tokenizador, "o worker não abriu"));
  worker.addEventListener("messageerror", () =>
    falhar(tokenizador, "a resposta do worker não chegou"),
  );
  tokenizador.worker = worker;
  worker.postMessage({ tipo: "carregar", id: tokenizador.entrada.id });
};

/**
 * Passa a mostrar um tokenizador. O que nunca foi aberto começa a carregar; o carregado é usado
 * sem baixar de novo (RF-05).
 *
 * @param {string} id O id do tokenizador.
 * @returns {void}
 */
const escolher = (id) => {
  const tokenizador = estado.tokenizadores.find(({ entrada }) => entrada.id === id);
  if (tokenizador === undefined || tokenizador === estado.escolhido) return;
  estado.escolhido = tokenizador;
  if (tokenizador.situacao === "livre") {
    abrirWorker(tokenizador);
    return;
  }
  desenharTudo();
};

// ---------------------------------------------------------------------------
// EXEMPLOS
// ---------------------------------------------------------------------------

/**
 * Marca o botão do exemplo que está nos campos, ou nenhum.
 *
 * @param {string | null} id O id do exemplo, ou `null` quando o texto já não é de um exemplo.
 * @returns {void}
 */
const marcarExemplo = (id) => {
  for (const botao of botoesDeExemplo) {
    botao.setAttribute("aria-pressed", String(botao.dataset.exemplo === id));
  }
};

/**
 * Põe um exemplo nos dois campos e conta na hora, sem a espera (RF-11).
 *
 * @param {string} id O id do exemplo.
 * @returns {void}
 */
const usarExemplo = (id) => {
  const exemplo = EXEMPLOS.find((item) => item.id === id);
  if (exemplo === undefined) return;
  for (const campo of CAMPOS) {
    campos[campo].texto.value = exemplo[campo];
    avisar(campo, 0);
    contar(campo);
  }
  marcarExemplo(id);
};

// ---------------------------------------------------------------------------
// LIMITE DE CARACTERES
// ---------------------------------------------------------------------------

/**
 * Escreve ou apaga o aviso do limite de um campo.
 *
 * O aviso é uma região `role="status"` que existe desde o carregamento: o leitor de tela anuncia
 * o texto que chega nela, e o CSS a tira da vista quando vazia. Apagar o texto, em vez de só
 * esconder, também tira a descrição do campo (`aria-describedby`), que leria um aviso velho.
 *
 * @param {Campo} campo O campo.
 * @param {number} cortados Quantos caracteres ficaram de fora; 0 apaga o aviso.
 * @returns {void}
 */
const avisar = (campo, cortados) => {
  campos[campo].aviso.textContent = cortados > 0 ? avisoDoLimite(cortados) : "";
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
 * Depois de cada mudança: o corte de segurança, o aviso e a contagem agendada. O texto deixa de
 * ser o do exemplo marcado.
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
  marcarExemplo(null);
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
marcarExemplo(ABERTURA?.id ?? null);
for (const botao of botoesDeExemplo) {
  botao.addEventListener("click", () => usarExemplo(botao.dataset.exemplo ?? ""));
}
opcoes.addEventListener("change", (evento) => {
  const radio = /** @type {HTMLInputElement} */ (evento.target);
  escolher(radio.value);
});
exigir(".botao-tentar").addEventListener("click", () => abrirWorker(estado.escolhido));
ligarMenu(exigir(".menu details"), window);
abrirWorker(estado.escolhido);
