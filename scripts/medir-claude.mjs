/**
 * @file Mede no Claude os textos dos exemplos e grava `public/js/medicao-claude.js` (RF-07,
 * ADR-6, ADR-7 e ADR-8 da spec 003).
 *
 * O Claude não publica o tokenizador: a contagem só sai da API da Anthropic, pelo endpoint
 * gratuito de contagem (`POST /v1/messages/count_tokens`). A página nunca o chama, porque mandaria
 * o texto do visitante para fora do navegador. Este script roda à mão, com a CLI `ant` logada numa
 * organização da Anthropic: a CLI usa o login de quem roda, sem chave em variável de ambiente.
 *
 * Para cada geração de tokenizador, com o modelo da tabela `GERACOES`:
 *
 * 1. mede a moldura, os tokens que a API soma a toda mensagem: a contagem do texto `a`, menos 1,
 *    porque um tokenizador BPE tem cada letra ASCII como token próprio (ADR-7);
 * 2. conta cada um dos doze textos dos exemplos e desconta a moldura;
 * 3. calcula o fator de cada idioma: os tokens do Claude nos seis textos ÷ os do o200k_base nos
 *    mesmos textos, contados aqui pelo mesmo adaptador da página (ADR-8).
 *
 * A margem é o maior erro relativo de uma validação "deixa um de fora": cada texto é estimado com
 * o fator dos outros cinco do mesmo idioma, nas duas gerações, e o pior erro, em pontos
 * percentuais, é arredondado para cima (RF-07). O hash de cada texto vai junto, e o
 * `test/claude.test.js` reprova a medição quando um exemplo muda sem nova medição.
 *
 * A CLI é chamada sem shell, com a mensagem como argumento JSON: o texto não passa por nenhum
 * interpretador. Os testes passam um executor de mentira e nunca chamam a CLI nem a rede.
 *
 * Uso: `pnpm claude:medir`, com `ant auth login` antes e `ant auth logout` depois.
 */

// @ts-check

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import * as o200kBase from "gpt-tokenizer/encoding/o200k_base";
import * as prettier from "prettier";

import { criarAdaptadorOpenAI } from "../public/js/adaptadores/openai.js";
import { estimar } from "../public/js/claude.js";
import { EXEMPLOS } from "../public/js/exemplos.js";

/** @typedef {import("../public/js/claude.js").MedicaoDoClaude} MedicaoDoClaude */
/** @typedef {import("../public/js/claude.js").GeracaoMedida} GeracaoMedida */
/** @typedef {{ id: string, pt: string, en: string }} Exemplo */
/** @typedef {"pt" | "en"} Idioma */

/**
 * Executa a CLI `ant` com os argumentos dados e devolve a saída padrão.
 *
 * @typedef {(argumentos: string[]) => Promise<string>} ExecutorDaCli
 */

// ---------------------------------------------------------------------------
// O QUE MEDIR
// ---------------------------------------------------------------------------

/**
 * As gerações de tokenizador do Claude, na ordem do quadro. Cada uma é medida com o modelo mais
 * novo da geração que a API aceitava no dia da medição (decisão 5 dos requisitos).
 *
 * @type {readonly { id: string, nome: string, modelo: string }[]}
 */
export const GERACOES = Object.freeze([
  { id: "nova", nome: "Claude 4.7 em diante", modelo: "claude-opus-5-5" },
  { id: "antiga", nome: "Claude até 4.6", modelo: "claude-sonnet-4-6" },
]);

/** @type {readonly Idioma[]} */
const IDIOMAS = ["pt", "en"];

const RAIZ = fileURLToPath(new URL("../", import.meta.url));

/** O módulo que a página importa, gravado por este script. */
export const DESTINO = join(RAIZ, "public", "js", "medicao-claude.js");

// ---------------------------------------------------------------------------
// CHAMADA À CLI
// ---------------------------------------------------------------------------

/**
 * Monta os argumentos de `ant messages count-tokens` para um texto. A mensagem vai como JSON, num
 * argumento só, e nunca passa por um shell.
 *
 * @param {string} modelo O modelo pedido à API.
 * @param {string} texto O texto da mensagem.
 * @returns {string[]} Os argumentos.
 */
export const argumentosDaContagem = (modelo, texto) => [
  "messages",
  "count-tokens",
  "--model",
  modelo,
  "--message",
  JSON.stringify({ role: "user", content: texto }),
  "--format",
  "json",
];

