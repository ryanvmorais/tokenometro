/**
 * @file Testes de `scripts/conferir-hospedagem.mjs`, a conferência do site no ar (RF-09 e RF-12
 * da spec 002; ADR-7 e ADR-9).
 *
 * Sem rede (RNF-04): a conferência recebe um `buscar` montado, que responde a partir de uma
 * cópia de `public/` com compressão de verdade, como a plataforma responderia. O controle
 * positivo é esse `buscar` sem defeito, com todas as verificações verdes; cada variação estraga
 * uma coisa só e deixa vermelha só a verificação dela. O `buscar` de verdade é testado contra
 * um servidor local, no endereço de loopback.
 *
 * A cópia de `public/` leva o `vendor/` gerado por `copiarDependencias`, porque o portão não
 * roda `pnpm dependencias:copiar` antes dos testes.
 */

// @ts-check

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync, zstdCompressSync } from "node:zlib";

import { CATALOGO } from "../public/js/catalogo.js";
import { copiarDependencias } from "../scripts/copiar-dependencias.mjs";
import {
  arquivosDoTokenizador,
  buscar,
  compararCabecalhos,
  conferirComEspera,
  conferirHospedagem,
  formatarTabela,
  lerCabecalhosEsperados,
  lerEndereco,
  PAUSA_ENTRE_TENTATIVAS_MS,
  publicarResultado,
  semBlocoDaZona,
  TENTATIVAS,
} from "../scripts/conferir-hospedagem.mjs";

/** @typedef {import("../scripts/conferir-hospedagem.mjs").Buscar} Buscar */
/** @typedef {import("../scripts/conferir-hospedagem.mjs").Resposta} Resposta */
/** @typedef {import("../scripts/conferir-hospedagem.mjs").ResultadoConferencia} Resultado */

// ---------------------------------------------------------------------------
// APOIO
// ---------------------------------------------------------------------------

const RAIZ = fileURLToPath(new URL("../", import.meta.url));
const PUBLIC = join(RAIZ, "public");

// Um endereço que não existe: nenhum pedido sai do `buscar` montado.
const ENDERECO = "https://conferencia.exemplo/";

// As verificações, na ordem do design, escritas aqui e não lidas do script: uma que deixar de
// rodar reprova o controle positivo.
const NOMES = [
  "1. Página inicial",
  "2. Página de licenças",
  "3. Página 404",
  "4. Código",
  "5. Vocabulário o200k_base",
  "5. Vocabulário cl100k_base",
  "5. Vocabulário llama-4",
  "5. Vocabulário qwen4",
  "5. Vocabulário mistral-large-4",
  "5. Vocabulário gemma-4",
  "5. Revalidação",
  "6. Descoberta",
  "7. _headers não é público",
  "8. http:// não é servido",
];

// O nível de brotli da borda na medida do catálogo (ADR-13 da spec 001).
const NIVEL_DA_BORDA = 3;

// O bloco que a zona põe na frente do `robots.txt`, no formato dela.
const BLOCO_DA_ZONA =
  "# BEGIN Cloudflare Managed content\n\nUser-agent: *\nContent-Signal: search=yes\n" +
  "Allow: /\n\n# END Cloudflare Managed Content\n\n";

const VAZIO = new Uint8Array();

/**
 * @typedef {object} Defeitos
 * @property {boolean} [scriptInjetado] A página inicial chega com um `<script>` a mais.
 * @property {boolean} [naoEncontradoCom200] A 404 chega com status 200.
 * @property {string} [faltaNa404] Um cabeçalho que a 404 não traz.
 * @property {boolean} [mjsComTipoErrado] O `.mjs` chega como `application/octet-stream`.
 * @property {boolean} [cssComTipoErrado] O `.css` chega como `text/plain`.
 * @property {boolean} [licencasSem307] `/licencas.html` dá 200 em vez do 307.
 * @property {boolean} [licencas307ParaOutro] O 307 de `/licencas.html` leva a outro caminho.
 * @property {string} [semCompressao] Um arquivo servido sem brotli.
 * @property {string} [corpoAlterado] Um arquivo servido com uma linha a mais no fim.
 * @property {string} [statusNoArquivo] Um arquivo servido inteiro, mas com status 203.
 * @property {boolean} [semRevalidacao] O `If-None-Match` é ignorado.
 * @property {boolean} [headersPublico] O `_headers` é servido.
 * @property {boolean} [httpCom200] O `http://` serve a página.
 * @property {boolean} [httpParaHttp] O `http://` redireciona para o próprio `http://`.
 * @property {boolean} [httpParaOutroHost] O `http://` redireciona para o `https://` de outro host.
 * @property {boolean} [httpRecusado] O `http://` recusa a conexão.
 * @property {boolean} [httpsForaDoAr] Nenhuma conexão abre.
 * @property {boolean} [cacheProprio] Todo arquivo chega com um `Cache-Control` de quatro horas.
 * @property {boolean} [robotsAlterado] O `robots.txt` chega com uma linha a mais.
 */

