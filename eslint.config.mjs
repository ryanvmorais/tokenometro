/**
 * @file Configuração flat do ESLint.
 *
 * O código do navegador (`public/`) e o dos testes, scripts e configs (Node) rodam em ambientes
 * diferentes, então cada um recebe os seus globais: sem isso o `no-undef` acusaria `document`
 * no Node e `process` no navegador. O Prettier cuida do estilo; o ESLint 10 não traz regra de
 * formatação no preset recomendado, então não há o que desligar. Os `ignores` seguem o
 * `.prettierignore`.
 */

import js from "@eslint/js";
import globals from "globals";

// Uma mensagem só para todas as formas de inserir HTML: a saída certa é sempre a mesma.
const USE_TEXT_CONTENT = "O texto do visitante é dado, não HTML: crie o nó e use textContent.";
// E uma só para as formas de guardar algo no navegador: nada do que é colado fica nele.
const SEM_GUARDAR = "A página não guarda nada no navegador: o texto do visitante some ao fechar.";

// O armazenamento do navegador, barrado tanto pelo nome solto (`localStorage`) quanto pelo
// acesso a partir de um objeto (`window.localStorage`, `self.indexedDB`, `document.cookie`).
// O `caches` (Cache API, que existe também no worker) e o `cookieStore` guardam tanto quanto os
// outros.
const ARMAZENAMENTO = ["localStorage", "sessionStorage", "indexedDB", "caches", "cookieStore"];

// O código do navegador, nas duas extensões de módulo: a regra não pode depender do nome que o
// arquivo recebeu. Os workers, à parte, rodam sem `document` nem `window`.
const PUBLIC = ["public/**/*.js", "public/**/*.mjs"];
const WORKERS = ["public/**/*.worker.js", "public/**/*.worker.mjs"];

const configuracao = [
  // `public/vendor/` é a cópia de pacotes de terceiros: não é nosso para corrigir.
  { ignores: ["node_modules/**", "coverage/**", "public/vendor/**"] },
  js.configs.recommended,
  {
    // Regras além do recomendado: igualdade estrita e nada de `var`, porque o código roda
    // direto no navegador, sem transpilador que corrija descuido.
    rules: {
      eqeqeq: ["error", "always"],
      "no-var": "error",
      "prefer-const": "error",
    },
  },
  {
    files: PUBLIC,
    rules: {
      // A página devolve na tela o texto que o visitante colou, token por token, e esse texto
      // pode conter `<script>`. Nada de `public/` transforma texto em HTML nem em código: cada
      // nó nasce de `createElement` e recebe o texto por `textContent`.
      "no-restricted-properties": [
        "error",
        { property: "innerHTML", message: USE_TEXT_CONTENT },
        { property: "outerHTML", message: USE_TEXT_CONTENT },
        { property: "insertAdjacentHTML", message: USE_TEXT_CONTENT },
        { property: "setHTMLUnsafe", message: USE_TEXT_CONTENT },
        { property: "createContextualFragment", message: USE_TEXT_CONTENT },
        { property: "srcdoc", message: USE_TEXT_CONTENT },
        { object: "document", property: "write", message: USE_TEXT_CONTENT },
        { object: "document", property: "writeln", message: USE_TEXT_CONTENT },
        // O texto colado não pode ficar no navegador depois que a página fecha. A CSP não barra
        // armazenamento: a guarda mecânica é esta. O `cookie` vale em qualquer objeto, e não só
        // em `document`, para pegar também `elemento.ownerDocument.cookie`.
        ...[...ARMAZENAMENTO, "cookie"].map((property) => ({ property, message: SEM_GUARDAR })),
      ],
      "no-restricted-globals": [
        "error",
        ...ARMAZENAMENTO.map((name) => ({ name, message: SEM_GUARDAR })),
      ],
      "no-eval": "error",
      "no-new-func": "error",
      "no-implied-eval": "error",
    },
  },
  // Os globais se somam entre blocos: o worker sai do bloco da página para não herdar
  // `document` e `window`, que não existem nele.
  { files: PUBLIC, ignores: WORKERS, languageOptions: { globals: globals.browser } },
  { files: WORKERS, languageOptions: { globals: globals.worker } },
  {
    files: ["test/**/*.js", "*.mjs", ".claude/**/*.mjs", "scripts/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
];

export default configuracao;
