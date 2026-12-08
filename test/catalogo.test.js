/**
 * @file Testes do catálogo de tokenizadores (`public/js/catalogo.js`).
 *
 * Os arquivos de cada tokenizador são do próprio site e chegam a `public/vendor/` pela cópia das
 * dependências (RNF-01, RNF-02); o tamanho do download bate com os arquivos reais, comprimidos
 * no nível do ADR-13. Os arquivos são lidos de `node_modules`, de onde a cópia os tira: o teste
 * não depende de `pnpm dependencias:copiar` ter rodado.
 */

// @ts-check

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants } from "node:zlib";

import { buscarTokenizador, CATALOGO, formatarMegabytes } from "../public/js/catalogo.js";
import { DEPENDENCIAS, listarAlcancados } from "../scripts/copiar-dependencias.mjs";

const NODE_MODULES = fileURLToPath(new URL("../node_modules/", import.meta.url));

// O nível de brotli que a borda da hospedagem usou na medida da concepção (ADR-13).
const NIVEL_DA_BORDA = 4;

// A medida muda um pouco com a versão do brotli do Node; o número mostrado, com uma casa em MB,
// não pode mudar.
const TOLERANCIA = 0.02;

/**
 * Separa um caminho de `vendor/` no pacote e no arquivo dentro dele.
 *
 * @param {string} caminho Relativo à raiz do site, como `vendor/gpt-tokenizer/LICENSE`.
 * @returns {{ pacote: string, arquivo: string }} O nome do pacote (com o escopo, se houver) e o
 *   caminho do arquivo dentro dele.
 */
const noPacote = (caminho) => {
  const partes = caminho.split("/").slice(1);
  const tamanhoDoNome = partes[0]?.startsWith("@") ? 2 : 1;
  return {
    pacote: partes.slice(0, tamanhoDoNome).join("/"),
    arquivo: partes.slice(tamanhoDoNome).join("/"),
  };
};

/**
 * Diz se um endereço é um caminho relativo dentro do site, sem esquema, sem host e sem subir
 * acima da raiz.
 *
 * @param {string} endereco O endereço do catálogo.
 * @returns {boolean} `true` se o navegador o busca na própria origem.
 */
const ehDoProprioSite = (endereco) =>
  !/^[a-z][a-z\d+.-]*:/i.test(endereco) &&
  !endereco.startsWith("/") &&
  !endereco.startsWith("\\") &&
  !endereco.split("/").includes("..");

describe("catálogo", () => {
  it("abre com o o200k_base, o tokenizador que a página carrega sozinha", () => {
    assert.equal(CATALOGO[0]?.id, "o200k_base");
    assert.equal(CATALOGO[0]?.modelos, "GPT-4o, GPT-4.1 e GPT-5");
    assert.equal(CATALOGO[0]?.familia, "OpenAI");
  });

  it("depois dele, o cl100k_base, o outro encoding da OpenAI", () => {
    assert.equal(CATALOGO[1]?.id, "cl100k_base");
    assert.equal(CATALOGO[1]?.modelos, "GPT-4 e GPT-3.5");
    assert.equal(CATALOGO[1]?.familia, "OpenAI");
    assert.equal(formatarMegabytes(CATALOGO[1]?.bytesDownload ?? 0), "0,4 MB");
  });

  it("ids únicos e encontrados pela busca", () => {
    const ids = CATALOGO.map((tokenizador) => tokenizador.id);

    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.equal(buscarTokenizador(id)?.id, id);
    assert.equal(buscarTokenizador("nenhum"), undefined);
  });

  it("controle: a conferência de endereço reprova o que vem de fora", () => {
    for (const endereco of [
      "https://cdn.example/x.js",
      "//cdn.example/x.js",
      "/vendor/x.js",
      "../fora/x.js",
      "vendor/../../x.js",
      "data:text/javascript,1",
    ]) {
      assert.equal(ehDoProprioSite(endereco), false, endereco);
    }
    assert.equal(ehDoProprioSite("vendor/gpt-tokenizer/LICENSE"), true);
  });

  for (const tokenizador of CATALOGO) {
    describe(tokenizador.id, () => {
      const enderecos = [...tokenizador.arquivos, tokenizador.licenca.caminho];

      it("todos os endereços são do próprio site, em vendor/", () => {
        for (const endereco of enderecos) {
          assert.ok(ehDoProprioSite(endereco), endereco);
          assert.ok(endereco.startsWith("vendor/"), endereco);
        }
      });

      it("a cópia das dependências leva cada arquivo para vendor/", () => {
        for (const endereco of tokenizador.arquivos) {
          const { pacote, arquivo } = noPacote(endereco);
          const dependencia = DEPENDENCIAS.find((item) => item.pacote === pacote);
          assert.ok(dependencia?.entradas.includes(arquivo), `${endereco} não é entrada`);
        }
        const { pacote, arquivo } = noPacote(tokenizador.licenca.caminho);
        const dependencia = DEPENDENCIAS.find((item) => item.pacote === pacote);
        assert.ok(dependencia?.extras.includes(arquivo), `${arquivo} não é extra de ${pacote}`);
      });

      it("o tamanho do download bate com os arquivos comprimidos no nível da borda", async () => {
        let medido = 0;
        for (const endereco of tokenizador.arquivos) {
          const { pacote, arquivo } = noPacote(endereco);
          const pasta = `${NODE_MODULES}${pacote}`;
          for (const alcancado of await listarAlcancados(pasta, [arquivo])) {
            const conteudo = await readFile(`${pasta}/${alcancado}`);
            medido += brotliCompressSync(conteudo, {
              params: { [constants.BROTLI_PARAM_QUALITY]: NIVEL_DA_BORDA },
            }).length;
          }
        }

        assert.equal(formatarMegabytes(tokenizador.bytesDownload), formatarMegabytes(medido));
        assert.ok(
          Math.abs(tokenizador.bytesDownload - medido) / medido < TOLERANCIA,
          `catálogo ${tokenizador.bytesDownload}, medido ${medido}`,
        );
      });
    });
  }
});

describe("formatarMegabytes", () => {
  it("uma casa decimal, com vírgula", () => {
    assert.equal(formatarMegabytes(964_692), "1,0 MB");
    assert.equal(formatarMegabytes(2_300_000), "2,3 MB");
    assert.equal(formatarMegabytes(440_985), "0,4 MB");
  });
});