// A pasta montada: a `public/` do repositório, com o `vendor/` gerado na cópia.
let pasta = "";

before(async () => {
  pasta = await mkdtemp(join(tmpdir(), "tokenometro-conferencia-"));
  await cp(PUBLIC, pasta, {
    recursive: true,
    filter: (origem) => {
      const relativo = relative(PUBLIC, origem);
      return relativo !== "vendor" && !relativo.startsWith(`vendor${sep}`);
    },
  });
  await copiarDependencias({ origem: join(RAIZ, "node_modules"), destino: join(pasta, "vendor") });
});

after(() => rm(pasta, { recursive: true, force: true }));

/** @type {Map<string, Buffer | null>} */
const lidos = new Map();
/**
 * Lê um arquivo da pasta montada, uma vez só por teste inteiro.
 *
 * @param {string} caminho Relativo à raiz do site.
 * @returns {Promise<Buffer | null>} O conteúdo, ou `null` se não existe.
 */
const lerDaPasta = async (caminho) => {
  if (!lidos.has(caminho)) {
    lidos.set(caminho, await readFile(join(pasta, caminho)).catch(() => null));
  }
  return lidos.get(caminho) ?? null;
};

/** @type {WeakMap<Buffer, Buffer>} */
const comprimidos = new WeakMap();
/**
 * Comprime em brotli no nível da borda, uma vez por conteúdo.
 *
 * @param {Buffer} conteudo Os bytes.
 * @returns {Buffer} Comprimidos.
 */
const emBrotli = (conteudo) => {
  let comprimido = comprimidos.get(conteudo);
  if (comprimido === undefined) {
    comprimido = brotliCompressSync(conteudo, {
      params: { [constants.BROTLI_PARAM_QUALITY]: NIVEL_DA_BORDA },
    });
    comprimidos.set(conteudo, comprimido);
  }
  return comprimido;
};

/** @type {WeakMap<Buffer, string>} */
const etags = new WeakMap();
/**
 * O `ETag` de um conteúdo, calculado uma vez: cada conferência pede cada vocabulário três vezes,
 * e refazer o hash de megabytes a cada pedido dominava o tempo destes testes.
 *
 * @param {Buffer} conteudo Os bytes.
 * @returns {string} O `ETag`, entre aspas.
 */
const etagDe = (conteudo) => {
  let etag = etags.get(conteudo);
  if (etag === undefined) {
    etag = `"${createHash("sha256").update(conteudo).digest("hex").slice(0, 16)}"`;
    etags.set(conteudo, etag);
  }
  return etag;
};

/**
 * O tipo que a plataforma dá a cada extensão.
 *
 * @param {string} caminho O arquivo.
 * @returns {string} O `Content-Type`.
 */
const tipoDe = (caminho) => {
  const extensao = caminho.slice(caminho.lastIndexOf(".") + 1);
  const tipos = /** @type {Record<string, string>} */ ({
    html: "text/html; charset=utf-8",
    css: "text/css; charset=utf-8",
    js: "application/javascript",
    mjs: "application/javascript",
    json: "application/json",
    txt: "text/plain; charset=utf-8",
    xml: "application/xml",
    png: "image/png",
  });
  return tipos[extensao] ?? "application/octet-stream";
};

/**
 * Monta um `buscar` que responde como a plataforma, a partir da pasta montada, com os defeitos
 * pedidos.
 *
 * @param {Defeitos} [defeitos] O que estragar; sem nada, o site certo.
 * @returns {{ buscar: Buscar, pedidos: string[] }} O `buscar` e os endereços pedidos a ele.
 */
