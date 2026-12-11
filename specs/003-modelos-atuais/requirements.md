---
feature: Modelos atuais (Claude, Gemma 4 e os tokenizadores mais novos, com a página revista)
status: concluído
date: 2026-12-08
related: [001-pagina, 002-hospedagem]
origin: concepção
---

# 003 — Modelos atuais

## Contexto e problema

A página da spec 001 conta com cinco tokenizadores: o `o200k_base` e o `cl100k_base` da OpenAI, Llama 3, Qwen3 e Mistral Nemo. Três deles já não são o que os modelos de hoje usam. O Qwen3.5 trouxe um tokenizador novo, com 248 mil ids, que conta de 13% a 18% menos tokens em português que o do Qwen3, e o Qwen4 usa o mesmo vocabulário. A Meta publicou o Llama 4, e a Mistral AI, o Mistral Large 4, com um tokenizador de 204.800 ids. O vocabulário do Llama 3 que o site serve é uma cópia publicada por terceiros, não o do repositório oficial da Meta. Quem confere um número no site precisa saber que ele vem do tokenizador que o modelo atual usa, na versão publicada por quem mantém o modelo.

Faltam também dois nomes que o visitante procura. O Google publicou o Gemma 4 com licença Apache-2.0, sem cadastro para baixar. O Claude não tem tokenizador público: a contagem só sai pela API da Anthropic, e mandar o texto do visitante para ela quebraria a garantia principal da página (nada sai do navegador).

A página também cresceu sem que a explicação acompanhasse. O "Como funciona" é um parágrafo, as garantias estão espalhadas pelo texto, o rodapé não traz os links do próprio projeto nem o aviso de marcas e, no celular, os links do cabeçalho não cabem.

Esta spec troca os tokenizadores pelas versões mais novas publicadas oficialmente, acrescenta o Gemma 4 e a contagem do Claude e revê a página: "Como funciona" em quatro passos, a seção "O que ele garante", um rodapé completo e um menu no celular.

## Objetivos

- Contar com o tokenizador mais novo que o mantenedor oficial de cada modelo publicou, fixado numa versão.
- Acrescentar o Gemma 4 aos tokenizadores servidos.
- Mostrar quanto o Claude cobra em tokens, nas duas gerações de tokenizador dele, sem que o texto do visitante saia do navegador.
- Explicar em quatro passos o que a página faz e dizer, numa seção própria, o que ela garante e o que não garante.
- Dar à página um rodapé com o projeto, as outras ferramentas e o aviso de marcas, e um menu que funcione no celular.

## Não-objetivos

- Preço por modelo: a página diz que token não é preço e não mostra valores.
- A contagem do Gemini pela API: o Gemma 4 é servido pelo que ele é, sem afirmar que equivale a uma versão do Gemini.
- DeepSeek e gpt-oss.
- Contar o texto do visitante na API da Anthropic, em qualquer momento: o texto não sai do navegador (RNF-01).
- Mudar os exemplos, a tabela dos carregados, o mostrador ou o limite de 10.000 caracteres da spec 001.

## Personas

- **Quem programa com API de IA.** Como pessoa que paga o Claude por token, quero ver quanto o português custa a mais nele, e se o tokenizador novo mudou a conta, para escolher o modelo e o idioma do prompt.
- **Quem está aprendendo sobre IA.** Como estudante, quero ler em poucos passos o que a página faz e o que ela garante, para confiar no número que ela mostra.

## Requisitos funcionais

### Tokenizadores

### RF-01 — Oferecer seis tokenizadores

**Substitui** o RF-03 da spec 001.

- **Given** a página aberta
  **When** o visitante vê o seletor de tokenizador
  **Then** encontra seis opções: o200k_base e cl100k_base (OpenAI), Llama 4 (Meta), Qwen4 (Alibaba), Mistral Large 4 (Mistral AI) e Gemma 4 (Google), cada uma com os modelos que a usam e o tamanho do download.
