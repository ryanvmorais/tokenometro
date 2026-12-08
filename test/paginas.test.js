/**
 * @file Testes das páginas servidas (`public/*.html` e a folha de estilos).
 *
 * Cada página declara a CSP do design numa `<meta>` (ADR-8) e não carrega nada de fora do
 * próprio site (RNF-01, RNF-02): script, folha, fonte, imagem ou qualquer outro recurso. Os links
 * (`<a href>`) ficam de fora da conferência: são navegação, que o visitante escolhe, e não
 * carregamento. Nada de script ou estilo inline, que a CSP barraria. O controle positivo é um
 * HTML montado com um endereço de fora, que a conferência precisa reprovar.
 */

// @ts-check

import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { parseHTML } from "linkedom";

import { EXEMPLOS } from "../public/js/exemplos.js";
import { DEPENDENCIAS } from "../scripts/copiar-dependencias.mjs";

const PUBLIC = new URL("../public/", import.meta.url);

// A política da seção Interfaces do design, igual nas duas páginas.
const CSP =
  "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; font-src 'self'; " +
  "img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";

// Os atributos que fazem o navegador buscar algo. O `href` do `<a>` não entra: é navegação.
/** @type {readonly [string, string][]} */
const CARREGAM = [
  ["script", "src"],
  ["link", "href"],
  ["img", "src"],
  ["img", "srcset"],
  ["source", "src"],
  ["source", "srcset"],
  ["iframe", "src"],
  ["video", "src"],
  ["video", "poster"],
  ["audio", "src"],
  ["object", "data"],
  ["embed", "src"],
  ["track", "src"],
  ["form", "action"],
  ["use", "href"],
  ["image", "href"],
];

/**
 * Diz se um endereço é um caminho relativo dentro do site, sem esquema e sem host.
 *
 * @param {string} endereco O endereço lido do HTML ou do CSS.
 * @returns {boolean} `true` se o navegador o busca na própria origem.
 */
const ehDoProprioSite = (endereco) => {
  const limpo = endereco.trim();
  return !/^[a-z][a-z\d+.-]*:/i.test(limpo) && !limpo.startsWith("//") && !limpo.startsWith("\\");
};

/**
 * Lista o que uma página carrega de fora do site, e o que ela tem inline.
 *
 * @param {string} html O HTML da página.
 * @returns {string[]} Uma descrição de cada problema; vazia se a página está limpa.
 */
const conferirHtml = (html) => {
  const { document } = parseHTML(html);
  /** @type {string[]} */
  const problemas = [];

  for (const [etiqueta, atributo] of CARREGAM) {
    for (const elemento of document.querySelectorAll(`${etiqueta}[${atributo}]`)) {
      const valor = elemento.getAttribute(atributo) ?? "";
      // O `srcset` traz vários endereços, cada um seguido do tamanho.
      const enderecos =
        atributo === "srcset"
          ? valor.split(",").map((parte) => parte.trim().split(/\s+/)[0])
          : [valor];
      for (const endereco of enderecos) {
        if (!ehDoProprioSite(endereco ?? ""))
          problemas.push(`${etiqueta}[${atributo}]: ${endereco}`);
      }
    }
  }
  for (const elemento of document.querySelectorAll("script:not([src])")) {
    if ((elemento.textContent ?? "").trim() !== "") problemas.push("script inline");
  }
  if (document.querySelector("style") !== null) problemas.push("<style> inline");
  if (document.querySelector("[style]") !== null) problemas.push("atributo style");
  return problemas;
};

/**
 * Lista os endereços de uma folha de estilos que vêm de fora do site.
 *
 * @param {string} css O texto da folha.
 * @returns {string[]} Os endereços de fora.
 */