/**
 * O executor de verdade: roda o `ant` do `PATH`, sem shell.
 *
 * @type {ExecutorDaCli}
 */
export const executarAnt = (argumentos) =>
  new Promise((resolver, rejeitar) => {
    execFile(
      "ant",
      argumentos,
      { encoding: "utf8", shell: false, windowsHide: true },
      (erro, saida, saidaDeErro) => {
        if (erro) {
          rejeitar(new Error(`A CLI ant falhou: ${saidaDeErro.trim() || erro.message}`));
          return;
        }
        resolver(saida);
      },
    );
  });

/**
 * Conta um texto no Claude, com a moldura incluída.
 *
 * @param {ExecutorDaCli} executor Quem roda a CLI.
 * @param {string} modelo O modelo pedido à API.
 * @param {string} texto O texto.
 * @returns {Promise<number>} Os `input_tokens` da resposta.
 * @throws {Error} Se a resposta não é JSON ou não traz uma contagem inteira positiva.
 */
export const contarNoClaude = async (executor, modelo, texto) => {
  const saida = await executor(argumentosDaContagem(modelo, texto));
  /** @type {unknown} */
  let resposta;
  try {
    resposta = JSON.parse(saida);
  } catch {
    throw new Error(`A resposta da CLI para o ${modelo} não é JSON.`);
  }
  const tokens = /** @type {{ input_tokens?: unknown } | null} */ (resposta)?.input_tokens;
  if (typeof tokens !== "number" || !Number.isInteger(tokens) || tokens < 1) {
    throw new Error(`A resposta da CLI para o ${modelo} não traz input_tokens válido.`);
  }
  return tokens;
};

/**
 * Mede a moldura de um modelo: a contagem do texto `a`, menos 1 (ADR-7).
 *
 * @param {ExecutorDaCli} executor Quem roda a CLI.
 * @param {string} modelo O modelo pedido à API.
 * @returns {Promise<number>} Os tokens que a API soma a toda mensagem.
 */
export const medirMoldura = async (executor, modelo) =>
  (await contarNoClaude(executor, modelo, "a")) - 1;

// ---------------------------------------------------------------------------
// CONTAS
// ---------------------------------------------------------------------------

// O mesmo adaptador que conta o o200k_base na página: o fator vale para o número que ela mostra.
// A tipagem do pacote tem o decodificador como membro privado; o adaptador declara só a forma que
// usa, e o módulo passa por ela, como em `test/adaptadores.test.js`.
const ADAPTADOR_O200K = criarAdaptadorOpenAI(
  /** @type {import("../public/js/adaptadores/openai.js").ModuloOpenAI} */ (
    /** @type {unknown} */ (o200kBase)
  ),
);

/**
 * Conta um texto no o200k_base, como a página conta.
 *
 * @param {string} texto O texto.
 * @returns {number} Os tokens.
 */
export const contarNoO200k = (texto) => ADAPTADOR_O200K.contar(texto).fronteiras.length;

/**
 * Arredonda o fator a quatro casas: o número gravado fica legível, e a diferença na estimativa
 * de um texto de 10.000 caracteres é menor que um token.
 *
 * @param {number} valor O fator sem arredondar.
 * @returns {number} O fator com quatro casas.
 */
const quatroCasas = (valor) => Math.round(valor * 10_000) / 10_000;

/**
 * Soma uma lista de números.
 *
 * @param {number[]} valores Os números.
 * @returns {number} A soma.
 */
const somar = (valores) => valores.reduce((total, valor) => total + valor, 0);

/**
 * Calcula o fator de um idioma: os tokens do Claude ÷ os do o200k_base, somados nos textos.
 *
 * @param {number[]} claude Os tokens do Claude em cada texto.
 * @param {number[]} o200k Os tokens do o200k_base nos mesmos textos, na mesma ordem.
 * @returns {number} O fator, com quatro casas.
 */
export const calcularFator = (claude, o200k) => quatroCasas(somar(claude) / somar(o200k));

/**
 * Calcula a margem: o maior erro relativo da validação "deixa um de fora" (RF-07, ADR-8). Cada
 * texto é estimado com o fator dos outros do mesmo idioma e da mesma geração, pela mesma conta da
 * página (`estimar`).
 *
 * @param {readonly { contagens: Readonly<Record<string, { pt: number, en: number }>> }[]} geracoes
 *   As contagens do Claude de cada geração, pelo id do exemplo.
 * @param {Readonly<Record<string, { pt: number, en: number }>>} o200k As contagens do o200k_base,
 *   pelo id do exemplo.
 * @returns {number} O pior erro, em pontos percentuais inteiros, arredondado para cima.
 * @throws {Error} Com menos de dois textos por idioma, que não deixam um de fora.
 */
