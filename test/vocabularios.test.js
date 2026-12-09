/**
 * @file Testes dos vocabulários abertos (`scripts/baixar-vocabularios.mjs`, ADR-7 da spec 001 e
 * ADR-3 da spec 003).
 *
 * Duas camadas. A primeira roda o script com um `fetch` de mentira e uma tabela de mentira,
 * numa pasta temporária: grava o que baixou, compacta o que a tabela manda compactar sem mudar o
 * conteúdo, aborta sem gravar nada quando um hash não bate e não muda nada quando os arquivos já
 * estão certos. A segunda confere os arquivos versionados em `public/vocabularios/` contra a
 * tabela real: o SHA-256 de cada um, o tamanho dentro do limite da hospedagem e a licença ao lado.
 */

// @ts-check

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  LIMITE_POR_ARQUIVO,
  VOCABULARIOS,
  baixarVocabularios,
  calcularSha256,
  compactarJson,
  enderecoDoArquivo,
  hashGravado,
} from "../scripts/baixar-vocabularios.mjs";

/** @typedef {import("../scripts/baixar-vocabularios.mjs").Vocabulario} Vocabulario */

// ---------------------------------------------------------------------------
// APOIO
// ---------------------------------------------------------------------------

const PASTA_REAL = fileURLToPath(new URL("../public/vocabularios/", import.meta.url));

// Pasta temporária da rodada, fora do repositório; cada caso cria a sua dentro dela.
const base = await mkdtemp(join(tmpdir(), "tokenometro-vocabularios-"));
after(() => rm(base, { recursive: true, force: true }));

let contador = 0;

/** @returns {Promise<string>} Uma pasta nova e vazia para o caso. */
const novaPasta = async () => {
  const pasta = join(base, `caso-${(contador += 1)}`);
  await mkdir(pasta);
  return pasta;
};

const UTF8 = new TextEncoder();

// O conteúdo publicado de cada endereço da tabela de mentira.
const PUBLICADO = {
  vocabulario: UTF8.encode('{"model":{"type":"BPE"}}'),
  licenca: UTF8.encode("Texto da licença de mentira.\n"),
  politica: UTF8.encode("# Política de mentira\n"),
};

const COMMIT = "0123456789abcdef0123456789abcdef01234567";

/**
 * Monta uma tabela de mentira: um vocabulário com três arquivos, nas duas fontes.
 *
 * @param {Partial<Record<keyof typeof PUBLICADO, string>>} [hashes] Hashes trocados.
 * @returns {Vocabulario[]} A tabela.
 */
const tabela = (hashes = {}) => [
  {
    id: "modelo",
    licenca: "Licença de mentira",
    arquivos: [
      {
        nome: "tokenizer.json",
        fonte: "huggingface",
        repositorio: "dono/modelo",
        commit: COMMIT,
        caminho: "tokenizer.json",
        sha256: hashes.vocabulario ?? calcularSha256(PUBLICADO.vocabulario),
      },
      {
        nome: "LICENSE",
        fonte: "huggingface",
        repositorio: "dono/modelo",
        commit: COMMIT,
        caminho: "LICENSE",
        sha256: hashes.licenca ?? calcularSha256(PUBLICADO.licenca),
      },
      {
        nome: "USE_POLICY.md",
        fonte: "github",
        repositorio: "dono/politica",
        commit: COMMIT,
        caminho: "docs/USE_POLICY.md",
        sha256: hashes.politica ?? calcularSha256(PUBLICADO.politica),
      },
    ],
  },
];

const ENDERECOS = new Map([
  [`https://huggingface.co/dono/modelo/resolve/${COMMIT}/tokenizer.json`, PUBLICADO.vocabulario],
  [`https://huggingface.co/dono/modelo/resolve/${COMMIT}/LICENSE`, PUBLICADO.licenca],
  [
    `https://raw.githubusercontent.com/dono/politica/${COMMIT}/docs/USE_POLICY.md`,
    PUBLICADO.politica,
  ],
]);

