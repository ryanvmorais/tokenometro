/**
 * @file Testes das páginas servidas (`public/*.html` e a folha de estilos).
 *
 * Cada página declara a CSP do design numa `<meta>` (ADR-8) e não carrega nada de fora do
 * próprio site (RNF-01, RNF-02): script, folha, fonte, imagem ou qualquer outro recurso. Os links
 * (`<a href>`) ficam de fora da conferência: são navegação, que o visitante escolhe, e não
 * carregamento. Nada de script ou estilo inline, que a CSP barraria. O controle positivo é um
 * HTML montado com um endereço de fora, que a conferência precisa reprovar. A única exceção é o
 * `<link rel="canonical">` com o endereço da rota do `wrangler.json` (ADR-10 da spec 002), que não
 * carrega nada; um `canonical` com outro endereço, ou outro `<link>` com o da rota, reprova.
 *
 * Na página de licenças (RF-12), cada texto é conferido contra o arquivo que a seção aponta, e
 * as versões e os commits citados, contra o `package.json` e a tabela dos vocabulários: subir uma
 * dependência ou trocar um vocabulário sem atualizar a página reprova aqui.
 *
 * As três páginas têm o mesmo cabeçalho, com a navegação em linha e o menu do celular, e cada
 * âncora leva a um elemento que existe na página de destino (spec 003, RF-11). Todo link para fora
 * do site abre em nova aba, com `noopener` e o aviso para o leitor de tela (RF-12). Na principal,
 * os quatro passos de "Como funciona", as garantias e o rodapé seguem o design (RF-08 a RF-10), e
 * o aviso de marcas cita as empresas do catálogo e a Anthropic. O Claude tem uma seção própria,
 * logo abaixo da tabela dos carregados, com a explicação em três itens e o quadro (adendo da 001,
 * parte 2). O texto de cada passo e de cada garantia é conferido inteiro (adendo da 001, parte 3):
 * o limite vem do `LIMITE`, o passo 4 e a segunda garantia levam à seção do Claude, e "O que ele
 * não garante" acompanha a medição gravada, a data e a margem (RF-05, RF-28, RF-29). A folha põe a
 * seção do Claude nas duas grades e o apoio da tabela embaixo do título.
 *
 * A 404 aparece em qualquer endereço, então tudo o que ela carrega e cada link do site partem da
 * raiz. Os ícones e a imagem social que as páginas citam precisam existir, com as medidas do
 * design (desvio 8).
 */

// @ts-check

import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { parseHTML } from "linkedom";

import { CATALOGO } from "../public/js/catalogo.js";
import { EXEMPLOS } from "../public/js/exemplos.js";
import { formatarNumero } from "../public/js/imposto.js";
import { LIMITE } from "../public/js/limite.js";
import { MEDICAO_CLAUDE } from "../public/js/medicao-claude.js";
import { formatarData } from "../public/js/tela.js";
import { VOCABULARIOS } from "../scripts/baixar-vocabularios.mjs";
import { DEPENDENCIAS, pastaNoVendor, separarDoVendor } from "../scripts/copiar-dependencias.mjs";

const PUBLIC = new URL("../public/", import.meta.url);

