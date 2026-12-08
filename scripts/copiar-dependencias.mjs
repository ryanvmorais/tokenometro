/**
 * @file Copia para `public/vendor/` as dependências que o navegador carrega.
 *
 * O site não tem build: o navegador busca módulos ES prontos. Os pacotes de tokenização já são
 * publicados nesse formato, então basta copiá-los de `node_modules` para dentro de `public/`,
 * sem transformar nada. A cópia leva só o que as entradas alcançam (seguindo os imports
 * relativos) e a licença de cada pacote, porque servir os arquivos é redistribuí-los. Cada
 * pacote fica numa pasta com o nome dele sem o `@` do escopo (`pastaNoVendor`).
 *
 * A cópia recusa o que o navegador não resolveria sozinho: import de pacote (`from "x"`),
 * endereço absoluto e import relativo que não aponta para um arquivo. Se uma versão nova de
 * uma dependência passar a fazer isso, o erro aparece aqui e nos testes, e não na página.
 *
 * Uso: `pnpm dependencias:copiar` (apaga e recria `public/vendor/`).
 */

// @ts-check

import { copyFile, mkdir, readFile, rm, stat } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// O QUE COPIAR
// ---------------------------------------------------------------------------

/**
 * @typedef {object} Dependencia
 * @property {string} pacote Nome do pacote, igual ao do `package.json`.
 * @property {string[]} entradas Módulos que a página importa, relativos à pasta do pacote.
 * @property {string[]} extras Arquivos copiados além dos alcançados pelas entradas.
 */

/**
 * As dependências do navegador. Cada entrada é um módulo que a página importa direto; o resto
 * do pacote só entra se uma entrada o alcançar.
 *
 * @type {Dependencia[]}
 */
export const DEPENDENCIAS = [
  {
    pacote: "gpt-tokenizer",
    // Um módulo por encoding da OpenAI: cada um traz o próprio vocabulário, e a página baixa
    // só o do encoding escolhido. O `GptEncoding` e o módulo dos padrões de divisão, sem
    // vocabulário, contam o Llama 4 com os ranks dele (ADR-4 da spec 003).
    entradas: [
      "esm/encoding/o200k_base.js",
      "esm/encoding/cl100k_base.js",
      "esm/GptEncoding.js",
      "esm/encodingParams/constants.js",
    ],
    // O `esm/package.json` marca a pasta como módulo ES para o Node; o navegador não o lê.
    extras: ["LICENSE", "esm/package.json"],
  },
  {
    pacote: "@huggingface/tokenizers",
    entradas: ["dist/tokenizers.min.mjs"],
    extras: ["LICENSE"],
  },
  // As fontes não têm módulo a importar: a folha da página declara o próprio `@font-face`, e
  // a cópia leva só os subconjuntos latinos, normais, que cobrem o português e o inglês.
  {
    pacote: "@fontsource-variable/chivo",
    entradas: [],
    extras: [
      "LICENSE",
      "files/chivo-latin-wght-normal.woff2",
      "files/chivo-latin-ext-wght-normal.woff2",
    ],
  },
  {
    pacote: "@fontsource-variable/chivo-mono",
    entradas: [],
    extras: [
      "LICENSE",
      "files/chivo-mono-latin-wght-normal.woff2",
      "files/chivo-mono-latin-ext-wght-normal.woff2",
    ],
  },
];

// <raiz>/scripts/copiar-dependencias.mjs  ->  <raiz>
const RAIZ = fileURLToPath(new URL("../", import.meta.url));

// ---------------------------------------------------------------------------
// A PASTA DE CADA PACOTE EM vendor/
// ---------------------------------------------------------------------------

/**
 * A pasta de um pacote dentro de `vendor/`: o nome dele sem o `@` do escopo
 * (`@huggingface/tokenizers` fica em `vendor/huggingface/tokenizers/`).
 *
 * A borda da Cloudflare responde 307 a todo caminho com `@` e manda para a forma com `%40`:
 * com o `@` no caminho, cada fonte e a biblioteca custariam uma ida e volta a mais.
 *
 * @param {string} pacote Nome do pacote, igual ao do `package.json`.
 * @returns {string} O caminho da pasta, relativo a `vendor/`, com `/`.
 */
export const pastaNoVendor = (pacote) => pacote.replace(/^@/, "");

