# Política de segurança

## O que recebe correção

O Tokenômetro não tem versão numerada: só a branch `main` recebe correção de segurança.

| O quê                  | Suportado |
| ---------------------- | --------- |
| a branch `main`        | sim       |
| cópias antigas e forks | não       |

## Como relatar uma vulnerabilidade

Relate problemas de segurança no próprio Tokenômetro **em privado**, pelos avisos de segurança do GitHub: abra a aba **Security and quality** do repositório e escolha **Report a vulnerability**, ou vá direto ao [formulário de aviso privado](https://github.com/ryanvmorais/tokenometro/security/advisories/new). Não abra issue nem pull request público para isso. O site publica o mesmo endereço em [`/.well-known/security.txt`](https://tokenometro.ryanmorais.com.br/.well-known/security.txt) (RFC 9116).

Inclua o necessário para reproduzir: o commit, o que você fez, o que esperava e o que aconteceu, e o impacto que você enxerga. Use um texto de exemplo escrito por você, nunca um texto pessoal, de cliente ou de outra pessoa.

Nós nos comprometemos a **confirmar o recebimento em até 7 dias** e a enviar uma primeira avaliação em até 14.

## Política de divulgação

Seguimos a divulgação coordenada. A correção é preparada em privado, publicada, e só então o aviso é divulgado; o prazo máximo é de **90 dias** a partir do relato, menos quando a correção ficar pronta antes. Damos o crédito ao relator no aviso, a menos que ele peça para não aparecer.

## Escopo

O Tokenômetro é um site estático: a tokenização roda no navegador de quem abre a página, com bibliotecas e vocabulários servidos pelo próprio site. Não tem servidor, banco de dados, conta de usuário nem formulário que envie dados a nós.

**Relate aqui** (vulnerabilidade no próprio Tokenômetro): qualquer coisa que permita a um texto de fora virar o site contra quem o usa, ou que quebre uma das garantias dele. Por exemplo:

- o texto colado pelo visitante saindo do navegador (numa requisição, num log ou num armazenamento que não esteja documentado);
- um texto colado que consiga executar script ou injetar marcação na página;
- qualquer requisição, script, fonte ou imagem de terceiros que a página passe a carregar;
- uma falha na política de segurança de conteúdo (CSP) da página ou nos cabeçalhos de segurança da hospedagem;
- a cópia das dependências (`pnpm dependencias:copiar`) levando para `public/vendor/` um arquivo de fora do pacote copiado.

**Não é vulnerabilidade no Tokenômetro**: uma contagem de tokens diferente da que o provedor do modelo cobra, ou um texto explicativo errado. Abra uma issue comum, com um texto de exemplo.
