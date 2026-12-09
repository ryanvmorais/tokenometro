/**
 * @file Testes de `public/js/claude.js` e da medição gravada em `public/js/medicao-claude.js`
 * (RF-05 a RF-07, ADR-8 e ADR-9 da spec 003).
 *
 * `estadoDoClaude` é testado com uma medição montada, independente da medida de verdade; a
 * estimativa sai com qualquer margem (desvio 4 da spec 003, sem o limite do RF-06). A medição
 * gravada é conferida contra os exemplos da página: o hash de cada texto, e o fator e a margem
 * recalculados a partir das contagens gravadas, com o o200k_base contado aqui.
 */

// @ts-check

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { estadoDoClaude, estimar, exemploDosCampos } from "../public/js/claude.js";
import { EXEMPLOS } from "../public/js/exemplos.js";
import { calcularImposto } from "../public/js/imposto.js";
import { MEDICAO_CLAUDE } from "../public/js/medicao-claude.js";
import {
  calcularFator,
  calcularMargem,
  contarNoO200k,
  exemplosDivergentes,
  GERACOES,
} from "../scripts/medir-claude.mjs";

/** @typedef {import("../public/js/claude.js").MedicaoDoClaude} MedicaoDoClaude */

// ---------------------------------------------------------------------------
// DADOS MONTADOS
// ---------------------------------------------------------------------------

const EXEMPLOS_MONTADOS = [
  { id: "um", pt: "Bom dia.", en: "Good morning." },
  { id: "dois", pt: "Boa noite.", en: "Good night." },
];

/**
 * Monta uma medição com a margem dada.
 *
 * @param {number} margem A margem, em pontos percentuais.
 * @returns {MedicaoDoClaude} A medição.
 */
const medicaoCom = (margem) => ({
  data: "2026-12-08",
  margem,
  hashes: {},
  geracoes: [
    {
      id: "nova",
      nome: "Nova",
      modelo: "modelo-novo",
      moldura: 8,
      contagens: { um: { pt: 6, en: 4 }, dois: { pt: 7, en: 5 } },
      fator: { pt: 1.5, en: 1.25 },
    },
    {
      id: "antiga",
      nome: "Antiga",
      modelo: "modelo-antigo",
      moldura: 7,
      // Sem a medida do exemplo "dois": a geração saiu da API antes de ele mudar.
      contagens: { um: { pt: 5, en: 4 } },
      fator: { pt: 1.1, en: 1 },
    },
  ],
});

const MEDICAO = medicaoCom(15);

// ---------------------------------------------------------------------------
// ESTADO DO QUADRO
// ---------------------------------------------------------------------------