// Um vocabulário publicado com espaços, quebras de linha e escapes `\u`, como os `tokenizer.json`
// do Hugging Face, e um JSON que fica byte a byte, para mostrar que só o marcado é compactado.
const ABERTO = {
  vocabulario: UTF8.encode(
    '{\n  "model": {\n    "type": "BPE",\n' +
      '    "vocab": { "a\\u00e7\\u00e3o": 0, "▁casa": 1, "Ġé": 2 }\n  }\n}\n',
  ),
  config: UTF8.encode('{\n  "versao": 1\n}\n'),
};

// O mesmo vocabulário em JSON compacto: sem espaços e com os caracteres escritos direto.
const COMPACTO = UTF8.encode('{"model":{"type":"BPE","vocab":{"ação":0,"▁casa":1,"Ġé":2}}}');

/**
 * Monta uma tabela de mentira com um vocabulário compactado e um JSON byte a byte, e os
 * endereços que o `fetch` de mentira serve para ela.
 *
 * @param {object} [trocas]
 * @param {Uint8Array<ArrayBuffer>} [trocas.publicado] O vocabulário publicado, no lugar do
 *   `ABERTO.vocabulario`.
 * @param {string} [trocas.sha256] O hash do publicado na tabela, no lugar do calculado.
 * @param {string} [trocas.sha256Salvo] O hash do compacto na tabela; presente com `undefined`,
 *   a tabela fica sem ele.
 * @returns {{
 *   vocabularios: Vocabulario[],
 *   enderecos: Map<string, Uint8Array<ArrayBuffer>>,
 * }} A tabela e os endereços.
 */
const tabelaCompactada = (trocas = {}) => {
  const publicado = trocas.publicado ?? ABERTO.vocabulario;
  const sha256Salvo = Object.hasOwn(trocas, "sha256Salvo")
    ? trocas.sha256Salvo
    : calcularSha256(COMPACTO);
  return {
    vocabularios: [
      {
        id: "aberto",
        licenca: "Licença de mentira",
        arquivos: [
          {
            nome: "tokenizer.json",
            fonte: "huggingface",
            repositorio: "dono/aberto",
            commit: COMMIT,
            caminho: "tokenizer.json",
            sha256: trocas.sha256 ?? calcularSha256(publicado),
            compactar: true,
            sha256Salvo,
          },
          {
            nome: "config.json",
            fonte: "huggingface",
            repositorio: "dono/aberto",
            commit: COMMIT,
            caminho: "config.json",
            sha256: calcularSha256(ABERTO.config),
          },
        ],
      },
    ],
    enderecos: new Map([
      [`https://huggingface.co/dono/aberto/resolve/${COMMIT}/tokenizer.json`, publicado],
      [`https://huggingface.co/dono/aberto/resolve/${COMMIT}/config.json`, ABERTO.config],
    ]),
  };
};

/**
 * Cria um `fetch` de mentira que serve os endereços da tabela e anota cada pedido.
 *
 * @param {Map<string, Uint8Array<ArrayBuffer>>} [enderecos=ENDERECOS] O conteúdo de cada endereço.
 * @returns {{ buscar: (endereco: string) => Promise<Response>, pedidos: string[] }} O `fetch` e
 *   a lista dos endereços pedidos.
 */
const fetchDeMentira = (enderecos = ENDERECOS) => {
  /** @type {string[]} */
  const pedidos = [];
  return {
    pedidos,
    buscar: async (endereco) => {
      pedidos.push(endereco);
      const conteudo = enderecos.get(endereco);
      return conteudo === undefined
        ? new Response("não encontrado", { status: 404 })
        : new Response(conteudo);
    },
  };
};

/**
 * Lista os arquivos de uma pasta e das subpastas, relativos a ela.
 *
 * @param {string} pasta A pasta.
 * @returns {Promise<string[]>} Os caminhos, em ordem.
 */
const listarArquivos = async (pasta) =>
  (await readdir(pasta, { recursive: true, withFileTypes: true }))
    .filter((entrada) => entrada.isFile())
    .map((entrada) => join(entrada.parentPath, entrada.name).slice(pasta.length + 1))
    .map((caminho) => caminho.replaceAll("\\", "/"))
    .sort();

