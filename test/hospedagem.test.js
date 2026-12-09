/**
 * @file Testes do `wrangler.json`, a configuração que põe a pasta `public/` no ar (RF-01 da spec
 * 002; ADR-1, ADR-2 e ADR-3).
 *
 * Sem rede e sem o `wrangler`: lê o arquivo como JSON e confere cada chave que decide o que vai
 * ao ar e em que endereço. O que a plataforma de fato serve é conferido depois do deploy, fora do
 * portão.
 */

// @ts-check

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

// ---------------------------------------------------------------------------
// APOIO
// ---------------------------------------------------------------------------

/**
 * Lê um JSON da raiz do repositório.
 *
 * @param {string} caminho Caminho relativo à raiz.
 * @returns {Promise<any>} O conteúdo do arquivo.
 */
const lerJson = async (caminho) =>
  JSON.parse(await readFile(new URL(`../${caminho}`, import.meta.url), "utf8"));

// Os grupos do `package.json` em que um pacote pode entrar na árvore do `pnpm install`.
const GRUPOS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

/**
 * Lista os grupos do `package.json` que trazem o `wrangler`.
 *
 * @param {Record<string, Record<string, string> | undefined>} pacote O `package.json` lido.
 * @returns {string[]} Os grupos com o `wrangler`; vazio se ele não é dependência.
 */
const gruposComWrangler = (pacote) =>
  GRUPOS.filter((grupo) => pacote[grupo]?.["wrangler"] !== undefined);

// ---------------------------------------------------------------------------
// wrangler.json
// ---------------------------------------------------------------------------

describe("wrangler.json", async () => {
  const config = await lerJson("wrangler.json");

  it("é o projeto tokenometro, um Worker só de assets, sem `main` (ADR-1)", () => {
    assert.equal(config.name, "tokenometro");
    assert.equal("main" in config, false);
  });

  it("envia a pasta public/ e serve a 404.html com status 404 (RF-01, RF-05)", () => {
    assert.equal(config.assets?.directory, "./public");
    assert.equal(config.assets?.not_found_handling, "404-page");
  });

  it("escreve o html_handling padrão, de que o 307 de /licencas.html depende (ADR-3)", () => {
    assert.equal(config.assets?.html_handling, "auto-trailing-slash");
  });

  it("desliga o endereço workers.dev e as pré-visualizações públicas (RF-01)", () => {
    assert.equal(config.workers_dev, false);
    assert.equal(config.preview_urls, false);
  });

  it("liga o site a um domínio personalizado, a fonte única do endereço (ADR-2)", () => {
    assert.deepEqual(config.routes, [
      { pattern: "tokenometro.ryanmorais.com.br", custom_domain: true },
    ]);
  });

  it("deixa a observabilidade desligada: nenhum registro de requisição sai da plataforma", () => {
    assert.deepEqual(config.observability, { enabled: false });
  });

  it("não tem chave além das que os testes acima conferem", () => {
    // Uma chave a mais (`logpush`, `tail_consumers`, `assets.run_worker_first`) muda o que a
    // plataforma faz e passaria pelos testes que leem uma chave de cada vez.
    assert.deepEqual(Object.keys(config).sort(), [
      "assets",
      "compatibility_date",
      "name",
      "observability",
      "preview_urls",
      "routes",
      "workers_dev",
    ]);
    assert.deepEqual(Object.keys(config.assets).sort(), [
      "directory",
      "html_handling",
      "not_found_handling",
    ]);
  });

  it("tem uma data de compatibilidade válida e que não está no futuro", () => {
    const data = config.compatibility_date;

    assert.match(data, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(`${data}T00:00:00Z`).toISOString().slice(0, 10), data);
    assert.ok(data <= new Date().toISOString().slice(0, 10), `${data} está no futuro`);
  });
});

// ---------------------------------------------------------------------------
// package.json
// ---------------------------------------------------------------------------

describe("package.json", () => {
  it("acusa o wrangler em qualquer grupo de dependências (controle)", () => {
    // Um caso por grupo, escrito aqui e não lido de GRUPOS: tirar um grupo da lista derruba o dele.
    for (const grupo of [
      "dependencies",
      "devDependencies",
      "optionalDependencies",
      "peerDependencies",
    ]) {
      assert.deepEqual(gruposComWrangler({ [grupo]: { wrangler: "4.0.0" } }), [grupo], grupo);
    }
    assert.deepEqual(gruposComWrangler({ dependencies: { prettier: "3.0.0" } }), []);
  });

  it("não traz o wrangler: a árvore dele entraria no pnpm audit obrigatório (ADR-6)", async () => {
    assert.deepEqual(gruposComWrangler(await lerJson("package.json")), []);
  });
});