const conferirCss = (css) => {
  const enderecos = [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map(
    (achado) => achado[1] ?? "",
  );
  const importados = [...css.matchAll(/@import\s+["']([^"']+)["']/g)].map(
    (achado) => achado[1] ?? "",
  );
  return [...enderecos, ...importados].filter((endereco) => !ehDoProprioSite(endereco));
};

/**
 * Lê a CSP declarada numa página.
 *
 * @param {string} html O HTML.
 * @returns {string | null} O conteúdo da `<meta>`, ou `null` se ela não existe.
 */
const lerCsp = (html) =>
  parseHTML(html)
    .document.querySelector('meta[http-equiv="Content-Security-Policy"]')
    ?.getAttribute("content") ?? null;

describe("conferência de páginas (controles)", () => {
  it("reprova um HTML montado com endereços de fora", () => {
    const html = `<!doctype html><html><head>
      <link rel="stylesheet" href="https://fonts.example/css">
      <script src="//cdn.example/x.js"></script></head>
      <body><img src="x.png" srcset="a.png 1x, https://img.example/b.png 2x">
      <a href="https://example.com/">navegação, permitida</a></body></html>`;

    assert.deepEqual(conferirHtml(html), [
      "script[src]: //cdn.example/x.js",
      "link[href]: https://fonts.example/css",
      "img[srcset]: https://img.example/b.png",
    ]);
  });

  it("reprova script, estilo e atributo style inline", () => {
    const html =
      "<!doctype html><html><head><style>a{}</style><script>1</script></head>" +
      '<body><p style="color:red">x</p></body></html>';

    assert.deepEqual(conferirHtml(html), ["script inline", "<style> inline", "atributo style"]);
  });

  it("reprova uma folha com fonte de fora", () => {
    assert.deepEqual(
      conferirCss(
        '@import "https://fonts.example/a.css"; a { background: url(../img/x.png) }' +
          '@font-face { src: url("https://fonts.example/f.woff2") }',
      ),
      ["https://fonts.example/f.woff2", "https://fonts.example/a.css"],
    );
  });
});

describe("index.html", async () => {
  const html = await readFile(new URL("index.html", PUBLIC), "utf8");

  it("declara a CSP do design", () => {
    assert.equal(lerCsp(html)?.replace(/\s+/g, " ").trim(), CSP);
  });

  it("não carrega nada de fora do site, nem tem script ou estilo inline", () => {
    assert.deepEqual(conferirHtml(html), []);
  });

  it("o que ela carrega existe em public/", async () => {
    const { document } = parseHTML(html);
    const locais = [
      ...[...document.querySelectorAll("script[src]")].map((el) => el.getAttribute("src")),
      ...[...document.querySelectorAll("link[href]")].map((el) => el.getAttribute("href")),
    ];
    assert.ok(locais.length >= 2);
    for (const local of locais) await access(new URL(local ?? "", PUBLIC));
  });

  it("os links que abrem em nova aba levam rel=noopener e o aviso para o leitor de tela", () => {
    const { document } = parseHTML(html);
    const externos = [...document.querySelectorAll('a[target="_blank"]')];

    assert.ok(externos.length > 0);
    for (const link of externos) {
      assert.match(link.getAttribute("rel") ?? "", /\bnoopener\b/, link.textContent ?? "");
      assert.equal(link.querySelector(".so-leitor")?.textContent, " (abre em nova aba)");
    }
  });

  it("um botão por exemplo, na ordem de js/exemplos.js, com o id e o nome dele (RF-11)", () => {
    const { document } = parseHTML(html);
    const botoes = [...document.querySelectorAll(".botoes-exemplo .botao")].map((botao) => [
      botao.getAttribute("data-exemplo"),
      botao.textContent?.trim(),
      botao.getAttribute("aria-pressed"),
    ]);

    assert.deepEqual(
      botoes,
      EXEMPLOS.map((exemplo) => [exemplo.id, exemplo.nome, "false"]),
    );
  });
});

describe("css/pagina.css", async () => {
  const css = await readFile(new URL("css/pagina.css", PUBLIC), "utf8");

  it("não busca nada de fora do site", () => {
    assert.deepEqual(conferirCss(css), []);
  });

  it("cada fonte que a folha pede chega a vendor/ pela cópia das dependências", () => {
    const fontes = [...css.matchAll(/url\("\.\.\/vendor\/(@[^/]+\/[^/]+)\/([^"]+)"\)/g)];

    assert.equal(fontes.length, 4);
    for (const [, pacote, arquivo] of fontes) {
      const dependencia = DEPENDENCIAS.find((item) => item.pacote === pacote);
      assert.ok(dependencia?.extras.includes(arquivo ?? ""), `${pacote}/${arquivo}`);
    }
  });
});
