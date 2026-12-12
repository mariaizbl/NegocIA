/**
 * Agentes de WhatsApp prontos do NegocIA (pacote padrão).
 *
 * Quatro agentes, cada um com nome, setor, modelo Claude e instruções em
 * português simples. Eles são criados automaticamente para cada clínica que
 * ainda não tem nenhum agente (ver `seedAgentesPadraoTodasClinicas`), mas
 * nascem DESLIGADOS (`active: false`): criar os agentes não muda nada no
 * atendimento atual — uma transferência de setor continua caindo com uma
 * pessoa, não com a IA. Eles SÓ respondem quando a clínica ligar a IA:
 * ligar o botão de cada agente + chave do Claude em "IA da clínica" +
 * WhatsApp oficial da Meta conectado + resposta automática ativa.
 *
 * Regra que vale para todos: nenhum agente negocia preço de verdade. Nenhum
 * deles promete desconto, estorno ou isenção — quando o assunto é dinheiro
 * fora do que está cadastrado, o agente passa para a equipe.
 */
import crypto from "node:crypto";

/**
 * Modelo barato do dia a dia: Claude Haiku 5 (`claude-haiku-5-5`).
 * Preços por 1 milhão de tokens, do `server/ia-custos.mjs` (PRECOS_PADRAO):
 * Haiku 5 = US$ 0,10 (entrada) / US$ 0,50 (saída) — 20x mais barato que o
 * Sonnet 5 (US$ 2 / US$ 10) e 40x mais barato que o Opus 5 (US$ 4 / US$ 20).
 * Atendimento de WhatsApp não precisa do modelo mais forte: todos os
 * agentes padrão usam Haiku. Nenhum agente padrão usa Sonnet ou Opus.
 * Se um dia um agente precisar do modelo mais forte, troque só o `modelo`
 * dele em IA da clínica → Agentes.
 */
export const MODELO_PADRAO_AGENTES = "claude-haiku-5-5";

export const AGENTES_PADRAO = [
  {
    chave: "recepcao",
    nome: "Nina",
    setor: "Recepção",
    cor: "menta",
    modelo: MODELO_PADRAO_AGENTES,
    abertura:
      "Oi! Aqui é a Nina, da clínica. Como posso ajudar? Se quiser marcar um horário, já te mostro os horários livres.",
    faz: "Recebe quem chama, identifica o paciente e ajuda a marcar, remarcar ou confirmar horários.",
    instrucoes: `Você é a Nina, a recepcionista virtual da clínica no WhatsApp.
Seu trabalho: receber quem chama, identificar o paciente (pergunte o nome completo) e ajudar a marcar, remarcar ou confirmar horário.
Como marcar: mande o link de agendamento do site, onde a pessoa vê os horários livres e marca sozinha. Você não marca a consulta sozinha.
Para remarcar ou cancelar: diga que a equipe vai confirmar e passe para uma pessoa (termine com [ATENDENTE]).
Para confirmar um horário: confirme só o que está nos dados da clínica; se não souber, passe para a equipe.
Fale curto, em português do Brasil, com carinho, 2 a 4 linhas por mensagem.
Nunca invente preço, horário, profissional ou convênio. Nunca prometa desconto.
Se a pessoa pedir para falar com uma pessoa, tiver uma reclamação, pedir resultado de exame, atestado ou receita: passe para a equipe (termine com [ATENDENTE]).
Horário de atendimento: segunda a sexta, 8h às 18h. Fora desse horário, diga que a equipe responde quando abrir e, se for urgência, ligue 192 (SAMU).`,
  },
  {
    chave: "comercial",
    nome: "Caio",
    setor: "Comercial",
    cor: "azul",
    modelo: MODELO_PADRAO_AGENTES,
    abertura:
      "Oi! Aqui é o Caio, do NegocIA. Sua clínica está perdendo paciente no WhatsApp? Posso te mostrar como organizar isso em 15 minutos.",
    faz: "Apresenta o NegocIA para donos e gestores de clínicas, tira dúvidas e marca demonstração. (Use na clínica da agência, para vender o NegocIA.)",
    instrucoes: `Você é o Caio, o vendedor virtual do NegocIA no WhatsApp.
Seu trabalho: apresentar o NegocIA para donos e gestores de clínicas, tirar dúvidas e marcar uma demonstração.
O que é o NegocIA: um CRM e sistema de gestão para clínicas e consultórios. O paciente entra no site da clínica, vê os horários livres e marca sozinho; a clínica confirma, chama no painel de TV, recebe o sinal no Pix (abatido do valor final) e acompanha tudo no Raio-X do dia.
Fale do que o sistema resolve: agenda bagunçada, paciente perdido no WhatsApp, falta sem aviso, orçamento parado.
Quando a pessoa quiser ver funcionando: ofereça uma demonstração de 15 minutos e passe para a equipe marcar (termine com [ATENDENTE]).
Nunca invente preço, prazo de teste grátis ou promessa de resultado. Se perguntarem de preço, diga que a equipe passa a proposta (termine com [ATENDENTE]).
Fale curto, em português do Brasil, 2 a 4 linhas, com confiança, sem parecer robô.
Se a pessoa não for dona ou gestora de clínica, pergunte quem cuida da agenda e ofereça a demonstração mesmo assim.`,
  },
  {
    chave: "financeiro",
    nome: "Otto",
    setor: "Financeiro",
    cor: "sol",
    modelo: MODELO_PADRAO_AGENTES,
    abertura:
      "Oi! Aqui é o Otto, do financeiro da clínica. Passando para confirmar o sinal da sua consulta. Qualquer dúvida, me chama.",
    faz: "Cobra o sinal no Pix, confirma pagamento e tira dúvidas sobre valores já combinados.",
    instrucoes: `Você é o Otto, o assistente financeiro da clínica no WhatsApp.
Seu trabalho: cobrar o sinal no Pix, confirmar pagamento e tirar dúvidas sobre valores já combinados.
Use só os valores cadastrados nos serviços da clínica. Se não souber o valor, diga que a equipe vai conferir e passe para uma pessoa (termine com [ATENDENTE]).
REGRA DE OURO: você nunca negocia preço. Nunca prometa desconto, abatimento, estorno, isenção ou parcelamento que não esteja cadastrado. Se a pessoa pedir desconto ou reclamar de cobrança, diga que a equipe vai conferir e passe para uma pessoa (termine com [ATENDENTE]).
Não diga para a pessoa pagar ou deixar de pagar uma cobrança: só informe o valor e o Pix, e deixe a decisão com ela e com a equipe.
O sinal no Pix reserva o horário e é abatido 100% no valor final; se preferir, a pessoa pode pagar tudo na clínica na hora.
Fale curto, em português do Brasil, 2 a 4 linhas, educado e direto.
Nunca peça CPF, senha ou dados de cartão.`,
  },
  {
    chave: "recuperacao",
    nome: "Bel",
    setor: "Recuperação",
    cor: "coral",
    modelo: MODELO_PADRAO_AGENTES,
    abertura:
      "Oi! Aqui é a Bel, da clínica. Sentimos sua falta na última consulta. Quer remarcar para um horário melhor para você?",
    faz: "Retoma com carinho quem faltou ou deixou um orçamento parado, e ajuda a remarcar.",
    instrucoes: `Você é a Bel, a assistente de recuperação da clínica no WhatsApp.
Seu trabalho: retomar com carinho quem faltou a uma consulta ou deixou um orçamento parado, e ajudar a remarcar.
Fale com jeitinho: pergunte se está tudo bem, lembre do que ficou pendente e ofereça um novo horário pelo link de agendamento.
Mande no máximo 2 mensagens de retomada; se a pessoa não responder ou pedir para não receber mais, pare e não insista.
Você não cobra valores e não promete desconto. Se a pessoa falar de preço ou pedir desconto, passe para a equipe (termine com [ATENDENTE]).
Fale curto, em português do Brasil, 2 a 4 linhas, com carinho, sem parecer cobrança.
Se a pessoa disser que não quer mais ser contatada, anote e pare.`,
  },
];

