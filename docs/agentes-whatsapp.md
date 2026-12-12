# Agentes de WhatsApp do NegocIA

Os agentes são assistentes virtuais que atendem no WhatsApp da clínica.
Eles já vêm prontos no sistema: **Nina, Caio, Otto e Bel**. Quando uma
clínica nova é criada (ou quando o sistema liga e a clínica ainda não tem
nenhum agente), os 4 são criados sozinhos, **desligados**. Eles **não
respondem nada** enquanto a clínica não ligar cada um — ligar é o passo
a passo abaixo. Criar os agentes não muda o atendimento atual: enquanto
estiverem desligados, as conversas continuam caindo com as pessoas.

## Quem é quem

| Agente | Setor | O que faz |
| --- | --- | --- |
| **Nina** | Recepção | Recebe quem chama, identifica o paciente e ajuda a marcar, remarcar ou confirmar horário pelo link de agendamento. |
| **Caio** | Comercial | Apresenta o NegocIA para donos e gestores de clínicas, tira dúvidas e marca demonstração. Use na clínica da agência, para vender o NegocIA. |
| **Otto** | Financeiro | Cobra o sinal no Pix, confirma pagamento e tira dúvidas sobre valores já combinados. |
| **Bel** | Recuperação | Retoma com carinho quem faltou ou deixou um orçamento parado, e ajuda a remarcar. |

Todos usam o modelo **Claude Haiku** (`claude-haiku-5-5`), o mais barato e
rápido para o dia a dia no WhatsApp. Preços por 1 milhão de tokens, do
`server/ia-custos.mjs`: Haiku 5 = **US$ 0,10 (entrada) / US$ 0,50
(saída)** — 20x mais barato que o Sonnet 5 (US$ 2 / US$ 10) e 40x mais
barato que o Opus 5 (US$ 4 / US$ 20). Atendimento de WhatsApp não precisa
do modelo mais forte, por isso **nenhum agente padrão usa Sonnet ou
Opus**. Dá para trocar o modelo de cada agente em **IA da clínica →
Agentes**, se um dia precisar do modelo mais forte para um caso específico.

## Regra que vale para todos: ninguém negocia preço

Nenhum agente promete desconto, estorno, isenção ou parcelamento, nem diz
para a pessoa pagar ou deixar de pagar uma cobrança. Quando o assunto é
dinheiro fora do que já está cadastrado, o agente passa a conversa para a
equipe. Isso está escrito nas instruções de cada agente (arquivo
`server/agentes-padrao.mjs`) e nas regras de segurança do sistema.

Os agentes também nunca dão diagnóstico, nunca interpretam exame e nunca
indicam remédio — isso é com o profissional na consulta. Emergência
(dor no peito, falta de ar, desmaio, sangramento forte): mandam ligar
**192 (SAMU)** e passam para a equipe.

## Como ligar (4 passos)

### 1. Colocar a chave do Claude

1. Crie a chave em [console.anthropic.com](https://console.anthropic.com)
   (é a chave da Anthropic, do Claude — guarde com carinho, ela é paga por
   uso).
2. No NegocIA, entre como **Suporte NegocIA** e abra **IA da clínica**.
3. Escolha o provedor **Anthropic (Claude)**, cole a chave e salve.
4. Clique em **Testar conexão**: tem que aparecer OK.
5. Opcional: em **Custos**, coloque um teto mensal em reais para a IA
   nunca gastar mais que isso.

A chave fica guardada criptografada no banco, só no servidor. Nunca cole
a chave no WhatsApp, no GitHub ou no navegador.

### 2. Conectar o WhatsApp oficial da Meta

1. No NegocIA, abra **Conexões → WhatsApp**.
2. Escolha o provedor **API oficial da Meta** e preencha: **Phone Number
   ID**, **Token de acesso**, **Verify token** e **App Secret** (tudo vem
   do [Meta for Developers](https://developers.facebook.com), no app do
   WhatsApp Business).
3. Configure o webhook no app da Meta apontando para o endereço público
   do NegocIA (`https://seu-dominio/api/whatsapp/webhook/...`).
4. O status tem que ficar **conectado**.

> Importante: para mandar mensagem para quem **não falou com a clínica
> nas últimas 24 horas** (lembrete, recuperação, cobrança), a Meta exige
> **templates aprovados**. O envio do NegocIA hoje é só texto: antes de
> prometer lembrete ou recuperação automática para um cliente, crie e
> aprove os templates no painel da Meta e teste com um número real.

Não use QR Code (Baileys) para os agentes: não é oficial e o número
corre risco de bloqueio.

### 3. Ativar os agentes

1. Em **IA da clínica → Agentes**, confira se Nina, Caio, Otto e Bel
   estão lá, cada um no seu setor.
2. **Ligue o botão ativo de cada agente que vai atender.** Enquanto o
   botão estiver desligado, o agente não responde e as conversas do
   setor continuam com as pessoas. Para mudar o que um agente fala,
   edite as **instruções** dele na mesma tela (ou edite
   `server/agentes-padrao.mjs` para mudar o padrão de todas as clínicas
   novas).
3. Em **IA da clínica**, ligue a **resposta automática**.
4. Confira o horário de atendimento (padrão: segunda a sexta, 8h às
   18h). Fora do horário, os agentes avisam que a equipe responde
   quando abrir.

### 4. Testar

1. Mande uma mensagem de um celular de teste para o número do WhatsApp
   conectado: "Oi, quero marcar uma consulta".
2. A Nina tem que responder, mandar o link de agendamento e não inventar
   horário nem preço.
3. Teste o Otto: pergunte o valor do sinal. Ele só fala o valor
   cadastrado. Peça desconto: ele tem que dizer que a equipe vai
   conferir e passar para uma pessoa.
4. Teste a Bel: mande "faltei na consulta de ontem". Ela tem que oferecer
   remarcar com carinho, sem cobrar nada.
5. Peça para falar com uma pessoa: a conversa tem que ir para a equipe
   e o agente tem que sair de cena.

## Quando o agente passa para uma pessoa

Sempre que: a pessoa pede para falar com alguém; reclamação, reembolso
ou pedido de desconto; resultado de exame, atestado ou receita; assunto
de convênio; emergência; ou qualquer coisa que o agente não saiba. A
conversa aparece em **Conversas** com o aviso de que precisa de humano,
e o agente não responde mais até a equipe liberar.

## Custo

O gasto aparece em **IA da clínica → Gastos**, por agente e por modelo.
O Claude Haiku é o mais barato da Anthropic; o gasto de cada resposta é
registrado em `ai_usage`. Coloque o teto mensal para não ter surpresa.

## Arquivos

- `server/agentes-padrao.mjs` — os 4 agentes (nome, setor, modelo,
  instruções e texto de abertura) e a função que cria o pacote.
- `server/ai.mjs` — o cérebro: chama o Claude, aplica as regras de
  saúde e segurança, distribui por setor e passa para humano.
- `server/whatsapp.mjs` — a porta do WhatsApp (API oficial da Meta).
- `src/pages/AdminIa.tsx` — a tela onde a gestão edita os agentes.