const montarBuscar = (defeitos = {}) => {
  /** @type {string[]} */
  const pedidos = [];
  const textoHeaders = lidos.get("_headers");
  assert.ok(textoHeaders, "leia o _headers antes de montar o buscar");
  const gerais = Object.fromEntries(lerCabecalhosEsperados(textoHeaders.toString("utf8")));
  const cache = defeitos.cacheProprio
    ? "public, max-age=14400"
    : "public, max-age=0, must-revalidate";
  const base = { ...gerais, "cache-control": cache };

  /**
   * @param {number} status O status.
   * @param {Record<string, string>} cabecalhos Os cabeçalhos.
   * @param {Uint8Array} [corpoCru] Como vai pela rede.
   * @param {Uint8Array} [corpo] Descomprimido.
   * @returns {Resposta} A resposta.
   */
  const resposta = (status, cabecalhos, corpoCru = VAZIO, corpo = corpoCru) => ({
    status,
    cabecalhos: new Headers(cabecalhos),
    corpoCru,
    corpo,
  });

  /** @type {Buscar} */
  const buscarMontado = async (endereco, pedido = {}) => {
    pedidos.push(endereco);
    const url = new URL(endereco);
    if (defeitos.httpsForaDoAr) throw new Error("connect ECONNREFUSED");
    if (url.protocol === "http:") {
      if (defeitos.httpRecusado) throw new Error("connect ECONNREFUSED");
      if (defeitos.httpCom200) return resposta(200, { "content-type": "text/html" });
      let destino = `https://${url.host}`;
      if (defeitos.httpParaHttp) destino = `http://${url.host}`;
      if (defeitos.httpParaOutroHost) destino = "https://outro.exemplo";
      return resposta(301, { location: `${destino}${url.pathname}` });
    }

    let caminho = url.pathname.slice(1);
    if (caminho === "licencas.html" && !defeitos.licencasSem307) {
      const location = defeitos.licencas307ParaOutro ? "/outra" : "/licencas";
      return resposta(307, { ...base, location });
    }
    if (caminho === "") caminho = "index.html";
    if (caminho === "licencas") caminho = "licencas.html";

    // A plataforma consome o `_headers` e não o serve.
    const conteudo =
      caminho === "_headers" && !defeitos.headersPublico ? null : await lerDaPasta(caminho);
    if (conteudo === null) {
      const pagina = /** @type {Buffer} */ (await lerDaPasta("404.html"));
      /** @type {Record<string, string>} */
      const cabecalhos = { ...base, "content-type": tipoDe("404.html") };
      if (defeitos.faltaNa404) delete cabecalhos[defeitos.faltaNa404];
      return resposta(defeitos.naoEncontradoCom200 ? 200 : 404, cabecalhos, pagina);
    }

    const etag = etagDe(conteudo);
    if (pedido["if-none-match"] === etag && !defeitos.semRevalidacao) {
      return resposta(304, { ...base, etag });
    }

    let corpo = conteudo;
    if (caminho === "index.html" && defeitos.scriptInjetado) {
      const injetado = '<script src="https://beacon.exemplo/b.js"></script></body>';
      corpo = Buffer.from(conteudo.toString("utf8").replace("</body>", injetado));
    }
    if (caminho === "robots.txt") {
      const extra = Buffer.from(defeitos.robotsAlterado ? "Disallow: /\n" : "");
      corpo = Buffer.concat([Buffer.from(BLOCO_DA_ZONA), conteudo, extra]);
    }
    if (caminho === defeitos.corpoAlterado) corpo = Buffer.concat([corpo, Buffer.from("\n")]);

    let tipo = tipoDe(caminho);
    if (caminho.endsWith(".mjs") && defeitos.mjsComTipoErrado) tipo = "application/octet-stream";
    if (caminho.endsWith(".css") && defeitos.cssComTipoErrado) tipo = "text/plain; charset=utf-8";
    const cabecalhos = { ...base, "content-type": tipo, etag };
    const status = caminho === defeitos.statusNoArquivo ? 203 : 200;
    const aceitaBrotli = (pedido["accept-encoding"] ?? "").includes("br");
    if (!aceitaBrotli || defeitos.semCompressao === caminho) {
      return resposta(status, cabecalhos, corpo);
    }
    return resposta(status, { ...cabecalhos, "content-encoding": "br" }, emBrotli(corpo), corpo);
  };

  return { buscar: buscarMontado, pedidos };
};

/**
 * Roda a conferência com o `buscar` montado.
 *
 * @param {Defeitos} [defeitos] O que estragar.
 * @param {readonly import("../public/js/catalogo.js").Tokenizador[]} [catalogo] O catálogo.
 * @returns {Promise<Resultado & { pedidos: string[] }>} O resultado e os endereços pedidos.
 */
const conferir = async (defeitos = {}, catalogo = CATALOGO) => {
  await lerDaPasta("_headers");
  const { buscar: buscarMontado, pedidos } = montarBuscar(defeitos);
  const resultado = await conferirHospedagem({
    endereco: ENDERECO,
    pasta,
    buscar: buscarMontado,
    catalogo,
  });
  return { ...resultado, pedidos };
};

/**
 * Os nomes das verificações que falharam.
 *
 * @param {Resultado} resultado O resultado.
 * @returns {string[]} Na ordem do design.
 */
const vermelhas = ({ verificacoes }) =>
  verificacoes.filter(({ ok }) => !ok).map(({ nome }) => nome);

/**
 * O detalhe de uma verificação.
 *
 * @param {Resultado} resultado O resultado.
 * @param {string} nome O nome dela.
 * @returns {string} O detalhe.
 */
const detalheDe = ({ verificacoes }, nome) => {
  const verificacao = verificacoes.find((item) => item.nome === nome);
  assert.ok(verificacao, `${nome} não rodou`);
  return verificacao.detalhe;
};

// ---------------------------------------------------------------------------
// CABEÇALHOS E ROBOTS.TXT
// ---------------------------------------------------------------------------