// O endereço público, a rota do `wrangler.json` (ADR-2 da spec 002), com a barra final.
const { routes } = JSON.parse(await readFile(new URL("../wrangler.json", import.meta.url), "utf8"));
const ENDERECO = `https://${routes[0].pattern}/`;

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
  // O endereço lido como o navegador o lê: sem tabulação e quebra de linha em qualquer ponto,
  // sem controle nem espaço nas pontas, e com a barra invertida valendo barra. Sem isso,
  // `/\cdn.example/x.js` e `ht<tab>tps://…` passariam por caminho do site.
  const semQuebras = endereco.replace(/[\t\n\r]/g, "");
  // Controle ou espaço é todo caractere até U+0020, comparado pelo código: o lint recusa o
  // controle dentro de uma regex.
  let inicio = 0;
  let fim = semQuebras.length;
  while (inicio < fim && semQuebras.charCodeAt(inicio) <= 0x20) inicio += 1;
  while (fim > inicio && semQuebras.charCodeAt(fim - 1) <= 0x20) fim -= 1;
  const limpo = semQuebras.slice(inicio, fim).replaceAll("\\", "/");
  return !/^[a-z][a-z\d+.-]*:/i.test(limpo) && !limpo.startsWith("//");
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
      // O `canonical` diz ao buscador o endereço da página e não busca nada (ADR-10 da spec 002).
      const canonicoDaRota =
        etiqueta === "link" &&
        elemento.getAttribute("rel") === "canonical" &&
        valor.startsWith(ENDERECO);
      for (const endereco of enderecos) {
        if (!ehDoProprioSite(endereco ?? "") && !canonicoDaRota)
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

/**
 * Lista os links para fora do site que não abrem em nova aba do jeito do design (RF-12):
 * `target="_blank"`, `rel="noopener"` e o aviso " (abre em nova aba)" só para leitor de tela.
 * Todo link com esquema (`https:`) conta, tenha ou não o `target`.
 *
 * @param {string} html O HTML da página.
 * @returns {string[]} O endereço e o que falta em cada link; vazia se todos estão certos.
 */
const conferirLinksExternos = (html) => {
  const { document } = parseHTML(html);
  /** @type {string[]} */
  const problemas = [];
  for (const link of document.querySelectorAll("a[href]")) {
    const endereco = link.getAttribute("href") ?? "";
    if (ehDoProprioSite(endereco)) continue;
    if (link.getAttribute("target") !== "_blank") problemas.push(`${endereco}: sem target`);
    if (!(link.getAttribute("rel") ?? "").split(" ").includes("noopener"))
      problemas.push(`${endereco}: sem noopener`);
    if (link.querySelector(".so-leitor")?.textContent !== "\u00a0(abre em nova aba)")
      problemas.push(`${endereco}: sem o aviso`);
  }
  return problemas;
};

/**
 * O texto visível de um link: sem o aviso só para leitor de tela.
 *
 * @param {Element} link O link.
 * @returns {string} O texto, sem espaços nas pontas.
 */
const textoVisivel = (link) =>
  (link.textContent ?? "").replace(link.querySelector(".so-leitor")?.textContent ?? "", "").trim();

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

  it("aceita só o canonical com o endereço da rota", () => {
    const html = `<!doctype html><html><head>
      <link rel="canonical" href="${ENDERECO}licencas">
      <link rel="canonical" href="https://outro.example/">
      <link rel="stylesheet" href="${ENDERECO}css/pagina.css">
      </head><body></body></html>`;

    assert.deepEqual(conferirHtml(html), [
      "link[href]: https://outro.example/",
      `link[href]: ${ENDERECO}css/pagina.css`,
    ]);
  });

  it("reprova o link para fora sem target, sem noopener ou sem o aviso de nova aba (RF-12)", () => {
    const AVISO = '<span class="so-leitor">&nbsp;(abre em nova aba)</span>';
    const html =
      "<!doctype html><html><body>" +
      `<a href="https://a.example/" target="_blank" rel="noopener">A${AVISO}</a>` +
      '<a href="https://b.example/" target="_blank" rel="noopener">B</a>' +
      `<a href="https://c.example/" rel="noopener">C${AVISO}</a>` +
      `<a href="https://d.example/" target="_blank">D${AVISO}</a>` +
      '<a href="#local">E</a><a href="licencas.html">F</a></body></html>';

    assert.deepEqual(conferirLinksExternos(html), [
      "https://b.example/: sem o aviso",
      "https://c.example/: sem target",
      "https://d.example/: sem noopener",
    ]);
  });

  it("reprova cada par de etiqueta e atributo que faz o navegador buscar algo", () => {
    // Um caso por par, escrito aqui e não lido de CARREGAM: tirar um par da lista derruba o dele.
    const DE_FORA = "https://x.example/a";
    for (const [etiqueta, atributo, trecho] of [
      ["script", "src", `<script src="${DE_FORA}"></script>`],
      ["link", "href", `<link rel="stylesheet" href="${DE_FORA}">`],
      ["img", "src", `<img src="${DE_FORA}">`],
      ["img", "srcset", `<img srcset="${DE_FORA} 2x">`],
      ["source", "src", `<audio><source src="${DE_FORA}"></audio>`],
      ["source", "srcset", `<picture><source srcset="${DE_FORA} 2x"></picture>`],
      ["iframe", "src", `<iframe src="${DE_FORA}"></iframe>`],
      ["video", "src", `<video src="${DE_FORA}"></video>`],
      ["video", "poster", `<video poster="${DE_FORA}"></video>`],
      ["audio", "src", `<audio src="${DE_FORA}"></audio>`],
      ["object", "data", `<object data="${DE_FORA}"></object>`],
      ["embed", "src", `<embed src="${DE_FORA}">`],
      ["track", "src", `<video><track src="${DE_FORA}"></video>`],
      ["form", "action", `<form action="${DE_FORA}"></form>`],
      ["use", "href", `<svg><use href="${DE_FORA}"></use></svg>`],
      ["image", "href", `<svg><image href="${DE_FORA}"></image></svg>`],
    ]) {
      const html = `<!doctype html><html><head></head><body>${trecho}</body></html>`;
      assert.deepEqual(conferirHtml(html), [`${etiqueta}[${atributo}]: ${DE_FORA}`], trecho);
    }
  });

  it("lê o endereço como o navegador: caixa, espaço, controle e barra invertida", () => {
    for (const endereco of [
      "HTTPS://x.example/a",
      " https://x.example/a",
      "\u0001https://x.example/a",
      "ht\ttps://x.example/a",
      "\\\\x.example/a",
      "/\\x.example/a",
      "\\/x.example/a",
      "data:text/css,a",
    ]) {
      // Pré-condição: o navegador de fato busca esse endereço fora da origem.
      assert.notEqual(new URL(endereco, ENDERECO).origin, new URL(ENDERECO).origin, endereco);
      assert.equal(ehDoProprioSite(endereco), false, JSON.stringify(endereco));
    }
    // Controle: os caminhos do site continuam aceitos.
    for (const endereco of ["css/pagina.css", "/favicon.svg", "#topo", " licencas.html "]) {
      assert.equal(new URL(endereco, ENDERECO).origin, new URL(ENDERECO).origin, endereco);
      assert.equal(ehDoProprioSite(endereco), true, endereco);
    }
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
      ...[...document.querySelectorAll('link[href]:not([rel="canonical"])')].map((el) =>
        el.getAttribute("href"),
      ),
    ];
    assert.ok(locais.length >= 2);
    for (const local of locais) await access(new URL(local ?? "", PUBLIC));
  });

  it("todo link para fora do site abre em nova aba, com noopener e o aviso (RF-12)", () => {
    // A página tem links para fora: a conferência vazia não é de uma página sem nenhum.
    assert.ok(parseHTML(html).document.querySelectorAll('a[href^="https:"]').length > 0);
    assert.deepEqual(conferirLinksExternos(html), []);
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

  // Um `role="status"` que nasce escondido e aparece já com o texto costuma não ser lido: a
  // região existe desde o carregamento, vazia, e o script só escreve nela (WCAG 4.1.3).
  it("cada campo é descrito pelo aviso do limite, uma região de status vazia desde o carregamento (RF-02)", () => {
    const { document } = parseHTML(html);
    const campos = [...document.querySelectorAll("textarea")];

    assert.equal(campos.length, 2);
    for (const campo of campos) {
      const aviso = document.getElementById(campo.getAttribute("aria-describedby") ?? "");
      assert.ok(aviso?.classList.contains("aviso"), `${campo.id}: sem o aviso na descrição`);
      assert.ok(aviso);
      assert.equal(aviso.getAttribute("role"), "status", campo.id);
      assert.equal(aviso.hasAttribute("hidden"), false, campo.id);
      assert.equal(aviso.textContent, "", campo.id);
      assert.equal(aviso.closest(".campo"), campo.closest(".campo"), campo.id);
    }
  });

  // A linha visível muda os caracteres na hora e os tokens só quando a contagem chega: como
  // região viva, ela fazia o leitor de tela falar o número velho. O anúncio fica numa região à
  // parte, só para o leitor, que o script preenche com a contagem em dia (RNF-06).
  it("a contagem visível não é região viva; cada campo anuncia numa região vazia, só para o leitor (RNF-06)", () => {
    const { document } = parseHTML(html);
    const secoes = [...document.querySelectorAll(".campo")];

    assert.equal(secoes.length, 2);
    for (const secao of secoes) {
      const contagem = secao.querySelector(".contagem");
      assert.ok(contagem, "sem a linha de contagem");
      assert.equal(contagem.getAttribute("aria-live"), null);
      const anuncio = contagem.nextElementSibling;
      assert.deepEqual(
        [anuncio?.className, anuncio?.getAttribute("aria-live"), anuncio?.textContent],
        ["so-leitor anuncio", "polite", ""],
      );
    }
  });

  // O nome do grupo é fixo em todos os estados; quem diz de onde vem o texto é a legenda, que o
  // script escreve quando há leitura (RF-18).
  it("as barras da faixa: o grupo com nome fixo e a legenda vazia como primeira linha (RF-18)", () => {
    const { document } = parseHTML(html);
    const comparacao = document.querySelector(".faixa .comparacao");

    assert.deepEqual(
      [comparacao?.getAttribute("role"), comparacao?.getAttribute("aria-label")],
      ["group", "Tokens nos dois idiomas"],
    );
    const legenda = comparacao?.firstElementChild;
    assert.deepEqual(
      [legenda?.tagName, legenda?.className, legenda?.childNodes.length],
      ["P", "legenda-exemplo", 0],
    );
  });

  it("a coluna do texto da faixa: os textos do RF-16, nesta ordem, e a comparação no fim", () => {
    const { document } = parseHTML(html);
    const blocos = [...(document.querySelector(".faixa-texto")?.children ?? [])].map((bloco) => [
      bloco.tagName,
      bloco.className,
      bloco.textContent?.replace(/\s+/g, " ").trim(),
    ]);

    // A comparação entra pela classe: o texto dela é o das barras, que o script escreve.
    assert.deepEqual(
      blocos.map(([tag, classe, texto]) =>
        classe === "comparacao" ? [tag, classe] : [tag, classe, texto],
      ),
      [
        ["P", "sobretitulo", "Contador de tokens"],
        ["H1", "", "Descubra quanto seu texto em português gasta a mais na IA."],
        [
          "P",
          "abertura",
          "Compara o mesmo texto em português e em inglês nos tokenizadores do GPT-5, do Llama 4, do Qwen4, do Mistral e do Gemma 4, com estimativa para o Claude, e mostra token por token onde o português gasta mais.",
        ],
        ["DIV", "chamadas", "Testar com meu texto Como funciona"],
        [
          "P",
          "linha-fina",
          "Roda no seu navegador: nada do que você cola sai daqui · Sem cadastro · Código aberto, Apache-2.0",
        ],
        ["DIV", "comparacao"],
      ],
    );
  });

  it('o fim do título, "a mais na IA.", fica num span.junto, que não quebra (RF-16)', () => {
    const { document } = parseHTML(html);
    const titulo = document.getElementById("titulo");
    const junto = titulo?.querySelector(".junto");

    assert.equal(junto?.tagName, "SPAN");
    assert.equal(junto?.textContent, "a mais na IA.");
    // O span é o fim do título: nada de texto depois dele.
    assert.equal(titulo?.textContent?.trimEnd().endsWith(junto?.textContent ?? "\0"), true);
    assert.equal(titulo?.lastElementChild, junto);
  });

  // Links para pontos da página, e não botões com script: funcionam sem JavaScript (ADR-18). O
  // teste das âncoras, abaixo, confere que cada destino existe.
  it("os dois links da faixa levam ao bloco do campo em português e a Como funciona (RF-17)", () => {
    const { document } = parseHTML(html);
    const links = [...document.querySelectorAll(".faixa .chamadas > *")].map((link) => [
      link.tagName,
      link.className,
      link.getAttribute("href"),
      link.textContent?.trim(),
    ]);

    assert.deepEqual(links, [
      ["A", "botao botao-principal", "#texto-pt", "Testar com meu texto"],
      ["A", "botao botao-secundario", "#como-funciona", "Como funciona"],
    ]);
    // O destino do primeiro é a seção, com o rótulo acima do campo, e não o próprio campo.
    const destino = document.getElementById("texto-pt");
    assert.deepEqual(
      [
        destino?.tagName,
        destino?.firstElementChild?.tagName,
        destino?.querySelector("textarea")?.id,
      ],
      ["SECTION", "LABEL", "campo-pt"],
    );
    assert.equal(document.getElementById("como-funciona")?.tagName, "SECTION");
  });

  it("a description e o og:description dizem o texto do RF-19", () => {
    const { document } = parseHTML(html);
    const descricao =
      "Contador de tokens: compare o mesmo texto em português e em inglês e veja quanto o português gasta a mais no GPT, no Llama e no Gemma. Roda no seu navegador.";

    assert.deepEqual(
      [
        document.querySelector('meta[name="description"]')?.getAttribute("content"),
        document.querySelector('meta[property="og:description"]')?.getAttribute("content"),
      ],
      [descricao, descricao],
    );
  });

  it("a situação do Claude chega ao leitor de tela separada da primeira geração", () => {
    const { document } = parseHTML(html);
    const separador = document.querySelector(".claude-situacao")?.nextElementSibling;

    assert.equal(separador?.className, "so-leitor");
    assert.equal(separador?.textContent, "\u00a0");
  });
});