/**
 * Separa os arquivos que passam do limite por arquivo da hospedagem.
 *
 * @param {{ caminho: string, bytes: number }[]} arquivos Os arquivos e os tamanhos.
 * @returns {string[]} Os caminhos dos que passam do limite.
 */
const acimaDoLimite = (arquivos) =>
  arquivos.filter(({ bytes }) => bytes > LIMITE_POR_ARQUIVO).map(({ caminho }) => caminho);

// ---------------------------------------------------------------------------
// O SCRIPT, COM FETCH DE MENTIRA
// ---------------------------------------------------------------------------

describe("baixarVocabularios", () => {
  it("baixa cada arquivo do endereço fixado no commit e grava na pasta do vocabulário", async () => {
    const destino = await novaPasta();
    const { buscar, pedidos } = fetchDeMentira();

    const resultados = await baixarVocabularios({ destino, buscar, vocabularios: tabela() });

    assert.deepEqual(pedidos, [...ENDERECOS.keys()]);
    assert.deepEqual(await listarArquivos(destino), [
      "modelo/LICENSE",
      "modelo/USE_POLICY.md",
      "modelo/tokenizer.json",
    ]);
    assert.deepEqual(
      await readFile(join(destino, "modelo", "USE_POLICY.md")),
      Buffer.from(PUBLICADO.politica),
    );
    assert.deepEqual(
      resultados.map(({ nome, situacao }) => [nome, situacao]),
      [
        ["tokenizer.json", "gravado"],
        ["LICENSE", "gravado"],
        ["USE_POLICY.md", "gravado"],
      ],
    );
  });

  it("um hash errado aborta sem gravar nenhum arquivo, nem os certos", async () => {
    const destino = await novaPasta();
    const { buscar } = fetchDeMentira();
    const vocabularios = tabela({ politica: "f".repeat(64) });

    await assert.rejects(
      baixarVocabularios({ destino, buscar, vocabularios }),
      /modelo\/USE_POLICY\.md: o SHA-256 baixado .* não é o da tabela/,
    );
    assert.deepEqual(await listarArquivos(destino), []);
  });

  it("controle: a mesma tabela com o hash certo grava os três", async () => {
    const destino = await novaPasta();
    const { buscar } = fetchDeMentira();

    await baixarVocabularios({ destino, buscar, vocabularios: tabela() });

    assert.equal((await listarArquivos(destino)).length, 3);
  });

  it("uma resposta com erro aborta sem gravar", async () => {
    const destino = await novaPasta();
    const { buscar } = fetchDeMentira();
    const [vocabulario] = tabela();
    assert.ok(vocabulario);
    const vocabularios = [
      {
        ...vocabulario,
        arquivos: [
          ...vocabulario.arquivos,
          { ...vocabulario.arquivos[0], nome: "extra.json", caminho: "nao-existe.json" },
        ],
      },
    ];

    await assert.rejects(
      baixarVocabularios({ destino, buscar, vocabularios: /** @type {any} */ (vocabularios) }),
      /modelo\/extra\.json: .* respondeu 404/,
    );
    assert.deepEqual(await listarArquivos(destino), []);
  });

  it("rodar de novo com os arquivos certos não baixa nem regrava nada", async () => {
    const destino = await novaPasta();
    await baixarVocabularios({ destino, buscar: fetchDeMentira().buscar, vocabularios: tabela() });
    const caminho = join(destino, "modelo", "tokenizer.json");
    const antes = (await stat(caminho)).mtimeMs;

    const { buscar, pedidos } = fetchDeMentira();
    const resultados = await baixarVocabularios({ destino, buscar, vocabularios: tabela() });

    assert.deepEqual(pedidos, []);
    assert.equal((await stat(caminho)).mtimeMs, antes);
    assert.ok(resultados.every(({ situacao }) => situacao === "igual"));
  });

  it("um arquivo alterado no disco é baixado de novo e volta ao conteúdo publicado", async () => {
    const destino = await novaPasta();
    await baixarVocabularios({ destino, buscar: fetchDeMentira().buscar, vocabularios: tabela() });
    const caminho = join(destino, "modelo", "LICENSE");
    await writeFile(caminho, "alterado à mão");

    const { buscar, pedidos } = fetchDeMentira();
    await baixarVocabularios({ destino, buscar, vocabularios: tabela() });

    assert.deepEqual(pedidos, [`https://huggingface.co/dono/modelo/resolve/${COMMIT}/LICENSE`]);
    assert.deepEqual(await readFile(caminho), Buffer.from(PUBLICADO.licenca));
  });
});

