/**
 * @file Testes do workflow de deploy e dos limites do Lighthouse de produção (RF-02, RF-07, RF-09,
 * RF-12 e RNF-06 da spec 002; ADR-6, ADR-8 e ADR-11).
 *
 * O `deploy.yml` roda a partir da `main` (`workflow_run` usa o arquivo de lá), então não há como
 * experimentá-lo antes do merge: o que o protege são estes testes e a revisão do PR. Eles leem o
 * texto do arquivo (o repositório não tem leitor de YAML, e uma dependência a mais não se justifica
 * para isto) e fixam o que, se mudasse sem querer, abriria um buraco: quem dispara o deploy, onde o
 * segredo entra, o que vai ao job que o recebe e que versão de cada ferramenta roda.
 */

// @ts-check

import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { describe, it } from "node:test";

// ---------------------------------------------------------------------------
// APOIO
// ---------------------------------------------------------------------------

/**
 * Lê um arquivo de texto do repositório.
 *
 * @param {string} caminho Caminho relativo à raiz.
 * @returns {Promise<string>} O conteúdo.
 */
const ler = (caminho) => readFile(new URL(`../${caminho}`, import.meta.url), "utf8");

/**
 * Tira as linhas de comentário, para os testes não casarem com a explicação do cabeçalho.
 *
 * @param {string} texto O workflow.
 * @returns {string} O texto sem as linhas que começam com `#`.
 */
const semComentarios = (texto) =>
  texto
    .split("\n")
    .filter((linha) => !linha.trimStart().startsWith("#"))
    .join("\n");

/**
 * Lista os gatilhos do bloco `on:`.
 *
 * @param {string} texto O workflow sem comentários.
 * @returns {string[]} Os nomes dos gatilhos, na ordem do arquivo.
 */
const gatilhosDe = (texto) => {
  const bloco = /^on:\n((?: {2}.*\n|\n)+)/m.exec(texto)?.[1] ?? "";
  return [...bloco.matchAll(/^ {2}([a-z_]+):/gm)].map((achado) => achado[1] ?? "");
};

/**
 * Divide o job em passos: cada um começa numa linha `- ` com seis espaços, tenha nome ou não.
 * Cortar só em `- name:` grudaria um passo sem nome no anterior, e ele escaparia dos testes.
 *
 * @param {string} texto O workflow sem comentários.
 * @returns {string[]} O texto de cada passo, a partir da primeira chave.
 */
const passosDe = (texto) => texto.split(/^ {6}- /m).slice(1);

/**
 * Lê o nome de um passo, que precisa ser a primeira chave dele.
 *
 * @param {string} texto O texto do passo.
 * @returns {string | undefined} O nome; `undefined` se o passo não começa por ele.
 */
const nomeDe = (texto) => /^name: (.*)/.exec(texto)?.[1];

/**
 * Lê o valor de uma variável do bloco `env:` de topo (`NOME: "valor"`).
 *
 * @param {string} texto O workflow sem comentários.
 * @param {string} nome A variável.
 * @returns {string | undefined} O valor, sem aspas; `undefined` se ela falta.
 */
const variavel = (texto, nome) => new RegExp(`^ {2}${nome}: "?([^"\\n]+)"?$`, "m").exec(texto)?.[1];

// Toda forma de citar um segredo: a palavra `secrets` em qualquer caixa (o GitHub não distingue),
// seguida de ponto, colchete ou nada (`toJSON(secrets)` entrega todos).
const QUALQUER_SEGREDO = /\bsecrets\b/gi;

// Toda forma de citar o token do GitHub: `github.token`, `github['token']`, `GITHUB.TOKEN`. O
// `toJSON(github)`, que também o entrega, é barrado à parte. `GH_TOKEN` e `CLOUDFLARE_API_TOKEN`
// não casam: o `_` não abre palavra.
const QUALQUER_TOKEN = /\btoken\b/gi;

// O workflow sem as linhas de comentário, lido uma vez, e os passos do job, que os testes
// consultam pelo nome.
const DEPLOY = semComentarios(await ler(".github/workflows/deploy.yml"));
const PASSOS = passosDe(DEPLOY);

/**
 * Devolve o passo cujo nome é `nome`; falha se ele não existir.
 *
 * @param {string} nome O nome do passo.
 * @returns {string} O texto do passo.
 */
const passo = (nome) => {
  const achado = PASSOS.find((texto) => nomeDe(texto) === nome);
  if (achado === undefined) throw new Error(`Passo "${nome}" não encontrado no deploy.yml`);
  return achado;
};

