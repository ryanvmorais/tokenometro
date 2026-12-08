/**
 * @file O menu do celular: o que o `<details>` não faz sozinho (RF-11, ADR-11).
 *
 * Abaixo de 900 px, a navegação fica num `<details class="menu">`, que abre e fecha sem script, e
 * o véu que nasce do `<summary>` fecha o menu ao ser tocado. Este módulo é a melhoria progressiva:
 * fecha com Esc (devolvendo o foco ao botão), com um clique num link, com um clique fora, quando o
 * foco sai do menu e quando a tela passa a ter 900 px, onde a navegação em linha aparece e o menu
 * some. O estado é o atributo `open`, o mesmo que o navegador muda e que o leitor de tela anuncia.
 */

// @ts-check

/** A largura em que a navegação em linha aparece e o menu some (a mesma do CSS). */
const CONSULTA_LARGA = "(min-width: 900px)";

/**
 * Liga ao menu os fechamentos que o `<details>` não tem.
 *
 * @param {HTMLDetailsElement} details o menu, com o `<summary>` e a lista de links
 * @param {Pick<Window, "document" | "matchMedia">} janela a janela da página (nos testes, uma
 *   com o `matchMedia` montado)
 * @returns {void}
 */
export function ligarMenu(details, janela) {
  const botao = details.querySelector("summary");
  const aberto = () => details.hasAttribute("open");
  const fechar = () => details.removeAttribute("open");

  janela.document.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape" || !aberto()) return;
    fechar();
    botao?.focus();
  });

  // Um link do menu leva a uma seção desta página: o menu aberto cobriria o destino.
  details.addEventListener("click", (evento) => {
    const alvo = /** @type {Element | null} */ (evento.target);
    if (alvo?.closest?.(".menu-painel a")) fechar();
  });

  janela.document.addEventListener("click", (evento) => {
    if (!details.contains(/** @type {Node | null} */ (evento.target))) fechar();
  });

  // Sem `relatedTarget` o foco não foi para outro elemento da página (a janela perdeu o foco, por
  // exemplo): o menu fica como está.
  details.addEventListener("focusout", (evento) => {
    const destino = /** @type {Node | null} */ (evento.relatedTarget);
    if (destino && !details.contains(destino)) fechar();
  });

  janela.matchMedia(CONSULTA_LARGA).addEventListener("change", (evento) => {
    if (evento.matches) fechar();
  });
}