describe("baixarVocabularios com um arquivo do projeto", () => {
  const AVISO = UTF8.encode("Aviso de mentira.\n");

  /** @returns {Vocabulario[]} A tabela de mentira com um `NOTICE` escrito pelo projeto. */
  const comAviso = () => {
    const [vocabulario] = tabela();
    assert.ok(vocabulario);
    return [
      {
        ...vocabulario,
        arquivos: [
          ...vocabulario.arquivos,
          { nome: "NOTICE", fonte: "projeto", sha256: calcularSha256(AVISO) },
        ],
      },
    ];
  };

  it("o arquivo do projeto no disco, com o hash certo, fica como está e nada o baixa", async () => {
    const destino = await novaPasta();
    await mkdir(join(destino, "modelo"));
    await writeFile(join(destino, "modelo", "NOTICE"), AVISO);
    const { buscar, pedidos } = fetchDeMentira();

    const resultados = await baixarVocabularios({ destino, buscar, vocabularios: comAviso() });

    assert.deepEqual(pedidos, [...ENDERECOS.keys()]);
    assert.deepEqual(resultados.at(-1), {
      id: "modelo",
      nome: "NOTICE",
      situacao: "igual",
      bytes: AVISO.length,
    });
    assert.deepEqual(await readFile(join(destino, "modelo", "NOTICE")), Buffer.from(AVISO));
  });

  it("o arquivo do projeto ausente ou alterado aborta sem gravar nada", async () => {
    for (const conteudo of [null, "alterado à mão"]) {
      const destino = await novaPasta();
      await mkdir(join(destino, "modelo"));
      if (conteudo !== null) await writeFile(join(destino, "modelo", "NOTICE"), conteudo);

      await assert.rejects(
        baixarVocabularios({ destino, buscar: fetchDeMentira().buscar, vocabularios: comAviso() }),
        /modelo\/NOTICE: arquivo do projeto ausente ou com o SHA-256 diferente/,
      );
      const sobrou = conteudo === null ? [] : ["modelo/NOTICE"];
      assert.deepEqual(await listarArquivos(destino), sobrou, String(conteudo));
    }
  });
});

