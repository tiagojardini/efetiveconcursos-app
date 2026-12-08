# Efetive Concursos · app do aluno

Site da Efetive Concursos: o institucional, a aula grátis de cada concurso e o curso com 3 telas (Hoje, Cronograma e Aula).
As decisões de produto estão no repo `concurso`, em `estrategia/docs/`. As principais são a decisão de plataforma de 24/11, o corte de 25/11 e a decisão de endereços de 25/11.

## O que já funciona

| Endereço | O que é | Quem vê |
|---|---|---|
| `efetiveconcursos.com.br` | Institucional: o que é a Efetive, concursos abertos, "Entrar no curso" | Qualquer pessoa |
| `efetiveconcursos.com.br/louveira/` | Aula 1 completa, chamada "Quero o curso", botão de dúvida e a pergunta "O que falta para você fazer o curso completo?" no fim do quiz | Qualquer pessoa |
| `efetiveconcursos.com.br/privacidade/` e `/termos/` | Rascunhos, revisar antes do anúncio | Qualquer pessoa |
| `curso.efetiveconcursos.com.br` | Montar o plano (data de início + dias da semana), Hoje, Cronograma, Aula e Meus erros | Só alunos liberados no Cloudflare Access (a policy lá ainda se chama "Alunas") |
| `www.` | Vai para a raiz | — |

Quem decide o endereço é [functions/_middleware.js](functions/_middleware.js), testado em `tests/rotas.test.js`:
- No host `curso.`, `/` mostra o app (`public/curso/`).
- Na raiz e no `*.pages.dev`, `/curso/...` vai para o `curso.`. Assim, o endereço automático da Cloudflare não serve aula paga sem login.
- Em `localhost`, tudo segue como está.

O antigo `/aula-gratis/` leva para `/louveira/`.

- O cronograma é recalculado no navegador: 30 aulas distribuídas nos dias escolhidos, até a véspera da prova. Se não couber, as aulas se juntam em alguns dias e a tela avisa.
- O progresso fica no navegador (`localStorage`). **Sincronizar PC e celular ficou para depois** (corte de 25/11).
- Aulas prontas (08/12): as 30. Aula que ainda não existe aparece como "chega antes da data marcada".
- Dia de simulado (mini-simulados nos Dias 7, 14 e 21; simulados completos nos Dias 25, 27 e 29): a aula traz `SIM`/`SIMTEXT` em vez de `QUIZ`. O extrator grava em `simulado` no `dia-NN.json`, e o app mostra cronômetro, correção só na entrega, nota por disciplina e manda erros e brancos para "Meus erros".
- Tempo, meta e posição do texto-base vêm da caixa da aula (`data-min`, `data-meta`, `data-textat`), como no motor da Renata de 07/12. Sem eles: 50 min, meta de 70% e texto antes da 1ª questão de Português. Os simulados completos são de 3 h, com meta de 35 de 50.

## Como rodar no computador

```bash
npm run dev:estatico        # serve a pasta public em http://127.0.0.1:8788
npm test                    # testes do cálculo do cronograma
npm run teste:navegador     # abre o Chrome headless, faz o fluxo inteiro e tira prints em .teste-navegador/
```

Abra `http://127.0.0.1:8788/`, `/louveira/` e `/curso/`. O `dev:estatico` não roda o `_middleware.js` nem o `_redirects`. Para isso, use `npm run dev` (wrangler).

## Como entra uma aula nova

A Renata salva cada aula como `louveira-aula-N.html` na pasta do Google Drive do projeto.

1. Baixe o arquivo para `.fonte/drive/` (a pasta fica fora do git).
2. Rode:
   ```bash
   python -I tools/extrair_caderno.py louveira-professor-2027 .fonte/drive/louveira-aula-4.html --abertas 1
   ```
3. Confira em `/curso/#aula-4` e faça o deploy.

O extrator lê os dois formatos que a Renata usa (uma aula por arquivo, ou o caderno completo com várias aulas). Ele só lê as constantes como texto; nada do arquivo é executado. Ele também remove o box "Versão Premium", que é Fase 2.

> **Aula 1:** a `louveira_aula-1.html` do Drive (editada em 26/11) tem o mesmo texto da publicada, a não ser pelo box "Versão Premium", que o extrator tira. Ela está no formato antigo do caderno (`article.card`), que o extrator não lê; a versão no app veio do caderno de 24/11.
>
> **Links fora do ar** saem da aula pela lista `LINKS_QUEBRADOS` do extrator (conferidos em 30/11).
>
> **Correções nossas** que ainda não estão no arquivo da Renata ficam na lista `CORRECOES` do extrator e valem a cada nova importação. Hoje a lista está vazia. Antes de pôr algo nela, confirme com a Renata: em 08/12 ela decidiu tirar o "fora o VAAR" da revisão do Dia 7 ("não precisava repetir"), porque a Aula 1 já explica, e manter o Dia 26 como está.

