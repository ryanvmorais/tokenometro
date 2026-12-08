/**
 * @file Testes dos vocabulários abertos (`scripts/baixar-vocabularios.mjs`, ADR-7).
 *
 * Duas camadas. A primeira roda o script com um `fetch` de mentira e uma tabela de mentira,
 * numa pasta temporária: grava o que baixou, aborta sem gravar nada quando um hash não bate e
 * não muda nada quando os arquivos já estão certos. A segunda confere os arquivos versionados em
 * `public/vocabularios/` contra a tabela real: o SHA-256 de cada um e a licença ao lado.
 */

// @ts-check

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  VOCABULARIOS,
  baixarVocabularios,
  calcularSha256,
  enderecoDoArquivo,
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

/**
 * Cria um `fetch` de mentira que serve os endereços da tabela e anota cada pedido.
 *
 * @returns {{ buscar: (endereco: string) => Promise<Response>, pedidos: string[] }} O `fetch` e
 *   a lista dos endereços pedidos.
 */
const fetchDeMentira = () => {
  /** @type {string[]} */
  const pedidos = [];
  return {
    pedidos,
    buscar: async (endereco) => {
      pedidos.push(endereco);
      const conteudo = ENDERECOS.get(endereco);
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

// ---------------------------------------------------------------------------
// A TABELA REAL E OS ARQUIVOS VERSIONADOS
// ---------------------------------------------------------------------------

describe("tabela dos vocabulários", () => {
  it("os três modelos abertos, com a licença de cada um", () => {
    assert.deepEqual(
      VOCABULARIOS.map(({ id, licenca }) => [id, licenca]),
      [
        ["llama-3", "Llama 3 Community License"],
        ["qwen3", "Apache-2.0"],
        ["mistral-nemo", "Apache-2.0"],
      ],
    );
  });

  it("cada arquivo fixado num commit inteiro, com um SHA-256 inteiro", () => {
    for (const { id, arquivos } of VOCABULARIOS) {
      for (const arquivo of arquivos) {
        assert.match(arquivo.commit, /^[0-9a-f]{40}$/, `${id}/${arquivo.nome}`);
        assert.match(arquivo.sha256, /^[0-9a-f]{64}$/, `${id}/${arquivo.nome}`);
        assert.ok(enderecoDoArquivo(arquivo).includes(`/${arquivo.commit}/`));
      }
    }
  });

  it("cada vocabulário traz o tokenizer.json e a licença; o Llama 3, a política de uso", () => {
    for (const { id, arquivos } of VOCABULARIOS) {
      const nomes = arquivos.map(({ nome }) => nome);
      const esperados =
        id === "llama-3"
          ? ["tokenizer.json", "LICENSE", "USE_POLICY.md"]
          : ["tokenizer.json", "LICENSE"];
      assert.deepEqual(nomes, esperados, id);
    }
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

        assert.equal(calcularSha256(conteudo), arquivo.sha256);
      });
    }
  }

  it("a licença do Llama 3 exige o selo que o catálogo mostra", async () => {
    const licenca = await readFile(join(PASTA_REAL, "llama-3", "LICENSE"), "utf8");

    // As aspas curvas são as do texto da licença, como a Meta o publicou.
    assert.match(licenca, /^META LLAMA 3 COMMUNITY LICENSE AGREEMENT/);
    assert.match(licenca, /prominently display “Built with Meta\s+Llama 3”/);
  });

  it("as licenças dos outros dois são a Apache-2.0", async () => {
    for (const id of ["qwen3", "mistral-nemo"]) {
      const licenca = await readFile(join(PASTA_REAL, id, "LICENSE"), "utf8");

      assert.match(licenca, /Apache License\s+Version 2\.0, January 2004/, id);
    }
  });
});