/**
 * Separa um caminho servido de `vendor/` no pacote dono e no arquivo dentro dele.
 *
 * @param {string} caminho Relativo à raiz do site, como `vendor/huggingface/tokenizers/LICENSE`.
 * @param {Dependencia[]} [dependencias=DEPENDENCIAS] Onde procurar o pacote dono.
 * @returns {{ pacote: string, pasta: string, arquivo: string }} O nome do pacote, a pasta dele
 *   em `vendor/` e o caminho do arquivo dentro dela.
 * @throws {Error} Se o caminho não fica na pasta de nenhuma dependência.
 */
export const separarDoVendor = (caminho, dependencias = DEPENDENCIAS) => {
  for (const { pacote } of dependencias) {
    const pasta = pastaNoVendor(pacote);
    const prefixo = `vendor/${pasta}/`;
    if (caminho.startsWith(prefixo)) {
      return { pacote, pasta, arquivo: caminho.slice(prefixo.length) };
    }
  }
  throw new Error(`O caminho '${caminho}' não fica na pasta de nenhuma dependência.`);
};

/**
 * Recusa duas dependências cujas pastas em `vendor/` coincidem ou ficam uma dentro da outra.
 * Sem o `@`, o pacote `x` e o `@x/y` ficariam em `x/` e `x/y/`, e os arquivos se misturariam.
 *
 * @param {Dependencia[]} dependencias O que copiar.
 * @throws {Error} Se duas pastas se sobrepõem.
 */
const recusarPastasSobrepostas = (dependencias) => {
  const pastas = dependencias.map(({ pacote }) => ({ pacote, pasta: `${pastaNoVendor(pacote)}/` }));
  for (const a of pastas) {
    for (const b of pastas) {
      if (a !== b && b.pasta.startsWith(a.pasta)) {
        throw new Error(`Os pacotes '${a.pacote}' e '${b.pacote}' ficariam na mesma pasta.`);
      }
    }
  }
};

// ---------------------------------------------------------------------------
// IMPORTS DE UM MÓDULO
// ---------------------------------------------------------------------------

/**
 * @typedef {object} Comeco
 * @property {string | undefined} palavra `import` ou `export`.
 * @property {number} inicio Posição do começo da linha da declaração.
 * @property {number} fim Posição logo depois da palavra.
 */

