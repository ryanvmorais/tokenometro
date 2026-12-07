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
    // As duas extensões de módulo: a regra não pode depender do nome que o arquivo recebeu.
    files: ["public/**/*.js", "public/**/*.mjs"],
    languageOptions: { globals: globals.browser },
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
      ],
      "no-eval": "error",
      "no-new-func": "error",
      "no-implied-eval": "error",
    },
  },
  {
    files: ["test/**/*.js", "*.mjs", ".claude/**/*.mjs", "scripts/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
];

export default configuracao;
