/*
 * Ordem única da fila (Agenda Blindada, Minha fila, tela inicial e TV):
 * 1. risco da escuta inicial, quando existe (vermelho > amarelo > verde > azul > sem risco);
 * 2. preferencial por critério (60+ ou condição cadastrada);
 * 3. horário agendado (no encaixe, o horário é o da chegada/criação);
 * 4. hora de chegada como desempate; id como último desempate.
 *
 * O espelho no servidor é server/fila-ordem.mjs — mudou aqui, muda lá.
 */
export const RISK_ORDER: Record<string, number> = { vermelho: 0, amarelo: 1, verde: 2, azul: 3, "": 4 };

export interface ItemOrdemFila {
  id: string;
  risk?: string | null;
  preferential?: boolean;
  startsAt?: string | null;
  arrivedAt?: string | null;
}

export function compararFila(a: ItemOrdemFila, b: ItemOrdemFila): number {
  const risco = (RISK_ORDER[a.risk || ""] ?? RISK_ORDER[""]) - (RISK_ORDER[b.risk || ""] ?? RISK_ORDER[""]);
  if (risco !== 0) return risco;
  const pref = (a.preferential ? 0 : 1) - (b.preferential ? 0 : 1);
  if (pref !== 0) return pref;
  const horario = String(a.startsAt || "").localeCompare(String(b.startsAt || ""));
  if (horario !== 0) return horario;
  const chegada = String(a.arrivedAt || "").localeCompare(String(b.arrivedAt || ""));
  if (chegada !== 0) return chegada;
  return String(a.id || "").localeCompare(String(b.id || ""));
}

/** Paciente normal esperando há mais de 40 min: alerta discreto para a equipe. */
export const ESPERA_LONGA_MIN = 40;

export function esperaLongaNormal(
  item: { preferential?: boolean; arrivedAt?: string | null },
  agora: number = Date.now(),
): boolean {
  if (item.preferential || !item.arrivedAt) return false;
  const chegou = new Date(item.arrivedAt).getTime();
  if (Number.isNaN(chegou)) return false;
  return agora - chegou > ESPERA_LONGA_MIN * 60000;
}

export function minutosEsperando(arrivedAt: string | null | undefined, agora: number = Date.now()): number | null {
  if (!arrivedAt) return null;
  const chegou = new Date(arrivedAt).getTime();
  if (Number.isNaN(chegou)) return null;
  return Math.max(0, Math.round((agora - chegou) / 60000));
}
