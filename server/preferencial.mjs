/*
 * Preferencial por criterio, nao por botao solto:
 * - idade 60+ pela data de nascimento (automatico);
 * - ou condicao preferencial cadastrada na ficha do paciente.
 * Sem criterio, o paciente e normal e nao ganha selo.
 * O motivo aparece so na fila interna; painel TV nunca mostra motivo.
 */
export const PREFERENTIAL_CONDITIONS = {
  tea: "TEA",
  deficiencia: "Deficiência",
  gestante: "Gestante",
  lactante: "Lactante",
  crianca_colo: "Criança de colo",
  mobilidade_reduzida: "Mobilidade reduzida",
};

export function normalizePreferentialCondition(value) {
  const key = String(value || "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PREFERENTIAL_CONDITIONS, key) ? key : "";
}

export function preferentialInfo(age, condition) {
  const cond = normalizePreferentialCondition(condition);
  const reasons = [];
  if (typeof age === "number" && age >= 60) reasons.push("60+");
  if (cond) reasons.push(PREFERENTIAL_CONDITIONS[cond]);
  return {
    preferential: reasons.length > 0,
    preferentialCondition: cond,
    preferentialReason: reasons.join(" · "),
  };
}
