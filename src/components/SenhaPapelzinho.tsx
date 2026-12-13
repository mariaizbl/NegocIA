import React from "react";
import { Printer } from "lucide-react";

/**
 * Senha em papelzinho (referência HR): a recepção imprime e entrega na mão
 * do paciente ao marcar a chegada/encaixe. Cupom de 80mm e legível também
 * em impressora comum. Sem motivo do preferencial e sem dado sensível:
 * só clínica, senha, nome, profissional, procedimento e horários.
 */
export interface DadosSenhaPapel {
  clinica: string;
  senha: string;
  paciente: string;
  profissional?: string;
  procedimento?: string;
  /** Horário agendado "HH:MM" (vazio em encaixe sem hora). */
  horarioAgendado?: string;
  /** ISO da chegada; sem ele, usa a hora da impressão. */
  chegouEm?: string | null;
  /** ISO do agendamento, para a data do papelzinho. */
  startsAt?: string;
}

function escapar(texto: string) {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function dataHoraBr(iso?: string | null) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return { data: "", hora: "" };
  return {
    data: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }),
    hora: d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
  };
}

/** HTML autossuficiente do cupom: sem menu, sem fundo do sistema. */
export function htmlSenhaPapel(d: DadosSenhaPapel) {
  const chegada = dataHoraBr(d.chegouEm);
  const data = d.startsAt ? dataHoraBr(d.startsAt).data : chegada.data;
  const linhas = [
    d.profissional ? `<div class="linha"><span>Profissional</span><strong>${escapar(d.profissional)}</strong></div>` : "",
    d.procedimento ? `<div class="linha"><span>Procedimento</span><strong>${escapar(d.procedimento)}</strong></div>` : "",
    `<div class="linha"><span>Data</span><strong>${escapar(data)}</strong></div>`,
    d.horarioAgendado ? `<div class="linha"><span>Horário agendado</span><strong>${escapar(d.horarioAgendado)}</strong></div>` : "",
    `<div class="linha"><span>Chegada</span><strong>${escapar(chegada.hora)}</strong></div>`,
  ]
    .filter(Boolean)
    .join("");
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Senha ${escapar(d.senha)} · ${escapar(d.clinica)}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    color: #10222b;
    background: #fff;
    display: flex;
    justify-content: center;
  }
  .cupom {
    width: 72mm;
    max-width: 100%;
    padding: 6mm 4mm 7mm;
    text-align: center;
  }
  .clinica {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: #0b3b4a;
    overflow-wrap: anywhere;
  }
  .regua {
    height: 3px;
    margin: 10px auto 14px;
    width: 44px;
    border-radius: 999px;
    background: #0e7c86;
  }
  .rotulo {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: #47616c;
  }
  .senha {
    font-size: 64px;
    line-height: 1.05;
    font-weight: 800;
    letter-spacing: 0.04em;
    color: #0b3b4a;
    font-variant-numeric: tabular-nums;
  }
  .paciente {
    margin-top: 6px;
    font-size: 17px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .detalhes {
    margin: 16px 0 4px;
    border-top: 1px dashed #9db8c0;
    padding-top: 10px;
    text-align: left;
  }
  .linha {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 3px 0;
    font-size: 12.5px;
  }
  .linha span { color: #47616c; flex: none; }
  .linha strong { text-align: right; overflow-wrap: anywhere; }
  .aviso {
    margin-top: 14px;
    border: 1px solid #b9d4da;
    border-radius: 8px;
    background: #eef6f7;
    padding: 9px 10px;
    font-size: 13px;
    font-weight: 700;
    color: #0b3b4a;
  }
  .rodape { margin-top: 10px; font-size: 10.5px; color: #6b858f; }
  @media print {
    body { background: #fff; }
    .cupom { width: 72mm; }
    .aviso { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .regua { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
  <main class="cupom">
    <div class="clinica">${escapar(d.clinica)}</div>
    <div class="regua" aria-hidden="true"></div>
    <div class="rotulo">Sua senha</div>
    <div class="senha">${escapar(d.senha)}</div>
    <div class="paciente">${escapar(d.paciente)}</div>
    <div class="detalhes">${linhas}</div>
    <div class="aviso">Aguarde ser chamado no painel</div>
    <div class="rodape">Guarde este papelzinho até o atendimento.</div>
  </main>
  <script>
    window.addEventListener("load", function () {
      setTimeout(function () { window.focus(); window.print(); }, 60);
    });
  </script>
</body>
</html>`;
}

/**
 * Abre a janela de impressão só com o papelzinho. Precisa nascer do clique
 * (senão o navegador bloqueia a janela). Retorna false se foi bloqueada.
 */
export function imprimirSenha(d: DadosSenhaPapel): boolean {
  const janela = window.open("", "_blank", "width=420,height=640");
  if (!janela) return false;
  janela.document.open();
  janela.document.write(htmlSenhaPapel(d));
  janela.document.close();
  return true;
}

/** Botão padrão "Imprimir senha" (serve para imprimir e reimprimir). */
export const BotaoImprimirSenha: React.FC<{
  dados: DadosSenhaPapel;
  className?: string;
  onBloqueado?: () => void;
}> = ({ dados, className = "btn btn-secondary btn-sm", onBloqueado }) => (
  <button
    type="button"
    className={className}
    title={`Imprimir a senha ${dados.senha} em papelzinho para entregar ao paciente`}
    onClick={() => {
      if (!imprimirSenha(dados)) onBloqueado?.();
    }}
  >
    <Printer size={14} aria-hidden="true" /> Imprimir senha
  </button>
);