describe("lerCabecalhosEsperados", () => {
  it("devolve os cabeçalhos da regra /*, sem os das outras", () => {
    const obtidos = lerCabecalhosEsperados("# nota\n/*\n  X-A: 1\n  X-B: 2: 3\n\n/c/*\n  X-C: 4\n");
    assert.deepEqual(
      [...obtidos],
      [
        ["x-a", "1"],
        ["x-b", "2: 3"],
      ],
    );
  });

  it("recusa o cabeçalho repetido na regra", () => {
    assert.throws(() => lerCabecalhosEsperados("/*\n  X-A: 1\n  x-a: 1\n"), /repetido: x-a/);
  });

  it("recusa o arquivo sem a regra /*", () => {
    assert.throws(() => lerCabecalhosEsperados("/c/*\n  X-C: 4\n"), /não tem a regra \/\*/);
  });
});

describe("compararCabecalhos", () => {
  const esperados = new Map([
    ["x-content-type-options", "nosniff"],
    ["permissions-policy", "camera=(), usb=()"],
  ]);

  it("nada a dizer quando todos vêm certos, em qualquer caixa (controle)", () => {
    const recebidos = new Headers({
      "X-Content-Type-Options": "nosniff",
      "Permissions-Policy": "camera=(), usb=()",
    });
    assert.deepEqual(compararCabecalhos(esperados, recebidos), []);
  });

  it("acusa o cabeçalho que falta", () => {
    const recebidos = new Headers({ "permissions-policy": "camera=(), usb=()" });
    assert.deepEqual(compararCabecalhos(esperados, recebidos), ["falta x-content-type-options"]);
  });

  it("acusa o valor diferente", () => {
    const recebidos = new Headers({
      "x-content-type-options": "nosniff",
      "permissions-policy": "camera=()",
    });
    assert.deepEqual(compararCabecalhos(esperados, recebidos), [
      "permissions-policy com outro valor",
    ]);
  });

  it("acusa o repetido, mesmo com vírgula no valor", () => {
    const recebidos = new Headers({ "x-content-type-options": "nosniff" });
    recebidos.append("permissions-policy", "camera=(), usb=()");
    recebidos.append("permissions-policy", "camera=(), usb=()");
    assert.deepEqual(compararCabecalhos(esperados, recebidos), [
      "permissions-policy repetido 2 vezes",
    ]);
  });
});

describe("semBlocoDaZona", () => {
  const ROBOTS = "User-agent: *\nAllow: /\n\nSitemap: https://conferencia.exemplo/sitemap.xml\n";

  it("tira o bloco da zona e as linhas em branco depois dele", () => {
    assert.equal(semBlocoDaZona(BLOCO_DA_ZONA + ROBOTS), ROBOTS);
  });

  it("deixa intacto o texto sem bloco", () => {
    assert.equal(semBlocoDaZona(ROBOTS), ROBOTS);
  });
});

// ---------------------------------------------------------------------------
// O BUSCAR DE VERDADE, NUM SERVIDOR LOCAL
// ---------------------------------------------------------------------------

describe("buscar", () => {
  const CONTEUDO = Buffer.from("conteúdo de teste da conferência, repetido. ".repeat(50));
  const CODIFICADOS = /** @type {Record<string, Buffer>} */ ({
    br: brotliCompressSync(CONTEUDO),
    gzip: gzipSync(CONTEUDO),
    zstd: zstdCompressSync(CONTEUDO),
  });

  const servidor = createServer((pedido, resposta) => {
    const [, rota = ""] = (pedido.url ?? "").split("/");
    if (rota === "volta") {
      resposta.writeHead(301, { location: "/destino" }).end();
      return;
    }
    if (rota === "repetido") {
      resposta.setHeader("x-a", ["1", "1"]);
      resposta.end();
      return;
    }
    const codificado = CODIFICADOS[rota];
    if (codificado === undefined) {
      resposta.end(CONTEUDO);
      return;
    }
    resposta.writeHead(200, { "content-encoding": rota }).end(codificado);
  });
  let raiz = "";

  before(async () => {
    await new Promise((pronto) => servidor.listen(0, "127.0.0.1", () => pronto(undefined)));
    const endereco = servidor.address();
    assert.ok(endereco !== null && typeof endereco === "object");
    raiz = `http://127.0.0.1:${endereco.port}/`;
  });

  after(() => {
    servidor.closeAllConnections();
    servidor.close();
  });

  for (const codificacao of ["br", "gzip", "zstd"]) {
    it(`devolve os bytes crus e os descomprimidos em ${codificacao}`, async () => {
      const resposta = await buscar(`${raiz}${codificacao}`);
      assert.equal(resposta.status, 200);
      assert.equal(resposta.cabecalhos.get("content-encoding"), codificacao);
      assert.deepEqual(Buffer.from(resposta.corpoCru), CODIFICADOS[codificacao]);
      assert.deepEqual(Buffer.from(resposta.corpo), CONTEUDO);
    });
  }

  it("sem compressão, os dois corpos são o mesmo conteúdo (controle)", async () => {
    const resposta = await buscar(`${raiz}texto`);
    assert.equal(resposta.cabecalhos.get("content-encoding"), null);
    assert.deepEqual(Buffer.from(resposta.corpoCru), CONTEUDO);
    assert.deepEqual(Buffer.from(resposta.corpo), CONTEUDO);
  });

  it("não segue o redirecionamento", async () => {
    const resposta = await buscar(`${raiz}volta`);
    assert.equal(resposta.status, 301);
    assert.equal(resposta.cabecalhos.get("location"), "/destino");
  });

  it("guarda o cabeçalho repetido como veio", async () => {
    const resposta = await buscar(`${raiz}repetido`);
    assert.equal(resposta.cabecalhos.get("x-a"), "1, 1");
  });

  it("rejeita quando a conexão é recusada", async () => {
    const fechado = createServer();
    await new Promise((pronto) => fechado.listen(0, "127.0.0.1", () => pronto(undefined)));
    const endereco = fechado.address();
    assert.ok(endereco !== null && typeof endereco === "object");
    await new Promise((pronto) => fechado.close(() => pronto(undefined)));
    await assert.rejects(buscar(`http://127.0.0.1:${endereco.port}/`), { code: "ECONNREFUSED" });
  });
});

