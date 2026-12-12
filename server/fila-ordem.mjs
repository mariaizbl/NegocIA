/*
 * Ordem única da fila (Agenda Blindada, Minha fila, tela inicial e TV):
 * 1. risco da escuta inicial, quando existe (vermelho > amarelo > verde > azul > sem risco);
 * 2. preferencial por critério (60+ ou condição cadastrada — ver preferencial.mjs);
 * 3. horário agendado (no encaixe, o horário é o da chegada/criação);
 * 4. hora de chegada como desempate; id como último desempate, para a ordem
 *    nunca depender da ordem em que o banco devolveu as linhas.
 *
 * O espelho no front é src/lib/fila-ordem.ts — mudou aqui, muda lá.
 */
export const RISK_ORDER = { vermelho: 0, amarelo: 1, verde: 2, azul: 3, "": 4 };

export function riscoOrdem(risk) {
  return RISK_ORDER[risk] ?? RISK_ORDER[""];
}

/**
 * Compara dois itens da fila já normalizados:
 * { risk, preferential, startsAt, arrivedAt, id }.
 */
export function compararFila(a, b) {
  const risco = riscoOrdem(a.risk) - riscoOrdem(b.risk);
  if (risco !== 0) return risco;
  const pref = (a.preferential ? 0 : 1) - (b.preferential ? 0 : 1);
  if (pref !== 0) return pref;
  const horario = String(a.startsAt || "").localeCompare(String(b.startsAt || ""));
  if (horario !== 0) return horario;
  const chegada = String(a.arrivedAt || "").localeCompare(String(b.arrivedAt || ""));
  if (chegada !== 0) return chegada;
  return String(a.id || "").localeCompare(String(b.id || ""));
}

/** Normaliza uma linha de appointments (+ preferencial já calculado) para compararFila. */
export function itemFilaDeLinha(row, preferential) {
  return {
    id: row.id,
    risk: row.risk || "",
    preferential: Boolean(preferential),
    startsAt: row.starts_at || "",
    arrivedAt: row.checked_in_at || "",
  };
}

/** Paciente normal esperando há mais de 40 min merece um alerta discreto da equipe. */
export const ESPERA_LONGA_MIN = 40;

export function esperaLongaNormal({ preferential, arrivedAt }, agora = Date.now()) {
  if (preferential || !arrivedAt) return false;
  const chegou = new Date(arrivedAt).getTime();
  if (Number.isNaN(chegou)) return false;
  return agora - chegou > ESPERA_LONGA_MIN * 60000;
}

/*
 * Atendimento encerrado não volta para a fila por tela velha aberta em outro
 * computador: Chegou/Chamar na TV em quem já foi atendido, cancelou ou não
 * aguardou é recusado pelo servidor, sem apagar a hora original de chegada.
 */
export const STATUS_ENCERRADOS = new Set(["completed", "cancelled", "no_show"]);

const ROTULO_ENCERRADO = {
  completed: "já foi atendido",
  cancelled: "foi cancelado",
  no_show: "não aguardou e saiu da fila",
  in_progress: "já está em atendimento",
  blocked: "é um bloqueio de horário",
};

/** Mensagem clara (e sóbria) para recusar Chegou/Chamar, ou null se pode seguir. */
export function recusaChegouOuChamar(status, acao = "marcar a chegada") {
  if (STATUS_ENCERRADOS.has(status) || status === "in_progress" || status === "blocked") {
    return `Este paciente ${ROTULO_ENCERRADO[status] || "já saiu da fila"}. Atualize a tela para ver a fila de agora — não foi possível ${acao}.`;
  }
  return null;
}