// ---------------------------------------------------------------------------
// CABEÇALHO, MENU, SEÇÕES E RODAPÉ (spec 003)
// ---------------------------------------------------------------------------

const PAGINAS = ["index.html", "licencas.html", "404.html"];

/** @type {Record<string, Document>} */
const DOCUMENTOS = Object.fromEntries(
  await Promise.all(
    PAGINAS.map(async (nome) => [
      nome,
      parseHTML(await readFile(new URL(nome, PUBLIC), "utf8")).document,
    ]),
  ),
);

/**
 * O documento de uma página já lida.
 *
 * @param {string} nome O arquivo, como `index.html`.
 * @returns {Document} O documento.
 */
const documento = (nome) => {
  const lido = DOCUMENTOS[nome];
  if (lido === undefined) throw new Error(`${nome} não foi lida`);
  return lido;
};

/**
 * Os textos visíveis dos links de um trecho da página, na ordem.
 *
 * @param {Document} doc A página.
 * @param {string} seletor Os links.
 * @returns {string[]} Os textos.
 */
const textosDosLinks = (doc, seletor) => [...doc.querySelectorAll(seletor)].map(textoVisivel);

const NAVEGACAO = ["Como funciona", "O que garante", "Código no GitHub", "Licenças"];

describe("cabeçalho e menu (RF-11)", () => {
  for (const nome of PAGINAS) {
    it(`${nome}: os quatro links na navegação em linha e no menu, na mesma ordem`, () => {
      const doc = documento(nome);

      assert.deepEqual(textosDosLinks(doc, ".cabecalho .nav a"), NAVEGACAO);
      assert.deepEqual(textosDosLinks(doc, ".cabecalho .menu-painel a"), NAVEGACAO);
      assert.deepEqual(
        [...doc.querySelectorAll(".cabecalho .nav a")].map((a) => a.getAttribute("href")),
        [...doc.querySelectorAll(".cabecalho .menu-painel a")].map((a) => a.getAttribute("href")),
      );
    });

    it(`${nome}: o menu é um <details> com o botão de três traços chamado "Menu"`, () => {
      const botao = documento(nome).querySelector(".cabecalho nav.menu > details > summary");

      assert.equal(botao?.getAttribute("class"), "menu-botao");
      assert.equal(botao?.getAttribute("aria-label"), "Menu");
      assert.equal(botao?.querySelectorAll("path.traco").length, 3);
    });

    it(`${nome}: cada âncora leva a um elemento que existe na página de destino`, () => {
      const ancoras = [...documento(nome).querySelectorAll('a[href*="#"]')].map(
        (a) => a.getAttribute("href") ?? "",
      );

      assert.ok(ancoras.length > 0);
      for (const ancora of ancoras) {
        const destino = new URL(ancora, `https://site.example/${nome}`);
        const pagina = destino.pathname === "/" ? "index.html" : destino.pathname.slice(1);
        const id = destino.hash.slice(1);
        assert.notEqual(documento(pagina).getElementById(id), null, `${nome}: ${ancora}`);
      }
    });
  }

  it("a âncora para uma seção que não existe reprova (controle)", () => {
    assert.equal(documento("index.html").getElementById("nao-existe"), null);
    assert.notEqual(documento("index.html").getElementById("garantias"), null);
  });
});

