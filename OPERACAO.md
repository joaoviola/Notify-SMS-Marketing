# Notify SMS — Operação

Plataforma multi-tenant de SMS com **Twilio** como provedor, bloqueio de conteúdo
por palavras-chave e controle de remetentes aprovados.

---

## Como o envio funciona

O navegador **nunca** fala com a Twilio. Todo envio passa pela Edge Function
`send-sms`, que aplica as regras do sistema nesta ordem:

```
1. Palavras bloqueadas   → recusa e registra em blocked_message_logs
2. Remetente aprovado    → só remetentes com status "approved" enviam
3. Credenciais Twilio    → do tenant, ou a global do sistema como fallback
4. Normalização E.164    → números sem indicativo recebem o código de país padrão
5. Débito de créditos    → se o controle estiver ativo
6. Chamada à Twilio      → uma mensagem por destinatário
7. Registro + estorno    → grava em sms_messages; estorna o que falhou
```

Isso vale para os três caminhos de envio: manual, agendado e por webhook.
Não há como contornar pelo frontend — a validação é server-side.

---

## Configuração inicial (3 passos)

### 1. Credenciais Twilio

**Configurações → aba Twilio**

| Campo | Onde achar na Twilio | Obrigatório |
|---|---|---|
| Account SID | Console → Account Info (começa por `AC`) | sim |
| Auth Token | Console → Account Info | sim |
| Número remetente padrão | Phone Numbers → Active numbers (formato `+5511...`) | um dos dois |
| Messaging Service SID | Messaging → Services (começa por `MG`) | um dos dois |

O super admin pode configurar duas credenciais:

- **Twilio da minha conta** — usada pelos envios do próprio tenant.
- **Twilio global do sistema** — usada por qualquer tenant que não tenha
  credencial própria. Configure esta para atender todos os clientes com uma conta só.

O Auth Token fica apenas no banco, acessível só ao `service_role`. A RLS da tabela
`provider_credentials` não tem política de leitura: nem o dono consegue lê-lo pelo
navegador. Ao reeditar, deixe o campo em branco para manter o token atual.

### 2. Remetente aprovado

**Remetentes → Meus remetentes → Solicitar**

O pedido entra como *pendente*. Um super admin (ou o admin que criou o tenant)
aprova em **Remetentes → Aprovações**. Na aprovação, associe o número Twilio —
sem número, a Twilio tenta usar o nome como remetente alfanumérico, o que exige
registro prévio na operadora em vários países.

### 3. Créditos

**Configurações → Sistema → "Cobrar créditos por envio"**

- **Desligado**: envios não consomem saldo. Bom para começar.
- **Ligado**: cada segmento SMS debita 1 crédito do tenant, com estorno automático
  quando a operadora rejeita. Credite os tenants em **Usuários → Créditos**.

> Se o controle estiver ligado e o saldo for 0, o botão de envio fica travado com
> a mensagem "Saldo insuficiente". Esse é o comportamento esperado.

---

## Bloqueio por palavras-chave (super admin)

**Palavras Bloqueadas** — visível apenas para o super admin. A RLS impede que
qualquer outro perfil leia a lista; os demais usuários só recebem o *resultado*
da validação pela RPC `check_message_keywords`.

**Tipos de correspondência**

| Tipo | Comportamento |
|---|---|
| Palavra exata | `aposta` não pega `apostila` |
| Contém | pega em qualquer posição — use para frases |
| Expressão regular | padrões avançados; um padrão amplo bloqueia tudo |

**Severidade**: `Bloquear` recusa o envio e registra na auditoria.
`Avisar` deixa passar mas alerta o usuário.

**O motor normaliza antes de comparar:**

- acentos e maiúsculas são ignorados — `fraúde` casa com `fraude`;
- fuga por separadores é detectada — `g-o-l-p-e` bloqueia por `golpe`;
- termos com menos de 4 caracteres não entram na detecção por separadores,
  para não gerar falso positivo.

A aba **Auditoria** lista toda tentativa barrada, com os termos que bateram,
o remetente e a origem (manual, agendada ou webhook).

O sistema já vem com 30 regras em pt-BR (fraude, phishing, spam, conteúdo
restrito e linguagem ofensiva). Use **Importar lista** para carregar as suas.

---

## Status de entrega

A Twilio avisa cada mudança de estado pelo webhook `twilio-status`. Copie a URL em
**Configurações → Twilio → Status de entrega** e cole no seu Messaging Service.

Sem isso, as mensagens ficam em `queued`/`sent` e a taxa de entrega não avança.
**A Twilio não alcança `localhost`** — em desenvolvimento o status só muda depois
de publicar o projeto.

---

## Mensagens agendadas

Agendamentos ficam com status `scheduled` e **não consomem crédito até sair**.
O conteúdo é revalidado contra a lista de palavras no momento do envio — uma
palavra adicionada depois do agendamento ainda barra a mensagem.

Para disparar automaticamente, aponte um cron para a função `process-scheduled`:

