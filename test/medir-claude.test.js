/**
 * @file Testes de `scripts/medir-claude.mjs`: a moldura, as contagens, o fator, a margem, os
 * hashes e o módulo gravado (RF-07, ADR-6 a ADR-8 da spec 003).
 *
 * Nenhum teste chama a CLI `ant` nem a rede: a medição recebe um executor de mentira, que
 * responde como a CLI a partir de uma tabela montada aqui, e um contador do o200k_base também
 * montado, para o fator e a margem poderem ser conferidos à mão.
 */

// @ts-check

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import * as prettier from "prettier";

import {
  argumentosDaContagem,
  calcularFator,
  calcularMargem,
  contarNoClaude,
  contarNoO200k,
  exemplosDivergentes,
  hashDoTexto,
  hojeNoFusoLocal,
  medirClaude,
  medirMoldura,
} from "../scripts/medir-claude.mjs";

// ---------------------------------------------------------------------------
// DADOS MONTADOS
// ---------------------------------------------------------------------------

// Três exemplos montados. Os textos só servem de chave: as contagens vêm das tabelas abaixo.
const EXEMPLOS = [
  { id: "a", pt: "texto a em português", en: "text a in English" },
  { id: "b", pt: "texto b em português", en: "text b in English" },
  { id: "c", pt: "texto c em português", en: "text c in English" },
];

// Os tokens de cada texto no o200k_base.
const O200K = { a: { pt: 10, en: 10 }, b: { pt: 20, en: 20 }, c: { pt: 40, en: 40 } };

const GERACOES = [
  { id: "nova", nome: "Nova", modelo: "modelo-novo" },
  { id: "antiga", nome: "Antiga", modelo: "modelo-antigo" },
];

// O que a API soma a toda mensagem, por modelo, e os tokens de cada texto sem essa soma.
/** @type {Record<string, number>} */
const MOLDURA = { "modelo-novo": 7, "modelo-antigo": 5 };
/** @type {Record<string, Record<string, { pt: number, en: number }>>} */
const CLAUDE = {
  "modelo-novo": { a: { pt: 12, en: 10 }, b: { pt: 25, en: 21 }, c: { pt: 47, en: 41 } },
  "modelo-antigo": { a: { pt: 13, en: 11 }, b: { pt: 24, en: 20 }, c: { pt: 50, en: 42 } },
};

/**
 * Conta no o200k_base pela tabela montada.
 *
 * @param {string} texto Um texto dos exemplos montados.
 * @returns {number} Os tokens da tabela.
 */
const contarO200kMontado = (texto) => {
  for (const exemplo of EXEMPLOS) {
    if (exemplo.pt === texto) return O200K[/** @type {"a"} */ (exemplo.id)].pt;
    if (exemplo.en === texto) return O200K[/** @type {"a"} */ (exemplo.id)].en;
  }
  throw new Error(`Texto fora da tabela: ${texto}`);
};

/**
 * Cria um executor de mentira, que responde como `ant messages count-tokens --format json`:
 * a moldura do modelo mais os tokens do texto (o `a` vale 1). Guarda cada chamada.
 *
 * @returns {{ executor: (argumentos: string[]) => Promise<string>, chamadas: string[][] }}
 */
const criarExecutor = () => {
  /** @type {string[][]} */
  const chamadas = [];
  const executor = async (/** @type {string[]} */ argumentos) => {
    chamadas.push(argumentos);
    const modelo = argumentos[argumentos.indexOf("--model") + 1] ?? "";
    const { content: texto } = JSON.parse(argumentos[argumentos.indexOf("--message") + 1] ?? "");
    const moldura = MOLDURA[modelo] ?? 0;
    if (texto === "a") return JSON.stringify({ input_tokens: moldura + 1 }, null, 2);
    for (const exemplo of EXEMPLOS) {
      const contagem = CLAUDE[modelo]?.[exemplo.id];
      if (contagem === undefined) continue;
      if (exemplo.pt === texto) return JSON.stringify({ input_tokens: moldura + contagem.pt });
      if (exemplo.en === texto) return JSON.stringify({ input_tokens: moldura + contagem.en });
    }
    throw new Error(`Texto fora da tabela: ${texto}`);
  };
  return { executor, chamadas };
};

const pastas = /** @type {string[]} */ ([]);
after(async () => {
  for (const pasta of pastas) await rm(pasta, { recursive: true, force: true });
});