describe("index.html: Como funciona e O que ele garante (RF-08, RF-09, RF-28 a RF-30)", () => {
  const doc = documento("index.html");
  // O `\s` também troca o espaço sem quebra do aviso "(abre em nova aba)" por um espaço comum.
  /** @param {Element | null | undefined} elemento */
  const texto = (elemento) => (elemento?.textContent ?? "").replace(/\s+/g, " ").trim();

  it("quatro passos numerados, com a palavra partida no terceiro", () => {
    const passos = [...doc.querySelectorAll("#como-funciona .como-item")];

    assert.deepEqual(
      passos.map((passo) => [
        passo.querySelector(".como-numero")?.textContent,
        passo.querySelector("h3")?.textContent,
      ]),
      [
        ["01", "Escolha um tokenizador"],
        ["02", "Escreva o texto e a tradução"],
        ["03", "Veja onde o texto é cortado"],
        ["04", "Leia o imposto do português"],
      ],
    );
    assert.deepEqual(
      passos.map((passo) => passo.querySelector(".palavra") !== null),
      [false, false, true, false],
    );
  });

  // O texto inteiro de cada parágrafo, com o limite vindo do `LIMITE` (ADR-23 da 001).
  it("o texto de cada passo diz o que a página faz hoje (RF-28)", () => {
    assert.deepEqual([...doc.querySelectorAll("#como-funciona .como-item > p")].map(texto), [
      "A página abre com o o200k_base, o do GPT-5. Ao escolher outro, ela baixa deste site o " +
        "vocabulário dele, uma vez por visita; daí em diante, o corte acontece no seu " +
        "navegador. Cada um que você carrega entra na tabela, para comparar.",
      "Português no primeiro campo e o mesmo texto em inglês no segundo: a comparação só vale " +
        "se os dois disserem a mesma coisa. Cada campo aceita até " +
        `${formatarNumero(LIMITE)} caracteres; o que passar disso fica de fora, com um aviso. ` +
        "Sem um texto à mão? Os seis exemplos já vêm nas duas línguas.",
      "Os modelos não leem letras nem palavras: leem pedaços chamados tokens, e cada bloco " +
        "colorido é um deles. Palavra que o tokenizador viu muito vira um token só; a que ele " +
        "viu pouco é partida em vários, mesmo sendo comum em português. No o200k_base:",
      "O mostrador diz quantos tokens o português gasta a mais que o inglês no mesmo texto. Os " +
        "tokenizadores aprenderam com muito mais texto em inglês, por isso partem o português " +
        "em mais pedaços. Mais tokens custam mais e ocupam mais do limite que o modelo lê de " +
        "uma vez. O Claude não publica o tokenizador, por isso tem uma seção à parte.",
    ]);
  });

  it("o passo 4 termina no link para a seção do Claude, que existe (RF-28)", () => {
    const passo = doc.querySelectorAll("#como-funciona .como-item")[3]?.querySelector("p");
    const links = [...(passo?.querySelectorAll("a") ?? [])];

    assert.deepEqual(
      links.map((a) => [texto(a), a.getAttribute("href")]),
      [["uma seção à parte", "#claude"]],
    );
    // Comparar os nós no `assert.equal` trava a falha: a mensagem inspeciona o documento inteiro.
    assert.ok(passo?.lastElementChild === links[0], "o link não é o último elemento do passo");
    assert.equal(doc.getElementById("claude")?.tagName, "SECTION");
  });

  it("quatro garantias, com o título e o texto de cada uma (RF-29)", () => {
    const itens = [...doc.querySelectorAll("#garantias .garantias-lista > li")];

    assert.deepEqual(
      itens.map((item) => [texto(item.querySelector("h3")), texto(item.querySelector("p"))]),
      [
        [
          "Seu texto não sai do navegador",
          "A contagem acontece no seu aparelho. Nada do que você escreve é enviado, gravado ou " +
            "guardado: a página não usa cookies nem armazenamento. Nem para o Claude: a API foi " +
            "usada antes, só nos seis exemplos; a estimativa do seu texto é calculada aqui.",
        ],
        [
          "Os vocabulários são os publicados",
          "Cada tokenizador usa o vocabulário publicado para o modelo, na versão exata, a mesma " +
            "para todo visitante. Uma troca de versão fica registrada no código, à vista de " +
            "todos. O Claude é a exceção, explicada na seção dele.",
        ],
        [
          "Nada vem de outro site",
          "Vocabulários, bibliotecas e fontes saem deste site. Nenhum script de terceiros, " +
            "nenhum rastreamento, nenhum anúncio.",
        ],
        [
          "O código é aberto",
          "Licença Apache-2.0: qualquer pessoa pode ler o código no GitHub (abre em nova aba), " +
            "conferir e reaproveitar. Vocabulários e bibliotecas seguem a licença de cada autor; " +
            "o texto completo de todas está em Licenças.",
        ],
      ],
    );
  });

  it("os links das garantias: a segunda leva ao Claude, a quarta ao código e às licenças (RF-29)", () => {
    const itens = [...doc.querySelectorAll("#garantias .garantias-lista > li")];

    assert.deepEqual(
      itens.map((item) =>
        [...item.querySelectorAll("a")].map((a) => [texto(a), a.getAttribute("href")]),
      ),
      [
        [],
        [["na seção dele", "#claude"]],
        [],
        [
          [
            "ler o código no GitHub (abre em nova aba)",
            "https://github.com/ryanvmorais/tokenometro",
          ],
          ["Licenças", "licencas.html"],
        ],
      ],
    );
  });

  it("O que ele não garante: o Claude, com a margem e a data da medição, e três limites (RF-29)", () => {
    const limites = doc.querySelector("#garantias .limites");
    const data = formatarData(MEDICAO_CLAUDE.data);
    const { margem } = MEDICAO_CLAUDE;

    assert.equal(limites?.querySelector("h3")?.textContent, "O que ele não garante");
    assert.deepEqual([...(limites?.querySelectorAll("li") ?? [])].map(texto), [
      `A contagem do Claude no seu texto é uma estimativa, com margem de ±${margem}%. ` +
        `Nos exemplos, é a medida pela API da Anthropic em ${data}.`,
      "A comparação vale o quanto vale a tradução: uma versão em inglês mais curta ou mais " +
        "longa muda o imposto.",
      "Os números valem para a versão de cada vocabulário: um modelo novo pode trocar o " +
        "tokenizador, como o Claude fez na 4.7.",
      "Token não é preço: cada modelo cobra um valor diferente por token.",
    ]);
  });
});

