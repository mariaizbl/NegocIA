import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  CalendarClock,
  ClipboardList,
  Contact,
  ListOrdered,
  MessageCircle,
  Radar,
  Settings,
  Tv,
  Users,
  Wallet,
} from "lucide-react";
import {
  api,
  formatCurrency,
  type AdminContextResponse,
  type CaixaHoje,
  type FilaItem,
  type OverviewResponse,
  type TarefaRecepcao,
} from "../lib/api";
import { SPACES, type Access } from "../lib/spaces";
import { adminPathFor, navigate, type AdminSection } from "../lib/router";

interface AdminInicioProps {
  ctx: AdminContextResponse;
  space: Access;
  accesses: Access[];
  overview: OverviewResponse | null;
}

const STATUS_LABEL: Record<string, string> = {
  scheduled: "Agendado",
  confirmed: "Confirmado",
  waiting: "Aguardando",
  called: "Chamado na TV",
  in_progress: "Em atendimento",
  completed: "Concluído",
  no_show: "Faltou",
  cancelled: "Cancelado",
};

interface Atalho {
  section: AdminSection;
  label: string;
  desc: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}

const ATALHOS: Atalho[] = [
  { section: "atendimentos", label: "Atendimentos", desc: "Fila do dia e tarefas", icon: ListOrdered },
  { section: "agenda", label: "Agenda", desc: "Horários e sala de espera", icon: CalendarClock },
  { section: "conversas", label: "Conversas", desc: "WhatsApp da clínica", icon: MessageCircle },
  { section: "pacientes", label: "Pacientes", desc: "Cadastro e ficha", icon: Contact },
  { section: "dashboard", label: "Raio-X do Dia", desc: "Caixa e indicadores", icon: Activity },
  { section: "financeiro", label: "Financeiro e Pix", desc: "Caixa, cobrança e repasses", icon: Wallet },
  { section: "radar", label: "Recuperação", desc: "Faltas e orçamentos parados", icon: Radar },
  { section: "configuracoes", label: "Configurações", desc: "Equipe e integrações", icon: Settings },
];

