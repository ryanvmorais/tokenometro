/**
 * @file Testes da descoberta e da prévia: `canonical`, `og:url`, `og:image`, `robots.txt`,
 * `sitemap.xml`, `security.txt` e o endereço que o Lighthouse de produção mede (RF-10 da spec
 * 002; ADR-2 e ADR-10).
 *
 * O endereço público tem uma fonte só, a rota do `wrangler.json`. `public/` é estático e não pode
 * lê-lo, então os arquivos repetem o texto e estes testes fazem a ligação: mudou a rota, cada
 * arquivo que a repete reprova aqui.
 */

// @ts-check

import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { parseHTML } from "linkedom";

// ---------------------------------------------------------------------------
// APOIO
// ---------------------------------------------------------------------------

const RAIZ = new URL("../", import.meta.url);
const PUBLIC = new URL("public/", RAIZ);

/**
 * Lê um arquivo de texto do repositório.
 *
 * @param {string} caminho Caminho relativo à raiz.
 * @returns {Promise<string>} O conteúdo.
 */
const ler = (caminho) => readFile(new URL(caminho, RAIZ), "utf8");

// O endereço público, com `https://` e a barra final, montado da rota do `wrangler.json`.
const { routes } = JSON.parse(await ler("wrangler.json"));
const ENDERECO = `https://${routes[0].pattern}/`;

// As páginas indexáveis e o endereço final de cada uma: a de licenças fica em `/licencas`, o
// destino do 307 de `/licencas.html` (ADR-3).
const PAGINAS = [
  { arquivo: "public/index.html", endereco: ENDERECO },
  { arquivo: "public/licencas.html", endereco: `${ENDERECO}licencas` },
];

// O `Expires` do security.txt é obrigatório (RFC 9116, seção 2.5.5) e vence. Este prazo deixa o
// portão vermelho um mês antes, com tempo de renovar antes de o arquivo valer como vencido. Por
// isso o teste lê o relógio de verdade: acusar o vencimento é o trabalho dele.
const AVISO_EXPIRES_DIAS = 30;
// A RFC recomenda um `Expires` a menos de um ano; o dia a mais cobre a renovação no dia exato.
const MAXIMO_EXPIRES_DIAS = 366;
const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Lê o documento de uma página.
 *
 * @param {string} arquivo Caminho relativo à raiz.
 * @returns {Promise<Document>} O documento.
 */
const documentoDe = async (arquivo) => parseHTML(await ler(arquivo)).document;

/**
 * Confere se um XML é bem formado do jeito mais simples que pega o erro comum de escrita à mão:
 * a declaração no começo, cada etiqueta fechada na ordem em que abriu, e um elemento raiz só.
 *
 * @param {string} xml O texto.
 * @returns {string[]} Os problemas achados; vazia se ele é bem formado.
 */
const problemasDoXml = (xml) => {
  /** @type {string[]} */
  const problemas = [];
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')) problemas.push("declaração");
  /** @type {string[]} */
  const abertas = [];
  let raizes = 0;
  for (const [, fecha, nome, autoFechada] of xml.matchAll(
    /<(\/?)([a-zA-Z][\w:.-]*)[^>]*?(\/?)>/g,
  )) {
    if (fecha) {
      const esperada = abertas.pop();
      if (esperada !== nome) problemas.push(`</${nome}> fecha <${esperada ?? "nada"}>`);
    } else if (!autoFechada) {
      if (abertas.length === 0) raizes += 1;
      abertas.push(nome ?? "");
    }
  }
  for (const nome of abertas) problemas.push(`<${nome}> sem fechar`);
  if (raizes !== 1) problemas.push(`${raizes} elementos raiz`);
  return problemas;
};

// ---------------------------------------------------------------------------
// CONTROLES
// ---------------------------------------------------------------------------

describe("conferência do XML (controles)", () => {
  const declaracao = '<?xml version="1.0" encoding="UTF-8"?>\n';

  it("aceita um XML bem formado", () => {
    assert.deepEqual(problemasDoXml(`${declaracao}<a><b>x</b><c/></a>\n`), []);
  });

  it("reprova a etiqueta sem fechar, a fechada fora de ordem e a declaração ausente", () => {
    assert.deepEqual(problemasDoXml(`${declaracao}<a><b>x</a>`), [
      "</a> fecha <b>",
      "<a> sem fechar",
    ]);
    assert.deepEqual(problemasDoXml("<a></a><b></b>"), ["declaração", "2 elementos raiz"]);
  });
});