describe("index.html: a seção do Claude abaixo da tabela (adendo da 001, parte 2)", () => {
  const doc = documento("index.html");
  const secao = doc.querySelector("section.claude#claude");
  /** @param {Element | null | undefined} elemento */
  const texto = (elemento) => (elemento?.textContent ?? "").replace(/\s+/g, " ").trim();

  it("fica logo depois de Tokenizadores carregados e antes de Como funciona (RF-23)", () => {
    assert.notEqual(secao, null);
    assert.equal(secao?.previousElementSibling?.className, "resumo");
    assert.equal(secao?.nextElementSibling?.className, "como");
    const titulo = doc.getElementById(secao?.getAttribute("aria-labelledby") ?? "");
    assert.equal(titulo?.tagName, "H2");
    assert.equal(texto(titulo), "Claude");
  });

  it("explica em três itens com rótulo: por que à parte, medido ou estimado e como ler (RF-23)", () => {
    assert.deepEqual(
      [...(secao?.querySelectorAll("ul.claude-itens > li") ?? [])].map((item) => [
        texto(item.querySelector("b")),
        texto(item.querySelector("span")),
      ]),
      [
        [
          "Por que à parte",
          "A Anthropic não publica o tokenizador do Claude, por isso a página não consegue " +
            "contar os tokens dele no seu navegador, como faz com os carregados.",
        ],
        [
          "Medido ou estimado",
          "Nos seis exemplos, os números foram medidos pela API. No seu texto, são estimados a " +
            "partir do o200k_base e marcados com ≈ (aproximadamente).",
        ],
        [
          "Como ler",
          "São duas contagens porque o tokenizador mudou no Claude 4.7. A parte hachurada da " +
            "barra é o que o português gasta a mais.",
        ],
      ],
    );
  });

  // Os campos nascem vazios: o HTML sai como `desenharClaude` o deixa no estado oculto (ADR-21).
  it("nasce com a frase à vista e o quadro escondido, sem nome próprio (RF-23, RF-24)", () => {
    const filhos = [...(secao?.children ?? [])];
    const frase = filhos.find((filho) => filho.matches("p.contagem"));
    const quadro = filhos.find((filho) => filho.matches(".claude-quadro"));

    assert.equal(
      texto(frase),
      "Escolha um exemplo ou escreva nos dois campos para ver a contagem do Claude.",
    );
    assert.equal(frase?.hasAttribute("hidden"), false);
    assert.equal(quadro?.hasAttribute("hidden"), true);
    assert.equal(quadro?.querySelector("h3"), null);
    assert.equal(quadro?.hasAttribute("role"), false);
    assert.equal(quadro?.hasAttribute("aria-labelledby"), false);
    for (const parte of [".claude-situacao", ".claude-geracoes", ".claude-nota"]) {
      assert.notEqual(quadro?.querySelector(parte), null, parte);
    }
  });

  it('"Exemplos" tem só o título e os botões (RF-23)', () => {
    const exemplos = doc.querySelector("section.exemplos");

    assert.deepEqual(
      [...(exemplos?.children ?? [])].map((filho) => filho.className),
      ["titulo-bloco", "botoes-exemplo"],
    );
    assert.equal(doc.querySelectorAll(".claude-quadro").length, 1);
  });

  // Só espaço comum e quebra de linha viram um espaço: o `\s` engoliria o espaço sem quebra.
  it("o apoio da tabela diz o que ela traz e o que a barra mede (RF-26)", () => {
    assert.equal(
      (doc.querySelector(".resumo-topo .resumo-apoio")?.textContent ?? "")
        .replace(/[ \n]+/g, " ")
        .trim(),
      "Os tokenizadores que você escolheu nesta visita, contando o mesmo par de textos. " +
        "A\xa0barra mostra o imposto do português, de 0 a +50%.",
    );
  });
});

describe("rodapé (RF-10 da spec 003; adendo da 001, parte 4)", () => {
  const doc = documento("index.html");

  it("a marca, O projeto e Outras ferramentas, sem a ficha de dados", () => {
    assert.match(doc.querySelector(".rodape .ficha-marca")?.textContent ?? "", /Tokenômetro/);
    assert.deepEqual(textosDosLinks(doc, ".rodape .ficha-titulo"), [
      "O projeto",
      "Outras ferramentas",
    ]);
    assert.deepEqual(textosDosLinks(doc, '.rodape nav[aria-label="O projeto"] a'), [
      "Como funciona",
      "O que ele garante",
      "Licenças",
      "Código no GitHub",
    ]);
    assert.equal(doc.querySelector(".ficha-dados"), null);
  });

  // Parte 4: quatro ferramentas, como os quatro links de "O projeto", e a frase da marca em duas
  // linhas. O texto do link sai sem o aviso "(abre em nova aba)", que é só para o leitor de tela.
  for (const nome of ["index.html", "licencas.html"]) {
    it(`${nome}: quatro ferramentas e a frase da marca (RF-31)`, () => {
      const pagina = documento(nome);
      const ferramentas = [
        ...pagina.querySelectorAll('.rodape nav[aria-label="Outras ferramentas"] a'),
      ].map((a) => [
        (a.firstChild?.textContent ?? "").trim(),
        a.getAttribute("href"),
        a.querySelector(".so-leitor")?.textContent,
      ]);

      assert.deepEqual(ferramentas, [
        ["FalhaViva", "https://falhaviva.ryanmorais.com.br/", "\xa0(abre em nova aba)"],
        ["WebVigil", "https://webvigil.ryanmorais.com.br/", "\xa0(abre em nova aba)"],
        ["MailVigil", "https://mailvigil.ryanmorais.com.br/", "\xa0(abre em nova aba)"],
        ["TLSVigil", "https://tlsvigil.ryanmorais.com.br/", "\xa0(abre em nova aba)"],
      ]);
      assert.equal(
        (pagina.querySelector(".rodape .ficha-marca p:not(.ficha-nome)")?.textContent ?? "")
          .replace(/\s+/g, " ")
          .trim(),
        "Mostra como a IA parte um texto em tokens e quanto o português custa a mais que o inglês.",
      );
    });
  }

  // Parte 4 (ADR-24): o aviso não nomeia as empresas, para não mudar a cada tokenizador novo.
  for (const nome of PAGINAS) {
    it(`${nome}: a linha de base traz o aviso de marcas e a licença do código (RF-31)`, () => {
      const base = [...documento(nome).querySelectorAll(".rodape-legal p")].map((p) =>
        (p.textContent ?? "").replace(/\s+/g, " ").trim(),
      );

      assert.deepEqual(base, [
        "Os nomes dos modelos e das empresas são marcas dos seus proprietários. O Tokenômetro " +
          "não tem vínculo com nenhuma delas.",
        "Código aberto · Apache-2.0",
      ]);
    });
  }

  it("licencas.html tem o mesmo rodapé, com os links levando à página principal", () => {
    const licencas = documento("licencas.html");

    assert.deepEqual(textosDosLinks(licencas, ".rodape .ficha-titulo"), [
      "O projeto",
      "Outras ferramentas",
    ]);
    assert.deepEqual(
      [...licencas.querySelectorAll('.rodape nav[aria-label="O projeto"] a')].map((a) =>
        a.getAttribute("href"),
      ),
      [
        "index.html#como-funciona",
        "index.html#garantias",
        "licencas.html",
        "https://github.com/ryanvmorais/tokenometro",
      ],
    );
  });
});

// ---------------------------------------------------------------------------
// PÁGINA DE LICENÇAS
// ---------------------------------------------------------------------------

const RAIZ = new URL("../", import.meta.url);

/**
 * Põe um texto de licença na forma em que a página o mostra: `\n` no lugar de `\r\n` e sem as
 * quebras do fim.
 *
 * @param {string} texto O texto lido do arquivo ou da página.
 * @returns {string} O texto normalizado.
 */
const normalizarTexto = (texto) => texto.replace(/\r\n/g, "\n").replace(/\n+$/, "");

/**
 * Acha no disco o arquivo de um caminho servido. O `vendor/` é gerado pela cópia das
 * dependências, então o original dele está em `node_modules/`, na pasta do pacote.
 *
 * @param {string} caminho O caminho servido, relativo a `public/`.
 * @returns {URL} O arquivo no disco.
 */
const arquivoServido = (caminho) => {
  if (!caminho.startsWith("vendor/")) {
    return new URL(caminho, PUBLIC);
  }
  const { pacote, arquivo } = separarDoVendor(caminho);
  return new URL(`node_modules/${pacote}/${arquivo}`, RAIZ);
};

/**
 * Lê o texto de um `<pre>` como o navegador o mostra. O parser do HTML descarta a quebra de
 * linha logo depois da tag, e o linkedom não: a licença do Qwen4, que começa com uma linha em
 * branco, precisa de duas quebras ali.
 *
 * @param {Element} pre O `<pre>`.
 * @returns {string} O texto normalizado.
 */
const textoDoPre = (pre) => normalizarTexto((pre.textContent ?? "").replace(/^\n/, ""));

