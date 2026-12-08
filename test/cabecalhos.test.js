/**
 * @file Testes de `public/_headers`, os cabeçalhos de segurança de todas as respostas do site
 * (RF-03 e RF-04 da spec 002; ADR-4 e ADR-5).
 *
 * Sem rede: lê o arquivo como texto. A CSP do cabeçalho tem de ser a da `<meta>` do `index.html`
 * mais `frame-ancestors 'none'`, e a `<meta>` de nenhuma página pode ser mais frouxa que ela. O
 * HSTS não alcança os outros endereços da zona, e nenhum arquivo ganha cache próprio. Que a
 * plataforma de fato aplique o arquivo, inclusive na 404, é conferido depois do deploy.
 */

// @ts-check

import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { describe, it } from "node:test";

import { parseHTML } from "linkedom";

// ---------------------------------------------------------------------------
// APOIO
// ---------------------------------------------------------------------------

const PUBLIC = new URL("../public/", import.meta.url);

/**
 * Lê as regras de um arquivo `_headers`: o caminho sem recuo, os cabeçalhos recuados embaixo
 * dele. Linha começada por `#` é comentário, e linha em branco separa as regras.
 *
 * @param {string} texto O conteúdo do arquivo.
 * @returns {Map<string, Map<string, string>>} Caminho → nome do cabeçalho (minúsculo) → valor.
 * @throws {Error} Se um cabeçalho aparece antes de qualquer caminho ou se repete na regra.
 */
const lerRegras = (texto) => {
  /** @type {Map<string, Map<string, string>>} */
  const regras = new Map();
  /** @type {Map<string, string> | undefined} */
  let atual;
  for (const linha of texto.split(/\r?\n/)) {
    if (linha.trim() === "" || linha.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(linha)) {
      atual = new Map();
      regras.set(linha.trim(), atual);
      continue;
    }
    if (atual === undefined) throw new Error(`cabeçalho fora de regra: ${linha.trim()}`);
    const separador = linha.indexOf(":");
    const nome = linha.slice(0, separador).trim().toLowerCase();
    if (atual.has(nome)) throw new Error(`cabeçalho repetido: ${nome}`);
    atual.set(nome, linha.slice(separador + 1).trim());
  }
  return regras;
};

/**
 * Lê a CSP da `<meta http-equiv>` de uma página.
 *
 * @param {string} html O HTML.
 * @returns {string} O conteúdo da `<meta>`, com os espaços normalizados.
 */
const cspDaMeta = (html) => {
  const conteudo = parseHTML(html)
    .document.querySelector('meta[http-equiv="Content-Security-Policy"]')
    ?.getAttribute("content");
  assert.ok(conteudo, "a página não tem <meta> de CSP");
  return conteudo.replace(/\s+/g, " ").trim();
};

/**
 * Separa uma CSP em diretivas.
 *
 * @param {string} csp A política.
 * @returns {Map<string, string[]>} Diretiva → fontes.
 */
const diretivas = (csp) =>
  new Map(
    csp
      .split(";")
      .map((parte) => parte.trim().split(/\s+/))
      .filter((partes) => partes[0] !== "")
      .map(([nome, ...fontes]) => [/** @type {string} */ (nome), fontes]),
  );

// As diretivas de busca, que herdam do `default-src` quando faltam. As outras (`base-uri`,
// `form-action`) não herdam: faltar é liberar tudo.
const DE_BUSCA = new Set([
  "child-src",
  "connect-src",
  "font-src",
  "frame-src",
  "img-src",
  "manifest-src",
  "media-src",
  "object-src",
  "script-src",
  "style-src",
  "worker-src",
]);

/**
 * Diz o que uma diretiva permite numa política, contando a herança.
 *
 * @param {Map<string, string[]>} politica As diretivas.
 * @param {string} nome A diretiva.
 * @returns {Set<string> | null} As fontes permitidas (vazio com `'none'`), ou `null` se tudo é
 *   permitido.
 */
const efetivo = (politica, nome) => {
  const fontes = politica.get(nome);
  if (fontes !== undefined) return new Set(fontes.filter((fonte) => fonte !== "'none'"));
  // O `worker-src` herda do `script-src` antes do `default-src`.
  if (nome === "worker-src" && politica.has("script-src")) return efetivo(politica, "script-src");
  if (DE_BUSCA.has(nome)) return efetivo(politica, "default-src");
  return null;
};

/**
 * Lista as diretivas em que a `<meta>` de uma página permite mais que o cabeçalho.
 *
 * @param {string} meta A CSP da `<meta>`.
 * @param {string} cabecalho A CSP do cabeçalho.
 * @returns {string[]} As diretivas mais frouxas na `<meta>`; vazia se ela é igual ou mais
 *   estrita.
 */
const maisFrouxas = (meta, cabecalho) => {
  const daMeta = diretivas(meta);
  const doCabecalho = diretivas(cabecalho);
  // A `<meta>` não aceita `frame-ancestors`: essa fica só no cabeçalho.
  const nomes = new Set([...daMeta.keys(), ...doCabecalho.keys(), "default-src"]);
  nomes.delete("frame-ancestors");
  return [...nomes].filter((nome) => {
    const permitido = efetivo(doCabecalho, nome);
    if (permitido === null) return false;
    const pedido = efetivo(daMeta, nome);
    return pedido === null || [...pedido].some((fonte) => !permitido.has(fonte));
  });
};

