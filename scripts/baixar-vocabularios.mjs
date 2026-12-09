/**
 * @file Baixa para `public/vocabularios/` os vocabulários dos modelos abertos (ADR-7 da spec
 * 001, ADR-3 da spec 003).
 *
 * Cada arquivo vem de um endereço fixado num commit e só é gravado se o SHA-256 bater com o da
 * tabela. Os arquivos ficam versionados: trocar um vocabulário é mudar a tabela e rodar o script
 * de novo, e a troca aparece no diff. Ao lado de cada vocabulário vai a licença dele, porque
 * servir o arquivo é redistribuí-lo; o do Llama 4 leva também a política de uso aceitável, que a
 * licença incorpora, e o `NOTICE` que ela exige, escrito pelo projeto e só conferido aqui.
 *
 * Um arquivo marcado com `compactar` é gravado em JSON compacto, sem os espaços do publicado,
 * para caber no limite por arquivo da hospedagem. O conteúdo não muda: o script confere o hash do
 * publicado, confere que o compacto, lido de novo, é igual ao publicado lido, e confere o hash do
 * compacto (`sha256Salvo`). Os outros arquivos são gravados byte a byte.
 *
 * Tudo é conferido antes de gravar: um hash diferente, um compacto diferente do original ou uma
 * resposta com erro abortam a rodada sem escrever nenhum arquivo. Um arquivo que já está no disco
 * com o hash certo não é baixado de novo, e por isso rodar o script com tudo em dia não muda nada.
 *
 * A rede só entra aqui, numa rodada manual: os testes injetam um `fetch` de mentira.
 *
 * Uso: `pnpm vocabularios:baixar`.
 */

// @ts-check

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

// ---------------------------------------------------------------------------
// O QUE BAIXAR
// ---------------------------------------------------------------------------

/**
 * Um arquivo baixado da origem.
 *
 * @typedef {object} ArquivoPublicado
 * @property {string} nome O nome gravado na pasta do vocabulário.
 * @property {"huggingface" | "github"} fonte Onde o arquivo está publicado.
 * @property {string} repositorio O repositório de origem, como `dono/nome`.
 * @property {string} commit O commit fixado, com os 40 caracteres.
 * @property {string} caminho O caminho do arquivo dentro do repositório.
 * @property {string} sha256 O hash do arquivo publicado, como a origem o serve, em hexadecimal.
 * @property {boolean} [compactar] Se o arquivo é gravado em JSON compacto; ausente vale `false`.
 * @property {string} [sha256Salvo] O hash do arquivo gravado, quando `compactar`.
 */

/**
 * Um arquivo escrito pelo projeto e versionado ao lado do vocabulário, como o `NOTICE` que a
 * licença do Llama 4 exige e a origem não traz (ADR-10 da spec 003). O script não o baixa nem o
 * grava: só confere o hash do que está no disco.
 *
 * @typedef {object} ArquivoDoProjeto
 * @property {string} nome O nome do arquivo na pasta do vocabulário.
 * @property {"projeto"} fonte Marca o arquivo como do projeto.
 * @property {string} sha256 O hash do arquivo versionado, em hexadecimal.
 */

/** @typedef {ArquivoPublicado | ArquivoDoProjeto} ArquivoDeVocabulario */

/**
 * @typedef {object} Vocabulario
 * @property {string} id O id do catálogo, também o nome da pasta.
 * @property {string} licenca O nome da licença.
 * @property {ArquivoDeVocabulario[]} arquivos O vocabulário, a licença e o que mais ela exige.
 */

/**
 * Os vocabulários abertos, com o commit e o hash de cada arquivo.
 *
 * O Llama 4 vem do repositório oficial da Meta no GitHub, publicado sem aceite, no formato do
 * `tiktoken` (ADR-4 da spec 003). O `tokenizer.model` é gravado byte a byte com o nome
 * `tokenizer.model.txt`: a hospedagem só comprime o arquivo com um tipo de texto, e é pela
 * extensão que ela dá o tipo (sem ela, o arquivo sai sem compressão, com o dobro do tamanho). O
 * Qwen4 vem do `tokenizer.json` que a equipe do Qwen publica na pasta `tokenizer-compat/`, com
 * o mesmo vocabulário BPE do tokenizador principal dela, que é lido pelo `tiktoken` (ADR-1 da
 * spec 003). O Gemma 4 vem do `tokenizer.json` de `google/gemma-4-E2B-it`; o repositório dele
 * no Hugging Face não traz arquivo de licença, e a Apache-2.0 vem do repositório oficial do Gemma
 * no GitHub. Os `tokenizer.json` são gravados em JSON compacto (ADR-3 da spec 003): o do Mistral
 * Large 4 tem 27,9 MB como publicado, e o do Gemma 4, 32,2 MB, acima do limite por arquivo da
 * hospedagem.
 *
 * @type {readonly Vocabulario[]}
 */