// Começo de uma declaração estática de import ou de reexport, as que o navegador segue ao
// carregar um módulo. Ancorado no começo da linha: os pacotes trazem megabytes de vocabulário
// em strings, e um token como "import" no meio dos dados não é uma declaração.
const COMECO_DE_DECLARACAO = /^[ \t]*(import|export)\b/gm;
// Onde uma declaração se decide: no ponto e vírgula que a encerra ou na aspa que abre o
// especificador.
const DELIMITADOR = /[;'"]/g;
// `import x from "..."` e `export ... from "..."`: antes da aspa vem a palavra `from`.
const TERMINA_EM_FROM = /\bfrom\s*$/;

/**
 * Lista os especificadores que um módulo importa ou reexporta de forma estática.
 *
 * Anda pelo texto uma vez só, de delimitador em delimitador, e por isso o tempo cresce com o
 * tamanho do arquivo, qualquer que seja o conteúdo. Uma expressão regular com um trecho de
 * tamanho livre entre a palavra e a aspa releria o resto do arquivo a cada linha começada em
 * `export`, e um arquivo de megabytes montado para isso prenderia a cópia por minutos.
 *
 * @param {string} codigo Texto do módulo.
 * @returns {string[]} Os especificadores, na ordem em que aparecem.
 */
export const listarEspecificadores = (codigo) => {
  /** @type {Comeco[]} */
  const comecos = Array.from(codigo.matchAll(COMECO_DE_DECLARACAO), (achado) => ({
    palavra: achado[1],
    inicio: achado.index,
    fim: achado.index + achado[0].length,
  }));

  /** @type {string[]} */
  const especificadores = [];
  // `proximo` e `posicao` só avançam: é o que garante a passada única.
  let proximo = 0;
  let posicao = 0;
  for (;;) {
    DELIMITADOR.lastIndex = posicao;
    const delimitador = DELIMITADOR.exec(codigo);
    if (delimitador === null) break;

    // Vale a declaração mais próxima do delimitador: num código sem ponto e vírgula, a
    // declaração anterior fica sem fecho e não pode esconder a seguinte.
    /** @type {Comeco | null} */
    let declaracao = null;
    for (; proximo < comecos.length; proximo += 1) {
      const comeco = comecos[proximo];
      if (comeco === undefined || comeco.fim > delimitador.index) break;
      if (comeco.inicio >= posicao) declaracao = comeco;
    }

    posicao = delimitador.index + 1;
    if (delimitador[0] === ";" || declaracao === null) continue;

    const clausula = codigo.slice(declaracao.fim, delimitador.index);
    const soDeEfeito = declaracao.palavra === "import" && clausula.trim() === "";
    if (!soDeEfeito && !TERMINA_EM_FROM.test(clausula)) continue;

    const fecho = codigo.indexOf(delimitador[0], posicao);
    if (fecho === -1) break;
    especificadores.push(codigo.slice(posicao, fecho));
    posicao = fecho + 1;
  }
  return especificadores;
};

// Teto, em caracteres, do texto de arquivo de pacote que entra numa mensagem de erro.
const MAXIMO_NA_MENSAGEM = 120;
// Controle, formatação (como a troca de direção do texto), substituto solto, uso privado, não
// atribuído e separador de linha ou de parágrafo: o que não se vê, ou muda o que se vê.
const INVISIVEL = /[\p{C}\p{Zl}\p{Zp}]/gu;

/**
 * Prepara, para uma mensagem de erro, um texto lido de um arquivo de pacote.
 *
 * O texto é de terceiros: pode ser longo e trazer quebra de linha ou caractere de controle, que
 * mudariam a leitura do terminal e do log do CI. Sai cortado no teto, com cada caractere
 * invisível trocado pelo código dele (`<U+001B>`).
 *
 * @param {string} texto Texto lido de um arquivo de pacote.
 * @returns {string} O texto cortado e sem caractere invisível.
 */
const citar = (texto) => {
  const cortado = texto.length > MAXIMO_NA_MENSAGEM;
  const visivel = (cortado ? texto.slice(0, MAXIMO_NA_MENSAGEM) : texto).replace(
    INVISIVEL,
    (caractere) =>
      `<U+${(caractere.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}>`,
  );
  return cortado ? `${visivel}...` : visivel;
};

/**
 * Diz se o caminho aponta para um arquivo que existe.
 *
 * @param {string} caminho Caminho absoluto.
 * @returns {Promise<boolean>} `true` se existe e é arquivo.
 */
const ehArquivo = async (caminho) => {
  try {
    return (await stat(caminho)).isFile();
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------------------
// O QUE AS ENTRADAS ALCANÇAM
// ---------------------------------------------------------------------------

/**
 * Lista os arquivos de um pacote que as entradas alcançam pelos imports relativos.
 *
 * @param {string} pastaDoPacote Caminho absoluto da pasta do pacote.
 * @param {string[]} entradas Módulos de partida, relativos à pasta do pacote.
 * @returns {Promise<string[]>} Caminhos relativos à pasta do pacote, com `/`, em ordem
 *   alfabética.
 * @throws {Error} Se uma entrada não existe, ou se um módulo importa algo que o navegador não
 *   resolve sozinho (pacote, endereço absoluto, arquivo fora do pacote ou que não existe).
 */
export const listarAlcancados = async (pastaDoPacote, entradas) => {
  const raizDoPacote = resolve(pastaDoPacote);
  /** @type {Set<string>} */
  const vistos = new Set();
  const fila = entradas.map((entrada) => resolve(raizDoPacote, entrada));

  for (const entrada of fila) {
    if (!(await ehArquivo(entrada))) {
      throw new Error(`A entrada '${relative(raizDoPacote, entrada)}' não existe no pacote.`);
    }
  }

  // Busca em largura: a fila cresce com o que cada módulo importa, e `vistos` evita o laço
  // quando dois módulos se importam.
  for (const modulo of fila) {
    if (vistos.has(modulo)) continue;
    vistos.add(modulo);

    const origem = relative(raizDoPacote, modulo).split(sep).join("/");
    for (const especificador of listarEspecificadores(await readFile(modulo, "utf8"))) {
      // O nome do arquivo e o especificador vêm do pacote: entram na mensagem já tratados.
      const quem = `'${citar(origem)}' importa '${citar(especificador)}'`;
      if (!especificador.startsWith("./") && !especificador.startsWith("../")) {
        throw new Error(`${quem}, que o navegador não resolve sem empacotador.`);
      }
      const alvo = resolve(dirname(modulo), especificador);
      if (!alvo.startsWith(raizDoPacote + sep)) {
        throw new Error(`${quem}, que fica fora do pacote.`);
      }
      if (!(await ehArquivo(alvo))) {
        throw new Error(
          `${quem}, que não é um arquivo do pacote: o navegador busca o endereço exato, com a ` +
            "extensão.",
        );
      }
      fila.push(alvo);
    }
  }

  return Array.from(vistos, (caminho) =>
    relative(raizDoPacote, caminho).split(sep).join("/"),
  ).sort();
};

// ---------------------------------------------------------------------------
// CÓPIA
// ---------------------------------------------------------------------------

/**
 * @typedef {object} Copiado
 * @property {string} pacote Nome do pacote.
 * @property {string} versao Versão lida do `package.json` do pacote.
 * @property {string[]} arquivos Caminhos copiados, relativos à pasta do pacote, com `/`.
 * @property {number} bytes Soma do tamanho dos arquivos copiados.
 */

// Formato do SemVer: `1.2.3`, com pré-lançamento (`-rc.1`) e build (`+exp.5`) opcionais.
const VERSAO = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/**
 * Lê a versão de um pacote instalado.
 *
 * O `package.json` vem do pacote, e a versão sai no terminal: só passa a que tem o formato de
 * uma versão. A mensagem de erro não repete nada do arquivo, nem o texto do erro do
 * `JSON.parse`, que cita um trecho dele.
 *
 * @param {string} pastaDoPacote Caminho absoluto da pasta do pacote.
 * @param {string} pacote Nome do pacote, para a mensagem de erro.
 * @returns {Promise<string>} A versão.
 * @throws {Error} Se o `package.json` não é JSON ou não traz uma versão nesse formato.
 */
const lerVersao = async (pastaDoPacote, pacote) => {
  /** @type {unknown} */
  let versao;
  try {
    versao = JSON.parse(await readFile(join(pastaDoPacote, "package.json"), "utf8")).version;
  } catch {
    // Arquivo que não é JSON, ou que é `null`: segue sem versão e cai no erro abaixo.
  }
  if (typeof versao !== "string" || !VERSAO.test(versao)) {
    throw new Error(`Não foi possível ler a versão no package.json do pacote '${pacote}'.`);
  }
  return versao;
};

/**
 * Copia as dependências do navegador, apagando antes o destino para não sobrar arquivo de uma
 * versão anterior.
 *
 * @param {object} opcoes Onde ler, onde gravar e o que copiar.
 * @param {string} opcoes.origem Pasta com os pacotes instalados (o `node_modules`).
 * @param {string} opcoes.destino Pasta de destino; é apagada e recriada.
 * @param {Dependencia[]} [opcoes.dependencias=DEPENDENCIAS] O que copiar.
 * @returns {Promise<Copiado[]>} O que foi copiado, um item por pacote.
 * @throws {Error} Se duas dependências ficariam na mesma pasta, se um pacote ou um arquivo
 *   esperado não existe, se a versão do pacote não pode ser lida, ou se `listarAlcancados`
 *   recusa um import.
 */
export const copiarDependencias = async ({ origem, destino, dependencias = DEPENDENCIAS }) => {
  recusarPastasSobrepostas(dependencias);
  await rm(destino, { recursive: true, force: true });

  /** @type {Copiado[]} */
  const copiados = [];
  for (const { pacote, entradas, extras } of dependencias) {
    const pastaDoPacote = join(origem, pacote);
    if (!(await ehArquivo(join(pastaDoPacote, "package.json")))) {
      throw new Error(`O pacote '${pacote}' não está instalado em '${origem}'.`);
    }
    const versao = await lerVersao(pastaDoPacote, pacote);

    const arquivos = [...(await listarAlcancados(pastaDoPacote, entradas)), ...extras].sort();
    let bytes = 0;
    for (const arquivo of arquivos) {
      const de = join(pastaDoPacote, arquivo);
      if (!(await ehArquivo(de))) {
        throw new Error(`O arquivo '${arquivo}' não existe no pacote '${pacote}'.`);
      }
      const para = join(destino, pastaNoVendor(pacote), arquivo);
      await mkdir(dirname(para), { recursive: true });
      await copyFile(de, para);
      bytes += (await stat(para)).size;
    }
    copiados.push({ pacote, versao, arquivos, bytes });
  }
  return copiados;
};

// ---------------------------------------------------------------------------
// LINHA DE COMANDO
// ---------------------------------------------------------------------------

if (import.meta.main) {
  const copiados = await copiarDependencias({
    origem: join(RAIZ, "node_modules"),
    destino: join(RAIZ, "public", "vendor"),
  });
  for (const { pacote, versao, arquivos, bytes } of copiados) {
    const megabytes = (bytes / 1_000_000).toFixed(2);
    console.log(`${pacote}@${versao}: ${arquivos.length} arquivos, ${megabytes} MB`);
  }
}
