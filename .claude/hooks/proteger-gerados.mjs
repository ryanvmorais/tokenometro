/**
 * @file Hook PreToolUse (Edit|Write): bloqueia a edição manual de arquivo gerado por ferramenta.
 *
 * O `pnpm-lock.yaml` é escrito pelo pnpm; editar à mão corrompe o grafo de dependências e quebra
 * a instalação reprodutível. O `public/vendor/` é a cópia de pacotes de terceiros, refeita do
 * zero a cada execução do script: uma edição ali some na cópia seguinte e não chega a quem
 * instala o projeto. Em violação, sai com 2 e devolve a orientação pelo stderr, que o Claude
 * Code repassa ao agente para ele seguir o caminho certo. Só protege arquivo do projeto: um
 * lockfile em outra pasta não é assunto deste hook.
 */

// @ts-check

import { lerEvento, relativoAoProjeto } from "./ferramentas.mjs";

/**
 * @typedef {object} Protegido
 * @property {string} nome Como o arquivo ou a pasta aparece na mensagem.
 * @property {(relativo: string) => boolean} casa Diz se o caminho é dele; recebe o caminho
 *   relativo à raiz, minúsculo e com `/`.
 * @property {string} orientacao O caminho certo para mudar o que é gerado.
 */

/** @type {Protegido[]} */
const PROTEGIDOS = [
  {
    nome: "pnpm-lock.yaml",
    casa: (relativo) => relativo === "pnpm-lock.yaml",
    orientacao: "use `pnpm install`, `pnpm add` ou `pnpm remove`; nunca edite o lockfile à mão.",
  },
  {
    nome: "public/vendor/",
    casa: (relativo) => relativo.startsWith("public/vendor/"),
    orientacao:
      "mude a versão no package.json ou a lista de scripts/copiar-dependencias.mjs e rode " +
      "`pnpm dependencias:copiar`.",
  },
];

const evento = await lerEvento();
// Em minúsculas: no Windows e no macOS, `PNPM-LOCK.YAML` é o mesmo arquivo.
const relativo = relativoAoProjeto(String(evento.tool_input?.file_path ?? ""))?.toLowerCase();

for (const { nome, casa, orientacao } of PROTEGIDOS) {
  if (relativo !== undefined && casa(relativo)) {
    process.stderr.write(`Edição bloqueada: '${nome}' é gerado. Para mudar, ${orientacao}`);
    process.exit(2);
  }
}