// ---------------------------------------------------------------------------
// A CONFERÊNCIA, COM O BUSCAR MONTADO
// ---------------------------------------------------------------------------

describe("conferirHospedagem", () => {
  it("o site certo dá todas as verificações verdes (controle positivo)", async () => {
    const resultado = await conferir();
    assert.deepEqual(
      resultado.verificacoes.map(({ nome }) => nome),
      NOMES,
    );
    assert.deepEqual(vermelhas(resultado), []);
    assert.equal(resultado.ok, true);
    // As pré-condições: a 404 foi pedida, e o `http://` tentado uma vez, na raiz.
    assert.ok(resultado.pedidos.includes(`${ENDERECO}conferencia-caminho-inexistente/a/b`));
    assert.deepEqual(
      resultado.pedidos.filter((pedido) => new URL(pedido).protocol === "http:"),
      ["http://conferencia.exemplo/"],
    );
    assert.match(detalheDe(resultado, "6. Descoberta"), /robots\.txt com o bloco da zona/);
    assert.match(detalheDe(resultado, "8. http:// não é servido"), /^301 para https:/);
  });

  it("cada tokenizador mede exatamente os arquivos que o catálogo soma", async () => {
    const resultado = await conferir();
    for (const tokenizador of CATALOGO) {
      const arquivos = await arquivosDoTokenizador(pasta, tokenizador);
      let medido = 0;
      for (const arquivo of arquivos) {
        medido += emBrotli(/** @type {Buffer} */ (await lerDaPasta(arquivo))).length;
      }
      const detalhe = detalheDe(resultado, `5. Vocabulário ${tokenizador.id}`);
      assert.match(detalhe, new RegExp(`^${arquivos.length} arquivos; br: `));
      assert.ok(
        detalhe.includes(`br: ${medido.toLocaleString("pt-BR")} B`),
        `${detalhe} (medido ${medido})`,
      );
    }
  });

  it("o o200k_base soma o módulo do encoding e os 22 que ele importa", async () => {
    const tokenizador = /** @type {(typeof CATALOGO)[number]} */ (CATALOGO[0]);
    const arquivos = await arquivosDoTokenizador(pasta, tokenizador);
    assert.equal(arquivos.length, 23);
    assert.ok(arquivos.includes("vendor/gpt-tokenizer/esm/encoding/o200k_base.js"));
    assert.ok(arquivos.includes("vendor/gpt-tokenizer/esm/bpeRanks/o200k_base.js"));
  });

  /** @type {[string, Defeitos, string][]} */
  const DEFEITOS = [
    ["um script injetado no HTML", { scriptInjetado: true }, "1. Página inicial"],
    ["a 404 com status 200", { naoEncontradoCom200: true }, "3. Página 404"],
    [
      "um cabeçalho ausente na 404",
      { faltaNa404: "cross-origin-resource-policy" },
      "3. Página 404",
    ],
    ["o .mjs com tipo errado", { mjsComTipoErrado: true }, "4. Código"],
    ["o .css com tipo errado", { cssComTipoErrado: true }, "4. Código"],
    ["o 307 da página de licenças ausente", { licencasSem307: true }, "2. Página de licenças"],
    [
      "o 307 da página de licenças para outro caminho",
      { licencas307ParaOutro: true },
      "2. Página de licenças",
    ],
    [
      "um vocabulário sem compressão",
      { semCompressao: "vocabularios/qwen4/tokenizer.json" },
      "5. Vocabulário qwen4",
    ],
    // Uma linha a mais não leva o tamanho acima da margem, e o status 203 vem com o corpo
    // inteiro: só a comparação do corpo e a do status pegam cada um.
    [
      "um vocabulário com o corpo diferente",
      { corpoAlterado: "vocabularios/qwen4/tokenizer.json" },
      "5. Vocabulário qwen4",
    ],
    [
      "um vocabulário com status 203",
      { statusNoArquivo: "vocabularios/qwen4/tokenizer.json" },
      "5. Vocabulário qwen4",
    ],
    // Um módulo de 1,3 KB sem compressão não leva a soma acima da margem: só a exigência do
    // brotli em cada arquivo o pega.
    [
      "um módulo pequeno sem compressão",
      { semCompressao: "vendor/gpt-tokenizer/esm/encoding/o200k_base.js" },
      "5. Vocabulário o200k_base",
    ],
    ["o 200 no lugar do 304", { semRevalidacao: true }, "5. Revalidação"],
    ["o _headers público", { headersPublico: true }, "7. _headers não é público"],
    ["um Cache-Control próprio", { cacheProprio: true }, "1. Página inicial"],
    ["o robots.txt alterado", { robotsAlterado: true }, "6. Descoberta"],
    ["o sitemap.xml alterado", { corpoAlterado: "sitemap.xml" }, "6. Descoberta"],
    ["o security.txt alterado", { corpoAlterado: ".well-known/security.txt" }, "6. Descoberta"],
    [
      "o security.txt com status 203",
      { statusNoArquivo: ".well-known/security.txt" },
      "6. Descoberta",
    ],
    ["o http:// servido com 200", { httpCom200: true }, "8. http:// não é servido"],
    [
      "o http:// redirecionado para o próprio http://",
      { httpParaHttp: true },
      "8. http:// não é servido",
    ],
    [
      "o http:// redirecionado para outro host",
      { httpParaOutroHost: true },
      "8. http:// não é servido",
    ],
  ];

  /** @type {Promise<Awaited<ReturnType<typeof conferir>>> | undefined} */
  let controle;

  for (const [defeito, defeitos, nome] of DEFEITOS) {
    it(`${defeito} reprova só a verificação ${nome}`, async () => {
      const resultado = await conferir(defeitos);
      assert.deepEqual(vermelhas(resultado), [nome]);
      assert.equal(resultado.ok, false);
      // A falha diz só o que falhou: o resumo que a verificação dá quando passa ("corpo e
      // cabeçalhos iguais") não entra, para não contradizer o problema na mesma linha.
      controle ??= conferir({});
      const resumoDoControle = detalheDe(await controle, nome);
      const detalhe = detalheDe(resultado, nome);
      assert.ok(resumoDoControle !== "" && detalhe !== "", `${nome}: detalhe vazio`);
      assert.ok(!detalhe.includes(resumoDoControle), `${nome}: ${detalhe}`);
    });
  }

  it("o http:// que recusa a conexão passa, com o https:// no ar (controle)", async () => {
    const resultado = await conferir({ httpRecusado: true });
    assert.deepEqual(vermelhas(resultado), []);
    assert.match(detalheDe(resultado, "8. http:// não é servido"), /^conexão recusada/);
  });

  it("a recusa do http:// não conta quando o https:// também está fora do ar", async () => {
    const resultado = await conferir({ httpsForaDoAr: true });
    assert.deepEqual(vermelhas(resultado), NOMES);
    assert.equal(
      detalheDe(resultado, "8. http:// não é servido"),
      "nem o https:// abriu: a falha de conexão não prova a recusa",
    );
  });

  describe("a margem de 110% do catálogo", () => {
    /**
     * Um catálogo em que o `bytesDownload` do cl100k_base é o medido dividido pela proporção.
     *
     * @param {number} proporcao Quanto o medido fica acima do catálogo.
     * @returns {Promise<typeof CATALOGO>} O catálogo alterado.
     */
    const catalogoCom = async (proporcao) => {
      const alvo = /** @type {(typeof CATALOGO)[number]} */ (CATALOGO[1]);
      assert.equal(alvo.id, "cl100k_base");
      let medido = 0;
      for (const arquivo of await arquivosDoTokenizador(pasta, alvo)) {
        medido += emBrotli(/** @type {Buffer} */ (await lerDaPasta(arquivo))).length;
      }
      const bytesDownload = Math.round(medido / proporcao);
      return CATALOGO.map((item) => (item === alvo ? { ...item, bytesDownload } : item));
    };

    it("109% do catálogo passa (controle)", async () => {
      const resultado = await conferir({}, await catalogoCom(1.09));
      assert.deepEqual(vermelhas(resultado), []);
      assert.match(detalheDe(resultado, "5. Vocabulário cl100k_base"), /, 109,0% dos /);
    });

    it("111% do catálogo reprova só o tokenizador", async () => {
      const resultado = await conferir({}, await catalogoCom(1.11));
      assert.deepEqual(vermelhas(resultado), ["5. Vocabulário cl100k_base"]);
      // A medida vai na mensagem do problema, porque o resumo da verificação sai na falha.
      assert.match(
        detalheDe(resultado, "5. Vocabulário cl100k_base"),
        /^acima de 110% do catálogo: br: [\d.]+ B, 111,0% dos [\d.]+ B$/,
      );
    });
  });

  it("recusa a pasta sem o vendor/, antes de pedir qualquer coisa", async () => {
    const vazia = await mkdtemp(join(tmpdir(), "tokenometro-sem-vendor-"));
    try {
      const { buscar: buscarMontado, pedidos } = montarBuscar();
      await assert.rejects(
        conferirHospedagem({ endereco: ENDERECO, pasta: vazia, buscar: buscarMontado }),
        /Falta public\/vendor\/: rode `pnpm dependencias:copiar` antes\./,
      );
      assert.deepEqual(pedidos, []);
    } finally {
      await rm(vazia, { recursive: true, force: true });
    }
  });
});

