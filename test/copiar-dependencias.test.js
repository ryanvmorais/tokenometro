/**
 * @file Testes da cópia das dependências do navegador (`scripts/copiar-dependencias.mjs`).
 *
 * Duas camadas. A primeira usa pacotes de mentira, escritos numa pasta temporária, para provar
 * cada regra da cópia: seguir os imports relativos, levar só o que as entradas alcançam e
 * recusar o que o navegador não resolveria. A segunda copia as dependências reais e importa os
 * módulos a partir da cópia: se faltar um arquivo, ou se uma versão nova mudar o resultado, os
 * ids deixam de bater com os de referência.
 */

// @ts-check

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { criarAdaptadorTiktoken } from "../public/js/adaptadores/tiktoken.js";
import {
  DEPENDENCIAS,
  copiarDependencias,
  listarAlcancados,
  listarEspecificadores,
  pastaNoVendor,
  separarDoVendor,
} from "../scripts/copiar-dependencias.mjs";

// ---------------------------------------------------------------------------
// APOIO
// ---------------------------------------------------------------------------

// Relativo a este arquivo (e não ao diretório atual), para o teste rodar de qualquer pasta.
const RAIZ = fileURLToPath(new URL("../", import.meta.url));

// Pasta temporária da rodada, fora do repositório; cada caso cria a sua dentro dela.
const base = await mkdtemp(join(tmpdir(), "tokenometro-"));
after(() => rm(base, { recursive: true, force: true }));

let contador = 0;

/**
 * Cria uma pasta nova com os arquivos dados.
 *
 * @param {Record<string, string>} arquivos Conteúdo de cada arquivo, pelo caminho com `/`.
 * @returns {Promise<string>} Caminho absoluto da pasta.
 */
const montar = async (arquivos) => {
  contador += 1;
  const pasta = join(base, `caso-${contador}`);
  for (const [caminho, conteudo] of Object.entries(arquivos)) {
    const destino = join(pasta, ...caminho.split("/"));
    await mkdir(dirname(destino), { recursive: true });
    await writeFile(destino, conteudo);
  }
  return pasta;
};

/**
 * Lista todos os arquivos de uma pasta, em qualquer profundidade.
 *
 * @param {string} pasta Caminho absoluto.
 * @returns {Promise<string[]>} Caminhos relativos à pasta, com `/`, em ordem alfabética.
 */
const listarArquivos = async (pasta) => {
  const entradas = await readdir(pasta, { recursive: true, withFileTypes: true });
  return entradas
    .filter((entrada) => entrada.isFile())
    .map((entrada) => relative(pasta, join(entrada.parentPath, entrada.name)).split(sep).join("/"))
    .sort();
};

// ---------------------------------------------------------------------------
// IMPORTS DE UM MÓDULO
// ---------------------------------------------------------------------------