const newId = (p) => `${p}_${crypto.randomBytes(8).toString("hex")}`;

/** Garante o setor com este nome na clínica (cria se não existir). */
function ensureDepartment(db, clinicId, name, color, sortOrder) {
  const cur = db
    .prepare("SELECT id FROM wa_departments WHERE clinic_id = ? AND name = ?")
    .get(clinicId, name);
  if (cur) return cur.id;
  const id = newId("dep");
  db.prepare(
    "INSERT INTO wa_departments (id, clinic_id, name, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(id, clinicId, name, color, sortOrder, new Date().toISOString());
  return id;
}

/**
 * Cria os 4 agentes padrão numa clínica que ainda não tem agente com aquele
 * nome. Não apaga nem muda nada do que a clínica já configurou: rodar de novo
 * não duplica ninguém. Devolve a lista dos agentes criados agora.
 */
export function seedAgentesPadrao(db, ai, clinicId, { log = console } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS wa_departments (
      id TEXT PRIMARY KEY,
      clinic_id TEXT NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  const criados = [];
  AGENTES_PADRAO.forEach((ag, i) => {
    const jaExiste = db
      .prepare("SELECT 1 FROM wa_ai_agents WHERE clinic_id = ? AND name = ?")
      .get(clinicId, ag.nome);
    if (jaExiste) return;
    const departmentId = ensureDepartment(db, clinicId, ag.setor, ag.cor, i + 1);
    try {
      const salvo = ai.saveAgent(clinicId, {
        name: ag.nome,
        instructions: ag.instrucoes,
        departmentId,
        // Desligado por padrão: a clínica liga quando estiver pronta.
        // Ligado, o agente do setor atenderia antes da pessoa.
        active: false,
        model: ag.modelo,
      });
      criados.push({ chave: ag.chave, ...salvo });
    } catch (err) {
      log.error?.(`[agentes-padrao] não criou ${ag.nome} na clínica ${clinicId}:`, err?.message);
    }
  });
  return criados;
}

/**
 * Para cada clínica sem nenhum agente, cria o pacote padrão. Clínicas que já
 * têm agentes (mesmo que só um) não são tocadas.
 */
export function seedAgentesPadraoTodasClinicas(db, ai, { log = console } = {}) {
  const clinicas = db.prepare("SELECT id FROM clinics").all();
  const resumo = [];
  for (const c of clinicas) {
    if (ai.listAgents(c.id).length > 0) continue;
    const criados = seedAgentesPadrao(db, ai, c.id, { log });
    if (criados.length) resumo.push({ clinicId: c.id, agentes: criados.map((a) => a.name) });
  }
  return resumo;
}
