/**
 * @file Baixa para `public/vocabularios/` os vocabulários dos modelos abertos (ADR-7).
 *
 * Cada arquivo vem de um endereço fixado num commit e só é gravado se o SHA-256 bater com o da
 * tabela. Os arquivos ficam versionados: trocar um vocabulário é mudar a tabela e rodar o script
 * de novo, e a troca aparece no diff. Ao lado de cada vocabulário vai a licença dele, porque
 * servir o arquivo é redistribuí-lo; o do Llama 3 leva também a política de uso aceitável, que a
 * licença incorpora.
 *
 * Tudo é conferido antes de gravar: um hash diferente, ou uma resposta com erro, aborta a rodada
 * sem escrever nenhum arquivo. Um arquivo que já está no disco com o hash certo não é baixado de
 * novo, e por isso rodar o script com tudo em dia não muda nada.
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
 * @property {string} sha256 O hash esperado, em hexadecimal.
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
 * @property {number} bytes O tamanho do arquivo.
 */

/**
 * Baixa os vocabulários que faltam ou que estão diferentes no disco, confere o hash de cada um e
 * só então grava todos.
 *
 * @param {object} opcoes
 * @param {string} opcoes.destino A pasta dos vocabulários (`public/vocabularios`).
 * @param {(endereco: string) => Promise<Response>} [opcoes.buscar=fetch] Quem busca na rede.
 * @param {readonly Vocabulario[]} [opcoes.vocabularios=VOCABULARIOS] O que baixar.
 * @returns {Promise<Resultado[]>} Um item por arquivo, na ordem da tabela.
 * @throws {Error} Se uma resposta vem com erro ou se um hash não bate; nesse caso nada é gravado.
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
      if (noDisco !== null && calcularSha256(noDisco) === arquivo.sha256) {
        resultados.push({ id, nome: arquivo.nome, situacao: "igual", bytes: noDisco.length });
        continue;
      }

      const endereco = enderecoDoArquivo(arquivo);
      const resposta = await buscar(endereco);
      if (!resposta.ok) {
        throw new Error(`${id}/${arquivo.nome}: ${endereco} respondeu ${resposta.status}.`);
      }
      const conteudo = new Uint8Array(await resposta.arrayBuffer());
      const hash = calcularSha256(conteudo);
      if (hash !== arquivo.sha256) {
        throw new Error(
          `${id}/${arquivo.nome}: o SHA-256 baixado (${hash}) não é o da tabela ` +
            `(${arquivo.sha256}). Nada foi gravado.`,
        );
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