/**
 * Escapa um texto para usá-lo literalmente numa expressão regular.
 *
 * @param {string} texto O texto a escapar, como o nome de um pacote.
 * @returns {string} O texto escapado.
 */
const escaparRegex = (texto) => texto.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

describe("licencas.html", async () => {
  const html = await readFile(new URL("licencas.html", PUBLIC), "utf8");
  const { document } = parseHTML(html);
  const secoes = [...document.querySelectorAll("section.licenca")];
  const textoDasSecoes = document.querySelector(".licencas")?.textContent ?? "";
  /** @type {{ dependencies: Record<string, string> }} */
  const pacote = JSON.parse(await readFile(new URL("package.json", RAIZ), "utf8"));

  /**
   * Os arquivos que uma seção aponta no "Arquivo", na ordem.
   *
   * @param {Element} secao A seção.
   * @returns {string[]} Os caminhos servidos.
   */
  const arquivosDa = (secao) =>
    [...secao.querySelectorAll(".licenca-dados a")].map((link) => link.getAttribute("href") ?? "");

  it("declara a CSP do design, não carrega nada de fora e não tem script (RNF-02)", () => {
    assert.equal(lerCsp(html)?.replace(/\s+/g, " ").trim(), CSP);
    assert.deepEqual(conferirHtml(html), []);
    assert.equal(document.querySelector("script"), null);
  });

  it("o que ela carrega existe em public/", async () => {
    const folhas = [...document.querySelectorAll('link[href]:not([rel="canonical"])')].map((el) =>
      el.getAttribute("href"),
    );

    assert.deepEqual(folhas, ["favicon.svg", "apple-touch-icon.png", "css/pagina.css"]);
    for (const folha of folhas) await access(new URL(folha ?? "", PUBLIC));
  });

  it("todo link para fora do site abre em nova aba, com noopener e o aviso (RF-12)", () => {
    // A página tem links para fora: a conferência vazia não é de uma página sem nenhum.
    assert.ok(parseHTML(html).document.querySelectorAll('a[href^="https:"]').length > 0);
    assert.deepEqual(conferirLinksExternos(html), []);
  });

  it("cada entrada do catálogo tem a sua seção, com a licença e o arquivo dela (RF-12)", () => {
    for (const tokenizador of CATALOGO) {
      const secao = document.getElementById(tokenizador.id);

      assert.ok(secao, tokenizador.id);
      assert.ok(secao.matches("section.licenca"), tokenizador.id);
      assert.equal(secao.querySelector(".placa")?.textContent, tokenizador.licenca.nome);
      assert.ok(arquivosDa(secao).includes(tokenizador.licenca.caminho), tokenizador.id);
    }
  });

  it("o selo do Llama 4 é o do catálogo, e só a seção dele tem selo (RF-03)", () => {
    const selos = [...document.querySelectorAll(".licencas .selo")].map((selo) => [
      selo.closest("section")?.id,
      selo.textContent,
    ]);

    assert.deepEqual(
      selos,
      CATALOGO.filter((tokenizador) => tokenizador.selo).map((t) => [t.id, t.selo]),
    );
  });

  it("cada biblioteca e cada fonte copiada para vendor/ tem a sua seção, com a licença", () => {
    for (const dependencia of DEPENDENCIAS) {
      const licenca = `vendor/${pastaNoVendor(dependencia.pacote)}/LICENSE`;

      assert.ok(dependencia.extras.includes("LICENSE"), dependencia.pacote);
      assert.ok(
        secoes.some((secao) => arquivosDa(secao).includes(licenca)),
        dependencia.pacote,
      );
    }
  });

  it("o sumário tem um link por seção, na ordem delas", () => {
    const links = [...document.querySelectorAll(".sumario a")].map((a) => a.getAttribute("href"));

    assert.deepEqual(
      links,
      secoes.map((secao) => `#${secao.id}`),
    );
  });

  it("cada texto é igual ao arquivo que a seção aponta, com o número de linhas certo", async () => {
    for (const secao of secoes) {
      const arquivos = arquivosDa(secao);
      const pres = [...secao.querySelectorAll("pre")];

      assert.equal(pres.length, arquivos.length, secao.id);
      for (const [indice, caminho] of arquivos.entries()) {
        const pre = /** @type {Element} */ (pres[indice]);
        const esperado = normalizarTexto(await readFile(arquivoServido(caminho), "utf8"));
        const apoio = pre.parentElement?.querySelector(".summary-apoio")?.textContent ?? "";

        assert.equal(textoDoPre(pre), esperado, `${secao.id}: ${caminho}`);
        assert.match(apoio, new RegExp(`\\b${esperado.split("\n").length} linhas?\\b`), caminho);
      }
    }
  });

  it("as versões citadas são as do package.json", () => {
    for (const [nome, versao] of Object.entries(pacote.dependencies)) {
      const citadas = [
        ...textoDasSecoes.matchAll(new RegExp(`${escaparRegex(nome)} (\\d+\\.\\d+\\.\\d+)`, "g")),
      ].map((achado) => achado[1]);

      assert.ok(citadas.length > 0, nome);
      for (const citada of citadas) assert.equal(citada, versao, nome);
    }
  });

  it("os commits citados são os da tabela de scripts/baixar-vocabularios.mjs (ADR-7)", () => {
    // O arquivo escrito pelo projeto (o `NOTICE` do Llama 4) não tem origem a citar.
    const arquivos = VOCABULARIOS.flatMap((vocabulario) => vocabulario.arquivos).filter(
      (arquivo) => arquivo.fonte !== "projeto",
    );
    const citados = [...textoDasSecoes.matchAll(/([\w.-]+\/[\w.-]+), commit ([0-9a-f]{7})\b/g)];

    for (const [, repositorio, commit] of citados) {
      assert.ok(
        arquivos.some((a) => a.repositorio === repositorio && a.commit.startsWith(commit ?? "-")),
        `${repositorio} ${commit}`,
      );
    }
    assert.deepEqual(
      [...new Set(citados.map((achado) => achado[1]))].sort(),
      [...new Set(arquivos.map((a) => a.repositorio))].sort(),
    );
  });
});

// ---------------------------------------------------------------------------
// PÁGINA 404, ÍCONES E PRÉVIA SOCIAL
// ---------------------------------------------------------------------------

/**
 * Lê a largura e a altura de um PNG, do cabeçalho `IHDR`.
 *
 * @param {Buffer} png O arquivo.
 * @returns {[number, number]} A largura e a altura, em pixels.
 */
