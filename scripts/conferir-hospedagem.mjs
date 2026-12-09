/**
 * @file Confere o site no ar contra a pasta `public/` (RF-09 da spec 002; ADR-7 e ADR-9).
 *
 * Os testes de arquivo garantem o que é enviado, não o que chega: o `_headers` pode estar certo
 * e não valer na 404, o `.mjs` pode chegar com um tipo que o navegador recusa, a borda pode não
 * comprimir um vocabulário de 14 MB e uma configuração do painel pode injetar um script na
 * página. Este script consulta o endereço real e compara cada resposta com o arquivo de
 * `public/`, byte a byte, contando os bytes como chegam pela rede.
 *
 * As respostas são lidas por `node:https`, e não pelo `fetch`: o `fetch` descomprime sozinho e
 * esconde o que o visitante baixa. A lógica fica em funções exportadas, com a rede entrando por
 * parâmetro, para os testes rodarem sem ela.
 *
 * Uso: `pnpm hospedagem:conferir`, depois de `pnpm dependencias:copiar`. Repete a conferência
 * que falha (`conferirComEspera`), escreve uma tabela no terminal e, no GitHub Actions, também
 * no resumo do run (`$GITHUB_STEP_SUMMARY`), e sai com código 1 se alguma verificação falhar.
 */

// @ts-check

import { createHash } from "node:crypto";
import { appendFile, readFile, stat } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync, gunzipSync, inflateSync, zstdDecompressSync } from "node:zlib";

import { CATALOGO } from "../public/js/catalogo.js";
import { listarAlcancados, separarDoVendor } from "./copiar-dependencias.mjs";

/** @typedef {import("../public/js/catalogo.js").Tokenizador} Tokenizador */

/**
 * @typedef {object} Resposta
 * @property {number} status O código HTTP.
 * @property {Headers} cabecalhos Os cabeçalhos; um cabeçalho repetido vem com os valores unidos
 *   por `, `.
 * @property {Uint8Array} corpoCru O corpo como chegou, comprimido ou não.
 * @property {Uint8Array} corpo O corpo descomprimido.
 */

/**
 * @typedef {(endereco: string, cabecalhos?: Record<string, string>) => Promise<Resposta>} Buscar
 */

/**
 * @typedef {object} Verificacao
 * @property {string} nome O número da verificação no design e o que ela confere.
 * @property {boolean} ok Se passou.
 * @property {string} detalhe O que falhou ou, se passou, o que foi medido.
 */

/**
 * @typedef {object} ResultadoConferencia
 * @property {boolean} ok Se todas as verificações passaram.
 * @property {Verificacao[]} verificacoes Na ordem do design.
 * @property {number} [tentativa] Em que tentativa de `conferirComEspera` saiu o resultado.
 * @property {number} [tentativas] Quantas tentativas `conferirComEspera` podia fazer.
 */

// ---------------------------------------------------------------------------
// CONSTANTES
// ---------------------------------------------------------------------------

// <raiz>/scripts/conferir-hospedagem.mjs  ->  <raiz>
const RAIZ = fileURLToPath(new URL("../", import.meta.url));

// Quanto o download real de um tokenizador pode passar do `bytesDownload` do catálogo (RF-06):
// o número que o seletor mostra só vale se a borda comprime perto do nível da medida.
export const MARGEM_DA_COMPRESSAO = 1.1;

// O `Accept-Encoding` do Chrome: as páginas e o código são pedidos como um navegador os pede, e
// a soma dos vocabulários com ele vai só para a tabela (o catálogo promete o brotli).
const ACCEPT_DO_CHROME = "gzip, deflate, br, zstd";

// O cache padrão da plataforma, que revalida a cada visita (ADR-5).
const CACHE_DA_PLATAFORMA = "public, max-age=0, must-revalidate";

// Um caminho que não existe em `public/`, com subpastas, para a 404 servida em qualquer nível.
const CAMINHO_INEXISTENTE = "conferencia-caminho-inexistente/a/b";

// A linha que fecha o bloco que a zona põe na frente do `robots.txt` de todo host (ADR-7).
const FIM_DO_BLOCO_DA_ZONA = "# END Cloudflare Managed Content";