describe("listarEspecificadores: declarações lidas e ignoradas", () => {
  /** @type {Array<[string, string, string[]]>} Rótulo, texto do módulo e o que se espera. */
  const lidas = [
    ["o import com from", 'import a from "./a.js";\n', ["./a.js"]],
    ["o reexport, com aspas simples", "export * from './b.js';\n", ["./b.js"]],
    ["o import só de efeito", 'import "./c.js";\n', ["./c.js"]],
    ["o import em várias linhas", 'import {\n  d,\n} from "./d.js";\n', ["./d.js"]],
    [
      "as declarações na ordem do arquivo",
      'import "./um.js";\nexport { dois } from "./dois.js";\nimport tres from "./tres.js";\n',
      ["./um.js", "./dois.js", "./tres.js"],
    ],
    // Sem ponto e vírgula, a primeira declaração fica sem fecho e não pode esconder a segunda.
    [
      "o import depois de uma declaração sem ponto e vírgula",
      'export const a = 1\nimport "./e.js"\n',
      ["./e.js"],
    ],
    [
      "o import depois de um comentário com apóstrofo",
      "export const a = 1 // don't\nimport f from './f.js'\n",
      ["./f.js"],
    ],
  ];
  for (const [rotulo, codigo, esperado] of lidas) {
    it(`acha ${rotulo}`, () => {
      assert.deepEqual(listarEspecificadores(codigo), esperado);
    });
  }

  /** @type {Array<[string, string]>} Rótulo e texto de um módulo sem nenhuma declaração. */
  const ignoradas = [
    ["o export sem from", 'export const nome = "./x.js";\n'],
    ["a variável chamada from", 'export const from = "./x.js";\n'],
    ["o import.meta", 'import.meta.resolve("./x.js");\n'],
    ["o comentário de linha", '// import a from "./x.js";\n'],
    ["as palavras soltas nos dados", '\t"import",\n\t"from",\n\t"./x.js",\n'],
    ["a aspa que não fecha", 'import x from "./sem-fecho.js\n'],
    ["o módulo vazio", ""],
  ];
  for (const [rotulo, codigo] of ignoradas) {
    it(`não toma por import ${rotulo}`, () => {
      assert.deepEqual(listarEspecificadores(codigo), []);
    });
  }

  it("lê numa passada só um arquivo montado para custar caro", () => {
    // Três formas que fariam a busca reler o arquivo a cada linha: linha começada em `export`
    // sem aspa nem ponto e vírgula, a mesma com `from`, e milhares de declarações fechadas.
    // Numa passada, as três juntas levam centésimos de segundo; relidas, dezenas de segundos.
    // O teto de 2 s deixa folga para uma máquina lenta sem deixar passar a releitura.
    const hostis = [
      "export\n".repeat(60_000),
      "export x from\n".repeat(30_000),
      "export a;\n".repeat(100_000),
    ];

    const antes = performance.now();
    for (const codigo of hostis) {
      assert.deepEqual(listarEspecificadores(codigo), []);
    }
    const gasto = performance.now() - antes;

    assert.ok(gasto < 2_000, `levou ${Math.round(gasto)} ms`);
  });
});

// ---------------------------------------------------------------------------
// O QUE AS ENTRADAS ALCANÇAM
// ---------------------------------------------------------------------------