export const calcularMargem = (geracoes, o200k) => {
  let pior = 0;
  for (const { contagens } of geracoes) {
    const ids = Object.keys(contagens);
    if (ids.length < 2) throw new Error("A margem precisa de pelo menos dois exemplos.");
    for (const idioma of IDIOMAS) {
      for (const deFora of ids) {
        const outros = ids.filter((id) => id !== deFora);
        const fator = calcularFator(
          outros.map((id) => contagens[id]?.[idioma] ?? 0),
          outros.map((id) => o200k[id]?.[idioma] ?? 0),
        );
        const medido = contagens[deFora]?.[idioma] ?? 0;
        const estimado = estimar(o200k[deFora]?.[idioma] ?? 0, fator);
        pior = Math.max(pior, Math.abs(estimado - medido) / medido);
      }
    }
  }
  // O arredondamento a nove casas tira o resto do ponto flutuante (0,05 × 100 dá 5,000…01), que
  // o arredondamento para cima transformaria em um ponto a mais.
  return Math.ceil(Number((pior * 100).toFixed(9)));
};

/**
 * Calcula o SHA-256 de um texto, em UTF-8.
 *
 * @param {string} texto O texto.
 * @returns {string} O hash, em hexadecimal.
 */
export const hashDoTexto = (texto) => createHash("sha256").update(texto, "utf8").digest("hex");

/**
 * Lista os exemplos cujo texto não é mais o medido: o hash gravado não bate com o texto atual, ou
 * o exemplo não tem medição.
 *
 * @param {MedicaoDoClaude} medicao A medição gravada.
 * @param {readonly Exemplo[]} exemplos Os exemplos atuais.
 * @returns {string[]} Os ids dos exemplos divergentes, como `email (pt)`; vazia quando tudo bate.
 */
export const exemplosDivergentes = (medicao, exemplos) =>
  exemplos.flatMap((exemplo) =>
    IDIOMAS.filter(
      (idioma) => medicao.hashes[exemplo.id]?.[idioma] !== hashDoTexto(exemplo[idioma]),
    ).map((idioma) => `${exemplo.id} (${idioma})`),
  );

// ---------------------------------------------------------------------------
// MÓDULO GRAVADO
// ---------------------------------------------------------------------------

// O cabeçalho do módulo gravado: quem o lê no repositório encontra ali de onde vêm os números.
const CABECALHO = `/**
 * @file A medição do Claude nos textos dos exemplos (RF-07 e ADR-6 a ADR-8 da spec 003).
 *
 * Gerado por \`scripts/medir-claude.mjs\`: não edite à mão. Cada texto dos exemplos foi contado
 * pela API da Anthropic (\`POST /v1/messages/count_tokens\`), com o modelo de cada geração, e da
 * contagem foi descontada a moldura, os tokens que a API soma a toda mensagem (a contagem do texto
 * \`a\`, menos 1). O fator de cada idioma é a soma dos tokens do Claude nos seis textos dividida
 * pela soma dos tokens do o200k_base nos mesmos textos. A margem é o maior erro relativo de uma
 * validação "deixa um de fora" (cada texto estimado com o fator dos outros cinco do mesmo
 * idioma, nas duas gerações), em pontos percentuais, arredondado para cima. O hash de cada texto
 * prende a medição a ele: mudar um exemplo pede medir de novo.
 */

// @ts-check

`;

/**
 * Escreve o módulo da medição, formatado pelo Prettier com a configuração do projeto.
 *
 * @param {MedicaoDoClaude} medicao A medição.
 * @param {string} destino Onde o módulo vai ser gravado (o Prettier lê a configuração dali).
 * @returns {Promise<string>} O código do módulo.
 */
export const escreverModulo = async (medicao, destino) => {
  const codigo =
    CABECALHO +
    '/** @type {import("./claude.js").MedicaoDoClaude} */\n' +
    `export const MEDICAO_CLAUDE = Object.freeze(${JSON.stringify(medicao, null, 2)});\n`;
  const opcoes = await prettier.resolveConfig(join(RAIZ, "package.json"));
  return prettier.format(codigo, { ...opcoes, filepath: destino });
};

