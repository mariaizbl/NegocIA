import type { Access } from "./spaces";

/*
 * Fundo da faixa da tela inicial (imagens em public/fundos/, em camadas
 * -cenario.webp e -pessoa.webp). São 7 fundos: recepcao, enfermagem,
 * financeiro, medico, odonto, fisio e estetica. Não existe fundo próprio
 * de gestão/suporte: quem entra como gestão vê o financeiro, que é o mais
 * próximo (mesma linguagem de painel/números) — se um dia houver imagem de
 * gestão, é só acrescentar aqui.
 *
 * A função/especialidade de quem entrou manda; a especialidade da clínica é
 * só reserva. Assim, um dentista numa clínica médica vê o fundo de odonto.
 * A comparação ignora acentos ("Estética" e "Físio" funcionam) e "spa" só
 * conta como palavra inteira: "Hospital" e "Espaço Saúde" não são estética.
 */
export type FundoFaixa = "recepcao" | "enfermagem" | "financeiro" | "medico" | "odonto" | "fisio" | "estetica";

export function normalizarTexto(texto: string): string {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Fundo indicado por um texto de função/especialidade, ou null se não indica nenhum. */
export function fundoDaEspecialidade(texto: string): FundoFaixa | null {
  const esp = normalizarTexto(texto);
  if (!esp.trim()) return null;
  if (/odonto|dentista|ortodont|implantodont|endodont|periodont|bucomaxilo/.test(esp)) return "odonto";
  if (/\bfisio\b|fisioterap|reabilita|pilates|ortoped/.test(esp)) return "fisio";
  if (/estetic|beleza|dermato|harmonizacao|plastica|\bspa\b/.test(esp)) return "estetica";
  if (
    /medic|clinic|pediatr|cardiolog|ginecolog|obstetr|psiquiatr|psicolog|neurolog|oftalmolog|otorrino|urolog|endocrinolog|geriatr|infectolog|pneumolog|reumatolog|gastro|nefrolog|hematolog|oncolog|anestes|radiolog|cirurg|nutri|fonoaudiolog|terapia ocupacional/.test(
      esp,
    )
  ) {
    return "medico";
  }
  return null;
}

export function fundoDaFaixa(
  space: Access,
  opts: { especialidadePessoa?: string; especialidadeClinica?: string } = {},
): FundoFaixa {
  if (space === "recepcao") return "recepcao";
  if (space === "enfermagem") return "enfermagem";
  if (space === "financeiro") return "financeiro";
  // Gestão e suporte: sem imagem própria (ver comentário no topo), financeiro é o mais próximo.
  if (space === "gestao" || space === "suporte") return "financeiro";
  // Profissional: a especialidade da pessoa manda, a da clínica é reserva.
  return (
    fundoDaEspecialidade(opts.especialidadePessoa || "") ||
    fundoDaEspecialidade(opts.especialidadeClinica || "") ||
    "medico"
  );
}