describe("listarAlcancados: imports seguidos e recusados", () => {
  it("segue import, reexport e import só de efeito, em qualquer profundidade", async () => {
    // Cada forma de import é o único caminho até um arquivo: se a busca deixar de seguir uma
    // delas, o arquivo dela some da lista.
    const pasta = await montar({
      // `b.js` pelo import, `pasta/c.js` pelo reexport e `efeito.js` pelo import só de efeito.
      "a.js": 'import { b } from "./b.js";\nexport * from "./pasta/c.js";\nimport "./efeito.js";\n',
      // Import em várias linhas, como os empacotadores escrevem.
      "b.js": 'import {\n  d,\n} from "./pasta/d.js";\nexport const b = d;\n',
      // Volta para `a.js`: dois módulos que se importam não podem prender a busca.
      "pasta/c.js": 'import "../a.js";\nexport const c = 1;\n',
      // Aspas simples, e um nível abaixo.
      "pasta/d.js": "import { e } from './fundo/e.js';\nexport const d = e;\n",
      "pasta/fundo/e.js": "export const e = 1;\n",
      "efeito.js": "globalThis.efeito = 1;\n",
      "orfao.js": "export const orfao = 1;\n",
    });

    assert.deepEqual(await listarAlcancados(pasta, ["a.js"]), [
      "a.js",
      "b.js",
      "efeito.js",
      "pasta/c.js",
      "pasta/d.js",
      "pasta/fundo/e.js",
    ]);
  });

  it("não toma por import a palavra que aparece nos dados do módulo", async () => {
    // Os vocabulários são listas de strings, uma por linha, e trazem tokens como estes. Se a
    // busca os tomasse por declaração, procuraria o `fantasma.js`, que não existe, e lançaria.
    const pasta = await montar({
      "dados.js":
        'export const tokens = [\n\t"import",\n\t"from",\n\t"./fantasma.js",\n' +
        "\t\" import x from './fantasma.js'\",\n];\n",
    });

    assert.deepEqual(await listarAlcancados(pasta, ["dados.js"]), ["dados.js"]);
  });

  // Um caso por forma que o navegador não resolve sem empacotador.
  for (const especificador of [
    "base64-js",
    "@escopo/pacote",
    "node:fs",
    "/x.js",
    "https://x/y.js",
  ]) {
    it(`recusa o import de '${especificador}'`, async () => {
      const pasta = await montar({
        "a.js": `import x from "${especificador}";\nexport default x;\n`,
      });

      await assert.rejects(listarAlcancados(pasta, ["a.js"]), {
        message: `'a.js' importa '${especificador}', que o navegador não resolve sem empacotador.`,
      });
    });
  }

  it("recusa o import relativo sem a extensão do arquivo", async () => {
    // O `b.js` existe: o que falta é só a extensão no import.
    const pasta = await montar({
      "a.js": 'import { b } from "./b";\nexport default b;\n',
      "b.js": "export const b = 1;\n",
    });

    await assert.rejects(listarAlcancados(pasta, ["a.js"]), {
      message:
        "'a.js' importa './b', que não é um arquivo do pacote: o navegador busca o endereço " +
        "exato, com a extensão.",
    });
  });

  // O alvo existe nos dois casos: o defeito é só estar fora da pasta do pacote. A pasta vizinha
  // começa com o nome do pacote: comparar só o começo do caminho a tomaria por dele.
  for (const [rotulo, alvo] of /** @type {Array<[string, string]>} */ ([
    ["ao lado da pasta do pacote", "fora.js"],
    ["numa pasta vizinha de nome parecido", "pacote-vizinho/fora.js"],
  ])) {
    it(`recusa o import que sai da pasta do pacote, ${rotulo}`, async () => {
      const pasta = await montar({
        [alvo]: "export const fora = 1;\n",
        "pacote/a.js": `import { fora } from "../${alvo}";\nexport default fora;\n`,
      });

      await assert.rejects(listarAlcancados(join(pasta, "pacote"), ["a.js"]), {
        message: `'a.js' importa '../${alvo}', que fica fora do pacote.`,
      });
    });
  }

  it("falha quando a entrada não existe no pacote", async () => {
    const pasta = await montar({ "a.js": "export const a = 1;\n" });

    await assert.rejects(listarAlcancados(pasta, ["a.js", "sumiu.js"]), {
      message: "A entrada 'sumiu.js' não existe no pacote.",
    });
  });

  it("troca pelo código, na mensagem, o caractere invisível que veio do pacote", async () => {
    // Escape de terminal, troca de direção do texto e quebra de linha, montados por código para
    // não ficarem invisíveis neste arquivo. Soltos na mensagem, mudariam o que o terminal e o
    // log do CI mostram.
    const invisiveis = String.fromCodePoint(0x1b, 0x202e, 0x0a);
    const pasta = await montar({ "a.js": `import x from "ruim${invisiveis}[31m";\n` });

    await assert.rejects(listarAlcancados(pasta, ["a.js"]), {
      message:
        "'a.js' importa 'ruim<U+001B><U+202E><U+000A>[31m', que o navegador não resolve sem " +
        "empacotador.",
    });
  });

  it("corta, na mensagem, o texto longo que veio do pacote", async () => {
    const pasta = await montar({ "a.js": `import x from "${"p".repeat(500)}";\n` });
    const cortado = "p".repeat(120);

    await assert.rejects(listarAlcancados(pasta, ["a.js"]), {
      message: `'a.js' importa '${cortado}...', que o navegador não resolve sem empacotador.`,
    });
  });
});

// ---------------------------------------------------------------------------
// A PASTA DE CADA PACOTE EM vendor/
// ---------------------------------------------------------------------------