describe("baixarVocabularios com compactar", () => {
  it("grava o JSON compacto, com o mesmo conteúdo do publicado e o hash da tabela", async () => {
    const destino = await novaPasta();
    const { vocabularios, enderecos } = tabelaCompactada();

    const resultados = await baixarVocabularios({
      destino,
      buscar: fetchDeMentira(enderecos).buscar,
      vocabularios,
    });

    const gravado = await readFile(join(destino, "aberto", "tokenizer.json"));
    assert.deepEqual(gravado, Buffer.from(COMPACTO));
    assert.deepEqual(
      JSON.parse(gravado.toString("utf8")),
      JSON.parse(new TextDecoder().decode(ABERTO.vocabulario)),
    );
    const arquivo = vocabularios[0]?.arquivos[0];
    assert.ok(arquivo && arquivo.fonte !== "projeto");
    assert.equal(calcularSha256(gravado), arquivo.sha256Salvo);
    assert.equal(resultados[0]?.bytes, COMPACTO.length);
  });

  it("o arquivo sem compactar, mesmo sendo JSON, é gravado byte a byte", async () => {
    const destino = await novaPasta();
    const { vocabularios, enderecos } = tabelaCompactada();

    await baixarVocabularios({ destino, buscar: fetchDeMentira(enderecos).buscar, vocabularios });

    assert.deepEqual(
      await readFile(join(destino, "aberto", "config.json")),
      Buffer.from(ABERTO.config),
    );
  });

  it("um sha256Salvo errado aborta sem gravar nenhum arquivo", async () => {
    const destino = await novaPasta();
    const { vocabularios, enderecos } = tabelaCompactada({ sha256Salvo: "f".repeat(64) });

    await assert.rejects(
      baixarVocabularios({ destino, buscar: fetchDeMentira(enderecos).buscar, vocabularios }),
      /aberto\/tokenizer\.json: o SHA-256 do compacto .* não é o sha256Salvo/,
    );
    assert.deepEqual(await listarArquivos(destino), []);
  });

  it("controle: a mesma tabela com o sha256Salvo certo grava os dois", async () => {
    const destino = await novaPasta();
    const { vocabularios, enderecos } = tabelaCompactada();

    await baixarVocabularios({ destino, buscar: fetchDeMentira(enderecos).buscar, vocabularios });

    assert.deepEqual(await listarArquivos(destino), [
      "aberto/config.json",
      "aberto/tokenizer.json",
    ]);
  });

  it("sem o sha256Salvo, aborta e a mensagem traz o hash do compacto", async () => {
    const destino = await novaPasta();
    const { vocabularios, enderecos } = tabelaCompactada({ sha256Salvo: undefined });

    await assert.rejects(
      baixarVocabularios({ destino, buscar: fetchDeMentira(enderecos).buscar, vocabularios }),
      new RegExp(`\\(${calcularSha256(COMPACTO)}\\) não é o sha256Salvo da tabela \\(ausente\\)`),
    );
    assert.deepEqual(await listarArquivos(destino), []);
  });

  it("o hash do publicado errado aborta antes de compactar", async () => {
    const destino = await novaPasta();
    const { vocabularios, enderecos } = tabelaCompactada({ sha256: "f".repeat(64) });

    await assert.rejects(
      baixarVocabularios({ destino, buscar: fetchDeMentira(enderecos).buscar, vocabularios }),
      /aberto\/tokenizer\.json: o SHA-256 baixado .* não é o da tabela/,
    );
    assert.deepEqual(await listarArquivos(destino), []);
  });

  it("um publicado que a ida e volta não preserva aborta sem gravar", async () => {
    const destino = await novaPasta();
    // O `JSON.stringify` escreve o -0 como 0: o compacto, lido de novo, deixa de ser igual.
    const { vocabularios, enderecos } = tabelaCompactada({ publicado: UTF8.encode('{"a": -0}') });

    await assert.rejects(
      baixarVocabularios({ destino, buscar: fetchDeMentira(enderecos).buscar, vocabularios }),
      /aberto\/tokenizer\.json: o JSON compacto, lido de novo, não é igual ao publicado/,
    );
    assert.deepEqual(await listarArquivos(destino), []);
  });

  it("rodar de novo com o compacto no disco não baixa nada", async () => {
    const destino = await novaPasta();
    const { vocabularios, enderecos } = tabelaCompactada();
    await baixarVocabularios({ destino, buscar: fetchDeMentira(enderecos).buscar, vocabularios });

    const { buscar, pedidos } = fetchDeMentira(enderecos);
    const resultados = await baixarVocabularios({ destino, buscar, vocabularios });

    assert.deepEqual(pedidos, []);
    assert.ok(resultados.every(({ situacao }) => situacao === "igual"));
  });
});

describe("compactarJson", () => {
  it("recusa o conteúdo que não é UTF-8 válido", () => {
    // Um 0xFF dentro de uma string JSON: sem a leitura estrita, viraria "�" e passaria.
    assert.throws(() => compactarJson(new Uint8Array([0x22, 0xff, 0x22])), TypeError);
  });

  it("controle: o mesmo JSON com UTF-8 válido é compactado", () => {
    assert.deepEqual(compactarJson(UTF8.encode('"ç"')), UTF8.encode('"ç"'));
  });
});