```bash
curl -X POST "$SUPABASE_URL/functions/v1/process-scheduled" \
  -H "x-cron-secret: $CRON_SECRET" \
  -H "Content-Type: application/json" -d '{}'
```

Defina o segredo com `supabase secrets set CRON_SECRET=<valor>`.
Sem cron, use o botão **Processar vencidas** na tela de Mensagens Agendadas.

---

## Webhooks de eventos externos

Cada template gera uma URL própria (**Webhooks → URL do Webhook**):

```
POST {SUPABASE_URL}/functions/v1/webhook-handler?template_id={id}
Content-Type: application/json

{
  "event_data": { "produto": "Nome do Produto", "valor": "99,90" },
  "contact":    { "name": "Cliente", "phone": "+244923000000", "email": "c@exemplo.com" }
}
```

O handler cria/atualiza o contato no grupo automático do template e dispara o SMS
pelo mesmo pipeline — portanto sujeito a palavras bloqueadas, remetente aprovado
e créditos. Variáveis suportadas no template: `{nome}`, `{produto}`, `{valor}`,
`{email}`, `{telefone}`.

O botão **Testar** executa esse fluxo de verdade e envia um SMS real para o número
informado.

---

## Ambiente local

```bash
npx supabase start      # sobe banco, auth e edge runtime
npx supabase migration up
npm run dev             # http://localhost:8080
```

Se as Edge Functions não responderem (`503 name resolution failed`), o container
do edge runtime caiu. Suba-o com:

```bash
npx supabase functions serve
```

O primeiro usuário criado vira super admin automaticamente, por um trigger com
lock transacional — não há janela para dois super admins simultâneos.

---

## Variáveis de ambiente

| Variável | Onde | Para quê |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env` | endpoint do Supabase no frontend |
| `VITE_SUPABASE_ANON_KEY` | `.env` | chave pública do frontend |
| `CRON_SECRET` | secrets das functions | autentica o cron em `process-scheduled` |
| `PUBLIC_FUNCTIONS_URL` | secrets das functions | URL pública para o callback da Twilio, quando difere de `SUPABASE_URL` |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` são injetadas
automaticamente nas Edge Functions.

---

## Automações (funis multietapa)

Um funil junta três coisas: um **formulário público** que capta contatos, um
**canvas de blocos** que define a sequência, e **regras** de quando pode disparar.

### Montando

1. **Automações → Novo funil.** O nome vira o grupo de contatos e o endereço
   público (`/f/nome-do-funil`).
2. **Aba Formulário**: marca, cor, campos e mensagem de sucesso. O campo de
   telefone é obrigatório — sem ele não há SMS a enviar. A chave de cada campo
   é a variável que você usa nas mensagens: `{nome}`, `{telefone}`.
3. **Aba Automação**: arraste blocos da paleta para o quadro e ligue a bolinha
   de baixo de um bloco à bolinha de cima do seguinte.

| Bloco | O que faz |
|---|---|
| Entrada | Por onde entra quem preenche o formulário. Não pode ser removido. |
| Mensagem | Envia um SMS. Aceita variáveis do formulário. |
| Espera | Aguarda minutos, horas ou dias antes do próximo passo. |
| Condição | Divide o caminho: saída verde (sim) e vermelha (não). |

4. **Aba Regras**: remetente do funil, período da campanha, janela de horário e
   dias ativos.
5. **Ativar.** Só então o formulário aceita inscrições.

### Como roda sozinho

O motor é server-side. Quem preenche o formulário vira contato no grupo do funil
e entra numa execução que avança um bloco de cada vez. **Não é preciso estar com
a plataforma aberta** — basta o funil ativo, remetente aprovado e crédito.

Aponte um cron para a função:

```bash
curl -X POST "$SUPABASE_URL/functions/v1/process-funnels"   -H "x-cron-secret: $CRON_SECRET"   -H "Content-Type: application/json" -d '{}'
```

A cada 1–5 minutos é um bom intervalo. Sem cron, use **Processar agora** na tela
de Automações.

### Detalhes que importam

- **Um número, uma execução.** Se a mesma pessoa preencher de novo, a inscrição é
  registrada mas não começa uma segunda sequência em paralelo.
- **Janela de horário em UTC.** As regras são avaliadas no fuso do servidor;
  ajuste os horários considerando essa diferença.
- **Mensagem que falha não derruba o funil.** O passo fica registrado como falha
  e a sequência continua. Já bloqueio por palavra proibida, remetente não aprovado
  ou Twilio sem configuração encerram a execução — repetir não resolveria.
- **Crédito insuficiente** faz a execução tentar de novo em 30 minutos, até 3 vezes.
- **Pausar o funil** não descarta quem está no meio: as execuções esperam e
  retomam quando você reativar. Para interromper de vez, use "Cancelar execuções".

### Variáveis de webhook