const medidasDoPng = (png) => {
  assert.equal(png.subarray(1, 4).toString("latin1"), "PNG");
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

describe("404.html", async () => {
  const html = await readFile(new URL("404.html", PUBLIC), "utf8");
  const { document } = parseHTML(html);

  it("declara a CSP do design, não carrega nada de fora e não tem script (RNF-02)", () => {
    assert.equal(lerCsp(html)?.replace(/\s+/g, " ").trim(), CSP);
    assert.deepEqual(conferirHtml(html), []);
    assert.equal(document.querySelector("script"), null);
  });

  it("carrega a folha e os ícones a partir da raiz, e eles existem em public/", async () => {
    const recursos = [...document.querySelectorAll("link[href]")].map((el) =>
      el.getAttribute("href"),
    );

    // Servida em qualquer endereço, ela não pode ter caminho relativo: em /a/b, o "css/"
    // apontaria para /a/css/.
    assert.deepEqual(recursos, ["/favicon.svg", "/apple-touch-icon.png", "/css/pagina.css"]);
    for (const recurso of recursos) await access(new URL(`.${recurso}`, PUBLIC));
  });

  it("os links do próprio site partem da raiz e levam a páginas que existem", async () => {
    const internos = [...document.querySelectorAll("a[href]:not([target])")].map(
      (link) => link.getAttribute("href") ?? "",
    );

    // A marca, a navegação em linha, o menu (os mesmos três) e o botão de voltar.
    const NAVEGACAO = ["/#como-funciona", "/#garantias", "/licencas.html"];
    assert.deepEqual(internos, ["/", ...NAVEGACAO, ...NAVEGACAO, "/"]);
    for (const link of internos) {
      const caminho = link.replace(/#.*$/, "");
      await access(new URL(caminho === "/" ? "index.html" : `.${caminho}`, PUBLIC));
    }
  });

  it("todo link para fora do site abre em nova aba, com noopener e o aviso (RF-12)", () => {
    // A página tem links para fora: a conferência vazia não é de uma página sem nenhum.
    assert.ok(parseHTML(html).document.querySelectorAll('a[href^="https:"]').length > 0);
    assert.deepEqual(conferirLinksExternos(html), []);
  });
});

describe("ícones e prévia social (desvio 8 do design)", async () => {
  const paginas = await Promise.all(
    ["index.html", "licencas.html", "404.html"].map(async (nome) => ({
      nome,
      document: parseHTML(await readFile(new URL(nome, PUBLIC), "utf8")).document,
    })),
  );

  it("cada página aponta o favicon em SVG e o ícone de app", () => {
    for (const { nome, document } of paginas) {
      const icone = document.querySelector('link[rel="icon"]');
      assert.equal(icone?.getAttribute("type"), "image/svg+xml", nome);
      assert.match(icone?.getAttribute("href") ?? "", /^\/?favicon\.svg$/, nome);
      assert.match(
        document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href") ?? "",
        /^\/?apple-touch-icon\.png$/,
        nome,
      );
    }
  });

  it("o ícone de app tem 180 × 180 e a imagem social, 1280 × 640", async () => {
    assert.deepEqual(
      medidasDoPng(await readFile(new URL("apple-touch-icon.png", PUBLIC))),
      [180, 180],
    );
    assert.deepEqual(medidasDoPng(await readFile(new URL("social.png", PUBLIC))), [1280, 640]);
  });

  it("a página principal declara a prévia grande, com a imagem que existe em public/", async () => {
    const { document } = /** @type {(typeof paginas)[number]} */ (paginas[0]);
    /** @param {string} nome */
    const meta = (nome) =>
      document
        .querySelector(`meta[property="${nome}"], meta[name="${nome}"]`)
        ?.getAttribute("content");

    assert.equal(meta("twitter:card"), "summary_large_image");
    assert.equal(meta("og:title"), document.querySelector("title")?.textContent);
    assert.ok(meta("og:description"));
    assert.ok(meta("og:image:alt"));
    assert.deepEqual([meta("og:image:width"), meta("og:image:height")], ["1280", "640"]);
    // Absoluto (ADR-10 da spec 002): o arquivo é o caminho do endereço, dentro de public/.
    await access(new URL(`.${new URL(meta("og:image") ?? "").pathname}`, PUBLIC));
  });
});

/**
 * @typedef {object} Regra
 * @property {string[]} seletores Os seletores da regra.
 * @property {Map<string, string>} declaracoes Cada propriedade e o valor dela.
 * @property {string[]} blocos Os blocos `@media` e `@container` onde a regra está, de fora para dentro.
 */

/**
 * Lê as regras de estilo de uma folha, com o bloco onde cada uma está. Serve à folha do
 * projeto, sem `{` nem `}` dentro de valores; as regras `@font-face` ficam de fora.
 *
 * @param {string} css A folha.
 * @returns {Regra[]} As regras, na ordem da folha.
 */
const lerRegras = (css) => {
  const texto = css.replace(/\/\*[\s\S]*?\*\//g, "");
  /** @type {Regra[]} */
  const regras = [];
  /** @type {string[]} */
  const pilha = [];
  let inicio = 0;
  for (let i = 0; i < texto.length; i++) {
    if (texto[i] === "{") {
      pilha.push(texto.slice(inicio, i).trim().replace(/\s+/g, " "));
      inicio = i + 1;
    } else if (texto[i] === "}") {
      const cabeca = pilha.pop() ?? "";
      if (!cabeca.startsWith("@")) {
        const declaracoes = new Map();
        for (const linha of texto.slice(inicio, i).split(";")) {
          const [propriedade, ...valor] = linha.split(":");
          if (valor.length > 0) declaracoes.set(propriedade?.trim(), valor.join(":").trim());
        }
        regras.push({
          seletores: cabeca.split(",").map((seletor) => seletor.trim()),
          declaracoes,
          blocos: pilha.filter((bloco) => bloco.startsWith("@")),
        });
      }
      inicio = i + 1;
    }
  }
  return regras;
};

describe("css/pagina.css", async () => {
  const css = await readFile(new URL("css/pagina.css", PUBLIC), "utf8");
  const regras = lerRegras(css);
  const ALTO_CONTRASTE = "@media (forced-colors: active)";
  const foraDeBloco = regras.filter((regra) => regra.blocos.length === 0);
  const noAltoContraste = regras.filter((regra) => regra.blocos.includes(ALTO_CONTRASTE));

  it("o leitor de regras acha seletores, declarações e blocos (controle)", () => {
    const [fora, dentro] = lerRegras(
      "/* a { b } */ .a, .b { color: red; fill: url(x:y) }\n@media (x) { .c { stroke: blue } }",
    );
    assert.deepEqual(fora?.seletores, [".a", ".b"]);
    assert.equal(fora?.declaracoes.get("fill"), "url(x:y)");
    assert.deepEqual(dentro?.blocos, ["@media (x)"]);
    assert.ok(noAltoContraste.length > 0);
  });

  // Desenho da spec 001: seis tamanhos de fonte. Um tamanho declarado sem uso faz a escala
  // crescer sem que a página o mostre.
  it("a escala tem seis tamanhos, e cada um declarado é usado", () => {
    const declaradas = [
      ...(foraDeBloco.find((r) => r.seletores.includes(".pagina"))?.declaracoes.keys() ?? []),
    ]
      .filter((propriedade) => propriedade.startsWith("--fs-"))
      .sort();
    const usadas = [
      ...new Set([...css.matchAll(/var\((--fs-[\w-]+)\)/g)].map(([, nome]) => nome)),
    ].sort();

    assert.equal(declaradas.length, 6);
    assert.deepEqual(usadas, declaradas);
  });

  // Adendo da spec 001, parte 1: o selo na coluna dos textos. O rádio ocupa as quatro linhas
  // (família, nome, apoio e selo), e o selo cai na quarta, sem abrir uma quinta.
  it("o selo do cartão fica na coluna dos textos, ao lado do rádio (RF-21, ADR-19)", () => {
    /** @type {(seletor: string, propriedade: string) => string | undefined} */
    const declaracao = (seletor, propriedade) =>
      foraDeBloco.find((regra) => regra.seletores.includes(seletor))?.declaracoes.get(propriedade);

    assert.equal(declaracao(".opcao", "grid-template-columns"), "auto 1fr");
    assert.equal(declaracao(".opcao input", "grid-row"), "span 4");
    assert.equal(declaracao(".selo", "grid-column"), "2");
  });

  // Adendo da spec 001, parte 4: quando a linha de base quebra (no celular), a licença fica 16 px
  // abaixo do aviso; na mesma linha, os 24 px entre os dois não mudam, e nenhum bloco os troca.
  it("a linha de base afasta a licença do aviso quando quebra (RF-32)", () => {
    const daBase = regras.filter((regra) => regra.seletores.includes(".rodape-base"));

    assert.deepEqual(
      daBase.map((regra) => [regra.blocos.length, regra.declaracoes.get("gap")]),
      [
        [0, "16px 24px"],
        [1, undefined],
      ],
    );
  });

  // Adendo da spec 001, parte 2: a seção do Claude logo abaixo da tabela, nas duas grades, e o
  // apoio da tabela embaixo do título também no desktop.
  describe("a seção do Claude e o topo da tabela (RF-23, RF-26, ADR-20, ADR-22)", () => {
    const DESKTOP = "@container (min-width: 900px)";
    /** @type {(seletor: string, propriedade: string, bloco?: string) => string | undefined} */
    const declaracao = (seletor, propriedade, bloco) =>
      regras
        .find(
          (regra) =>
            regra.seletores.includes(seletor) &&
            (bloco === undefined ? regra.blocos.length === 0 : regra.blocos.includes(bloco)) &&
            regra.declaracoes.has(propriedade),
        )
        ?.declaracoes.get(propriedade)
        ?.replace(/\s+/g, " ");

    it("a área claude fica entre resumo e como, no celular e no desktop", () => {
      assert.equal(
        declaracao(".principal", "grid-template-areas"),
        '"seletor" "exemplos" "pt" "en" "resumo" "claude" "como" "garantias"',
      );
      assert.equal(
        declaracao(".principal", "grid-template-areas", DESKTOP),
        '"seletor seletor" "exemplos exemplos" "pt en" "resumo resumo" "claude claude" ' +
          '"como como" "garantias garantias"',
      );
      assert.equal(declaracao(".principal > .claude", "grid-area"), "claude");
    });

    it("os três itens ficam lado a lado no desktop", () => {
      assert.equal(declaracao(".claude-itens", "list-style"), "none");
      assert.equal(
        declaracao(".claude-itens", "grid-template-columns", DESKTOP),
        "repeat(3, minmax(0, 1fr))",
      );
    });

    it("o quadro perde o nome próprio: a regra .claude-nome sai", () => {
      assert.equal(
        regras.some((regra) => regra.seletores.includes(".claude-nome")),
        false,
      );
    });

    it("o apoio da tabela fica embaixo do título no desktop, com até 70 caracteres por linha", () => {
      assert.equal(declaracao(".resumo-topo", "display", DESKTOP), undefined);
      assert.equal(declaracao(".resumo-apoio", "max-width"), "70ch");
    });
  });

  it("a página atual tem a mesma marca na navegação em linha e no menu do celular (RF-11)", () => {
    const marcados = regras
      .filter((regra) => regra.declaracoes.has("text-decoration-thickness"))
      .flatMap((regra) => regra.seletores)
      .filter((seletor) => seletor.endsWith('a[aria-current="page"]'));

    assert.deepEqual(marcados.sort(), [
      '.pagina .menu-painel a[aria-current="page"]',
      '.pagina .nav a[aria-current="page"]',
    ]);
  });

  // O grafite da faixa vira a cor de fundo do sistema: um traço do mostrador que segue na cor
  // pensada para o grafite some (1,14:1 no alto contraste claro).
  it("no alto contraste, todo traço do mostrador na cor do grafite passa a CanvasText", () => {
    const naCorDoGrafite = foraDeBloco.flatMap((regra) =>
      regra.seletores
        .filter((seletor) => seletor.startsWith(".mostrador "))
        .flatMap((seletor) =>
          ["fill", "stroke"]
            .filter((propriedade) =>
              /--(instrumento|sobre-instrumento)/.test(regra.declaracoes.get(propriedade) ?? ""),
            )
            .map((propriedade) => ({ seletor, propriedade })),
        ),
    );
    const semCorDoSistema = naCorDoGrafite.filter(
      ({ seletor, propriedade }) =>
        !noAltoContraste.some(
          (regra) =>
            regra.seletores.includes(seletor) &&
            regra.declaracoes.get(propriedade) === "CanvasText",
        ),
    );

    assert.ok(naCorDoGrafite.length >= 5);
    assert.deepEqual(semCorDoSistema, []);
  });

  // No alto contraste o fundo das caixas some; nas barras, a cor é o próprio desenho.
  it("no alto contraste, toda barra e todo trilho das comparações e da tabela mantêm as cores", () => {
    const mantidas = noAltoContraste
      .filter((regra) => regra.declaracoes.get("forced-color-adjust") === "none")
      .flatMap((regra) => regra.seletores);
    const barras = [
      ...new Set(
        foraDeBloco
          .filter((regra) => regra.declaracoes.has("background"))
          .flatMap((regra) => regra.seletores)
          .map((seletor) => seletor.split(" ").at(-1) ?? "")
          .filter((classe) => /^\.(comp|bala)-/.test(classe)),
      ),
    ];

    assert.ok(barras.includes(".comp-trilho") && barras.includes(".bala-trilho"));
    assert.deepEqual(
      barras.filter((classe) => !mantidas.includes(classe)),
      [],
    );
  });

  // Sem leitura, a legenda das barras fica sem filhos: é esta regra que guarda a linha e impede a
  // faixa de mudar de altura quando a legenda some ou volta (RNF-08, ADR-17).
  it("a legenda das barras guarda a altura de uma linha, com ou sem texto (RNF-08)", () => {
    /** @param {Regra[]} lidas */
    const guardaALinha = (lidas) =>
      lidas.some(
        (regra) =>
          regra.blocos.length === 0 &&
          regra.seletores.includes(".legenda-exemplo") &&
          regra.declaracoes.get("min-height") === "1.5em",
      );
    // Controle: a mesma folha sem a regra reprova.
    const semARegra = css.replace(/(\.legenda-exemplo \{[^}]*?)min-height: 1\.5em;/, "$1");
    assert.notEqual(semARegra, css);
    assert.equal(guardaALinha(lerRegras(semARegra)), false);

    assert.equal(guardaALinha(regras), true);
  });

  it("não busca nada de fora do site", () => {
    assert.deepEqual(conferirCss(css), []);
  });

  it("cada fonte que a folha pede chega a vendor/ pela cópia das dependências", () => {
    const fontes = [...css.matchAll(/url\("\.\.\/(vendor\/[^"]+)"\)/g)].map(([, caminho]) =>
      separarDoVendor(caminho ?? ""),
    );

    assert.equal(fontes.length, 4);
    for (const { pacote, arquivo } of fontes) {
      assert.ok(pacote.startsWith("@fontsource-variable/"), pacote);
      const dependencia = DEPENDENCIAS.find((item) => item.pacote === pacote);
      assert.ok(dependencia?.extras.includes(arquivo), `${pacote}/${arquivo}`);
    }
  });
});