/**
 * Lê a condição `if:` de um passo.
 *
 * @param {string} nome O nome do passo.
 * @returns {string | undefined} A condição inteira; `undefined` se o passo não tem.
 */
const condicaoDo = (nome) => /^ {8}if: (.*)$/m.exec(passo(nome))?.[1];

// ---------------------------------------------------------------------------
// CONTROLES
// ---------------------------------------------------------------------------

describe("leitura do workflow (controles)", () => {
  it("acha o pull_request entre os gatilhos de um workflow que o tem", () => {
    // O mesmo deploy, com um gatilho a mais: o teste dos gatilhos precisa vê-lo.
    const comPr = DEPLOY.replace(/^on:\n/m, "on:\n  pull_request:\n");

    assert.deepEqual(gatilhosDe(comPr), ["pull_request", "workflow_run", "workflow_dispatch"]);
  });

  it("conta cada forma de citar um segredo, e não o nome de um", () => {
    const formas = "${{secrets.X}} ${{ SECRETS.x }} ${{ secrets['X'] }} ${{ toJSON(secrets) }}";

    assert.equal(formas.match(QUALQUER_SEGREDO)?.length, 4);
    assert.equal("CLOUDFLARE_SECRETS_X: 1".match(QUALQUER_SEGREDO), null);
  });

  it("conta cada forma de citar o token do GitHub, e não os nomes que o contêm", () => {
    const formas = "${{ github.token }} ${{ github['token'] }} ${{ GITHUB.TOKEN }}";

    assert.equal(formas.match(QUALQUER_TOKEN)?.length, 3);
    assert.equal("GH_TOKEN: x\nCLOUDFLARE_API_TOKEN: y".match(QUALQUER_TOKEN), null);
  });

  it("um passo sem nome vira um passo à parte, sem nome", () => {
    const texto = "      - name: A\n        run: a\n      - run: b\n      - name: C\n";

    assert.deepEqual(passosDe(texto).map(nomeDe), ["A", undefined, "C"]);
  });

  it("lê uma variável de topo com e sem aspas, e não a de um passo", () => {
    const texto = 'env:\n  A: "1.2.3"\n  B: 7\n    C: "x"\n';

    assert.equal(variavel(texto, "A"), "1.2.3");
    assert.equal(variavel(texto, "B"), "7");
    assert.equal(variavel(texto, "C"), undefined);
  });
});

// ---------------------------------------------------------------------------
// QUEM DISPARA
// ---------------------------------------------------------------------------