export const VOCABULARIOS = Object.freeze([
  {
    id: "llama-4",
    licenca: "Llama 4 Community License",
    arquivos: [
      {
        nome: "tokenizer.model.txt",
        fonte: "github",
        repositorio: "meta-llama/llama-models",
        commit: "0e0b8c519242d5833d8c11bffc1232b77ad7f301",
        caminho: "models/llama4/tokenizer.model",
        sha256: "d0bdbaf59b0762c8c807617e2d8ea51420eb1b1de266df2495be755c8e0ed6ed",
      },
      {
        nome: "LICENSE",
        fonte: "github",
        repositorio: "meta-llama/llama-models",
        commit: "0e0b8c519242d5833d8c11bffc1232b77ad7f301",
        caminho: "models/llama4/LICENSE",
        sha256: "6b346865267ef58a4592287a99e9417178223c9300e9da361ce7801be6dea61f",
      },
      {
        nome: "USE_POLICY.md",
        fonte: "github",
        repositorio: "meta-llama/llama-models",
        commit: "0e0b8c519242d5833d8c11bffc1232b77ad7f301",
        caminho: "models/llama4/USE_POLICY.md",
        sha256: "bbf009b29f1dc413c2b3c9abb12637b0cdffa350cd0a3bd6eba89b270fc9e83f",
      },
      {
        nome: "NOTICE",
        fonte: "projeto",
        sha256: "b550af6a77c08f976bdfd836062bf9fee8411a13d2d8e5d69236644578008062",
      },
    ],
  },
  {
    id: "qwen4",
    licenca: "Apache-2.0",
    arquivos: [
      {
        nome: "tokenizer.json",
        fonte: "huggingface",
        repositorio: "Qwen/Qwen4-35B-A3B",
        commit: "c93e56b88723044caa5fb44d752795e41f7a0cc8",
        caminho: "tokenizer-compat/tokenizer.json",
        sha256: "acfb8b5f1aefe5b6705cb33f4bd82e0525efcd6c26658f26a15397696983262e",
        compactar: true,
        sha256Salvo: "ee146ec809f412fa69faa612fb81e0dcb0d9aa23e4276591ee1b51cce70ded05",
      },
      {
        nome: "LICENSE",
        fonte: "huggingface",
        repositorio: "Qwen/Qwen4-35B-A3B",
        commit: "c93e56b88723044caa5fb44d752795e41f7a0cc8",
        caminho: "LICENSE",
        sha256: "bbedc3fda3305820b977265f01b8619d87570a6739de3a5582c3464840f1e57a",
      },
    ],
  },
  {
    id: "mistral-large-4",
    licenca: "Mistral Ecosystem Open-Weight License",
    arquivos: [
      {
        nome: "tokenizer.json",
        fonte: "huggingface",
        repositorio: "mistralai/Mistral-Large-4-1T-A52B",
        commit: "6c0166e17ab8a3d504ff1553804abec9fb0993dc",
        caminho: "tokenizer.json",
        sha256: "23a444357919e98375ac640bdd08723430ba5965da96c5f920ee2bad2390dc3e",
        compactar: true,
        sha256Salvo: "5f250790d1267bee988378a7645f4753d2717615f8082964222197517083c6fd",
      },
      {
        nome: "LICENSE",
        fonte: "huggingface",
        repositorio: "mistralai/Mistral-Large-4-1T-A52B",
        commit: "6c0166e17ab8a3d504ff1553804abec9fb0993dc",
        caminho: "LICENSE",
        sha256: "d242ebedb53ffd7e26c220e3305665ca47e4e5267fa62ff4cdeb3953b8353c78",
      },
    ],
  },
  {
    id: "gemma-4",
    licenca: "Apache-2.0",
    arquivos: [
      {
        nome: "tokenizer.json",
        fonte: "huggingface",
        repositorio: "google/gemma-4-E2B-it",
        commit: "4adf15748de9e1a0097b6274cee9c15836c41c37",
        caminho: "tokenizer.json",
        sha256: "ab26b2add729e6f645bd869f228f14190a06615538f3be6f7786f33d13d78ad2",
        compactar: true,
        sha256Salvo: "790724de791f49c1d4de151239999596193d79a571588340c04b51ddedc8e784",
      },
      {
        nome: "LICENSE",
        fonte: "github",
        repositorio: "google-deepmind/gemma",
        commit: "19e2a13999ba10b818ee128dfe33a8d50afa1684",
        caminho: "LICENSE",
        sha256: "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
      },
    ],
  },
]);