// O código da página que a verificação 4 pede, além de um módulo de cada biblioteca.
const CODIGO_DA_PAGINA = ["css/pagina.css", "js/pagina.js", "js/tokenizador.worker.js"];

// Quanto esperar por uma resposta: o maior vocabulário (o do Gemma 4) tem 13,6 MB sem compressão.
const TEMPO_LIMITE_MS = 60_000;

// Logo depois do deploy, o ponto da borda que atende o runner pode servir a versão anterior por
// alguns segundos: a conferência que falha é repetida, até 90 s depois da primeira.
export const TENTATIVAS = 4;
export const PAUSA_ENTRE_TENTATIVAS_MS = 30_000;

// ---------------------------------------------------------------------------
// CABEÇALHOS E ROBOTS.TXT
// ---------------------------------------------------------------------------

/**
 * Lê as regras de um arquivo `_headers`: o caminho sem recuo, os cabeçalhos recuados embaixo
 * dele. Linha começada por `#` é comentário, e linha em branco separa as regras.
 *
 * @param {string} texto O conteúdo do arquivo.
 * @returns {Map<string, Map<string, string>>} Caminho → nome do cabeçalho (minúsculo) → valor.
 * @throws {Error} Se um cabeçalho aparece antes de qualquer caminho ou se repete na regra.
 */