describe("pastaNoVendor e separarDoVendor: o caminho sem o @ do escopo", () => {
  it("tira o @ do pacote com escopo e mantém o sem escopo", () => {
    assert.equal(pastaNoVendor("@huggingface/tokenizers"), "huggingface/tokenizers");
    assert.equal(pastaNoVendor("gpt-tokenizer"), "gpt-tokenizer");
  });

  it("acha o pacote dono de um caminho servido, com ou sem escopo", () => {
    assert.deepEqual(separarDoVendor("vendor/huggingface/tokenizers/dist/tokenizers.min.mjs"), {
      pacote: "@huggingface/tokenizers",
      pasta: "huggingface/tokenizers",
      arquivo: "dist/tokenizers.min.mjs",
    });
    assert.deepEqual(separarDoVendor("vendor/gpt-tokenizer/LICENSE"), {
      pacote: "gpt-tokenizer",
      pasta: "gpt-tokenizer",
      arquivo: "LICENSE",
    });
  });

  // O caminho com o `@` é o que a borda redireciona: não pode mais casar com pacote nenhum.
  for (const caminho of [
    "vendor/@huggingface/tokenizers/LICENSE",
    "vendor/gpt-tokenizerx/LICENSE",
    "vocabularios/qwen4/LICENSE",
  ]) {
    it(`recusa '${caminho}', que não fica na pasta de nenhuma dependência`, () => {
      assert.throws(() => separarDoVendor(caminho), {
        message: `O caminho '${caminho}' não fica na pasta de nenhuma dependência.`,
      });
    });
  }
});

// ---------------------------------------------------------------------------
// CÓPIA
// ---------------------------------------------------------------------------