const texto = await readFile(new URL("_headers", PUBLIC), "utf8");
const regras = lerRegras(texto);
const gerais = regras.get("/*") ?? new Map();
const csp = gerais.get("content-security-policy") ?? "";
const paginas = await Promise.all(
  (await readdir(PUBLIC))
    .filter((nome) => nome.endsWith(".html"))
    .map(async (nome) => ({ nome, html: await readFile(new URL(nome, PUBLIC), "utf8") })),
);

// ---------------------------------------------------------------------------
// CONTROLES
// ---------------------------------------------------------------------------

describe("conferência de cabeçalhos (controles)", () => {
  it("lê as regras, ignora o comentário e recusa o cabeçalho repetido", () => {
    const lidas = lerRegras("# nota\n/*\n  X-A: 1\n\n/b/*\n  X-B: 2: 3\n");

    assert.deepEqual(
      [...lidas].map(([caminho, cabecalhos]) => [caminho, [...cabecalhos]]),
      [
        ["/*", [["x-a", "1"]]],
        ["/b/*", [["x-b", "2: 3"]]],
      ],
    );
    assert.throws(() => lerRegras("/*\n  X-A: 1\n  x-a: 2\n"), /repetido/);
  });

  it("acusa a <meta> que libera uma fonte a mais ou omite uma diretiva sem herança", () => {
    const cabecalho = "default-src 'none'; img-src 'self'; base-uri 'none'";

    assert.deepEqual(
      maisFrouxas("default-src 'none'; img-src 'self' https://x.example", cabecalho),
      ["img-src", "base-uri"],
    );
    assert.deepEqual(maisFrouxas("img-src 'self'; base-uri 'none'", cabecalho), ["default-src"]);
  });

  it("aceita a <meta> igual ou mais estrita que o cabeçalho", () => {
    const cabecalho = "default-src 'none'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'";

    assert.deepEqual(
      maisFrouxas("default-src 'none'; img-src 'self'; base-uri 'none'", cabecalho),
      [],
    );
    assert.deepEqual(maisFrouxas("default-src 'none'; base-uri 'none'", cabecalho), []);
  });
});

// ---------------------------------------------------------------------------
// CABEÇALHOS DE SEGURANÇA
// ---------------------------------------------------------------------------

describe("_headers: regra /*", () => {
  it("é a única regra, e vale para páginas, código, vocabulários e a 404 (RF-03)", () => {
    assert.deepEqual([...regras.keys()], ["/*"]);
  });

  it("traz os sete cabeçalhos de segurança, e só eles (RF-03)", () => {
    assert.deepEqual(
      [...gerais.keys()].sort(),
      [
        "content-security-policy",
        "cross-origin-opener-policy",
        "cross-origin-resource-policy",
        "permissions-policy",
        "referrer-policy",
        "strict-transport-security",
        "x-content-type-options",
      ].sort(),
    );
  });

  it("usa os valores decididos para os cabeçalhos simples (ADR-4)", () => {
    assert.equal(gerais.get("x-content-type-options"), "nosniff");
    assert.equal(gerais.get("referrer-policy"), "no-referrer");
    assert.equal(gerais.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(gerais.get("cross-origin-resource-policy"), "same-origin");
  });

  it("desliga os recursos que a página não usa", () => {
    // O valor inteiro: tirar um recurso da lista, ou trocar `()` por `(self)`, muda o valor.
    assert.equal(
      gerais.get("permissions-policy"),
      [
        "camera=()",
        "microphone=()",
        "geolocation=()",
        "payment=()",
        "usb=()",
        "bluetooth=()",
        "serial=()",
        "accelerometer=()",
        "gyroscope=()",
        "magnetometer=()",
        "interest-cohort=()",
      ].join(", "),
    );
  });

  it("manda o HSTS por um ano, sem includeSubDomains e sem preload (ADR-4)", () => {
    const hsts = gerais.get("strict-transport-security") ?? "";

    assert.equal(hsts, "max-age=31536000");
    assert.doesNotMatch(hsts, /includesubdomains|preload/i);
  });
});

// ---------------------------------------------------------------------------
// CSP
// ---------------------------------------------------------------------------

describe("_headers: Content-Security-Policy", () => {
  it("repete a <meta> do index.html e acrescenta frame-ancestors 'none' (RF-03)", () => {
    const index = paginas.find(({ nome }) => nome === "index.html");

    assert.equal(csp, `${cspDaMeta(index?.html ?? "")}; frame-ancestors 'none'`);
  });

  it("nenhuma <meta> de public/*.html é mais frouxa que o cabeçalho (RF-03)", () => {
    assert.ok(paginas.length >= 3);
    for (const { nome, html } of paginas) {
      assert.deepEqual(maisFrouxas(cspDaMeta(html), csp), [], nome);
    }
  });

  it("não tem unsafe-*, no cabeçalho nem nas <meta>", () => {
    for (const politica of [csp, ...paginas.map(({ html }) => cspDaMeta(html))]) {
      assert.doesNotMatch(politica, /unsafe-/);
    }
  });
});

// ---------------------------------------------------------------------------
// CACHE E LIMITES DA PLATAFORMA
// ---------------------------------------------------------------------------

describe("_headers: cache e limites", () => {
  it("não define Cache-Control: todo arquivo revalida, com o padrão da plataforma (RF-04)", () => {
    for (const [caminho, cabecalhos] of regras) {
      assert.equal(cabecalhos.has("cache-control"), false, caminho);
    }
  });

  it("respeita os limites da plataforma: 100 regras e 2.000 caracteres por linha", () => {
    assert.ok(regras.size <= 100, `${regras.size} regras`);
    for (const linha of texto.split(/\r?\n/)) {
      assert.ok(linha.length <= 2000, `linha de ${linha.length} caracteres`);
    }
  });
});