describe("estadoDoClaude", () => {
  const um = { pt: "Bom dia.", en: "Good morning." };

  it("esconde o quadro com um campo vazio, e o mostra com os dois preenchidos", () => {
    for (const campos of [
      { pt: "", en: "Good morning." },
      { pt: "Bom dia.", en: "" },
      { pt: "", en: "" },
    ]) {
      const estado = estadoDoClaude(campos, { pt: 3, en: 3 }, MEDICAO, EXEMPLOS_MONTADOS);
      assert.equal(estado.estado, "oculto", JSON.stringify(campos));
      assert.deepEqual(estado.geracoes, []);
    }
    // Controle: os dois campos preenchidos mostram o quadro.
    assert.equal(estadoDoClaude(um, null, MEDICAO, EXEMPLOS_MONTADOS).estado, "medido");
  });

  it("mostra a medida quando os dois campos são os textos de um mesmo exemplo", () => {
    const estado = estadoDoClaude(um, { pt: 3, en: 3 }, MEDICAO, EXEMPLOS_MONTADOS);

    assert.deepEqual(estado, {
      estado: "medido",
      data: "2026-12-08",
      margem: 15,
      geracoes: [
        { nome: "Nova", pt: 6, en: 4, imposto: calcularImposto(6, 4) },
        { nome: "Antiga", pt: 5, en: 4, imposto: calcularImposto(5, 4) },
      ],
    });
  });

  it("deixa de fora a geração sem a medida do exemplo", () => {
    const dois = { pt: "Boa noite.", en: "Good night." };
    const estado = estadoDoClaude(dois, null, MEDICAO, EXEMPLOS_MONTADOS);

    assert.equal(estado.estado, "medido");
    assert.deepEqual(
      estado.geracoes.map(({ nome }) => nome),
      ["Nova"],
    );
  });

  it("só reconhece o exemplo pela igualdade exata dos dois campos", () => {
    // Controle: os dois textos exatos são o exemplo.
    assert.equal(exemploDosCampos(um, EXEMPLOS_MONTADOS)?.id, "um");
    for (const campos of [
      { pt: "Bom dia. ", en: "Good morning." },
      { pt: " Bom dia.", en: "Good morning." },
      { pt: "Bom dia.", en: "Good morning.\n" },
      { pt: "bom dia.", en: "Good morning." },
      // Os textos de dois exemplos diferentes, um em cada campo.
      { pt: "Bom dia.", en: "Good night." },
    ]) {
      assert.equal(exemploDosCampos(campos, EXEMPLOS_MONTADOS), undefined, JSON.stringify(campos));
      assert.notEqual(
        estadoDoClaude(campos, { pt: 3, en: 3 }, MEDICAO, EXEMPLOS_MONTADOS).estado,
        "medido",
      );
    }
  });

  it("estima o texto editado com o fator de cada idioma", () => {
    const editado = { pt: "Bom dia!", en: "Good morning!" };
    // 7 × 1,5 = 10,5 → 11 e 5 × 1,25 = 6,25 → 6; 7 × 1,1 = 7,7 → 8 e 5 × 1 = 5.
    const estado = estadoDoClaude(editado, { pt: 7, en: 5 }, MEDICAO, EXEMPLOS_MONTADOS);

    assert.deepEqual(estado, {
      estado: "estimado",
      data: "2026-12-08",
      margem: 15,
      geracoes: [
        { nome: "Nova", pt: 11, en: 6, imposto: calcularImposto(11, 6) },
        { nome: "Antiga", pt: 8, en: 5, imposto: calcularImposto(8, 5) },
      ],
    });
  });

  it("espera o o200k_base para estimar", () => {
    const editado = { pt: "Bom dia!", en: "Good morning!" };
    const estado = estadoDoClaude(editado, null, MEDICAO, EXEMPLOS_MONTADOS);

    assert.equal(estado.estado, "espera");
    assert.deepEqual(estado.geracoes, []);
  });

  it("estima com qualquer margem, sem limite", () => {
    const editado = { pt: "Bom dia!", en: "Good morning!" };
    for (const margem of [0, 10, 11, 15, 80]) {
      const estado = estadoDoClaude(
        editado,
        { pt: 7, en: 5 },
        medicaoCom(margem),
        EXEMPLOS_MONTADOS,
      );
      assert.equal(estado.estado, "estimado", String(margem));
      assert.equal(estado.margem, margem);
    }
  });

  it("arredonda a estimativa ao inteiro mais próximo", () => {
    assert.equal(estimar(10, 1.24), 12);
    assert.equal(estimar(10, 1.25), 13);
    assert.equal(estimar(10, 1.26), 13);
    assert.equal(estimar(0, 1.5), 0);
  });
});

// ---------------------------------------------------------------------------
// MEDIÇÃO GRAVADA
// ---------------------------------------------------------------------------

describe("a medição gravada", () => {
  it("foi feita com os textos atuais dos exemplos", () => {
    assert.deepEqual(
      exemplosDivergentes(MEDICAO_CLAUDE, EXEMPLOS),
      [],
      "Exemplo mudado sem nova medição: rode `pnpm claude:medir`.",
    );
    // Controle: um espaço a mais num exemplo já diverge.
    const mudados = EXEMPLOS.map((exemplo, indice) =>
      indice === 2 ? { ...exemplo, pt: `${exemplo.pt} ` } : exemplo,
    );
    assert.deepEqual(exemplosDivergentes(MEDICAO_CLAUDE, mudados), [`${EXEMPLOS[2]?.id} (pt)`]);
  });

  it("tem as gerações da tabela do script, com os doze textos de cada uma", () => {
    assert.deepEqual(
      MEDICAO_CLAUDE.geracoes.map(({ id, nome, modelo }) => ({ id, nome, modelo })),
      GERACOES,
    );
    for (const geracao of MEDICAO_CLAUDE.geracoes) {
      assert.deepEqual(
        Object.keys(geracao.contagens),
        EXEMPLOS.map(({ id }) => id),
      );
      assert.ok(geracao.moldura >= 0, geracao.nome);
    }
    assert.match(MEDICAO_CLAUDE.data, /^\d{4}-\d{2}-\d{2}$/);
  });

  it("tem o fator e a margem que as contagens gravadas dão", () => {
    const o200k = Object.fromEntries(
      EXEMPLOS.map(({ id, pt, en }) => [id, { pt: contarNoO200k(pt), en: contarNoO200k(en) }]),
    );
    for (const { nome, contagens, fator } of MEDICAO_CLAUDE.geracoes) {
      for (const idioma of /** @type {const} */ (["pt", "en"])) {
        const recalculado = calcularFator(
          EXEMPLOS.map(({ id }) => contagens[id]?.[idioma] ?? 0),
          EXEMPLOS.map(({ id }) => o200k[id]?.[idioma] ?? 0),
        );
        assert.equal(fator[idioma], recalculado, `${nome}, ${idioma}`);
      }
    }
    assert.equal(MEDICAO_CLAUDE.margem, calcularMargem(MEDICAO_CLAUDE.geracoes, o200k));
  });
});
