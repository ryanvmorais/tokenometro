/**
 * @file O que o quadro do Claude mostra (RF-05, RF-06, ADR-8, ADR-9 da spec 003).
 *
 * O Claude não publica o tokenizador, e a página nunca manda o texto do visitante à Anthropic
 * (RNF-01). A contagem dele vem de uma medição feita fora da página, nos textos dos exemplos
 * (`medicao-claude.js`, gravado por `scripts/medir-claude.mjs`). Este módulo decide o que mostrar:
 * a medida, quando os dois campos são os textos de um mesmo exemplo; senão, a estimativa a partir
 * do o200k_base, com a margem medida à vista (desvio 4 da spec 003: sem o limite de 10% do RF-06).
 *
 * Módulo puro, sem DOM: a página, o script de medição e os testes importam o mesmo arquivo.
 */

// @ts-check

import { calcularImposto } from "./imposto.js";

/** @typedef {import("./imposto.js").Imposto} Imposto */

/**
 * @typedef {object} GeracaoMedida
 * @property {string} id Identificador estável da geração ("nova" ou "antiga").
 * @property {string} nome O nome mostrado ("Claude 4.7 em diante").
 * @property {string} modelo O modelo pedido à API na medição.
 * @property {number} moldura Os tokens que a API soma a toda mensagem, descontados (ADR-7).
 * @property {Readonly<Record<string, { pt: number, en: number }>>} contagens Os tokens de cada
 *   exemplo, pelo id dele, sem a moldura.
 * @property {{ pt: number, en: number }} fator Tokens do Claude ÷ tokens do o200k_base nos
 *   exemplos, por idioma (ADR-8).
 */

/**
 * @typedef {object} MedicaoDoClaude
 * @property {string} data O dia da medição, em `AAAA-MM-DD`.
 * @property {readonly GeracaoMedida[]} geracoes As gerações de tokenizador, na ordem do quadro.
 * @property {number} margem O maior erro da validação "deixa um de fora", em pontos percentuais
 *   inteiros, arredondado para cima (RF-07).
 * @property {Readonly<Record<string, { pt: string, en: string }>>} hashes O SHA-256 de cada texto
 *   medido, pelo id do exemplo: prende a medição aos textos (RF-07).
 */

/**
 * @typedef {object} GeracaoNoQuadro
 * @property {string} nome O nome da geração.
 * @property {number} pt Os tokens em português, medidos ou estimados.
 * @property {number} en Os tokens em inglês, medidos ou estimados.
 * @property {Imposto} imposto O imposto do português nesta geração.
 */

/**
 * @typedef {"oculto" | "medido" | "estimado" | "espera"} SituacaoDoClaude
 */

/**
 * @typedef {object} EstadoDoClaude
 * @property {SituacaoDoClaude} estado O que o quadro mostra (tabela do modelo de dados do design).
 * @property {GeracaoNoQuadro[]} geracoes Os números de cada geração; vazia sem números.
 * @property {string} data O dia da medição, em `AAAA-MM-DD`.
 * @property {number} margem A margem da estimativa, em pontos percentuais.
 */

/**
 * Estima a contagem do Claude a partir da do o200k_base: a mesma conta na página e na validação
 * "deixa um de fora" do script de medição, para a margem valer para o número mostrado.
 *
 * @param {number} tokensO200k Os tokens do texto no o200k_base.
 * @param {number} fator Tokens do Claude ÷ tokens do o200k_base, do idioma do texto.
 * @returns {number} A estimativa, inteira.
 */
export const estimar = (tokensO200k, fator) => Math.round(tokensO200k * fator);

/**
 * Acha o exemplo cujos dois textos estão nos campos, caractere a caractere (ADR-9). Um espaço a
 * mais já faz do texto um texto editado: a medida vale só para o texto medido.
 *
 * @template {{ id: string, pt: string, en: string }} E
 * @param {{ pt: string, en: string }} campos O texto de cada campo.
 * @param {readonly E[]} exemplos Os exemplos.
 * @returns {E | undefined} O exemplo, ou `undefined` quando o texto foi editado.
 */
export const exemploDosCampos = (campos, exemplos) =>
  exemplos.find((exemplo) => exemplo.pt === campos.pt && exemplo.en === campos.en);

/**
 * Monta a geração do quadro a partir das duas contagens.
 *
 * @param {string} nome O nome da geração.
 * @param {number} pt Os tokens em português.
 * @param {number} en Os tokens em inglês.
 * @returns {GeracaoNoQuadro} A geração, com o imposto.
 */
const geracao = (nome, pt, en) => ({ nome, pt, en, imposto: calcularImposto(pt, en) });

/**
 * Decide o que o quadro do Claude mostra.
 *
 * @param {{ pt: string, en: string }} campos O texto de cada campo.
 * @param {{ pt: number, en: number } | null} contagensO200k Os tokens de cada campo no
 *   o200k_base, ou `null` enquanto ele não contou os dois.
 * @param {MedicaoDoClaude} medicao A medição gravada.
 * @param {readonly { id: string, pt: string, en: string }[]} exemplos Os exemplos da página.
 * @returns {EstadoDoClaude} O estado do quadro.
 */
export const estadoDoClaude = (campos, contagensO200k, medicao, exemplos) => {
  const { data, margem } = medicao;
  if (campos.pt === "" || campos.en === "") {
    return { estado: "oculto", geracoes: [], data, margem };
  }

  const exemplo = exemploDosCampos(campos, exemplos);
  if (exemplo !== undefined) {
    // Uma geração sem a medida deste exemplo (o modelo saiu da API antes de o exemplo mudar) fica
    // de fora, em vez de mostrar um número que não foi medido.
    const geracoes = medicao.geracoes.flatMap(({ nome, contagens }) => {
      const contagem = contagens[exemplo.id];
      return contagem === undefined ? [] : [geracao(nome, contagem.pt, contagem.en)];
    });
    return { estado: "medido", geracoes, data, margem };
  }

  // A estimativa sai com qualquer margem: ela fica à vista no quadro e em "O que ele não garante".
  if (contagensO200k === null) return { estado: "espera", geracoes: [], data, margem };

  const geracoes = medicao.geracoes.map(({ nome, fator }) =>
    geracao(nome, estimar(contagensO200k.pt, fator.pt), estimar(contagensO200k.en, fator.en)),
  );
  return { estado: "estimado", geracoes, data, margem };
};