describe("copiarDependencias: o que vai para o destino", () => {
  // Pacote de mentira: `a.js` alcança `b.js`, e ninguém importa o `orfao.js`.
  const PACOTE = {
    "node_modules/@escopo/pacote/package.json":
      '{ "name": "@escopo/pacote", "version": "1.2.3" }\n',
    "node_modules/@escopo/pacote/LICENSE": "Licença de exemplo\n",
    "node_modules/@escopo/pacote/a.js": 'import { b } from "./b.js";\nexport default b;\n',
    "node_modules/@escopo/pacote/b.js": "export const b = 1;\n",
    "node_modules/@escopo/pacote/orfao.js": "export const orfao = 1;\n",
  };
  // O que a cópia leva dele: o que a entrada `a.js` alcança e a licença, como extra.
  const DEPENDENCIA = { pacote: "@escopo/pacote", entradas: ["a.js"], extras: ["LICENSE"] };

  it("copia o que as entradas alcançam e os extras, e nada mais", async () => {
    const pasta = await montar(PACOTE);
    const origem = join(pasta, "node_modules");
    const destino = join(pasta, "vendor");

    const copiados = await copiarDependencias({ origem, destino, dependencias: [DEPENDENCIA] });

    // O `orfao.js` está no pacote e não é alcançado por `a.js`: fica de fora da cópia.
    assert.ok((await listarArquivos(origem)).includes("@escopo/pacote/orfao.js"));
    assert.deepEqual(await listarArquivos(destino), [
      "escopo/pacote/LICENSE",
      "escopo/pacote/a.js",
      "escopo/pacote/b.js",
    ]);
    assert.deepEqual(copiados, [
      {
        pacote: "@escopo/pacote",
        versao: "1.2.3",
        arquivos: ["LICENSE", "a.js", "b.js"],
        // Soma dos três arquivos: 20 + 46 + 20 bytes (o "ç" de "Licença" ocupa 2 bytes).
        bytes: 86,
      },
    ]);
    assert.equal(
      await readFile(join(destino, "escopo", "pacote", "a.js"), "utf8"),
      PACOTE["node_modules/@escopo/pacote/a.js"],
    );
  });

  it("copia só os extras de um pacote sem entrada, como o de uma fonte", async () => {
    const pasta = await montar({
      ...PACOTE,
      "node_modules/@escopo/pacote/files/fonte.woff2": "wOF2 de mentira\n",
    });
    const destino = join(pasta, "vendor");

    const copiados = await copiarDependencias({
      origem: join(pasta, "node_modules"),
      destino,
      dependencias: [
        { pacote: "@escopo/pacote", entradas: [], extras: ["LICENSE", "files/fonte.woff2"] },
      ],
    });

    // Sem entrada, nenhum módulo do pacote é alcançado: `a.js` e `b.js` ficam de fora.
    assert.deepEqual(await listarArquivos(destino), [
      "escopo/pacote/LICENSE",
      "escopo/pacote/files/fonte.woff2",
    ]);
    assert.deepEqual(copiados[0]?.arquivos, ["LICENSE", "files/fonte.woff2"]);
  });

  it("apaga do destino o que sobrou de uma cópia anterior", async () => {
    const pasta = await montar({ ...PACOTE, "vendor/@escopo/pacote/velho.js": "export {};\n" });
    const destino = join(pasta, "vendor");
    assert.deepEqual(await listarArquivos(destino), ["@escopo/pacote/velho.js"]);

    await copiarDependencias({
      origem: join(pasta, "node_modules"),
      destino,
      dependencias: [DEPENDENCIA],
    });

    assert.deepEqual(await listarArquivos(destino), [
      "escopo/pacote/LICENSE",
      "escopo/pacote/a.js",
      "escopo/pacote/b.js",
    ]);
  });

  it("falha quando o pacote não está instalado", async () => {
    const pasta = await montar(PACOTE);
    const origem = join(pasta, "node_modules");

    await assert.rejects(
      copiarDependencias({
        origem,
        destino: join(pasta, "vendor"),
        dependencias: [{ pacote: "ausente", entradas: ["a.js"], extras: [] }],
      }),
      { message: `O pacote 'ausente' não está instalado em '${origem}'.` },
    );
  });

  it("falha quando um arquivo extra não existe no pacote", async () => {
    const pasta = await montar(PACOTE);

    await assert.rejects(
      copiarDependencias({
        origem: join(pasta, "node_modules"),
        destino: join(pasta, "vendor"),
        dependencias: [{ ...DEPENDENCIA, extras: ["NOTICE"] }],
      }),
      { message: "O arquivo 'NOTICE' não existe no pacote '@escopo/pacote'." },
    );
  });

  it("falha, sem apagar o destino, quando duas pastas se sobrepõem sem o @", async () => {
    const pasta = await montar({ ...PACOTE, "vendor/anterior.js": "export {};\n" });
    const destino = join(pasta, "vendor");
    // Sem o `@`, o pacote `escopo` ficaria em `escopo/` e o `@escopo/pacote` dentro dele.
    const SEM_ESCOPO = { pacote: "escopo", entradas: [], extras: ["LICENSE"] };

    await assert.rejects(
      copiarDependencias({
        origem: join(pasta, "node_modules"),
        destino,
        dependencias: [SEM_ESCOPO, DEPENDENCIA],
      }),
      { message: "Os pacotes 'escopo' e '@escopo/pacote' ficariam na mesma pasta." },
    );
    assert.deepEqual(await listarArquivos(destino), ["anterior.js"]);
  });

  // A versão sai no terminal, e o `package.json` vem do pacote: o controle positivo de cada
  // recusa abaixo é a versão `1.2.3` do primeiro teste e as três aceitas aqui.
  for (const versao of ["10.20.30-rc.1", "1.0.0+build.5", "1.0.0-alpha.1+exp.sha"]) {
    it(`aceita a versão '${versao}'`, async () => {
      const pasta = await montar({
        ...PACOTE,
        "node_modules/@escopo/pacote/package.json": JSON.stringify({ version: versao }),
      });

      const copiados = await copiarDependencias({
        origem: join(pasta, "node_modules"),
        destino: join(pasta, "vendor"),
        dependencias: [DEPENDENCIA],
      });

      assert.equal(copiados[0]?.versao, versao);
    });
  }

  // Começo de uma sequência de escape de terminal: o caractere que não pode chegar à mensagem.
  const ESC = String.fromCodePoint(0x1b);
  /** @type {[string, string][]} */
  const SEM_VERSAO_LEGIVEL = [
    ["a versão tem uma quebra de linha no fim", JSON.stringify({ version: "1.2.3\n" })],
    ["a versão tem um caractere de controle", JSON.stringify({ version: `1.2.3${ESC}[31m` })],
    ["a versão tem texto antes do número", JSON.stringify({ version: "v1.2.3" })],
    ["a versão não é texto", '{ "version": 123 }'],
    // Convertida em texto, a lista viraria "1.2.3" e passaria pelo formato.
    ["a versão é uma lista", '{ "version": ["1.2.3"] }'],
    ["o package.json não tem versão", '{ "name": "@escopo/pacote" }'],
    ["o package.json é null", "null"],
    // O erro do `JSON.parse` cita um trecho do arquivo: a mensagem exata prova que ele não sai.
    ["o package.json não é JSON", `{ "version": ${ESC}[31m }`],
  ];
  for (const [rotulo, conteudo] of SEM_VERSAO_LEGIVEL) {
    it(`falha, sem repetir o arquivo na mensagem, quando ${rotulo}`, async () => {
      const pasta = await montar({
        ...PACOTE,
        "node_modules/@escopo/pacote/package.json": conteudo,
      });

      await assert.rejects(
        copiarDependencias({
          origem: join(pasta, "node_modules"),
          destino: join(pasta, "vendor"),
          dependencias: [DEPENDENCIA],
        }),
        { message: "Não foi possível ler a versão no package.json do pacote '@escopo/pacote'." },
      );
    });
  }
});