- **Given** a página numa tela de computador
  **When** o seletor aparece
  **Then** as seis opções ficam em duas linhas de três.
- **Given** um tokenizador escolhido
  **When** ele termina de carregar
  **Then** os dois campos são quebrados em tokens por ele, como na spec 001.

### RF-02 — Usar o vocabulário oficial mais novo, fixado numa versão

- **Given** um tokenizador de modelo aberto
  **When** o site o serve
  **Then** o vocabulário é o da versão mais nova do modelo, tirado do repositório que o próprio mantenedor do modelo publica, fixado num commit.
- **Given** a página de licenças
  **When** o visitante lê a seção de um vocabulário
  **Then** encontra o repositório de origem e o commit dele.

### RF-03 — Mostrar o selo que a licença do Llama 4 exige

**Substitui** o RF-13 da spec 001.

- **Given** a página principal
  **When** a opção Llama 4 aparece no seletor
  **Then** o aviso de atribuição que a licença do Llama 4 exige aparece visível junto dela, com o texto exato da licença.

### RF-04 — Publicar as licenças dos vocabulários novos

- **Given** a página de licenças
  **When** o visitante a abre
  **Then** encontra a licença completa de cada vocabulário servido, com os documentos que a licença manda acompanhar (a política de uso aceitável, quando houver), e nenhuma seção de vocabulário que o site deixou de servir.

### Claude

### RF-05 — Mostrar a contagem do Claude medida nos exemplos

**Superseded by** 001-pagina, RF-23 e RF-24 (na parte do lugar do quadro, que passou para a seção "Claude" abaixo da tabela, e do campo vazio, que mostra uma frase no lugar do quadro).

- **Given** os dois campos com os textos de um mesmo exemplo
  **When** a página mostra os tokens
  **Then** um quadro do Claude, abaixo dos botões de exemplo, mostra as duas gerações de tokenizador ("Claude 4.7 em diante" e "Claude até 4.6"), cada uma com os tokens em português, os tokens em inglês, o imposto do português e as barras da comparação.
- **Given** o mesmo quadro
  **When** o visitante o lê
  **Then** ele diz que a contagem foi medida pela API da Anthropic e em que data.
- **Given** um campo vazio
  **When** a página mostra os tokens
  **Then** o quadro do Claude não aparece.

### RF-06 — Estimar a contagem do Claude no texto editado, se a margem for pequena

**Superseded by** desvio 4 do design (na parte do limite de 10%) e por 001-pagina, RF-24 (na parte da explicação no quadro, que passou para os itens da seção "Claude").

Este requisito vale se a margem medida pelo método do RF-07 for de até 10%.

- **Given** os dois campos com texto, sem que os dois sejam os textos de um mesmo exemplo, e o o200k_base carregado
  **When** a página mostra os tokens
  **Then** o quadro do Claude mostra a contagem estimada de cada geração, com o sinal "≈" em cada número, a margem em "±" e a explicação de que a estimativa sai do o200k_base, no navegador.
- **Given** o o200k_base sem carregar
  **When** a página mostra o quadro do Claude para um texto editado
  **Then** o quadro diz que a estimativa espera o o200k_base e não mostra número.

Se a margem passar de 10%, a página não estima:

- **Given** os dois campos com texto, sem que os dois sejam os textos de um mesmo exemplo
  **When** a página mostra os tokens
  **Then** o quadro do Claude diz que a contagem dele existe só para os exemplos e não mostra número.

### RF-07 — Publicar a medição do Claude e o método

- **Given** o repositório
  **When** alguém procura de onde vêm os números do Claude
  **Then** encontra, versionados, a contagem de cada texto de exemplo em cada geração, o modelo usado em cada uma, a data da medição, o fator da estimativa, a margem e como ela foi calculada.
- **Given** a margem
  **When** ela é calculada
  **Then** é o maior erro de uma validação "deixa um de fora" nos doze textos dos exemplos (seis em português e seis em inglês), arredondado para cima.