Nos templates de **Webhooks**, o painel "Variáveis disponíveis" mostra o que a
plataforma terceira realmente manda. Clique em **Capturar da plataforma**, dispare
um evento de teste, e as variáveis aparecem com valores de exemplo — inclusive
aninhadas, como `{cliente.nome}`. Sem ter a plataforma à mão, cole um JSON de
exemplo na aba "Colar exemplo".

---

## Papéis

| | Usuário | Admin | Super Admin |
|---|---|---|---|
| Enviar, contatos, webhooks, automações | sim | sim | sim |
| Remetentes | solicita | cria e aprova dos seus tenants | cria, aprova e define o padrão do sistema |
| Créditos | vê o próprio saldo | — | distribui aos tenants (não consome) |
| Palavras bloqueadas | — | — | exclusivo |
| Solicitações LGPD | pede a própria exclusão | — | analisa e executa |

O **remetente padrão do sistema** fica disponível para qualquer tenant, inclusive
os que não têm remetente próprio aprovado.

---

## LGPD

O titular pede a exclusão em **Configurações → Privacidade**. O super admin trata
em **Solicitações LGPD**: aprova, rejeita ou executa.

A execução apaga contatos, grupos, mensagens, notificações, webhooks, remetentes,
credenciais e registros de bloqueio. O **histórico de créditos é anonimizado**, não
apagado, para manter a auditoria financeira. O perfil perde os dados pessoais e a
conta é desativada. Fica guardado um relatório do que foi removido, como prova de
atendimento do pedido.

---

## Contatos

Apagar um grupo **apaga também os contatos que só pertenciam a ele**. Contatos que
estão em outros grupos são preservados — o diálogo de confirmação diz quantos serão
perdidos antes de você confirmar.

Na lista de contatos há seleção múltipla com "selecionar todos" e exclusão em massa.

---

## Formulário do funil: marca, etapas e rastreio

### Identidade

**Automações → abrir o funil → aba Formulário → Marca**

- **Logo** e **banner** por upload (PNG/JPG/WebP/SVG, até 2 MB). O logo também
  entra no centro do QR code.
- **Layouts**: *Clássico* (banner no topo), *Dividido* (marca de um lado,
  formulário do outro) e *Capa* (banner em tela cheia com o formulário sobreposto).
- **Paleta**: seis prontas ou cores manuais — principal, fundo, cartão e texto,
  mais o raio dos cantos.
- Sem logo, o **nome da loja** vira o elemento mais forte da página.

### Etapas (multi-step)

**Aba Formulário → Etapas.** Sem etapas, o formulário é página única. Com etapas,
ganha barra de progresso e validação por etapa — converte melhor quando há muitos
campos. O botão *Dividir automaticamente* cria duas etapas a partir dos campos
existentes.

### Pixels

**Aba Formulário → Rastreio.** Aceita Meta Pixel, GA4, Google Tag Manager e
TikTok. Dispara `ViewContent` ao abrir e `Lead` na conversão — ambos renomeáveis.
Os scripts só entram quando há id configurado.

### Proteção contra abuso

Formulário público é alvo fácil. Três camadas, todas no servidor:

| Camada | O que faz |
|---|---|
| Limite por sessão e IP | Máximo de inscrições numa janela de tempo (padrão 3 em 60 min) |
| Campo isca | Invisível na página; se vier preenchido, é robô |
| Tempo mínimo | Envio em menos de 1,5 s é recusado |

O IP é guardado em **hash**, nunca em claro. O campo isca responde "sucesso" ao
robô de propósito, para não ensinar a contorná-lo.

---

## Receber leads de outra ferramenta

Cada funil tem um webhook próprio: **aba Formulário → Partilhar → Receber de
outra ferramenta**.

```bash
curl -X POST "$SUPABASE_URL/functions/v1/funnel-webhook?token=<token>"   -H "Content-Type: application/json"   -d '{"cliente":{"nome_completo":"Ana","telemovel":"923000111","mail":"ana@x.pt"}}'
```

**Não precisa de mapeamento.** O sistema procura nome, telefone e e-mail em
qualquer formato JSON, inclusive aninhado — `nome_completo`, `telemovel`, `mail`,
`whatsapp`, `customer_name` e variantes são reconhecidos. O telefone é
normalizado para E.164.

As variáveis do payload ficam disponíveis nas mensagens da automação, com o
caminho completo: `{cliente.nome_completo}`, `{origem.campanha}`.

Se o telefone não for encontrado, a resposta devolve as chaves recebidas para
ajudar a ajustar a integração — e o payload fica guardado na mesma.

---

## Modelos de automação

**Aba Automação → Modelos.** Oito modelos prontos: boas-vindas, sorteio, carrinho
abandonado, lançamento, pós-venda, reativação, confirmação de presença e
agendamento. Aplicar substitui o fluxo atual; os campos sugeridos só entram se o
formulário ainda estiver no padrão.

## Canvas horizontal

O botão **Horizontal / Vertical** vira o fluxo e reposiciona tudo. Em horizontal
os conectores ficam à direita e à esquerda dos blocos, em vez de em cima e em
baixo — evita rolar a página em funis longos.