/**
 * Cria uma pasta temporária para o módulo gravado, apagada no fim.
 *
 * @returns {Promise<string>} O caminho do módulo dentro dela.
 */
const destinoTemporario = async () => {
  const pasta = await mkdtemp(join(tmpdir(), "tokenometro-medir-claude-"));
  pastas.push(pasta);
  return join(pasta, "medicao-claude.js");
};

// ---------------------------------------------------------------------------
// TESTES
// ---------------------------------------------------------------------------

describe("chamada à CLI", () => {
  it("passa a mensagem como um argumento JSON, que volta ao texto exato", () => {
    // Aspas, quebra de linha, barra invertida e emoji: nada disso pode mudar no caminho.
    const texto = 'linha "um"\nlinha \\dois 🧾';
    const argumentos = argumentosDaContagem("modelo-x", texto);
    assert.deepEqual(argumentos.slice(0, 4), ["messages", "count-tokens", "--model", "modelo-x"]);
    const mensagem = JSON.parse(argumentos[argumentos.indexOf("--message") + 1] ?? "");
    assert.deepEqual(mensagem, { role: "user", content: texto });
    assert.equal(argumentos[argumentos.indexOf("--format") + 1], "json");
  });

  it("lê os input_tokens e recusa a resposta sem uma contagem válida", async () => {
    // Controle: a resposta boa é lida.
    assert.equal(await contarNoClaude(async () => '{"input_tokens": 42}', "m", "x"), 42);
    for (const saida of ["não é JSON", "{}", '{"input_tokens": 0}', '{"input_tokens": 1.5}']) {
      await assert.rejects(
        contarNoClaude(async () => saida, "m", "x"),
        /m/,
        saida,
      );
    }
  });

  it("mede a moldura como a contagem do texto `a`, menos 1", async () => {
    const { executor } = criarExecutor();
    assert.equal(await medirMoldura(executor, "modelo-novo"), 7);
    assert.equal(await medirMoldura(executor, "modelo-antigo"), 5);
  });
});

describe("contas", () => {
  it("calcula o fator como a soma do Claude dividida pela soma do o200k_base", () => {
    assert.equal(calcularFator([12, 25, 47], [10, 20, 40]), 1.2);
    // 72 ÷ 70 = 1,02857…, gravado com quatro casas.
    assert.equal(calcularFator([10, 21, 41], [10, 20, 40]), 1.0286);
  });

  it("calcula a margem como o pior erro do 'deixa um de fora', arredondado para cima", () => {
    const geracoes = [{ contagens: CLAUDE["modelo-novo"] ?? {} }];
    // Só a geração nova: o pior é o inglês de b, estimado com o fator de a e c
    // ((10 + 41) ÷ (10 + 40) = 1,02 → 20 tokens) contra 21 medidos: 4,76%, que vira 5.
    assert.equal(calcularMargem(geracoes, O200K), 5);
    // As duas gerações: o pior passa a ser o inglês de a na antiga, estimado com o fator de b e c
    // ((20 + 42) ÷ (20 + 40) = 1,0333 → 10 tokens) contra 11 medidos: 9,09%, que vira 10.
    geracoes.push({ contagens: CLAUDE["modelo-antigo"] ?? {} });
    assert.equal(calcularMargem(geracoes, O200K), 10);
  });

  it("não arredonda para cima o resto do ponto flutuante", () => {
    // O pior é a: estimado com o fator de b e c (2.000 ÷ 2.000 = 1), dá 93 contra 100 medidos,
    // 0,07, que vezes 100 é 7,000…01 em ponto flutuante. b e c erram menos de 1%.
    const contagens = {
      a: { pt: 100, en: 100 },
      b: { pt: 1000, en: 1000 },
      c: { pt: 1000, en: 1000 },
    };
    const o200k = { a: { pt: 93, en: 93 }, b: { pt: 1000, en: 1000 }, c: { pt: 1000, en: 1000 } };
    assert.equal(calcularMargem([{ contagens }], o200k), 7);
  });

  it("recusa a margem com menos de dois exemplos", () => {
    assert.throws(() => calcularMargem([{ contagens: { a: { pt: 1, en: 1 } } }], O200K), /dois/);
  });

  it("conta o o200k_base como a página", () => {
    // "trabalhando" em 3 tokens e "working" em 1, o exemplo do passo 3 de "Como funciona".
    assert.equal(contarNoO200k("trabalhando"), 3);
    assert.equal(contarNoO200k("working"), 1);
  });
});