describe("conferirComEspera", () => {
  /**
   * Um `buscar` que serve o site com defeito nas `fasesComDefeito` primeiras tentativas e o
   * site certo depois, como a borda que ainda serve a versão anterior. A fase avança na pausa.
   *
   * @param {number} fasesComDefeito Quantas tentativas recebem o site com defeito.
   * @param {Defeitos} [defeitos] O defeito delas.
   */
  const montarBorda = async (fasesComDefeito, defeitos = { scriptInjetado: true }) => {
    await lerDaPasta("_headers");
    const defeituoso = montarBuscar(defeitos).buscar;
    const certo = montarBuscar().buscar;
    let fase = 0;
    /** @type {number[]} */
    const pausas = [];
    /** @type {string[]} */
    const avisos = [];
    return {
      /** @type {Buscar} */
      buscar: (endereco, cabecalhos) =>
        (fase < fasesComDefeito ? defeituoso : certo)(endereco, cabecalhos),
      espera: {
        /** @param {number} ms */
        esperar: async (ms) => {
          pausas.push(ms);
          fase += 1;
        },
        /** @param {string} texto */
        aviso: (texto) => avisos.push(texto),
      },
      pausas,
      avisos,
    };
  };

  it("o site certo passa na primeira tentativa, sem pausa (controle positivo)", async () => {
    const borda = await montarBorda(0);
    const resultado = await conferirComEspera(
      { endereco: ENDERECO, pasta, buscar: borda.buscar },
      borda.espera,
    );

    assert.equal(resultado.ok, true);
    assert.equal(resultado.tentativa, 1);
    assert.deepEqual(borda.pausas, []);
    assert.deepEqual(borda.avisos, []);
  });

  it("a versão anterior nas duas primeiras tentativas passa na terceira", async () => {
    const borda = await montarBorda(2);
    const resultado = await conferirComEspera(
      { endereco: ENDERECO, pasta, buscar: borda.buscar },
      borda.espera,
    );

    assert.equal(resultado.ok, true);
    assert.equal(resultado.tentativa, 3);
    assert.equal(resultado.tentativas, TENTATIVAS);
    assert.deepEqual(borda.pausas, [PAUSA_ENTRE_TENTATIVAS_MS, PAUSA_ENTRE_TENTATIVAS_MS]);
    // Cada tentativa que falhou deixa a linha e a tabela dela: o detalhe da falha que a
    // tentativa seguinte resolveu só fica no log.
    assert.equal(borda.avisos.length, 4);
    for (const [indice, tentativa] of [1, 2].entries()) {
      assert.equal(
        borda.avisos[2 * indice],
        `Tentativa ${tentativa} de ${TENTATIVAS} falhou (1. Página inicial); de novo em 30 s.`,
      );
      const tabela = borda.avisos[2 * indice + 1] ?? "";
      assert.match(tabela, /^## Conferência da hospedagem\n/);
      assert.match(tabela, /\n\| 1\. Página inicial \| falhou \| index\.html: corpo diferente/);
    }
  });

  it("um defeito que não passa reprova depois de todas as tentativas", async () => {
    const borda = await montarBorda(Number.POSITIVE_INFINITY);
    const resultado = await conferirComEspera(
      { endereco: ENDERECO, pasta, buscar: borda.buscar },
      borda.espera,
    );

    assert.equal(resultado.ok, false);
    assert.equal(resultado.tentativa, TENTATIVAS);
    assert.deepEqual(vermelhas(resultado), ["1. Página inicial"]);
    assert.equal(borda.pausas.length, TENTATIVAS - 1);
  });

  it("a pasta sem o vendor/ falha na hora, sem repetir", async () => {
    const vazia = await mkdtemp(join(tmpdir(), "tokenometro-sem-vendor-"));
    try {
      const borda = await montarBorda(0);
      await assert.rejects(
        conferirComEspera({ endereco: ENDERECO, pasta: vazia, buscar: borda.buscar }, borda.espera),
        /Falta public\/vendor\//,
      );
      assert.deepEqual(borda.pausas, []);
    } finally {
      await rm(vazia, { recursive: true, force: true });
    }
  });
});

// ---------------------------------------------------------------------------
// SAÍDA E ENDEREÇO
// ---------------------------------------------------------------------------

describe("formatarTabela", () => {
  it("uma linha por verificação, com a barra do detalhe escapada", () => {
    const tabela = formatarTabela({
      ok: false,
      verificacoes: [
        { nome: "1. Página inicial", ok: true, detalhe: "200" },
        { nome: "7. _headers não é público", ok: false, detalhe: "a | b\nc \\| d" },
      ],
    });
    assert.equal(
      tabela,
      [
        "## Conferência da hospedagem",
        "",
        "1 de 2 verificações falharam.",
        "",
        "| Verificação | Resultado | Detalhe |",
        "| --- | --- | --- |",
        "| 1. Página inicial | ok | 200 |",
        "| 7. _headers não é público | falhou | a \\| b c \\\\\\| d |",
      ].join("\n"),
    );
  });

  it("diz quando todas passaram", () => {
    const tabela = formatarTabela({
      ok: true,
      verificacoes: [{ nome: "a", ok: true, detalhe: "" }],
    });
    assert.match(tabela, /\nTodas as 1 verificações passaram\.\n/);
  });

  it("diz a tentativa só quando houve mais de uma", () => {
    const verificacoes = [{ nome: "a", ok: true, detalhe: "" }];
    const naPrimeira = formatarTabela({ ok: true, verificacoes, tentativa: 1, tentativas: 4 });
    const naSegunda = formatarTabela({ ok: true, verificacoes, tentativa: 2, tentativas: 4 });
    const emTodas = formatarTabela({
      ok: false,
      verificacoes: [{ nome: "a", ok: false, detalhe: "x" }],
      tentativa: 4,
      tentativas: 4,
    });

    assert.doesNotMatch(naPrimeira, /tentativa/);
    assert.match(naSegunda, /passaram\.\n\nPassou na tentativa 2 de 4\.\n\n\| Verificação/);
    assert.match(emTodas, /falharam\.\n\nFalhou nas 4 tentativas\.\n\n\| Verificação/);
  });
});

describe("publicarResultado", () => {
  const FALHOU = { ok: false, verificacoes: [{ nome: "a", ok: false, detalhe: "x" }] };
  const PASSOU = { ok: true, verificacoes: [{ nome: "a", ok: true, detalhe: "" }] };

  it("sem resumo do run, escreve no terminal e sai com 1 na falha", async () => {
    /** @type {string[]} */
    const escritos = [];
    const codigo = await publicarResultado(FALHOU, { terminal: (texto) => escritos.push(texto) });
    assert.equal(codigo, 1);
    assert.deepEqual(escritos, [formatarTabela(FALHOU)]);
  });

  // O terminal é o log do passo, que fica legível onde o resumo do run não chega.
  it("com o resumo do run, grava a tabela nele e também no terminal, e sai com 0", async () => {
    const pastaDoResumo = await mkdtemp(join(tmpdir(), "tokenometro-resumo-"));
    try {
      const resumo = join(pastaDoResumo, "resumo.md");
      await writeFile(resumo, "antes\n");
      /** @type {string[]} */
      const escritos = [];
      const codigo = await publicarResultado(PASSOU, {
        resumo,
        terminal: (texto) => escritos.push(texto),
      });
      assert.equal(codigo, 0);
      assert.deepEqual(escritos, [formatarTabela(PASSOU)]);
      assert.equal(await readFile(resumo, "utf8"), `antes\n${formatarTabela(PASSOU)}\n`);
    } finally {
      await rm(pastaDoResumo, { recursive: true, force: true });
    }
  });
});

describe("lerEndereco", () => {
  it("monta o endereço da rota do wrangler.json", async () => {
    const raiz = await mkdtemp(join(tmpdir(), "tokenometro-rota-"));
    try {
      const rota = { routes: [{ pattern: "rota.exemplo", custom_domain: true }] };
      await writeFile(join(raiz, "wrangler.json"), JSON.stringify(rota));
      assert.equal(await lerEndereco(raiz), "https://rota.exemplo/");
    } finally {
      await rm(raiz, { recursive: true, force: true });
    }
  });

  it("recusa o wrangler.json sem rota", async () => {
    const raiz = await mkdtemp(join(tmpdir(), "tokenometro-rota-"));
    try {
      await writeFile(join(raiz, "wrangler.json"), JSON.stringify({ name: "x" }));
      await assert.rejects(lerEndereco(raiz), /não tem rota/);
    } finally {
      await rm(raiz, { recursive: true, force: true });
    }
  });
});
