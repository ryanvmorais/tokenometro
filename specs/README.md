# Specs

O Tokenômetro é construído com spec-driven development. Cada funcionalidade é desenhada como uma spec em `specs/NNN-nome/` antes de ser implementada, conduzida por um fluxo de quatro fases com aprovação humana entre elas. As specs são Markdown puro e continuam legíveis sem nenhuma ferramenta.

## Convenções

- **Numeração:** `NNN` sequencial, três dígitos (`001`, `002`, …), na ordem em que as specs são abertas. O nome é curto e em português (`001-pagina`). A `000` é a fundação do repositório, registrada por engenharia reversa depois das outras.
- **Arquivos:** cada spec tem `requirements.md` (o quê e por quê), `design.md` (como) e `tasks.md` (a quebra executável). Os três levam o mesmo frontmatter: `feature`, `status`, `date`, `related`, `origin`.
- **Fases e portões:** `requirements → design → tasks → implementação`. Cada fase termina com aprovação humana explícita antes de a próxima começar.
- **Status válidos:** `rascunho` → `aprovado` → `em andamento` → `concluído`. `origin: concepção` para spec escrita antes da implementação; `engenharia reversa` só para documentar algo já terminado.
- **Critério de aceite:** Given / When / Then, um item por cenário.
- **Rastreabilidade:** requisitos são `RF-NN` (funcional) e `RNF-NN` (não funcional). Cada tarefa e cada decisão de design cita o requisito que atende.
- **Decisões:** cada decisão de design é um bloco `### ADR-N` no `design.md` (decisão, alternativas, porquê, trade-off).
- **Idioma:** as specs são em português, como o código.

## Como uma spec é testada

1. **A lógica tem teste unitário.** Tokenização, contagem e comparação são testadas chamando a função com entradas montadas, nunca pela página inteira.
2. **A contagem é conferida contra uma referência externa.** Os ids que um tokenizador devolve são comparados com os da implementação de referência (o `tiktoken`, para os encodings da OpenAI), gravados no próprio teste.
3. **Texto em teste é sempre escrito para o projeto.** Nunca texto pessoal, de cliente ou com direitos autorais de outra pessoa.
4. **Entrada hostil é testada, não presumida:** cada defesa (texto com marcação, import fora do pacote copiado) tem pelo menos um teste que alimenta o ataque e espera a recusa.
5. **Todo teste novo ou mudado é visto falhando uma vez.** Antes do commit, sabote a linha que ele guarda (inverta a condição, troque o valor, tire a guarda), confira que ele fica vermelho e desfaça a sabotagem; o PR diz o que foi sabotado e o resultado. Teste de "não acontece" leva um controle positivo: a mesma asserção, numa entrada em que a coisa existe, falha.
6. **O portão de qualidade é a última tarefa de cada etapa**, com o resultado real registrado.

## Fluxo

```text
requirements → design → tasks → implementação
```

Nenhuma fase começa sem a aprovação explícita da anterior.

| Fase           | O que acontece                                                                          |
| -------------- | --------------------------------------------------------------------------------------- |
| Requisitos     | Abre `specs/NNN-nome/` com o `requirements.md` em `rascunho`                            |
| Design         | Escreve o `design.md` depois de os requisitos serem aprovados                           |
| Tarefas        | Escreve o `tasks.md` depois de o design ser aprovado                                    |
| Implementação  | Executa as tarefas uma a uma e registra o resultado de cada portão de qualidade         |
| Acompanhamento | O `status` do frontmatter e a tabela do roadmap abaixo dizem em que fase cada spec está |

## Roadmap

A entrega de cada spec é um marco da construção (`v0.x`): a spec 001 é o `v0.1`, a 002 o `v0.2`, e assim por diante. A fundação é anterior ao primeiro marco e não tem entrega. O site não tem versão numerada. A tabela ganha uma linha quando a spec é aberta.

| Spec                       | Escopo                                                                                                                                                   | Entrega | Status    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------- |
| [000](000-fundacao/)       | A fundação: portão de qualidade, CI, cadeia de suprimentos, proteção da `main`, hooks, comunidade e documentação                                         | —       | concluído |
| [001](001-pagina/)         | A página: tokens em português e inglês, imposto do português, exemplos e licenças; adendos: faixa que apresenta o produto; ajustes de leiaute das seções | v0.1    | concluído |
| [002](002-hospedagem/)     | A página no ar: cabeçalhos, 404, vocabulários comprimidos, deploy e conferência                                                                          | v0.2    | concluído |
| [003](003-modelos-atuais/) | Tokenizadores mais novos, Gemma 4, contagem do Claude e a página revista                                                                                 | v0.3    | concluído |