// ---------------------------------------------------------------------------
// MEDIÇÃO
// ---------------------------------------------------------------------------

/**
 * O dia de hoje no fuso de quem mede, em `AAAA-MM-DD`. O dia em UTC já é o seguinte a partir das
 * 21h no Brasil, e a página mostraria uma medição com data futura.
 *
 * @param {Date} [agora] O instante; o padrão é agora.
 * @returns {string} A data.
 */
export const hojeNoFusoLocal = (agora = new Date()) =>
  [
    String(agora.getFullYear()),
    String(agora.getMonth() + 1).padStart(2, "0"),
    String(agora.getDate()).padStart(2, "0"),
  ].join("-");

/**
 * @typedef {object} OpcoesDaMedicao
 * @property {ExecutorDaCli} [executor] Quem roda a CLI; o padrão é o `ant` de verdade.
 * @property {readonly Exemplo[]} [exemplos] Os exemplos a medir; o padrão é o da página.
 * @property {readonly { id: string, nome: string, modelo: string }[]} [geracoes] As gerações; o
 *   padrão é `GERACOES`.
 * @property {(texto: string) => number} [contarO200k] Quem conta no o200k_base.
 * @property {string} [data] O dia da medição, em `AAAA-MM-DD`; o padrão é hoje, no fuso de quem
 *   mede.
 * @property {string} [destino] Onde gravar o módulo; o padrão é `DESTINO`.
 */

/**
 * Mede os exemplos no Claude, calcula o fator e a margem e grava o módulo.
 *
 * As chamadas são uma por vez: a contagem é gratuita, mas tem limite de requisições por minuto.
 *
 * @param {OpcoesDaMedicao} [opcoes] As opções.
 * @returns {Promise<MedicaoDoClaude>} A medição gravada.
 */
export const medirClaude = async ({
  executor = executarAnt,
  exemplos = EXEMPLOS,
  geracoes = GERACOES,
  contarO200k = contarNoO200k,
  data = hojeNoFusoLocal(),
  destino = DESTINO,
} = {}) => {
  const o200k = Object.fromEntries(
    exemplos.map((exemplo) => [
      exemplo.id,
      { pt: contarO200k(exemplo.pt), en: contarO200k(exemplo.en) },
    ]),
  );

  /** @type {GeracaoMedida[]} */
  const medidas = [];
  for (const { id, nome, modelo } of geracoes) {
    const moldura = await medirMoldura(executor, modelo);
    if (moldura < 0) throw new Error(`A moldura do ${modelo} saiu negativa (${moldura}).`);

    /** @type {Record<string, { pt: number, en: number }>} */
    const contagens = {};
    for (const exemplo of exemplos) {
      const pt = (await contarNoClaude(executor, modelo, exemplo.pt)) - moldura;
      const en = (await contarNoClaude(executor, modelo, exemplo.en)) - moldura;
      contagens[exemplo.id] = { pt, en };
    }

    const fator = {
      pt: calcularFator(
        exemplos.map(({ id }) => contagens[id]?.pt ?? 0),
        exemplos.map(({ id }) => o200k[id]?.pt ?? 0),
      ),
      en: calcularFator(
        exemplos.map(({ id }) => contagens[id]?.en ?? 0),
        exemplos.map(({ id }) => o200k[id]?.en ?? 0),
      ),
    };
    medidas.push({ id, nome, modelo, moldura, contagens, fator });
  }

  /** @type {MedicaoDoClaude} */
  const medicao = {
    data,
    geracoes: medidas,
    margem: calcularMargem(medidas, o200k),
    hashes: Object.fromEntries(
      exemplos.map((exemplo) => [
        exemplo.id,
        { pt: hashDoTexto(exemplo.pt), en: hashDoTexto(exemplo.en) },
      ]),
    ),
  };

  await writeFile(destino, await escreverModulo(medicao, destino));
  return medicao;
};

// ---------------------------------------------------------------------------
// LINHA DE COMANDO
// ---------------------------------------------------------------------------

if (import.meta.main) {
  const medicao = await medirClaude();
  for (const { nome, modelo, moldura, fator } of medicao.geracoes) {
    console.log(`${nome} (${modelo}): moldura ${moldura}, fator PT ${fator.pt}, EN ${fator.en}`);
  }
  console.log(`Margem: ±${medicao.margem}%. Gravado em ${DESTINO}.`);
}