- **Given** um texto de exemplo mudado sem nova medição
  **When** os testes rodam
  **Then** falham, apontando o exemplo cuja medição não corresponde mais ao texto.

### Página

### RF-08 — Explicar a página em quatro passos

**Substitui** o RF-15 da spec 001. **Texto dos passos atualizado por** 001-pagina, adendo "ajustes de leiaute das seções", parte 3 (RF-28).

- **Given** a página principal
  **When** o visitante chega à seção "Como funciona", pelo cabeçalho ou rolando a página
  **Then** lê quatro passos numerados: escolher um tokenizador, escrever o texto e a tradução, ver onde o texto é cortado (com o exemplo de palavra partida, em português e em inglês) e ler o imposto do português (com a nota de que o Claude é medido nos exemplos).
- **Given** a mesma seção numa tela de computador
  **When** ela aparece
  **Then** os quatro passos ficam em duas linhas de dois.

### RF-09 — Dizer o que a página garante e o que não garante

**Textos, título da segunda garantia e itens de "O que ele não garante" atualizados por** 001-pagina, adendo "ajustes de leiaute das seções", parte 3 (RF-29).

- **Given** a página principal
  **When** o visitante chega à seção "O que ele garante"
  **Then** lê quatro garantias: o texto não sai do navegador, os números são os dos modelos (vocabulário publicado, versão fixada, troca registrada no código), nada vem de outro site e o código é aberto, com links para o código e para a página de licenças.
- **Given** a mesma seção
  **When** o visitante lê "O que ele não garante"
  **Then** encontra que a contagem do Claude fora dos exemplos é uma estimativa com a margem medida (ou, sem estimativa, que ela existe só nos exemplos), a data da medição e que token não é preço.

### RF-10 — Mostrar o rodapé completo

**Frase da marca, ferramentas, aviso de marcas e linha da licença atualizados por** 001-pagina, adendo "ajustes de leiaute das seções", parte 4 (RF-31).

- **Given** qualquer ponto da página principal
  **When** o visitante chega ao rodapé
  **Then** vê a marca com uma frase sobre o projeto, a coluna "O projeto" (Como funciona, O que ele garante, Licenças, Código no GitHub), a coluna "Outras ferramentas", o aviso de que os nomes dos modelos e das empresas são marcas dos donos, sem vínculo com a OpenAI, a Meta, a Alibaba, a Mistral AI, o Google nem a Anthropic, e a linha "Tokenômetro · Apache-2.0".

### RF-11 — Recolher a navegação num menu em telas estreitas

- **Given** uma tela com 900 px ou mais
  **When** a página abre
  **Then** o cabeçalho mostra os links Como funciona, O que garante, Código no GitHub e Licenças.
- **Given** uma tela com menos de 900 px
  **When** a página abre
  **Then** o cabeçalho mostra um botão de menu no lugar dos links, e o botão abre a lista com os mesmos quatro.
- **Given** o menu aberto
  **When** o visitante aperta Esc
  **Then** o menu fecha e o foco volta ao botão.
- **Given** o menu aberto
  **When** o visitante toca num link, clica fora do menu, leva o foco para fora dele ou a tela passa a ter 900 px ou mais
  **Then** o menu fecha.
- **Given** o JavaScript desligado
  **When** o visitante usa o botão
  **Then** o menu ainda abre e fecha.

### RF-12 — Avisar o link que abre em nova aba

- **Given** um link para fora do site (o código no GitHub, uma das outras ferramentas)
  **When** o visitante o segue
  **Then** ele abre em nova aba, e o leitor de tela anuncia "(abre em nova aba)" junto do texto do link.

### Testes

### RF-13 — Suíte de testes sem rede