// ---------------------------------------------------------------------------
// TESTES
// ---------------------------------------------------------------------------

describe("canonical", () => {
  for (const { arquivo, endereco } of PAGINAS) {
    it(`${arquivo} aponta para o próprio endereço, a partir da rota`, async () => {
      const canonicos = [...(await documentoDe(arquivo)).querySelectorAll('link[rel="canonical"]')];

      assert.deepEqual(
        canonicos.map((link) => link.getAttribute("href")),
        [endereco],
      );
    });
  }

  it("a 404.html não tem canonical: ela responde em qualquer endereço", async () => {
    assert.equal((await documentoDe("public/404.html")).querySelector('[rel="canonical"]'), null);
  });
});

describe("prévia ao compartilhar", async () => {
  const documento = await documentoDe("public/index.html");
  /**
   * @param {string} nome A propriedade Open Graph.
   * @returns {string} O conteúdo da `<meta>`, ou `""` se ela falta.
   */
  const meta = (nome) =>
    documento.querySelector(`meta[property="${nome}"]`)?.getAttribute("content") ?? "";

  it("og:url é o endereço da rota", () => {
    assert.equal(meta("og:url"), ENDERECO);
  });

  it("og:image é absoluto, na origem da rota, e aponta para um arquivo de public/", async () => {
    const imagem = new URL(meta("og:image"));

    assert.equal(meta("og:image").startsWith(ENDERECO), true, meta("og:image"));
    await access(new URL(`.${imagem.pathname}`, PUBLIC));
  });
});

describe("robots.txt", () => {
  it("libera tudo e aponta para o sitemap do endereço da rota, e só", async () => {
    // O arquivo inteiro: um `Disallow: /` a mais tiraria o site da busca com o `Allow` ainda lá.
    assert.equal(
      await ler("public/robots.txt"),
      `User-agent: *\nAllow: /\n\nSitemap: ${ENDERECO}sitemap.xml\n`,
    );
  });
});

describe("security.txt", async () => {
  const campos = (await ler("public/.well-known/security.txt"))
    .split("\n")
    .filter((linha) => linha !== "" && !linha.startsWith("#"));
  const expires = campos.filter((linha) => linha.startsWith("Expires: "));

  it("traz o aviso privado, a política e o Canonical do endereço da rota, e só", () => {
    // Os campos inteiros, na ordem: um segundo `Contact` levaria o relato para outro lugar.
    assert.deepEqual(
      campos.map((linha) => (linha.startsWith("Expires: ") ? "Expires: (data)" : linha)),
      [
        "Contact: https://github.com/ryanvmorais/tokenometro/security/advisories/new",
        "Expires: (data)",
        "Preferred-Languages: pt, en",
        `Canonical: ${ENDERECO}.well-known/security.txt`,
        "Policy: https://github.com/ryanvmorais/tokenometro/blob/main/SECURITY.md",
      ],
    );
  });

  it(`o Expires vale por mais ${AVISO_EXPIRES_DIAS} dias e por menos de um ano`, () => {
    assert.equal(expires.length, 1);
    const data = expires[0]?.slice("Expires: ".length) ?? "";
    assert.match(data, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    const restam = (Date.parse(data) - Date.now()) / DIA_MS;

    assert.ok(restam > AVISO_EXPIRES_DIAS, `o Expires vence em ${Math.floor(restam)} dias: renove`);
    assert.ok(restam < MAXIMO_EXPIRES_DIAS, `o Expires está a ${Math.ceil(restam)} dias`);
  });
});

describe("limites do Lighthouse de produção", () => {
  for (const forma of ["mobile", "desktop"]) {
    it(`producao-${forma}.json mede o endereço da rota, e só ele`, async () => {
      const { ci } = JSON.parse(await ler(`.github/lighthouse/producao-${forma}.json`));

      assert.deepEqual(ci.collect.url, [ENDERECO]);
    });
  }
});

describe("sitemap.xml", async () => {
  const xml = await ler("public/sitemap.xml");
  const enderecos = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((achado) => achado[1]);

  it("é bem formado, no namespace do sitemaps.org, sem lastmod", () => {
    assert.deepEqual(problemasDoXml(xml), []);
    assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    assert.equal(xml.match(/<url>/g)?.length, enderecos.length);
    assert.doesNotMatch(xml, /lastmod/);
  });

  it("lista as duas páginas, nos endereços dos canonical, e não a 404", () => {
    assert.deepEqual(
      enderecos,
      PAGINAS.map(({ endereco }) => endereco),
    );
  });
});