function saudacao(): string {
  const h = new Date().getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

function primeiroNome(name: string): string {
  const limpo = String(name || "").replace(/^(Dra?\.|Enf\.)\s+/i, "").trim();
  return limpo.split(/\s+/)[0] || limpo;
}

export function AdminInicio({ ctx, space, accesses, overview }: AdminInicioProps) {
  const [fila, setFila] = useState<FilaItem[] | null>(null);
  const [caixa, setCaixa] = useState<CaixaHoje | null>(null);
  const [tarefas, setTarefas] = useState<TarefaRecepcao[] | null>(null);
  const [erro, setErro] = useState("");

  const podeFila = accesses.some((a) => ["recepcao", "enfermagem", "profissional", "gestao", "suporte"].includes(a));
  const podeCaixa = accesses.some((a) => ["recepcao", "financeiro", "gestao", "suporte"].includes(a));
  const clinico = space === "profissional" || space === "enfermagem";

  useEffect(() => {
    let cancelado = false;
    const jobs: Promise<unknown>[] = [];
    if (podeFila) {
      jobs.push(
        api.fila
          .list(clinico ? { mine: "1" } : undefined)
          .then((r) => {
            if (!cancelado) setFila(r.items);
          })
          .catch(() => {
            if (!cancelado) setErro("Não foi possível carregar a fila de hoje. Atualize a página para tentar de novo.");
          }),
      );
      jobs.push(
        api.fila
          .tarefas()
          .then((r) => {
            if (!cancelado) setTarefas(r.tasks.filter((t) => !t.doneAt));
          })
          .catch(() => undefined),
      );
    }
    if (podeCaixa) {
      jobs.push(
        api.fila
          .caixaHoje()
          .then((r) => {
            if (!cancelado) setCaixa(r);
          })
          .catch(() => undefined),
      );
    }
    void Promise.all(jobs);
    return () => {
      cancelado = true;
    };
    // Recarrega ao trocar de clínica ou de área de trabalho.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.clinic.id, space]);

  const hoje = useMemo(() => {
    const texto = new Date().toLocaleDateString("pt-BR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }, []);

  const ativos = (fila || []).filter((i) => i.status !== "cancelled");
  const aguardando = ativos.filter((i) => i.status === "waiting" || i.status === "called").length;
  const concluidos = ativos.filter((i) => i.status === "completed").length;
  const pixHoje = caixa ? caixa.porForma?.pix ?? caixa.porForma?.Pix ?? 0 : 0;

  const cards: { label: string; valor: string; detalhe: string; icon: Atalho["icon"]; section?: AdminSection }[] = [];
  if (podeFila) {
    cards.push({
      label: clinico ? "Meus atendimentos hoje" : "Consultas de hoje",
      valor: fila ? String(ativos.length) : "—",
      detalhe: fila ? `${concluidos} concluída${concluidos === 1 ? "" : "s"}` : "Carregando",
      icon: CalendarClock,
      section: "agenda",
    });
    cards.push({
      label: "Aguardando na fila",
      valor: fila ? String(aguardando) : "—",
      detalhe: aguardando ? "Na recepção ou chamados" : "Ninguém aguardando agora",
      icon: Users,
      section: "atendimentos",
    });
  } else if (overview) {
    cards.push({
      label: "Consultas de hoje",
      valor: String(overview.today.total),
      detalhe: `${overview.today.confirmed} confirmadas`,
      icon: CalendarClock,
      section: "dashboard",
    });
    cards.push({
      label: "Aguardando",
      valor: String(overview.today.waiting + overview.today.called),
      detalhe: "Na recepção ou chamados",
      icon: Users,
      section: "dashboard",
    });
  }
  if (podeCaixa) {
    cards.push({
      label: "Recebido hoje",
      valor: caixa ? formatCurrency(caixa.totalCents) : "—",
      detalhe: caixa ? `Pix: ${formatCurrency(pixHoje)}` : "Carregando",
      icon: Wallet,
      section: accesses.includes("financeiro") || space === "gestao" || space === "suporte" ? "financeiro" : "atendimentos",
    });
  }
  if (podeFila) {
    cards.push({
      label: "Tarefas pendentes",
      valor: tarefas ? String(tarefas.length) : "—",
      detalhe: tarefas?.length ? "Retornos, cobranças e entregas" : "Nada pendente",
      icon: ClipboardList,
      section: "atendimentos",
    });
  } else if (overview) {
    cards.push({
      label: "Sinais pendentes",
      valor: formatCurrency(overview.kpis.pendingDepositsCents),
      detalhe: "Aguardando pagamento do sinal",
      icon: ClipboardList,
      section: "financeiro",
    });
  }

  const proximos = ativos
    .filter((i) => ["scheduled", "confirmed", "waiting", "called", "in_progress"].includes(i.status))
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(0, 6);
  const agendaOverview = !podeFila && overview ? overview.today.appointments.slice(0, 6) : [];
  const atalhos = ATALHOS.filter((a) => SPACES[space].sections.includes(a.section)).slice(0, 6);

  return (
    <div className="inicio-page">
      <header className="inicio-head">
        <div>
          <p className="inicio-data">{hoje}</p>
          <h1 className="inicio-saudacao">
            {saudacao()}, {primeiroNome(ctx.user.name)}
          </h1>
          <p className="inicio-sub">
            {SPACES[space].label} · {ctx.clinic.name}
          </p>
        </div>
        {podeFila && (
          <button type="button" className="btn btn-ghost inicio-tv" onClick={() => navigate("/admin/agenda")}>
            <Tv size={16} aria-hidden="true" /> Sala de espera
          </button>
        )}
      </header>

      {erro && (
        <div className="inicio-aviso" role="alert">
          {erro}
        </div>
      )}

      <section className="inicio-cards" aria-label="Resumo de hoje">
        {cards.map((c) => {
          const Icon = c.icon;
          const conteudo = (
            <>
              <span className="inicio-card-topo">
                <span className="inicio-card-icone">
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <span className="inicio-card-label">{c.label}</span>
              </span>
              <strong className="inicio-card-valor">{c.valor}</strong>
              <span className="inicio-card-detalhe">{c.detalhe}</span>
            </>
          );
          return c.section ? (
            <button
              key={c.label}
              type="button"
              className="inicio-card"
              onClick={() => navigate(adminPathFor(c.section as AdminSection))}
            >
              {conteudo}
            </button>
          ) : (
            <div key={c.label} className="inicio-card">
              {conteudo}
            </div>
          );
        })}
      </section>

      <div className="inicio-grade">
        <section className="inicio-painel" aria-label="Agenda de hoje">
          <div className="inicio-painel-head">
            <h2>Agenda de hoje</h2>
            {SPACES[space].sections.includes("agenda") && (
              <button type="button" className="inicio-link" onClick={() => navigate(adminPathFor("agenda"))}>
                Abrir agenda <ArrowRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          {podeFila ? (
            fila === null ? (
              <p className="inicio-vazio">Carregando a agenda de hoje.</p>
            ) : proximos.length === 0 ? (
              <p className="inicio-vazio">Nenhum atendimento restante hoje.</p>
            ) : (
              <ul className="inicio-lista">
                {proximos.map((i) => (
                  <li key={i.id}>
                    <span className="inicio-hora">{i.time}</span>
                    <span className="inicio-item-texto">
                      <strong>{i.patient?.name || "Paciente"}</strong>
                      <small>
                        {i.service}
                        {i.professional?.name ? ` · ${i.professional.name}` : ""}
                      </small>
                    </span>
                    <span className={`inicio-status is-${i.status}`}>{STATUS_LABEL[i.status] || i.status}</span>
                  </li>
                ))}
              </ul>
            )
          ) : agendaOverview.length === 0 ? (
            <p className="inicio-vazio">Nenhum atendimento restante hoje.</p>
          ) : (
            <ul className="inicio-lista">
              {agendaOverview.map((a) => (
                <li key={a.id}>
                  <span className="inicio-hora">{a.time}</span>
                  <span className="inicio-item-texto">
                    <strong>{a.patient?.name || a.title || "Paciente"}</strong>
                    <small>{a.professional?.name || ""}</small>
                  </span>
                  <span className={`inicio-status is-${a.status}`}>{STATUS_LABEL[a.status] || a.status}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="inicio-painel" aria-label="Atalhos">
          <div className="inicio-painel-head">
            <h2>Atalhos</h2>
          </div>
          <div className="inicio-atalhos">
            {atalhos.map((a) => {
              const Icon = a.icon;
              return (
                <button
                  key={a.section}
                  type="button"
                  className="inicio-atalho"
                  onClick={() => navigate(adminPathFor(a.section))}
                >
                  <span className="inicio-card-icone">
                    <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <span className="inicio-atalho-texto">
                    <strong>{a.label}</strong>
                    <small>{a.desc}</small>
                  </span>
                  <ArrowRight size={15} aria-hidden="true" className="inicio-atalho-seta" />
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
