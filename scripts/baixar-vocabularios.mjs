/**
 * @file Baixa para `public/vocabularios/` os vocabulários dos modelos abertos (ADR-7 da spec
 * 001, ADR-3 da spec 003).
 *
 * Cada arquivo vem de um endereço fixado num commit e só é gravado se o SHA-256 bater com o da
 * tabela. Os arquivos ficam versionados: trocar um vocabulário é mudar a tabela e rodar o script
 * de novo, e a troca aparece no diff. Ao lado de cada vocabulário vai a licença dele, porque
 * servir o arquivo é redistribuí-lo; o do Llama 3 leva também a política de uso aceitável, que a
 * licença incorpora.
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
 * @typedef {object} ArquivoDeVocabulario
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
 * @typedef {object} Vocabulario
 * @property {string} id O id do catálogo, também o nome da pasta.
 * @property {string} licenca O nome da licença.
 * @property {ArquivoDeVocabulario[]} arquivos O vocabulário, a licença e o que mais ela exige.
 */

/**
 * Os vocabulários abertos, com o commit e o hash de cada arquivo.
 *
 * O repositório do Llama 3 é uma cópia sem cadastro do vocabulário oficial, que traz a licença,
 * mas não a política de uso: ela vem do repositório oficial da Meta no GitHub. O repositório do
 * Mistral Nemo declara a Apache-2.0 sem trazer o texto dela, que vem do `mistral-common`, a
 * biblioteca de tokenização da própria Mistral AI, sob a mesma licença.
 *
 * @type {readonly Vocabulario[]}
 */
export const VOCABULARIOS = Object.freeze([
  {
    id: "llama-3",
    licenca: "Llama 3 Community License",
    arquivos: [
      {
        nome: "tokenizer.json",
        fonte: "huggingface",
        repositorio: "Xenova/llama3-tokenizer",
        commit: "72bff9ee09897a16b3b4b2b9995fecb0bfa7dbe6",
        caminho: "tokenizer.json",
        sha256: "c05a3c2174e9edd5be19dc5a0748c42a9037bec2811ce062728bfd71f8702d78",
      },
      {
        nome: "LICENSE",
        fonte: "huggingface",
        repositorio: "Xenova/llama3-tokenizer",
        commit: "72bff9ee09897a16b3b4b2b9995fecb0bfa7dbe6",
        caminho: "LICENSE",
        sha256: "475211637354ce4c14b9c3dacccbefbaba735fe1b0db97d6c4fd11cd1356819f",
      },
      {
        nome: "USE_POLICY.md",
        fonte: "github",
        repositorio: "meta-llama/llama3",
        commit: "223e08fc54cf48f41de35747892f8f775ad09cf5",
        caminho: "USE_POLICY.md",
        sha256: "716a6b46e9bc75220c7b78f27382f7d0b8ca4c95818661a0936c081708f87f7c",
      },
    ],
  },
  {
    id: "qwen3",
    licenca: "Apache-2.0",
    arquivos: [
      {
        nome: "tokenizer.json",
        fonte: "huggingface",
        repositorio: "Qwen/Qwen3-8B",
        commit: "b968826d9c46dd6066d109eabc6255188de91218",
        caminho: "tokenizer.json",
        sha256: "aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4",
      },
      {
        nome: "LICENSE",
        fonte: "huggingface",
        repositorio: "Qwen/Qwen3-8B",
        commit: "b968826d9c46dd6066d109eabc6255188de91218",
        caminho: "LICENSE",
        sha256: "832dd9e00a68dd83b3c3fb9f5588dad7dcf337a0db50f7d9483f310cd292e92e",
      },
    ],
  },
  {
    id: "mistral-nemo",
    licenca: "Apache-2.0",
    arquivos: [
      {
        nome: "tokenizer.json",
        fonte: "huggingface",
        repositorio: "mistralai/Mistral-Nemo-Instruct-2407",
        commit: "04d8a90549d23fc6bd7f642064003592df51e9b3",
        caminho: "tokenizer.json",
        sha256: "e11c71726323d33da7b8d6f6f269f1988931c0a52b7122bcdd8c05042974e0db",
      },
      {
        nome: "LICENSE",
        fonte: "github",
        repositorio: "mistralai/mistral-common",
        commit: "0977d705e7eed1927af46193cb684494719138c8",
        caminho: "LICENSE",
        sha256: "5ed6f79e77734b5a60740dd821af5ecac9a6f33709c860eea4e20fcb6cca7fcc",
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
 * @param {ArquivoDeVocabulario} arquivo O arquivo da tabela.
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
 * @returns {string | undefined} O `sha256Salvo` se o arquivo é compactado, senão o `sha256`;
 *   `undefined` se a tabela marca `compactar` sem o `sha256Salvo`.
 */
export const hashGravado = ({ compactar, sha256, sha256Salvo }) =>
  compactar ? sha256Salvo : sha256;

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