// <raiz>/scripts/baixar-vocabularios.mjs  ->  <raiz>
const RAIZ = fileURLToPath(new URL("../", import.meta.url));

/**
 * O maior arquivo que a hospedagem serve: 25 MiB por arquivo nos Workers Static Assets da
 * Cloudflare (spec 002). Um vocabulário acima disso não é publicado.
 */
export const LIMITE_POR_ARQUIVO = 25 * 1024 * 1024;

// ---------------------------------------------------------------------------
// ENDEREÇO E HASH
// ---------------------------------------------------------------------------

/**
 * Monta o endereço de um arquivo, fixado no commit da tabela.
 *
 * @param {ArquivoPublicado} arquivo O arquivo da tabela.
 * @returns {string} O endereço do conteúdo bruto do arquivo naquele commit.
 */
export const enderecoDoArquivo = ({ fonte, repositorio, commit, caminho }) =>
  fonte === "huggingface"
    ? `https://huggingface.co/${repositorio}/resolve/${commit}/${caminho}`
    : `https://raw.githubusercontent.com/${repositorio}/${commit}/${caminho}`;

/**
 * Calcula o SHA-256 de um conteúdo.
 *
 * @param {Uint8Array} conteudo Os bytes.
 * @returns {string} O hash, em hexadecimal.
 */
export const calcularSha256 = (conteudo) => createHash("sha256").update(conteudo).digest("hex");

/**
 * Diz qual hash o arquivo gravado em `public/vocabularios/` tem de ter.
 *
 * @param {ArquivoDeVocabulario} arquivo O arquivo da tabela.
 * @returns {string | undefined} O `sha256Salvo` se o arquivo é compactado, senão o `sha256`
 *   (também o de um arquivo do projeto); `undefined` se a tabela marca `compactar` sem o
 *   `sha256Salvo`.
 */
export const hashGravado = (arquivo) =>
  arquivo.fonte !== "projeto" && arquivo.compactar ? arquivo.sha256Salvo : arquivo.sha256;

// O publicado tem de ser UTF-8 válido: um byte errado viraria "�" em silêncio, e o compacto
// deixaria de ser o mesmo conteúdo.
const UTF8_ESTRITO = new TextDecoder("utf-8", { fatal: true });

/**
 * Compacta um JSON sem mudar o conteúdo: tira os espaços e confere que o resultado, lido de novo,
 * é igual ao original lido.
 *
 * A conferência pega o valor que a ida e volta não preserva, como o `-0`, que o
 * `JSON.stringify` escreve `0`.
 *
 * @param {Uint8Array} conteudo O JSON publicado, em UTF-8.
 * @returns {Uint8Array} O JSON compacto, em UTF-8.
 * @throws {Error} Se o conteúdo não é UTF-8 válido nem JSON, ou se o compacto, lido de novo, não é
 *   igual ao original.
 */
export const compactarJson = (conteudo) => {
  const original = JSON.parse(UTF8_ESTRITO.decode(conteudo));
  const compacto = JSON.stringify(original);
  if (!isDeepStrictEqual(JSON.parse(compacto), original)) {
    throw new Error("o JSON compacto, lido de novo, não é igual ao publicado.");
  }
  return new TextEncoder().encode(compacto);
};

/**
 * Lê um arquivo do disco, se ele existe.
 *
 * @param {string} caminho O caminho do arquivo.
 * @returns {Promise<Uint8Array | null>} O conteúdo, ou `null` se o arquivo não existe.
 */
const lerSeExiste = async (caminho) => {
  try {
    return await readFile(caminho);
  } catch (erro) {
    if (/** @type {NodeJS.ErrnoException} */ (erro).code === "ENOENT") return null;
    throw erro;
  }
};

// ---------------------------------------------------------------------------
// BAIXAR
// ---------------------------------------------------------------------------

/**
 * @typedef {object} Resultado
 * @property {string} id O id do vocabulário.
 * @property {string} nome O nome do arquivo.
 * @property {"igual" | "gravado"} situacao `igual` se o arquivo já estava certo no disco.
 * @property {number} bytes O tamanho do arquivo gravado.
 */