// ---------------------------------------------------------------------------
// A TABELA REAL E OS ARQUIVOS VERSIONADOS
// ---------------------------------------------------------------------------

describe("tabela dos vocabulários", () => {
  it("os quatro modelos abertos, com a licença de cada um (ADR-2, ADR-12)", () => {
    assert.deepEqual(
      VOCABULARIOS.map(({ id, licenca }) => [id, licenca]),
      [
        ["llama-4", "Llama 4 Community License"],
        ["qwen4", "Apache-2.0"],
        ["mistral-large-4", "Mistral Ecosystem Open-Weight License"],
        ["gemma-4", "Apache-2.0"],
      ],
    );
  });

  it("todo tokenizer.json é compactado, e nenhum outro arquivo (ADR-3)", () => {
    for (const { id, arquivos } of VOCABULARIOS) {
      for (const arquivo of arquivos) {
        const compactado = arquivo.fonte !== "projeto" && arquivo.compactar === true;
        assert.equal(compactado, arquivo.nome === "tokenizer.json", `${id}/${arquivo.nome}`);
      }
    }
  });

  it("o Qwen4 vem do tokenizer.json de compatibilidade da equipe do Qwen (ADR-1)", () => {
    const [vocabulario] = VOCABULARIOS.find(({ id }) => id === "qwen4")?.arquivos ?? [];

    assert.ok(vocabulario && vocabulario.fonte !== "projeto");
    assert.equal(vocabulario.repositorio, "Qwen/Qwen4-35B-A3B");
    assert.equal(vocabulario.caminho, "tokenizer-compat/tokenizer.json");
  });

  it("cada arquivo publicado fixado num commit inteiro, e todos com um SHA-256 inteiro", () => {
    for (const { id, arquivos } of VOCABULARIOS) {
      for (const arquivo of arquivos) {
        assert.match(arquivo.sha256, /^[0-9a-f]{64}$/, `${id}/${arquivo.nome}`);
        if (arquivo.fonte === "projeto") continue;
        assert.match(arquivo.commit, /^[0-9a-f]{40}$/, `${id}/${arquivo.nome}`);
        assert.ok(enderecoDoArquivo(arquivo).includes(`/${arquivo.commit}/`));
      }
    }
  });

  it("só o NOTICE do Llama 4 é do projeto (ADR-10)", () => {
    const doProjeto = VOCABULARIOS.flatMap(({ id, arquivos }) =>
      arquivos.filter(({ fonte }) => fonte === "projeto").map(({ nome }) => `${id}/${nome}`),
    );

    assert.deepEqual(doProjeto, ["llama-4/NOTICE"]);
  });

  it("o sha256Salvo inteiro em todo arquivo compactado, e só nele", () => {
    for (const { id, arquivos } of VOCABULARIOS) {
      for (const arquivo of arquivos) {
        if (arquivo.fonte === "projeto") continue;
        if (arquivo.compactar) {
          assert.match(arquivo.sha256Salvo ?? "", /^[0-9a-f]{64}$/, `${id}/${arquivo.nome}`);
        } else {
          assert.equal(arquivo.sha256Salvo, undefined, `${id}/${arquivo.nome}`);
        }
      }
    }
  });

  it("cada vocabulário traz o vocabulário e a licença; o Llama 4, a política e o NOTICE", () => {
    for (const { id, arquivos } of VOCABULARIOS) {
      const nomes = arquivos.map(({ nome }) => nome);
      const esperados =
        id === "llama-4"
          ? ["tokenizer.model.txt", "LICENSE", "USE_POLICY.md", "NOTICE"]
          : ["tokenizer.json", "LICENSE"];
      assert.deepEqual(nomes, esperados, id);
    }
  });

  it("o vocabulário do Llama 4 é o tokenizer.model da Meta, com o nome de texto (ADR-4)", () => {
    const [vocabulario] = VOCABULARIOS.find(({ id }) => id === "llama-4")?.arquivos ?? [];

    assert.ok(vocabulario && vocabulario.fonte !== "projeto");
    assert.equal(vocabulario.repositorio, "meta-llama/llama-models");
    assert.equal(vocabulario.caminho, "models/llama4/tokenizer.model");
    assert.equal(vocabulario.compactar, undefined);
  });
});