- **Given** a suíte rodando sem acesso à rede
  **When** os testes da spec rodam
  **Then** cobrem: a fidelidade de cada vocabulário novo contra a implementação de referência (RNF-04); o conteúdo de cada vocabulário servido contra o publicado (RNF-04); o cálculo da estimativa e da margem do Claude (RF-06, RF-07); a medição presa aos textos dos exemplos (RF-07); o catálogo com as seis opções e o selo do Llama 4 (RF-01, RF-03); e a página de licenças com uma seção por vocabulário servido (RF-04).

## Requisitos não funcionais

### RNF-01 — O texto do visitante não sai do navegador

Vale o RNF-01 da spec 001. A página nunca chama a API da Anthropic: a contagem do Claude nos exemplos é medida antes, fora da página, e versionada; a estimativa do texto editado é calculada no navegador.

### RNF-02 — Só a própria origem

Vale o RNF-02 da spec 001, inclusive para o script do menu e para os vocabulários novos.

### RNF-03 — Abertura leve e arquivos dentro do limite da hospedagem

A abertura da página continua a transferir no máximo 1,5 MB comprimidos, e os vocabulários só são baixados quando escolhidos. Nenhum arquivo servido passa do limite de tamanho por arquivo da hospedagem.

### RNF-04 — Fidelidade ao vocabulário publicado

Os ids que cada tokenizador devolve são iguais aos da implementação de referência com o `tokenizer.json` publicado. Se o arquivo servido não for byte a byte o publicado (para caber no limite da hospedagem, por exemplo), o conteúdo dele é idêntico ao publicado, e o hash do original fica registrado para quem quiser conferir.

### RNF-05 — Acessibilidade

Vale o RNF-06 da spec 001, inclusive para o menu (operável pelo teclado, com o estado aberto ou fechado anunciado) e para o quadro do Claude (os números e o "≈" lidos pelo leitor de tela).

### RNF-06 — Igual ao desenho de referência

A página construída fica igual ao desenho de referência a 390 px e a 1280 px, nos temas claro e escuro, nos estados pronto, menu aberto, contagem estimada do Claude, vazio, erro, carregando e limite, comparada com os mesmos dados.

### RNF-07 — Navegadores

Vale o RNF-07 da spec 001.

## Perguntas em aberto

Nenhuma.

## Decisões resolvidas

Travadas na revisão dos requisitos (2026-12-08):

1. Uma spec só para os tokenizadores atuais, o Claude e a página revista, com um só desenho de referência.
2. O `cl100k_base` fica: ele não é versão anterior do `o200k_base`, e os dois juntos mostram quanto o encoding novo da OpenAI baixou o imposto (RF-01).
3. Regra de escolha: o tokenizador mais novo publicado pelo mantenedor oficial do modelo. O Llama 4 entra no lugar do Llama 3, o Qwen4 no do Qwen3 e o Mistral Large 4 no do Mistral Nemo; a cópia do Llama 3 publicada por terceiros sai (RF-02).
4. O Gemma 4 é mostrado só como Gemma 4: o relatório do modelo diz que ele usa o tokenizador do Gemini sem dizer de que versão, e a página não afirma o que não pode conferir.
5. O Claude aparece nas duas gerações de tokenizador, cada uma medida com o modelo mais novo da geração que a API aceitar no dia da medição (RF-05).
6. A estimativa do Claude no texto editado sai do o200k_base com um fator por idioma e só entra com margem de até 10% (RF-06, RF-07).
7. O menu fecha com Esc, link, clique fora, foco fora e tela larga, e funciona sem JavaScript (RF-11).
8. Fora desta spec: preço por modelo, Gemini pela API, DeepSeek, gpt-oss e qualquer envio do texto do visitante à Anthropic.
9. A licença do Llama 4 permite servir o vocabulário: ela pede a cópia do contrato, o aviso "Built with Llama" em destaque e um arquivo de aviso com o texto que ela fixa, e o site cumpre os três (RF-03, RF-04). A restrição da política de uso a quem mora na União Europeia vale para quem recebe a licença dos modelos multimodais, não para o usuário final.