// ---------------------------------------------------------------------------
// AS DEPENDÊNCIAS REAIS, IMPORTADAS DA CÓPIA
// ---------------------------------------------------------------------------

describe("copiarDependencias: os pacotes de verdade", () => {
  const origem = join(RAIZ, "node_modules");
  const destino = join(base, "vendor-real");

  // Frase com acentos, que é onde os encodings divergem. Os ids vêm do `tiktoken` da OpenAI
  // (Python, versão 0.14.0), que é a referência dos dois encodings.
  const FRASE = "A inteligência artificial não entende português: ela entende tokens.";
  const IDS_DE_REFERENCIA = {
    o200k_base: [32, 154925, 27034, 3671, 152884, 96901, 25, 16468, 152884, 20290, 13],
    cl100k_base: [
      32, 90745, 24625, 21075, 12674, 1218, 11178, 2700, 30885, 37930, 25, 51407, 1218, 11178,
      11460, 13,
    ],
  };

  /**
   * Importa um módulo a partir da cópia, e não do `node_modules`.
   *
   * @param {string} caminho Caminho dentro da cópia, com `/`.
   * @returns {Promise<any>} O módulo.
   */
  const importarDaCopia = (caminho) =>
    import(pathToFileURL(join(destino, ...caminho.split("/"))).href);

  before(async () => {
    await copiarDependencias({ origem, destino });
  });

  for (const [encoding, ids] of Object.entries(IDS_DE_REFERENCIA)) {
    it(`o ${encoding} copiado dá os mesmos ids do tiktoken`, async () => {
      const { encode } = await importarDaCopia(`gpt-tokenizer/esm/encoding/${encoding}.js`);

      assert.deepEqual(encode(FRASE), ids);
    });
  }

  it("o leitor da Hugging Face copiado tokeniza com um vocabulário mínimo", async () => {
    const { Tokenizer } = await importarDaCopia("huggingface/tokenizers/dist/tokenizers.min.mjs");
    const tokenizador = new Tokenizer(
      {
        version: "1.0",
        truncation: null,
        padding: null,
        added_tokens: [],
        normalizer: null,
        pre_tokenizer: { type: "Whitespace" },
        post_processor: null,
        decoder: null,
        model: { type: "WordLevel", vocab: { "[UNK]": 0, ola: 1, mundo: 2 }, unk_token: "[UNK]" },
      },
      {},
    );

    const { ids, tokens } = tokenizador.encode("mundo ola mundo");

    assert.deepEqual(ids, [2, 1, 2]);
    assert.deepEqual(tokens, ["mundo", "ola", "mundo"]);
  });

  it("o GptEncoding e os padrões copiados contam com um arquivo de ranks mínimo", async () => {
    const [moduloEncoding, moduloPadroes] = await Promise.all([
      importarDaCopia("gpt-tokenizer/esm/GptEncoding.js"),
      importarDaCopia("gpt-tokenizer/esm/encodingParams/constants.js"),
    ]);
    // "a", "b", "ab" e " ": o padrão do o200k_base separa "ab ab" em "ab" e " ab", e o BPE junta
    // o "ab" do segundo pedaço, deixando o espaço sozinho.
    const ranks = "YQ== 0\nYg== 1\nYWI= 2\nIA== 3\n";
    const adaptador = criarAdaptadorTiktoken(moduloEncoding, moduloPadroes, ranks);

    assert.deepEqual(Array.from(adaptador.contar("ab ab").ids), [2, 3, 2]);
  });

  // Só os subconjuntos latinos, normais, de cada fonte: o pacote traz também o itálico e o
  // cirílico, o vietnamita e o grego, que a página não usa.
  /** @type {Array<[string, string[]]>} */
  const FONTES = [
    [
      "@fontsource-variable/chivo",
      ["LICENSE", "files/chivo-latin-ext-wght-normal.woff2", "files/chivo-latin-wght-normal.woff2"],
    ],
    [
      "@fontsource-variable/chivo-mono",
      [
        "LICENSE",
        "files/chivo-mono-latin-ext-wght-normal.woff2",
        "files/chivo-mono-latin-wght-normal.woff2",
      ],
    ],
  ];

  for (const [pacote, arquivos] of FONTES) {
    it(`copia de ${pacote} só a licença e os dois woff2 latinos`, async () => {
      assert.deepEqual(await listarArquivos(join(destino, pastaNoVendor(pacote))), arquivos);
      for (const arquivo of arquivos.filter((nome) => nome.endsWith(".woff2"))) {
        const conteudo = await readFile(join(destino, pastaNoVendor(pacote), arquivo));

        // Todo arquivo WOFF2 começa pela assinatura "wOF2".
        assert.equal(conteudo.subarray(0, 4).toString("latin1"), "wOF2", arquivo);
      }
    });
  }

  // A borda da Cloudflare responde 307 a caminho com `@`: nenhum arquivo copiado pode ter um.
  it("nenhum caminho da cópia tem @", async () => {
    const arquivos = await listarArquivos(destino);

    assert.ok(arquivos.includes("huggingface/tokenizers/dist/tokenizers.min.mjs"));
    assert.deepEqual(
      arquivos.filter((arquivo) => arquivo.includes("@")),
      [],
    );
  });

  it("leva a licença de cada pacote, igual à original", async () => {
    assert.deepEqual(
      DEPENDENCIAS.map(({ pacote }) => pacote),
      [
        "gpt-tokenizer",
        "@huggingface/tokenizers",
        "@fontsource-variable/chivo",
        "@fontsource-variable/chivo-mono",
      ],
    );
    for (const { pacote } of DEPENDENCIAS) {
      const original = await readFile(join(origem, pacote, "LICENSE"), "utf8");

      assert.ok(original.length > 500, `licença de ${pacote} curta demais para ser a original`);
      assert.equal(
        await readFile(join(destino, pastaNoVendor(pacote), "LICENSE"), "utf8"),
        original,
      );
    }
  });
});