describe("public/vocabularios/", () => {
  it("só os arquivos da tabela, nada a mais", async () => {
    const esperados = VOCABULARIOS.flatMap(({ id, arquivos }) =>
      arquivos.map(({ nome }) => `${id}/${nome}`),
    ).sort();

    assert.deepEqual(await listarArquivos(PASTA_REAL.replace(/[\\/]$/, "")), esperados);
  });

  for (const { id, arquivos } of VOCABULARIOS) {
    for (const arquivo of arquivos) {
      it(`${id}/${arquivo.nome}: o SHA-256 é o da tabela`, async () => {
        const conteudo = await readFile(join(PASTA_REAL, id, arquivo.nome));

        assert.equal(calcularSha256(conteudo), hashGravado(arquivo));
      });
    }
  }

  it("nenhum arquivo passa do limite por arquivo da hospedagem (25 MiB)", async () => {
    const pasta = PASTA_REAL.replace(/[\\/]$/, "");
    const arquivos = await Promise.all(
      (await listarArquivos(pasta)).map(async (caminho) => ({
        caminho,
        bytes: (await stat(join(pasta, caminho))).size,
      })),
    );

    assert.ok(arquivos.length > 0);
    assert.deepEqual(acimaDoLimite(arquivos), []);
  });

  it("controle: um tamanho montado acima do limite reprova, e o do limite exato passa", () => {
    const montados = [
      { caminho: "no-limite.json", bytes: LIMITE_POR_ARQUIVO },
      { caminho: "acima.json", bytes: LIMITE_POR_ARQUIVO + 1 },
    ];

    assert.equal(LIMITE_POR_ARQUIVO, 26_214_400);
    assert.deepEqual(acimaDoLimite(montados), ["acima.json"]);
  });

  it("a licença do Llama 4 exige o selo que o catálogo mostra", async () => {
    const licenca = await readFile(join(PASTA_REAL, "llama-4", "LICENSE"), "utf8");

    // As aspas curvas são as do texto da licença, como a Meta o publicou.
    assert.match(licenca, /^LLAMA 4 COMMUNITY LICENSE AGREEMENT/);
    assert.match(licenca, /prominently display “Built with Llama”/);
  });

  it("o NOTICE do Llama 4 traz, numa linha, a frase que a licença fixa (ADR-10)", async () => {
    const licenca = await readFile(join(PASTA_REAL, "llama-4", "LICENSE"), "utf8");
    const aviso = await readFile(join(PASTA_REAL, "llama-4", "NOTICE"), "utf8");
    const exigida =
      /within a “Notice” text file distributed as a part of such copies: “([^”]+)”/u.exec(
        licenca,
      )?.[1];

    assert.equal(
      exigida,
      "Llama 4 is licensed under the Llama 4 Community License, Copyright © Meta Platforms, " +
        "Inc. All Rights Reserved.",
    );
    assert.equal(aviso, `${exigida}\n`);
  });

  it("a licença do Qwen4 é a Apache-2.0", async () => {
    const licenca = await readFile(join(PASTA_REAL, "qwen4", "LICENSE"), "utf8");

    assert.match(licenca, /Apache License\s+Version 2\.0, January 2004/);
  });

  it("a licença do Mistral Large 4 traz o aviso de atribuição que ela manda manter", async () => {
    const licenca = await readFile(join(PASTA_REAL, "mistral-large-4", "LICENSE"), "utf8");

    assert.match(licenca, /^Mistral Ecosystem Open-Weight License/);
    assert.match(licenca, /Attribution notice: 2026 - Mistral/);
    assert.match(licenca, /The above copyright notice and this permission notice shall be/);
  });
});
