/**
 * @file Testes do catálogo de tokenizadores (`public/js/catalogo.js`).
 *
 * Os arquivos de cada tokenizador são do próprio site (RNF-01, RNF-02): as bibliotecas chegam a
 * `public/vendor/` pela cópia das dependências, e os vocabulários abertos estão versionados em
 * `public/vocabularios/`, pelo script que os baixa. O tamanho do download bate com os arquivos
 * reais, comprimidos no nível do ADR-13. As bibliotecas são lidas de `node_modules`, de onde a
 * cópia as tira: o teste não depende de `pnpm dependencias:copiar` ter rodado.
 */

// @ts-check

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants } from "node:zlib";

import { buscarTokenizador, CATALOGO, formatarMegabytes } from "../public/js/catalogo.js";
import { VOCABULARIOS } from "../scripts/baixar-vocabularios.mjs";
import {
  DEPENDENCIAS,
  listarAlcancados,
  separarDoVendor,
} from "../scripts/copiar-dependencias.mjs";

const NODE_MODULES = fileURLToPath(new URL("../node_modules/", import.meta.url));
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));

// O nível de brotli que a borda da hospedagem usa (ADR-13 da spec 001 e desvio 5 da spec 003).
const NIVEL_DA_BORDA = 3;

// A medida muda um pouco com a versão do brotli do Node; o número mostrado, com uma casa em MB,
// não pode mudar.
const TOLERANCIA = 0.02;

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
    assert.equal(formatarMegabytes(CATALOGO[1]?.bytesDownload ?? 0), "0,5 MB");
  });

  it("depois, os quatro modelos abertos, cada um com a família e os modelos do desenho", () => {
    assert.deepEqual(
      CATALOGO.slice(2).map(({ id, nome, familia, modelos, adaptador }) => [
        id,
        nome,
        familia,
        modelos,
        adaptador,
      ]),
      [
        ["llama-4", "Llama 4", "Meta", "Llama 4 Scout e Maverick", "tiktoken"],
        ["qwen4", "Qwen4", "Alibaba", "Qwen3.5 ao Qwen4", "huggingface"],
        ["mistral-large-4", "Mistral Large 4", "Mistral AI", "Mistral Large 4", "huggingface"],
        ["gemma-4", "Gemma 4", "Google", "Gemma 4", "huggingface"],
      ],
    );
    assert.equal(CATALOGO.length, 6);
  });

  it("só o Llama 4 tem selo, com o texto exato que a licença dele exige", () => {
    assert.deepEqual(
      CATALOGO.filter(({ selo }) => selo !== null).map(({ id, selo }) => [id, selo]),
      [["llama-4", "Built with Llama"]],
    );
  });

  it("cada modelo aberto tem a licença do script de vocabulários, ao lado do vocabulário", () => {
    for (const { id, licenca, arquivos } of VOCABULARIOS) {
      const tokenizador = buscarTokenizador(id);

      assert.equal(tokenizador?.licenca.nome, licenca, id);
      assert.equal(tokenizador?.licenca.caminho, `vocabularios/${id}/LICENSE`, id);
      // O vocabulário é o primeiro arquivo da tabela e o último que o worker carrega.
      assert.equal(tokenizador?.arquivos.at(-1), `vocabularios/${id}/${arquivos[0]?.nome}`, id);
    }
  });

  it("o Llama 4 conta pelo GptEncoding, com o padrão de divisão e o arquivo de ranks", () => {
    assert.deepEqual(buscarTokenizador("llama-4")?.arquivos, [
      "vendor/gpt-tokenizer/esm/GptEncoding.js",
      "vendor/gpt-tokenizer/esm/encodingParams/constants.js",
      "vocabularios/llama-4/tokenizer.model.txt",
    ]);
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

      it("todos os endereços são do próprio site, em vendor/ ou vocabularios/", () => {
        for (const endereco of enderecos) {
          assert.ok(ehDoProprioSite(endereco), endereco);
          assert.ok(/^(vendor|vocabularios)\//.test(endereco), endereco);
        }
      });

      it("cada arquivo chega ao site pela cópia das dependências ou pelo script", () => {
        for (const endereco of enderecos) {
          if (endereco.startsWith("vocabularios/")) {
            const [, id, nome] = endereco.split("/");
            const vocabulario = VOCABULARIOS.find((item) => item.id === id);
            assert.ok(
              vocabulario?.arquivos.some((arquivo) => arquivo.nome === nome),
              `${endereco} não está na tabela do script`,
            );
            continue;
          }
          const { pacote, arquivo } = separarDoVendor(endereco);
          const dependencia = DEPENDENCIAS.find((item) => item.pacote === pacote);
          const lista = endereco === tokenizador.licenca.caminho ? "extras" : "entradas";
          assert.ok(dependencia?.[lista].includes(arquivo), `${endereco} não é ${lista}`);
        }
      });

      it("o tamanho do download bate com os arquivos comprimidos no nível da borda", async () => {
        /** @param {Uint8Array} conteudo */
        const comprimido = (conteudo) =>
          brotliCompressSync(conteudo, {
            params: { [constants.BROTLI_PARAM_QUALITY]: NIVEL_DA_BORDA },
          }).length;

        let medido = 0;
        for (const endereco of tokenizador.arquivos) {
          if (endereco.startsWith("vocabularios/")) {
            medido += comprimido(await readFile(`${PUBLIC}${endereco}`));
            continue;
          }
          const { pacote, arquivo } = separarDoVendor(endereco);
          const pasta = `${NODE_MODULES}${pacote}`;
          for (const alcancado of await listarAlcancados(pasta, [arquivo])) {
            medido += comprimido(await readFile(`${pasta}/${alcancado}`));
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