## Estrutura

```
public/
  index.html                      institucional
  louveira/index.html             aula grátis de Louveira (Campinas vira /campinas/)
  privacidade/, termos/           páginas legais (rascunho)
  curso/index.html                o app (3 telas)
  curso/conteudo/<concurso>/      aulas pagas: dia-NN.html (texto) + dia-NN.json (quiz, flashcards, roteiro)
  aberto/<concurso>/              concurso.json (plano, datas, links de venda) + aulas abertas
  aberto/empresa.json             razão social, CNPJ, e-mail e WhatsApp (linha vazia não aparece)
  assets/empresa.js               preenche o rodapé das páginas públicas com o empresa.json
  assets/app.js                   telas e rotas
  assets/aula.js                  monta uma aula e liga quiz, flashcards, vídeos e erros
  assets/cronograma.js            cálculo das datas (testado em tests/)
  assets/app.css                  marca v0.5: verde, coral, Figtree
functions/_middleware.js          direciona pelo endereço (raiz, curso., www.)
tools/extrair_caderno.py          converte o HTML da Renata para o formato acima
```

Cada concurso é uma pasta com o identificador do padrão de nome (`louveira-professor-2027`). Campinas entra como outra pasta.

## Antes de abrir a venda (01/12)

1. **Dados da empresa:** ~~razão social, CNPJ e e-mail~~ preenchidos em 25/11. Falta o WhatsApp em `public/aberto/empresa.json` (só números, com 55 e DDD); enquanto vazio, o link não aparece. O e-mail `contato@efetiveconcursos.com.br` está direcionado para efetiveconcursos@gmail.com. Configuração feita pelo Email Routing (grátis) na Cloudflare.
2. **Links de venda:** preencher `venda.checkout` (link da Hubla) e `venda.whatsapp` (só números, com 55 e DDD) em `public/aberto/louveira-professor-2027/concurso.json`. Sem eles, a aula grátis mostra "Link de compra em breve".
3. **Textos em rascunho:** aula grátis e institucional (revisar depois da resposta da Renata sobre aparecer na oferta, P15), privacidade e termos (revisar e conferir com o produto na Hubla).
4. **Cloudflare Pages:** publicar da raiz do repo, para o wrangler levar a pasta `functions/` junto:
   ```bash
   npx wrangler pages deploy public --project-name efetiveconcursos
   ```
   Em *Custom domains*, adicionar `efetiveconcursos.com.br`, `www.efetiveconcursos.com.br` e `curso.efetiveconcursos.com.br`. Se o projeto for ligado ao GitHub em vez do wrangler, usar *build command* vazio, *output* `public` e *root* `/`.
5. **Cloudflare Access:** em Zero Trust, criar **uma** aplicação *self-hosted* com dois destinos:
   - `curso.efetiveconcursos.com.br`, com o caminho vazio (o host inteiro).
   - `efetiveconcursos.com.br/curso`, a reserva caso o redirecionamento falhe.

   Configurar login por código de e-mail (One-time PIN), sessão de 30 dias e a política "Allow" com a lista de e-mails dos alunos. **Não** proteger a raiz, `/louveira`, `/privacidade`, `/termos` nem `/aberto`.
   - Em *Settings* do Pages, ligar o Access também nas *preview deployments*.
6. **Hubla:** o link de acesso do produto e a mensagem de boas-vindas apontam para `https://curso.efetiveconcursos.com.br`.
7. **Aviso de venda por e-mail (29/11):** a Hubla só avisa a venda por push no app. O Worker [workers/hubla/](workers/hubla/) recebe o webhook, confere o `x-hubla-token` e manda um e-mail ("Nova venda: liberar fulana@... no Access"; no reembolso, "remover"). Com o aviso, o Tiago libera o e-mail à mão na lista do Access. Testado em `tests/hubla.test.js`.
   ```bash
   cd workers/hubla
   npx wrangler deploy                    # publica em efetive-hubla.<conta>.workers.dev
   npx wrangler secret put HUBLA_TOKEN    # token da aba Autenticação do webhook na Hubla
   npx wrangler secret put AVISO_PARA     # caixa verificada no Email Routing (várias: separar por vírgula)
   ```
   - Na Hubla: Integrações > Webhooks > Adicionar regra, com a URL do Worker, os eventos **Pagamento da fatura realizado** e **Fatura reembolsada** e o modo **Integração recomendada**.
   - O remetente é `contato@efetiveconcursos.com.br` (01/12; antes era `avisos@`). O destino precisa estar verificado em Email Routing > Destination addresses.
   - **No Histórico da Hubla, olhe o corpo da resposta, não só o 200:** `ok` = aviso entregue à Cloudflare; `ignorado` = evento que não pede ação, nada enviado.
   - **Logs:** painel > Workers > efetive-hubla > Logs (ou `npx wrangler tail efetive-hubla`). Uma linha por webhook, com o tipo do evento, a entrega e o resultado de cada passo, sem nome nem e-mail.