/**
 * Baixa os vocabulários que faltam ou que estão diferentes no disco, confere o hash de cada um,
 * compacta os marcados com `compactar` e só então grava todos.
 *
 * @param {object} opcoes
 * @param {string} opcoes.destino A pasta dos vocabulários (`public/vocabularios`).
 * @param {(endereco: string) => Promise<Response>} [opcoes.buscar=fetch] Quem busca na rede.
 * @param {readonly Vocabulario[]} [opcoes.vocabularios=VOCABULARIOS] O que baixar.
 * @returns {Promise<Resultado[]>} Um item por arquivo, na ordem da tabela.
 * @throws {Error} Se uma resposta vem com erro, se um hash não bate ou se o compacto não é igual
 *   ao publicado; nesse caso nada é gravado.
 */
export const baixarVocabularios = async ({
  destino,
  buscar = fetch,
  vocabularios = VOCABULARIOS,
}) => {
  /** @type {Resultado[]} */
  const resultados = [];
  /** @type {{ caminho: string, conteudo: Uint8Array }[]} */
  const aGravar = [];

  for (const { id, arquivos } of vocabularios) {
    for (const arquivo of arquivos) {
      const caminho = join(destino, id, arquivo.nome);
      const noDisco = await lerSeExiste(caminho);
      const esperadoNoDisco = hashGravado(arquivo);
      if (noDisco !== null && calcularSha256(noDisco) === esperadoNoDisco) {
        resultados.push({ id, nome: arquivo.nome, situacao: "igual", bytes: noDisco.length });
        continue;
      }
      // O arquivo do projeto não tem de onde baixar: ausente ou diferente, a rodada para.
      if (arquivo.fonte === "projeto") {
        throw new Error(
          `${id}/${arquivo.nome}: arquivo do projeto ausente ou com o SHA-256 diferente do da ` +
            `tabela (${arquivo.sha256}); ele não vem da origem. Nada foi gravado.`,
        );
      }

      const endereco = enderecoDoArquivo(arquivo);
      const resposta = await buscar(endereco);
      if (!resposta.ok) {
        throw new Error(`${id}/${arquivo.nome}: ${endereco} respondeu ${resposta.status}.`);
      }
      const publicado = new Uint8Array(await resposta.arrayBuffer());
      const hash = calcularSha256(publicado);
      if (hash !== arquivo.sha256) {
        throw new Error(
          `${id}/${arquivo.nome}: o SHA-256 baixado (${hash}) não é o da tabela ` +
            `(${arquivo.sha256}). Nada foi gravado.`,
        );
      }

      /** @type {Uint8Array} */
      let conteudo = publicado;
      if (arquivo.compactar) {
        try {
          conteudo = compactarJson(publicado);
        } catch (erro) {
          const motivo = /** @type {Error} */ (erro).message;
          throw new Error(`${id}/${arquivo.nome}: ${motivo} Nada foi gravado.`, { cause: erro });
        }
        // O hash do compacto é a outra metade do contrato: sem ele, uma mudança no
        // `JSON.stringify` mudaria o arquivo servido sem aparecer na tabela. A mensagem traz o
        // hash calculado, que é o que se copia para a tabela ao trocar de vocabulário.
        const hashSalvo = calcularSha256(conteudo);
        if (hashSalvo !== arquivo.sha256Salvo) {
          throw new Error(
            `${id}/${arquivo.nome}: o SHA-256 do compacto (${hashSalvo}) não é o sha256Salvo ` +
              `da tabela (${arquivo.sha256Salvo ?? "ausente"}). Nada foi gravado.`,
          );
        }
      }
      aGravar.push({ caminho, conteudo });
      resultados.push({ id, nome: arquivo.nome, situacao: "gravado", bytes: conteudo.length });
    }
  }

  // Só chega aqui se todos os hashes bateram.
  for (const { caminho, conteudo } of aGravar) {
    await mkdir(join(caminho, ".."), { recursive: true });
    await writeFile(caminho, conteudo);
  }
  return resultados;
};

// ---------------------------------------------------------------------------
// LINHA DE COMANDO
// ---------------------------------------------------------------------------

if (import.meta.main) {
  const resultados = await baixarVocabularios({
    destino: join(RAIZ, "public", "vocabularios"),
  });
  for (const { id, nome, situacao, bytes } of resultados) {
    const megabytes = (bytes / 1_000_000).toFixed(2);
    console.log(`${id}/${nome}: ${situacao}, ${megabytes} MB`);
  }
}