describe("deploy.yml: quem dispara", () => {
  it("dispara só por workflow_run e workflow_dispatch: nunca por pull_request nem push", () => {
    assert.deepEqual(gatilhosDe(DEPLOY), ["workflow_run", "workflow_dispatch"]);
  });

  it("o workflow_run é o do CI concluído, só na main", () => {
    assert.match(
      DEPLOY,
      /^ {2}workflow_run:\n {4}workflows: \[CI\]\n {4}types: \[completed\]\n {4}branches: \[main\]\n/m,
    );
  });

  // O `workflow_run` casa pelo nome: outro workflow chamado `CI`, verde num push, publicaria sem
  // passar pelo `qualidade` e pelo `seguranca`.
  it("o workflow disparador é o ci.yml, o único chamado CI", async () => {
    const arquivos = (await readdir(new URL("../.github/workflows/", import.meta.url))).sort();
    /** @type {string[]} */
    const chamadosCi = [];
    for (const arquivo of arquivos) {
      const texto = await ler(`.github/workflows/${arquivo}`);
      if (/^name: ["']?CI["']?\s*$/m.test(texto)) chamadosCi.push(arquivo);
    }

    assert.ok(arquivos.includes("deploy.yml"), "a pasta lida é a dos workflows");
    assert.deepEqual(chamadosCi, ["ci.yml"]);
  });

  // A condição inteira, termo a termo: trocar um `&&` por `||` deixaria publicar um CI vermelho,
  // um PR ou um fork, e cada termo sozinho continuaria presente no texto.
  it("o job só roda com o CI verde, vindo de push e do próprio repositório, ou à mão na main", () => {
    const condicao = /^ {4}if: >-\n((?: {6}.*\n)+)/m.exec(DEPLOY)?.[1] ?? "";

    assert.deepEqual(
      condicao.split("\n").map((linha) => linha.trim()),
      [
        "(github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main') ||",
        "(github.event_name == 'workflow_run' &&",
        "github.event.workflow_run.conclusion == 'success' &&",
        "github.event.workflow_run.event == 'push' &&",
        "github.event.workflow_run.head_repository.full_name == github.repository)",
        "",
      ],
    );
  });
});

// ---------------------------------------------------------------------------
// PERMISSÕES E SEGREDOS
// ---------------------------------------------------------------------------

describe("deploy.yml: permissões e segredos", () => {
  it("a permissão do workflow é só leitura do conteúdo, e nenhum job pede mais", () => {
    assert.match(DEPLOY, /^permissions:\n {2}contents: read\n/m);
    assert.equal(DEPLOY.match(/permissions:/g)?.length, 1);
    assert.doesNotMatch(DEPLOY, /: write\b/);
  });

  it("usa o ambiente producao", () => {
    assert.match(DEPLOY, /^ {4}environment: producao$/m);
  });

  it("os segredos da Cloudflare entram só no passo que publica", () => {
    const publicar = passo("Publicar na Cloudflare");

    assert.equal(DEPLOY.match(QUALQUER_SEGREDO)?.length, 2);
    // O `env:` do passo inteiro: uma variável a mais ali (uma carência zerada, por exemplo)
    // valeria justo onde está o token.
    assert.deepEqual(/^ {8}env:\n((?: {10}.*\n?)+)/m.exec(publicar)?.[1]?.trimEnd().split("\n"), [
      "          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}",
      "          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}",
    ]);
  });

  // O checkout e o setup-node usam o token pelo valor padrão deles; este teste guarda as citações
  // escritas no arquivo.
  it("só o passo que lê a ponta da main cita o token do GitHub", () => {
    // Contado no arquivo inteiro: no `env:` do job, ele chegaria também ao passo que publica.
    assert.equal(DEPLOY.match(QUALQUER_TOKEN)?.length, 1);
    assert.equal(passo("Conferir a ponta da main").match(QUALQUER_TOKEN)?.length, 1);
    assert.doesNotMatch(DEPLOY, /toJSON\(/i);
    assert.match(passo("Conferir a ponta da main"), /^ {10}GH_TOKEN: \$\{\{ github\.token \}\}$/m);
  });

  it("o checkout não deixa credencial no disco e baixa o commit que o CI aprovou", () => {
    const checkout = passo("Baixar o repositório");

    assert.match(checkout, /^ {10}persist-credentials: false$/m);
    assert.match(checkout, /^ {10}ref: \$\{\{ env\.COMMIT \}\}$/m);
    assert.match(
      DEPLOY,
      /^ {6}COMMIT: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}$/m,
    );
  });

  it("instala só as dependências de produção, do lockfile, sem cache", () => {
    assert.equal(
      /^ {8}run: (.*)$/m.exec(passo("Instalar as dependências de produção"))?.[1],
      "pnpm install --frozen-lockfile --prod",
    );
    assert.doesNotMatch(DEPLOY, /^\s+cache:/m);
  });
});

// ---------------------------------------------------------------------------
// EXECUÇÃO
// ---------------------------------------------------------------------------

describe("deploy.yml: execução", () => {
  it("toda ação vem fixada por SHA de 40 caracteres", () => {
    const usos = [...DEPLOY.matchAll(/^\s+uses: (\S+)(?: #.*)?$/gm)].map((achado) => achado[1]);

    assert.equal(usos.length, 4);
    for (const uso of usos) assert.match(uso ?? "", /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
  });

  it("roda no ubuntu-26.04 e nunca no ubuntu-latest, com limite de tempo", () => {
    assert.match(DEPLOY, /^ {4}runs-on: ubuntu-26\.04$/m);
    assert.doesNotMatch(DEPLOY, /ubuntu-latest/);
    assert.match(DEPLOY, /^ {4}timeout-minutes: \d+$/m);
  });

  // Sem a fila (`queue: max`), cada run novo cancela o deploy que esperava, inclusive um run que o
  // `if:` pula.
  it("usa um grupo de concorrência só, em fila, sem cancelar o deploy em andamento", () => {
    assert.match(
      DEPLOY,
      /^ {4}concurrency:\n {6}group: deploy\n {6}cancel-in-progress: false\n {6}queue: max$/m,
    );
    assert.equal(DEPLOY.match(/concurrency:/g)?.length, 1);
  });

  it("o wrangler tem versão fixa, vem por npx e leva o commit como mensagem", () => {
    assert.match(variavel(DEPLOY, "WRANGLER_VERSION") ?? "", /^\d+\.\d+\.\d+$/);
    assert.equal(
      /^ {8}run: (.*)$/m.exec(passo("Publicar na Cloudflare"))?.[1],
      'npx --yes wrangler@${{ env.WRANGLER_VERSION }} deploy --message "$COMMIT"',
    );
    assert.doesNotMatch(DEPLOY, /wrangler@(?!\$\{\{ env\.WRANGLER_VERSION \}\})/);
  });

  it("o wrangler é baixado num passo sem segredo, com a mesma versão do que publica", () => {
    const baixar = passo("Baixar o wrangler");

    assert.equal(
      /^ {8}run: (.*)$/m.exec(baixar)?.[1],
      "npx --yes wrangler@${{ env.WRANGLER_VERSION }} --version",
    );
    assert.equal(baixar.match(QUALQUER_SEGREDO), null);
  });

  it("o wrangler não manda telemetria", () => {
    assert.equal(variavel(DEPLOY, "WRANGLER_SEND_METRICS"), "false");
  });

  it("o npx tem a mesma carência de release do pnpm", async () => {
    const minutos = Number(
      /^minimumReleaseAge: (\d+)$/m.exec(await ler("pnpm-workspace.yaml"))?.[1],
    );

    assert.equal(minutos, 7 * 24 * 60);
    assert.equal(variavel(DEPLOY, "npm_config_min_release_age"), String(minutos / (24 * 60)));
  });

  it("o Lighthouse tem versão fixa e mede com os limites de cada forma", () => {
    assert.match(variavel(DEPLOY, "LHCI_VERSION") ?? "", /^\d+\.\d+\.\d+$/);
    assert.equal(
      /^ {8}run: (.*)$/m.exec(passo("Medir o endereço real, no celular"))?.[1],
      "npx --yes @lhci/cli@${{ env.LHCI_VERSION }} autorun --config=.github/lighthouse/producao-mobile.json",
    );
    assert.equal(
      /^ {8}run: (.*)$/m.exec(passo("Medir o endereço real, no desktop"))?.[1],
      "npx --yes @lhci/cli@${{ env.LHCI_VERSION }} autorun --config=.github/lighthouse/producao-desktop.json",
    );
  });

  it("guarda os relatórios das duas formas por 14 dias, e falha se não houver nenhum", () => {
    const guardar = passo("Guardar os relatórios");

    assert.match(guardar, /^ {10}name: lighthouse-producao$/m);
    assert.match(guardar, /^ {10}path: \.lighthouseci\/producao-\*$/m);
    assert.match(guardar, /^ {10}include-hidden-files: true$/m);
    assert.match(guardar, /^ {10}if-no-files-found: error$/m);
    assert.match(guardar, /^ {10}retention-days: 14$/m);
  });

  // Um passo que falha precisa falhar o job: nem o job nem um passo engolem o erro.
  it("nenhum passo segue em frente depois de falhar", () => {
    const ENGOLE = /continue-on-error|\|\|\s*(?:true\b|:|echo\b|exit\b)|set \+e|exit 0\b/;

    for (const engole of [
      "continue-on-error: true",
      "node x.mjs || true",
      "node x.mjs || :",
      "node x.mjs || echo falhou",
      "node x.mjs || exit 0",
      "set +e",
      "exit 0",
    ]) {
      assert.match(engole, ENGOLE);
    }
    // O `||` da expressão do commit não é um comando que engole erro.
    assert.doesNotMatch("${{ github.event.workflow_run.head_sha || github.sha }}", ENGOLE);
    assert.doesNotMatch(DEPLOY, ENGOLE);
    assert.equal(
      /^ {8}run: (.*)$/m.exec(passo("Conferir o que está no ar"))?.[1],
      "node scripts/conferir-hospedagem.mjs",
    );
  });
});

// ---------------------------------------------------------------------------
// ORDEM E CONDIÇÕES
// ---------------------------------------------------------------------------

describe("deploy.yml: ordem e condições dos passos", () => {
  it("confere a ponta da main, gera o vendor sem segredo, publica, confere e mede", () => {
    assert.deepEqual(PASSOS.map(nomeDe), [
      "Baixar o repositório",
      "Conferir a ponta da main",
      "Instalar o pnpm",
      "Instalar o Node",
      "Instalar as dependências de produção",
      "Copiar as bibliotecas do navegador",
      "Baixar o wrangler",
      "Publicar na Cloudflare",
      "Conferir o que está no ar",
      "Medir o endereço real, no celular",
      "Medir o endereço real, no desktop",
      "Guardar os relatórios",
    ]);
  });

  it("compara o commit com a ponta da main e só marca atual quando são iguais", () => {
    const ponta = passo("Conferir a ponta da main");
    const desvio = /if \[\[ "\$ponta" == "\$COMMIT" \]\]; then\n\s+(.+)\n\s+else\n\s+(.+)\n/.exec(
      ponta,
    );

    assert.match(ponta, /^ {8}id: ponta$/m);
    assert.match(
      ponta,
      /ponta=\$\(gh api "repos\/\$\{GITHUB_REPOSITORY\}\/commits\/main" --jq \.sha\)/,
    );
    assert.equal(desvio?.[1], 'echo "atual=true" >> "$GITHUB_OUTPUT"');
    assert.equal(desvio?.[2], 'echo "atual=false" >> "$GITHUB_OUTPUT"');
  });

  // A condição de cada passo inteira: um `|| true` ou um termo a mais no fim também passaria por
  // uma busca do começo dela.
  it("cada passo depois da ponta depende dela, e os de depois do deploy, do deploy", () => {
    const DEPOIS_DA_PONTA = "steps.ponta.outputs.atual == 'true'";
    const DEPOIS_DO_DEPLOY = "steps.publicar.outcome == 'success' && !cancelled()";

    assert.deepEqual(
      PASSOS.map((texto) => [nomeDe(texto), /^ {8}if: (.*)$/m.exec(texto)?.[1]]),
      [
        ["Baixar o repositório", undefined],
        ["Conferir a ponta da main", undefined],
        ["Instalar o pnpm", DEPOIS_DA_PONTA],
        ["Instalar o Node", DEPOIS_DA_PONTA],
        ["Instalar as dependências de produção", DEPOIS_DA_PONTA],
        ["Copiar as bibliotecas do navegador", DEPOIS_DA_PONTA],
        ["Baixar o wrangler", DEPOIS_DA_PONTA],
        ["Publicar na Cloudflare", DEPOIS_DA_PONTA],
        ["Conferir o que está no ar", DEPOIS_DO_DEPLOY],
        ["Medir o endereço real, no celular", DEPOIS_DO_DEPLOY],
        ["Medir o endereço real, no desktop", DEPOIS_DO_DEPLOY],
        ["Guardar os relatórios", DEPOIS_DO_DEPLOY],
      ],
    );
    assert.match(passo("Publicar na Cloudflare"), /^ {8}id: publicar$/m);
    assert.equal(condicaoDo("Conferir a ponta da main"), undefined);
  });
});

// ---------------------------------------------------------------------------
// LIMITES DO LIGHTHOUSE DE PRODUÇÃO
// ---------------------------------------------------------------------------

describe("limites do Lighthouse de produção", async () => {
  /**
   * Lê os limites de uma forma.
   *
   * @param {string} forma `mobile` ou `desktop`.
   * @returns {Promise<any>} O conteúdo de `ci`.
   */
  const limitesDe = async (forma) =>
    JSON.parse(await ler(`.github/lighthouse/producao-${forma}.json`)).ci;
  const mobile = await limitesDe("mobile");
  const desktop = await limitesDe("desktop");

  it("reprovam o peso acima de 1,5 MB e a acessibilidade abaixo de 1; o resto só avisa", () => {
    const esperado = {
      aggregationMethod: "median-run",
      assertions: {
        "total-byte-weight": ["error", { maxNumericValue: 1_500_000 }],
        "categories:accessibility": ["error", { minScore: 1 }],
        "categories:performance": ["warn", { minScore: 0.9 }],
        "categories:best-practices": ["warn", { minScore: 0.9 }],
        "categories:seo": ["warn", { minScore: 0.9 }],
      },
    };

    assert.deepEqual(mobile.assert, esperado);
    assert.deepEqual(desktop.assert, esperado);
  });

  it("medem três vezes, no celular e no desktop", () => {
    assert.equal(mobile.collect.numberOfRuns, 3);
    assert.equal(desktop.collect.numberOfRuns, 3);
    assert.deepEqual(mobile.collect.settings, { formFactor: "mobile" });
    assert.deepEqual(desktop.collect.settings, { preset: "desktop" });
  });

  it("gravam no disco, numa pasta por forma que o artefato recolhe, e nunca enviam", () => {
    assert.deepEqual(mobile.upload, {
      target: "filesystem",
      outputDir: ".lighthouseci/producao-mobile",
    });
    assert.deepEqual(desktop.upload, {
      target: "filesystem",
      outputDir: ".lighthouseci/producao-desktop",
    });
  });
});