7b. **Liberação automática + e-mail ao aluno (no ar desde 08/12, testada com compra e reembolso):** na venda, o Worker põe o e-mail num **Access Group**, manda ao aluno "Seu acesso ao … está liberado" pelo Resend e avisa o Tiago ("Nova venda: fulano@… liberado no Access"). No reembolso, tira do grupo. Cada parte só liga quando os secrets dela existem; sem eles, o aviso continua pedindo para fazer à mão. Testado em `tests/liberacao.test.js`.
   1. **Grupo:** Zero Trust > Controles de acesso > **Grupos de regras** (era "Access Groups") > criar `alunos-louveira-2027`, regra *Include* > *Emails* com o seu e-mail e o de quem já comprou. **Deixe sempre o seu e-mail no grupo:** o Access não aceita grupo vazio. Copiar o ID do grupo (na URL ou na API).
   2. **Política:** na aplicação do curso, a política "Allow" passa a ter *Include* > *Access groups* > `alunos-louveira-2027` (no lugar da lista de e-mails).
   3. **Token:** Perfil > Tokens de API > Criar token > **Começar do zero** > **Começar com uma política de conta** > em "Cloudflare One / Zero Trust", *Access: Organizações, provedores de identidade e grupos > Editar*, sem expiração.
   4. **Resend:** criar a conta, *Domains* > adicionar `efetiveconcursos.com.br` e aplicar os registros na Cloudflare (botão **Auto configure**: TXT `resend._domainkey` e CNAMEs `rsend` e `send`, sem mexer no MX do Email Routing; deixe **Enable receiving** desligado). Criar a API key como **Sending access** + domínio (o padrão é Full access). O e-mail ao aluno costuma cair na aba Promoções do Gmail.
   5. Secrets e deploy:
      ```bash
      cd workers/hubla
      npx wrangler secret put CF_API_TOKEN
      npx wrangler secret put CF_ACCOUNT_ID
      npx wrangler secret put ACCESS_GROUP_ID
      npx wrangler secret put RESEND_API_KEY
      npx wrangler deploy
      ```
   6. **Teste:** compra com cupom num e-mail novo, com `npx wrangler tail efetive-hubla` aberto. Conferir o e-mail no grupo, o "acesso liberado" na caixa do comprador, o login com código e, no reembolso, a saída do grupo.
   - **Reembolso:** o grupo é atualizado sozinho, mas a licença só volta com "Remover usuário" em Users (o aviso lembra disso).
   - **Reenvio da Hubla** é seguro: liberar não duplica, e o Resend usa a entrega (`x-hubla-idempotency`) como chave para não mandar o e-mail duas vezes.
8. **Pixel da Meta (30/11):** colar o ID do pixel em `venda.pixel` no `public/aberto/<concurso>/concurso.json` e publicar. Vazio, nada da Meta carrega. A `/louveira` marca `PageView`, `ViewContent` (oferta na tela), `AddToCart` ("Quero o curso") e `Lead` (dúvida enviada); `InitiateCheckout` e a compra (`Purchase`) vêm da Hubla, com o mesmo pixel e o token da API de Conversões. O código fica em [public/assets/pixel.js](public/assets/pixel.js).
   - **Token do aviso de venda:** o valor do `HUBLA_TOKEN` não pode ser lido de volta (secret da Cloudflare). Se houver dúvida sobre qual webhook da Hubla bate com ele, o certo é o que respondeu **200** no Histórico; para trocar, copiar o token do webhook que fica e rodar de novo `npx wrangler secret put HUBLA_TOKEN`.
9. Rodar `npm run teste:navegador` e fazer o teste com 2 ou 3 professoras "não do computador".

## Fica para depois

- Progresso igual no PC e no celular (Worker + D1, validando o JWT do Access).
- Simulados com cronômetro, painel administrativo, PWA.