describe("medirClaude", () => {
  it("mede os textos nos dois modelos, desconta a moldura e grava o módulo", async () => {
    const destino = await destinoTemporario();
    const { executor, chamadas } = criarExecutor();
    const medicao = await medirClaude({
      executor,
      exemplos: EXEMPLOS,
      geracoes: GERACOES,
      contarO200k: contarO200kMontado,
      data: "2026-12-08",
      destino,
    });

    // Uma moldura e os seis textos por modelo.
    assert.equal(chamadas.length, 2 * (1 + EXEMPLOS.length * 2));
    assert.deepEqual(
      [...new Set(chamadas.map((argumentos) => argumentos[argumentos.indexOf("--model") + 1]))],
      ["modelo-novo", "modelo-antigo"],
    );

    assert.equal(medicao.data, "2026-12-08");
    const [nova, antiga] = medicao.geracoes;
    assert.deepEqual(nova, {
      id: "nova",
      nome: "Nova",
      modelo: "modelo-novo",
      moldura: 7,
      contagens: CLAUDE["modelo-novo"],
      // 84 ÷ 70 e 72 ÷ 70.
      fator: { pt: 1.2, en: 1.0286 },
    });
    assert.deepEqual(antiga, {
      id: "antiga",
      nome: "Antiga",
      modelo: "modelo-antigo",
      moldura: 5,
      contagens: CLAUDE["modelo-antigo"],
      // 87 ÷ 70 e 73 ÷ 70.
      fator: { pt: 1.2429, en: 1.0429 },
    });
    assert.equal(medicao.margem, 10);
    assert.deepEqual(medicao.hashes.a, {
      pt: hashDoTexto("texto a em português"),
      en: hashDoTexto("text a in English"),
    });

    // O módulo gravado, formatado pelo Prettier, exporta a mesma medição.
    const codigo = await readFile(destino, "utf8");
    const opcoes = await prettier.resolveConfig(join(process.cwd(), "package.json"));
    assert.ok(await prettier.check(codigo, { ...opcoes, filepath: destino }));
    assert.match(codigo, /Gerado por `scripts\/medir-claude\.mjs`/);
    const modulo = await import(`${pathToFileURL(destino).href}?${Date.now()}`);
    assert.deepEqual(modulo.MEDICAO_CLAUDE, medicao);
    assert.ok(Object.isFrozen(modulo.MEDICAO_CLAUDE));
  });

  it("para sem gravar quando a CLI falha", async () => {
    const destino = await destinoTemporario();
    await assert.rejects(
      medirClaude({
        executor: async () => {
          throw new Error("sem login");
        },
        exemplos: EXEMPLOS,
        geracoes: GERACOES,
        contarO200k: contarO200kMontado,
        destino,
      }),
      /sem login/,
    );
    await assert.rejects(readFile(destino), { code: "ENOENT" });
  });
});

describe("hojeNoFusoLocal", () => {
  it("dá o dia do fuso de quem mede, e não o de UTC", () => {
    // Os instantes são montados no fuso local, o mesmo que a função lê: o teste vale em qualquer
    // fuso. Às 23h59 de 8/12 em Brasília, o dia em UTC já é 9/12.
    assert.equal(hojeNoFusoLocal(new Date(2026, 11, 8, 23, 59)), "2026-12-08");
    assert.equal(hojeNoFusoLocal(new Date(2026, 0, 5, 0, 1)), "2026-01-05");
  });
});

describe("exemplosDivergentes", () => {
  it("aponta o exemplo cujo texto mudou depois da medição", () => {
    const hashes = Object.fromEntries(
      EXEMPLOS.map(({ id, pt, en }) => [id, { pt: hashDoTexto(pt), en: hashDoTexto(en) }]),
    );
    const medicao = { data: "2026-12-08", geracoes: [], margem: 0, hashes };
    // Controle: os textos medidos batem.
    assert.deepEqual(exemplosDivergentes(medicao, EXEMPLOS), []);
    const mudados = EXEMPLOS.map((exemplo) =>
      exemplo.id === "b" ? { ...exemplo, en: `${exemplo.en} ` } : exemplo,
    );
    assert.deepEqual(exemplosDivergentes(medicao, mudados), ["b (en)"]);
    // Um exemplo novo, sem medição, também diverge.
    const novo = { id: "d", pt: "novo", en: "new" };
    assert.deepEqual(exemplosDivergentes(medicao, [...EXEMPLOS, novo]), ["d (pt)", "d (en)"]);
  });
});
