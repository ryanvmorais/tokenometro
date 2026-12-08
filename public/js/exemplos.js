/**
 * @file Os seis pares de exemplo, em português e em inglês (RF-11, ADR-12).
 *
 * Textos escritos para o projeto, um por tipo do RF-11. Ficam num módulo, e não num JSON
 * buscado pela página, para que a página e os testes de fidelidade os importem sem `fetch` nem
 * leitura de arquivo. Mudar um texto muda os ids de referência gravados em
 * `test/adaptadores.test.js`: os dois mudam juntos.
 */

// @ts-check

/**
 * @typedef {object} Exemplo
 * @property {string} id Identificador estável do exemplo.
 * @property {string} nome O rótulo do botão.
 * @property {string} pt O texto em português.
 * @property {string} en O mesmo texto em inglês.
 */

/**
 * Os exemplos, na ordem dos botões. O primeiro é o que a página mostra ao abrir.
 *
 * @type {readonly Exemplo[]}
 */
export const EXEMPLOS = Object.freeze([
  {
    id: "email",
    nome: "E-mail",
    // O emoji no fim mostra um caractere partido em vários tokens (RF-07).
    pt:
      "Oi, Marina! Revisei a proposta do cliente e fiz três ajustes no cronograma: a entrega da " +
      "primeira fase passa para o dia 15, a reunião de alinhamento fica na quinta-feira às 10h e " +
      "o orçamento revisado segue em anexo. Pode dar uma olhada antes de enviarmos? Obrigado 🧾",
    en:
      "Hi Marina! I reviewed the client's proposal and made three changes to the schedule: the " +
      "first phase is now due on the 15th, the alignment meeting is on Thursday at 10 a.m., and " +
      "the revised budget is attached. Could you take a look before we send it? Thanks 🧾",
  },
  {
    id: "prompt",
    nome: "Prompt",
    pt:
      "Você é um assistente que resume reuniões. Leia a transcrição abaixo e devolva: (1) as " +
      "decisões tomadas, (2) as tarefas com o nome do responsável e o prazo, (3) as dúvidas que " +
      "ficaram em aberto. Use tópicos curtos, escreva em português e não invente nada que não " +
      "esteja na transcrição.",
    en:
      "You are an assistant that summarizes meetings. Read the transcript below and return: (1) " +
      "the decisions made, (2) the tasks with the owner's name and the deadline, (3) the " +
      "questions left open. Use short bullet points, write in English and do not make up " +
      "anything that is not in the transcript.",
  },
  {
    id: "codigo",
    nome: "Código",
    // O código é o mesmo nos dois; mudam os comentários e os nomes.
    pt: [
      "// Calcula o preço final com desconto progressivo:",
      "// acima de 10 itens, 5% de desconto; acima de 50, 12%.",
      "function precoFinal(quantidade, precoUnitario) {",
      "  const bruto = quantidade * precoUnitario;",
      "  if (quantidade > 50) return bruto * 0.88;",
      "  if (quantidade > 10) return bruto * 0.95;",
      "  return bruto;",
      "}",
    ].join("\n"),
    en: [
      "// Computes the final price with a tiered discount:",
      "// over 10 items, 5% off; over 50, 12% off.",
      "function finalPrice(quantity, unitPrice) {",
      "  const gross = quantity * unitPrice;",
      "  if (quantity > 50) return gross * 0.88;",
      "  if (quantity > 10) return gross * 0.95;",
      "  return gross;",
      "}",
    ].join("\n"),
  },
  {
    id: "contrato",
    nome: "Contrato",
    pt:
      "Cláusula 7ª: Rescisão. Qualquer das partes poderá rescindir este contrato mediante aviso " +
      "prévio por escrito de 30 (trinta) dias. Os serviços prestados até a data da rescisão " +
      "serão pagos de forma proporcional, e as obrigações de confidencialidade previstas na " +
      "Cláusula 5ª permanecerão em vigor por 2 (dois) anos.",
    en:
      "Clause 7: Termination. Either party may terminate this agreement upon 30 (thirty) days' " +
      "prior written notice. Services rendered up to the termination date shall be paid on a " +
      "pro rata basis, and the confidentiality obligations set forth in Clause 5 shall remain in " +
      "force for 2 (two) years.",
  },
  {
    id: "conversa",
    nome: "Conversa",
    pt:
      "kkkk não acredito que você esqueceu o guarda-chuva de novo 😂 tá chovendo muito aqui, " +
      "quer que eu passe aí pra te dar carona? chego em uns 15 min, só vou terminar de almoçar",
    en:
      "lol I can't believe you forgot your umbrella again 😂 it's pouring here, want me to " +
      "swing by and give you a ride? I'll be there in like 15 min, just finishing lunch",
  },
  {
    id: "tutorial",
    nome: "Tutorial",
    pt:
      "Para instalar as dependências do projeto, abra o terminal na pasta raiz e rode o comando " +
      "abaixo. Ele lê o arquivo de configuração, baixa as bibliotecas necessárias e cria a pasta " +
      "node_modules. Se aparecer um erro de permissão, confira se você está usando a versão do " +
      "Node indicada no README.",
    en:
      "To install the project's dependencies, open the terminal in the root folder and run the " +
      "command below. It reads the configuration file, downloads the required libraries and " +
      "creates the node_modules folder. If you see a permission error, check that you are using " +
      "the Node version listed in the README.",
  },
]);