export const lerRegras = (texto) => {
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
 * Lê `public/_headers` e devolve os cabeçalhos da regra `/*`, os que toda resposta traz.
 *
 * @param {string} textoHeaders O conteúdo do arquivo.
 * @returns {Map<string, string>} Nome do cabeçalho (minúsculo) → valor.
 * @throws {Error} Se o arquivo não tem a regra `/*`, ou se `lerRegras` o recusa.
 */
export const lerCabecalhosEsperados = (textoHeaders) => {
  const gerais = lerRegras(textoHeaders).get("/*");
  if (gerais === undefined) throw new Error("o _headers não tem a regra /*");
  return gerais;
};

/**
 * Compara os cabeçalhos esperados com os de uma resposta.
 *
 * @param {Map<string, string>} esperados Nome (minúsculo) → valor, de `lerCabecalhosEsperados`.
 * @param {Headers} recebidos Os cabeçalhos da resposta.
 * @returns {string[]} Um problema por cabeçalho que faltou, se repetiu ou veio com outro valor;
 *   vazia se todos vieram certos.
 */
export const compararCabecalhos = (esperados, recebidos) => {
  /** @type {string[]} */
  const problemas = [];
  for (const [nome, valor] of esperados) {
    const recebido = recebidos.get(nome);
    if (recebido === null) {
      problemas.push(`falta ${nome}`);
      continue;
    }
    if (recebido === valor) continue;
    // `Headers` une os valores de um cabeçalho repetido com `, `. Repetido com o mesmo valor é
    // defeito de configuração (duas regras somando), não um valor diferente.
    const vezes = recebido.split(valor).length - 1;
    const repetido = vezes > 1 && recebido === Array(vezes).fill(valor).join(", ");
    problemas.push(repetido ? `${nome} repetido ${vezes} vezes` : `${nome} com outro valor`);
  }
  return problemas;
};

/**
 * Tira do `robots.txt` servido o bloco gerenciado que a zona põe na frente dele, se houver.
 *
 * @param {string} texto O `robots.txt` como chegou.
 * @returns {string} O texto depois da linha que fecha o bloco, sem as linhas em branco que o
 *   separam; o texto intacto se não há bloco.
 */
export const semBlocoDaZona = (texto) => {
  const fim = texto.indexOf(FIM_DO_BLOCO_DA_ZONA);
  if (fim === -1) return texto;
  return texto.slice(fim + FIM_DO_BLOCO_DA_ZONA.length).replace(/^(\r?\n)+/, "");
};

// ---------------------------------------------------------------------------
// A REDE
// ---------------------------------------------------------------------------

/**
 * Descomprime um corpo pela codificação do `Content-Encoding`.
 *
 * @param {Buffer} cru O corpo como chegou.
 * @param {string | null} codificacao O `Content-Encoding`, ou `null` se não veio.
 * @returns {Buffer} O corpo descomprimido.
 * @throws {Error} Se a codificação não é uma das que o navegador aceita.
 */
const descomprimir = (cru, codificacao) => {
  // Um 304 ou uma resposta vazia podem trazer o `Content-Encoding` sem corpo nenhum.
  if (cru.length === 0) return cru;
  // Codificações em sequência são desfeitas da última para a primeira.
  const etapas = (codificacao ?? "")
    .split(",")
    .map((etapa) => etapa.trim().toLowerCase())
    .filter((etapa) => etapa !== "" && etapa !== "identity")
    .reverse();
  let corpo = cru;
  for (const etapa of etapas) {
    if (etapa === "br") corpo = brotliDecompressSync(corpo);
    else if (etapa === "gzip") corpo = gunzipSync(corpo);
    else if (etapa === "deflate") corpo = inflateSync(corpo);
    else if (etapa === "zstd") corpo = zstdDecompressSync(corpo);
    else throw new Error(`Content-Encoding desconhecido: ${etapa}`);
  }
  return corpo;
};

/**
 * Faz um `GET` e devolve a resposta com os bytes como chegaram e descomprimidos. Não segue
 * redirecionamentos: o 307 da página de licenças e o redirecionamento do `http://` são o que a
 * conferência quer ver.
 *
 * @type {Buscar}
 * @throws {Error} Se a conexão falha, se o tempo acaba ou se o corpo não pode ser
 *   descomprimido.
 */
export const buscar = (endereco, cabecalhos = {}) =>
  new Promise((resolver, rejeitar) => {
    const url = new URL(endereco);
    const cliente = url.protocol === "https:" ? https : url.protocol === "http:" ? http : null;
    if (cliente === null) {
      rejeitar(new Error(`esquema não suportado: ${url.protocol}`));
      return;
    }
    const pedido = cliente.get(
      url,
      { headers: cabecalhos, timeout: TEMPO_LIMITE_MS },
      (resposta) => {
        /** @type {Buffer[]} */
        const partes = [];
        resposta.on("data", (parte) => partes.push(parte));
        resposta.on("error", rejeitar);
        resposta.on("end", () => {
          try {
            // Pelos `rawHeaders`, um cabeçalho repetido chega ao `Headers` como veio.
            const recebidos = new Headers();
            for (let i = 0; i + 1 < resposta.rawHeaders.length; i += 2) {
              recebidos.append(
                /** @type {string} */ (resposta.rawHeaders[i]),
                /** @type {string} */ (resposta.rawHeaders[i + 1]),
              );
            }
            const corpoCru = Buffer.concat(partes);
            resolver({
              status: resposta.statusCode ?? 0,
              cabecalhos: recebidos,
              corpoCru,
              corpo: descomprimir(corpoCru, recebidos.get("content-encoding")),
            });
          } catch (erro) {
            rejeitar(erro);
          }
        });
      },
    );
    pedido.on("timeout", () => pedido.destroy(new Error("tempo esgotado")));
    pedido.on("error", rejeitar);
  });

// ---------------------------------------------------------------------------
// APOIO DA CONFERÊNCIA
// ---------------------------------------------------------------------------

/**
 * O SHA-256 de um conteúdo.
 *
 * @param {Uint8Array} conteudo Os bytes.
 * @returns {string} O hash em hexadecimal.
 */
const sha256 = (conteudo) => createHash("sha256").update(conteudo).digest("hex");

/**
 * Formata uma quantidade de bytes como a tabela a mostra.
 *
 * @param {number} bytes A quantidade.
 * @returns {string} Com separador de milhar, como `964.692 B`.
 */
const formatarBytes = (bytes) => `${bytes.toLocaleString("pt-BR")} B`;

/**
 * Lista os arquivos que o visitante baixa para um tokenizador: os `arquivos` do catálogo e,
 * nos de `vendor/`, o que eles importam. É o mesmo conjunto que o teste do catálogo soma.
 *
 * @param {string} pasta A pasta `public/`, com o `vendor/` já copiado.
 * @param {Tokenizador} tokenizador O tokenizador do catálogo.
 * @returns {Promise<string[]>} Caminhos relativos à raiz do site, sem repetição.
 * @throws {Error} Se um arquivo de `vendor/` não é de nenhuma dependência, ou se `listarAlcancados`
 *   recusa um import ou não acha uma entrada.
 */
export const arquivosDoTokenizador = async (pasta, tokenizador) => {
  /** @type {Set<string>} */
  const arquivos = new Set();
  for (const arquivo of tokenizador.arquivos) {
    if (!arquivo.startsWith("vendor/")) {
      arquivos.add(arquivo);
      continue;
    }
    const { pasta: pastaDoPacote, arquivo: entrada } = separarDoVendor(arquivo);
    const raizDoPacote = join(pasta, "vendor", pastaDoPacote);
    for (const alcancado of await listarAlcancados(raizDoPacote, [entrada])) {
      arquivos.add(`vendor/${pastaDoPacote}/${alcancado}`);
    }
  }
  return [...arquivos];
};

// ---------------------------------------------------------------------------
// CONFERÊNCIA
// ---------------------------------------------------------------------------

/**
 * Roda as verificações do RF-09 contra `endereco`, na ordem do design: as páginas, a 404, o
 * código, os vocabulários e a revalidação, a descoberta, o `_headers` e o `http://`.
 *
 * @param {object} opcoes Onde conferir e contra o quê.
 * @param {string} opcoes.endereco A raiz do site no ar, com `https://` e a barra final.
 * @param {string} opcoes.pasta A pasta `public/`, com o `vendor/` já copiado.
 * @param {Buscar} opcoes.buscar Faz os pedidos; os testes passam um montado.
 * @param {readonly Tokenizador[]} [opcoes.catalogo=CATALOGO] Os tokenizadores e o tamanho
 *   prometido de cada download.
 * @returns {Promise<ResultadoConferencia>} Uma verificação por item, e `ok` se todas passaram.
 *   Uma falha de conexão reprova a verificação em que aconteceu, não a conferência inteira.
 * @throws {Error} Se a pasta não tem o `vendor/` ou o `_headers`, ou se um arquivo dela não
 *   pode ser lido: sem eles não há com o que comparar.
 */
export const conferirHospedagem = async ({ endereco, pasta, buscar, catalogo = CATALOGO }) => {
  // 1. O que vem de `public/`. Ler antes de pedir qualquer coisa: uma pasta incompleta é erro
  // de quem roda, não do site.
  if (!(await stat(join(pasta, "vendor")).catch(() => null))?.isDirectory()) {
    throw new Error("Falta public/vendor/: rode `pnpm dependencias:copiar` antes.");
  }
  const textoHeaders = await readFile(join(pasta, "_headers"), "utf8");
  const esperados = lerCabecalhosEsperados(textoHeaders);
  const arquivosPorTokenizador = await Promise.all(
    catalogo.map((tokenizador) => arquivosDoTokenizador(pasta, tokenizador)),
  );

  /** @type {Map<string, Promise<Buffer>>} */
  const locais = new Map();
  /** @param {string} caminho Relativo à raiz do site. */
  const lerLocal = (caminho) => {
    if (!locais.has(caminho)) locais.set(caminho, readFile(join(pasta, caminho)));
    return /** @type {Promise<Buffer>} */ (locais.get(caminho));
  };

  // 2. Os pedidos ao `https://`. A verificação 8 só aceita a recusa do `http://` se ao menos
  // um deles abriu.
  const raiz = new URL(endereco);
  let httpsAbriu = false;
  /**
   * @param {string} caminho Relativo à raiz do site.
   * @param {Record<string, string>} [cabecalhos] Os cabeçalhos do pedido.
   */
  const pedir = async (caminho, cabecalhos = { "accept-encoding": ACCEPT_DO_CHROME }) => {
    const resposta = await buscar(new URL(caminho, raiz).href, cabecalhos);
    httpsAbriu = true;
    return resposta;
  };

  /** @type {Verificacao[]} */
  const verificacoes = [];
  /**
   * Roda uma verificação; o que ela devolve é o resumo do que foi medido.
   *
   * @param {string} nome O nome na tabela.
   * @param {(problemas: string[]) => Promise<string>} conferir Anota cada problema na lista.
   */
  const verificar = async (nome, conferir) => {
    /** @type {string[]} */
    const problemas = [];
    let resumo = "";
    try {
      resumo = await conferir(problemas);
    } catch (erro) {
      problemas.push(`não abriu: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
    const ok = problemas.length === 0;
    // Na falha, só os problemas: o resumo é o que a verificação diz quando passa ("corpo e
    // cabeçalhos iguais") e contradiria o problema na mesma linha.
    verificacoes.push({ nome, ok, detalhe: ok ? resumo : problemas.join("; ") });
  };

  /**
   * Confere o status, o corpo contra o arquivo de `public/` e os cabeçalhos do `_headers`.
   *
   * @param {string[]} problemas Onde anotar.
   * @param {Resposta} resposta A resposta.
   * @param {number} status O status esperado.
   * @param {string} arquivo O arquivo de `public/` que deveria ter vindo.
   */
  const conferirArquivo = async (problemas, resposta, status, arquivo) => {
    if (resposta.status !== status) problemas.push(`${arquivo}: status ${resposta.status}`);
    // Doze caracteres do hash bastam para ver na tabela que os dois corpos diferem.
    const esperado = sha256(await lerLocal(arquivo)).slice(0, 12);
    const recebido = sha256(resposta.corpo).slice(0, 12);
    if (recebido !== esperado) {
      problemas.push(`${arquivo}: corpo diferente (sha256 ${recebido}, esperado ${esperado})`);
    }
    for (const problema of compararCabecalhos(esperados, resposta.cabecalhos)) {
      problemas.push(`${arquivo}: ${problema}`);
    }
  };

  // 3. As verificações 1 a 3: as páginas e a 404, inteiras e com os cabeçalhos.
  await verificar("1. Página inicial", async (problemas) => {
    const resposta = await pedir("");
    await conferirArquivo(problemas, resposta, 200, "index.html");
    const cache = resposta.cabecalhos.get("cache-control");
    if (cache !== CACHE_DA_PLATAFORMA) problemas.push(`Cache-Control ${cache ?? "ausente"}`);
    return "200, corpo e cabeçalhos iguais";
  });

  await verificar("2. Página de licenças", async (problemas) => {
    const redirecionamento = await pedir("licencas.html");
    const destino = redirecionamento.cabecalhos.get("location");
    const caminho = destino === null ? null : new URL(destino, raiz).pathname;
    if (redirecionamento.status !== 307 || caminho !== "/licencas") {
      problemas.push(
        `/licencas.html: ${redirecionamento.status} para ${destino ?? "lugar nenhum"}`,
      );
    }
    await conferirArquivo(problemas, await pedir("licencas"), 200, "licencas.html");
    return "307 para /licencas, que dá 200 com o corpo igual";
  });

  await verificar("3. Página 404", async (problemas) => {
    await conferirArquivo(problemas, await pedir(CAMINHO_INEXISTENTE), 404, "404.html");
    return "404 com o corpo e os cabeçalhos iguais";
  });

  // 4. O código: a página e o primeiro módulo de cada biblioteca do catálogo. O `.mjs` precisa
  // chegar como JavaScript, ou o navegador recusa o módulo.
  const codigo = [
    ...CODIGO_DA_PAGINA,
    ...new Set(
      catalogo.flatMap(({ arquivos }) =>
        arquivos.filter((arquivo) => arquivo.startsWith("vendor/")),
      ),
    ),
  ];
  await verificar("4. Código", async (problemas) => {
    for (const arquivo of codigo) {
      const resposta = await pedir(arquivo);
      await conferirArquivo(problemas, resposta, 200, arquivo);
      const tipo = resposta.cabecalhos.get("content-type") ?? "";
      const tipoCerto = arquivo.endsWith(".css")
        ? /^text\/css\b/i.test(tipo)
        : /^(text|application)\/javascript\b/i.test(tipo);
      if (!tipoCerto) problemas.push(`${arquivo}: Content-Type ${tipo || "ausente"}`);
    }
    return `${codigo.length} arquivos, com o tipo, o corpo e os cabeçalhos certos`;
  });

  // 5. Os vocabulários. Cada arquivo é medido uma vez por `Accept-Encoding`, mesmo que dois
  // tokenizadores o compartilhem (a biblioteca dos modelos abertos).
  /** @type {Map<string, Promise<{ problemas: string[], cru: number, codificacao: string }>>} */
  const medidas = new Map();
  /**
   * @param {string} arquivo Relativo à raiz do site.
   * @param {string} aceita O `Accept-Encoding` do pedido.
   */
  const medir = (arquivo, aceita) => {
    const chave = `${aceita}\n${arquivo}`;
    if (!medidas.has(chave)) {
      medidas.set(
        chave,
        (async () => {
          const resposta = await pedir(arquivo, { "accept-encoding": aceita });
          const codificacao = resposta.cabecalhos.get("content-encoding") ?? "nenhuma";
          /** @type {string[]} */
          const problemas = [];
          if (resposta.status !== 200) problemas.push(`${arquivo}: status ${resposta.status}`);
          if (sha256(resposta.corpo) !== sha256(await lerLocal(arquivo))) {
            problemas.push(`${arquivo}: corpo diferente`);
          }
          return { problemas, cru: resposta.corpoCru.length, codificacao };
        })(),
      );
    }
    return /** @type {Promise<{ problemas: string[], cru: number, codificacao: string }>} */ (
      medidas.get(chave)
    );
  };

  for (const [indice, tokenizador] of catalogo.entries()) {
    const arquivos = arquivosPorTokenizador[indice] ?? [];
    await verificar(`5. Vocabulário ${tokenizador.id}`, async (problemas) => {
      let emBrotli = 0;
      for (const arquivo of arquivos) {
        const medida = await medir(arquivo, "br");
        problemas.push(...medida.problemas);
        if (medida.codificacao !== "br") {
          problemas.push(`${arquivo}: sem brotli (Content-Encoding ${medida.codificacao})`);
        }
        emBrotli += medida.cru;
      }
      const prometido = tokenizador.bytesDownload;
      const proporcao = ((emBrotli / prometido) * 100).toFixed(1).replace(".", ",");
      const medida = `br: ${formatarBytes(emBrotli)}, ${proporcao}% dos ${formatarBytes(prometido)}`;
      if (emBrotli > prometido * MARGEM_DA_COMPRESSAO) {
        // A medida vai no problema: na falha, o resumo, que também a traz, não aparece.
        problemas.push(
          `acima de ${Math.round(MARGEM_DA_COMPRESSAO * 100)}% do catálogo: ${medida}`,
        );
      }

      let comoChrome = 0;
      /** @type {Set<string>} */
      const codificacoes = new Set();
      for (const arquivo of arquivos) {
        const medida = await medir(arquivo, ACCEPT_DO_CHROME);
        comoChrome += medida.cru;
        codificacoes.add(medida.codificacao);
      }
      return (
        `${arquivos.length} arquivos; ${medida} do catálogo; como o Chrome: ` +
        `${formatarBytes(comoChrome)} (${[...codificacoes].sort().join(", ")})`
      );
    });
  }

  // A revalidação (RF-04): o primeiro vocabulário aberto, pedido de novo com o `ETag`.
  const vocabulario = catalogo
    .flatMap(({ arquivos }) => arquivos)
    .find((arquivo) => arquivo.startsWith("vocabularios/"));
  await verificar("5. Revalidação", async (problemas) => {
    if (vocabulario === undefined) {
      problemas.push("o catálogo não tem vocabulário aberto");
      return "";
    }
    const primeira = await pedir(vocabulario, { "accept-encoding": "br" });
    const etag = primeira.cabecalhos.get("etag");
    if (etag === null) {
      problemas.push(`${vocabulario}: sem ETag`);
      return "";
    }
    const segunda = await pedir(vocabulario, { "accept-encoding": "br", "if-none-match": etag });
    if (segunda.status !== 304)
      problemas.push(`${vocabulario}: ${segunda.status} com If-None-Match`);
    return `${vocabulario}: 304 com o ETag`;
  });

  // 6. A descoberta. A zona pode pôr o bloco dela na frente do `robots.txt` (ADR-7).
  await verificar("6. Descoberta", async (problemas) => {
    const robots = await pedir("robots.txt");
    const textoRobots = Buffer.from(robots.corpo).toString("utf8");
    if (robots.status !== 200) problemas.push(`robots.txt: status ${robots.status}`);
    if (semBlocoDaZona(textoRobots) !== (await lerLocal("robots.txt")).toString("utf8")) {
      problemas.push("robots.txt: corpo diferente");
    }
    const sitemap = await pedir("sitemap.xml");
    if (sitemap.status !== 200) problemas.push(`sitemap.xml: status ${sitemap.status}`);
    if (sha256(sitemap.corpo) !== sha256(await lerLocal("sitemap.xml"))) {
      problemas.push("sitemap.xml: corpo diferente");
    }
    // O `security.txt` fica numa pasta que começa com ponto: a conferência prova que ela foi
    // publicada, além de o corpo ser o de `public/`.
    const seguranca = await pedir(".well-known/security.txt");
    if (seguranca.status !== 200) problemas.push(`security.txt: status ${seguranca.status}`);
    if (sha256(seguranca.corpo) !== sha256(await lerLocal(".well-known/security.txt"))) {
      problemas.push("security.txt: corpo diferente");
    }
    const social = await pedir("social.png");
    if (social.status !== 200) problemas.push(`social.png: status ${social.status}`);
    const bloco = semBlocoDaZona(textoRobots) === textoRobots ? "sem" : "com";
    return `robots.txt ${bloco} o bloco da zona; sitemap.xml, security.txt e social.png certos`;
  });

  // 7. O `_headers` é configuração: a plataforma o consome e não o serve.
  await verificar("7. _headers não é público", async (problemas) => {
    const resposta = await pedir("_headers");
    if (sha256(resposta.corpo) === sha256(Buffer.from(textoHeaders))) {
      problemas.push(`o arquivo é servido (status ${resposta.status})`);
    }
    return `status ${resposta.status}, sem o arquivo`;
  });

  // 8. O `http://`, por último: a recusa da conexão só conta se o `https://` abriu antes.
  await verificar("8. http:// não é servido", async (problemas) => {
    const inseguro = new URL(raiz);
    inseguro.protocol = "http:";
    /** @type {Resposta} */
    let resposta;
    try {
      resposta = await buscar(inseguro.href, {});
    } catch (erro) {
      if (!httpsAbriu) {
        problemas.push("nem o https:// abriu: a falha de conexão não prova a recusa");
        return "";
      }
      return `conexão recusada (${erro instanceof Error ? erro.message : String(erro)})`;
    }
    const destino = resposta.cabecalhos.get("location");
    const para = destino === null ? null : new URL(destino, inseguro);
    const redireciona =
      resposta.status >= 300 &&
      resposta.status < 400 &&
      para?.protocol === "https:" &&
      para.host === raiz.host;
    if (!redireciona) problemas.push(`http:// dá ${resposta.status}`);
    return `${resposta.status} para ${destino}`;
  });

  return { ok: verificacoes.every(({ ok }) => ok), verificacoes };
};

/**
 * Espera um tempo.
 *
 * @param {number} ms Quantos milissegundos.
 * @returns {Promise<void>} Resolve quando o tempo passa.
 */
const esperarMs = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/**
 * Roda `conferirHospedagem` e, enquanto ela falha, de novo depois de uma pausa, até o limite de
 * tentativas. A versão nova leva alguns segundos para chegar a todo ponto da borda, e uma falha
 * logo depois do deploy pode ser só isso; um defeito de verdade falha em todas.
 *
 * @param {Parameters<typeof conferirHospedagem>[0]} opcoes As de `conferirHospedagem`.
 * @param {object} [espera] Quantas vezes e como esperar.
 * @param {number} [espera.tentativas=TENTATIVAS] O máximo de conferências.
 * @param {number} [espera.pausaMs=PAUSA_ENTRE_TENTATIVAS_MS] A pausa entre duas delas.
 * @param {(ms: number) => Promise<void>} [espera.esperar] Faz a pausa; os testes não esperam.
 * @param {(texto: string) => void} [espera.aviso=console.log] Diz no terminal cada tentativa
 *   que falhou, com a tabela dela: a tentativa seguinte pode passar, e o detalhe do que falhou
 *   só fica no log.
 * @returns {Promise<ResultadoConferencia>} O resultado da última tentativa, com o número dela.
 * @throws {Error} O que `conferirHospedagem` lança: uma pasta incompleta não melhora esperando.
 */
export const conferirComEspera = async (
  opcoes,
  {
    tentativas = TENTATIVAS,
    pausaMs = PAUSA_ENTRE_TENTATIVAS_MS,
    esperar = esperarMs,
    aviso = console.log,
  } = {},
) => {
  for (let tentativa = 1; ; tentativa += 1) {
    const resultado = await conferirHospedagem(opcoes);
    if (resultado.ok || tentativa >= tentativas) return { ...resultado, tentativa, tentativas };
    const falharam = resultado.verificacoes.filter((verificacao) => !verificacao.ok);
    const nomes = falharam.map(({ nome }) => nome).join(", ");
    aviso(
      `Tentativa ${tentativa} de ${tentativas} falhou (${nomes}); de novo em ${pausaMs / 1000} s.`,
    );
    aviso(formatarTabela(resultado));
    await esperar(pausaMs);
  }
};

// ---------------------------------------------------------------------------
// SAÍDA
// ---------------------------------------------------------------------------

/**
 * Monta a tabela do resultado em Markdown, para o resumo do run e para o terminal.
 *
 * @param {ResultadoConferencia} resultado O que a conferência devolveu.
 * @returns {string} O título, a contagem e uma linha por verificação.
 */
export const formatarTabela = ({ ok, verificacoes, tentativa = 1, tentativas = 1 }) => {
  // O detalhe traz valores que o servidor mandou. A barra invertida é escapada antes da barra
  // vertical: sem isso, um `\` antes de um `|` escaparia o escape, e o `|` abriria outra coluna.
  /** @param {string} texto */
  const celula = (texto) =>
    texto.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  const falharam = verificacoes.filter((verificacao) => !verificacao.ok).length;
  // A tentativa só aparece quando houve mais de uma: um site que passa só na segunda fica à
  // vista, e não escondido atrás da repetição.
  const linhaDaTentativa =
    tentativa > 1
      ? [
          ok
            ? `Passou na tentativa ${tentativa} de ${tentativas}.`
            : `Falhou nas ${tentativa} tentativas.`,
          "",
        ]
      : [];
  return [
    "## Conferência da hospedagem",
    "",
    ok
      ? `Todas as ${verificacoes.length} verificações passaram.`
      : `${falharam} de ${verificacoes.length} verificações falharam.`,
    "",
    ...linhaDaTentativa,
    "| Verificação | Resultado | Detalhe |",
    "| --- | --- | --- |",
    ...verificacoes.map(
      ({ nome, ok: passou, detalhe }) =>
        `| ${celula(nome)} | ${passou ? "ok" : "falhou"} | ${celula(detalhe)} |`,
    ),
  ].join("\n");
};

/**
 * Publica a tabela no terminal e, se há um, no resumo do run, e diz o código de saída. O
 * terminal vai para o log do passo: a falha fica legível também onde o resumo não chega.
 *
 * @param {ResultadoConferencia} resultado O que a conferência devolveu.
 * @param {object} [destino] Para onde vai a tabela.
 * @param {string} [destino.resumo] O arquivo do `$GITHUB_STEP_SUMMARY`, se há um.
 * @param {(texto: string) => void} [destino.terminal=console.log] Escreve no terminal.
 * @returns {Promise<number>} 0 se todas as verificações passaram, 1 se alguma falhou.
 */
export const publicarResultado = async (resultado, { resumo, terminal = console.log } = {}) => {
  const tabela = formatarTabela(resultado);
  terminal(tabela);
  if (resumo) await appendFile(resumo, `${tabela}\n`);
  return resultado.ok ? 0 : 1;
};

/**
 * Lê o endereço do site da rota do `wrangler.json`, a fonte única dele (ADR-2).
 *
 * @param {string} raiz A pasta do repositório.
 * @returns {Promise<string>} A raiz do site, com `https://` e a barra final.
 * @throws {Error} Se o `wrangler.json` não tem rota.
 */
export const lerEndereco = async (raiz) => {
  const { routes } = JSON.parse(await readFile(join(raiz, "wrangler.json"), "utf8"));
  const padrao = routes?.[0]?.pattern;
  if (typeof padrao !== "string") throw new Error("o wrangler.json não tem rota");
  return `https://${padrao}/`;
};

// ---------------------------------------------------------------------------
// LINHA DE COMANDO
// ---------------------------------------------------------------------------

if (import.meta.main) {
  const resultado = await conferirComEspera({
    endereco: await lerEndereco(RAIZ),
    pasta: join(RAIZ, "public"),
    buscar,
  });
  process.exitCode = await publicarResultado(resultado, {
    resumo: process.env["GITHUB_STEP_SUMMARY"],
  });
}
