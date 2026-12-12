import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Sun,
  ArrowRight,
  CalendarClock,
  ClipboardList,
  Contact,
  ListOrdered,
  MessageCircle,
  Radar,
  Search,
  Settings,
  Tv,
  UserPlus,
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
import { SPACES, professionalIdOf, type Access } from "../lib/spaces";
import { adminPathFor, navigate, type AdminSection } from "../lib/router";
import { fundoDaFaixa } from "../lib/fundos";
import { compararFila, esperaLongaNormal, minutosEsperando } from "../lib/fila-ordem";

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

function iniciais(name: string): string {
  const partes = String(name || "").replace(/^(Dra?\.|Enf\.)\s+/i, "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return (partes[0][0] + (partes[1]?.[0] || "")).toUpperCase();
}

/** Bichinho animado próprio em SVG, discreto, para animar a equipe. */
function Mascote() {
  return (
    <svg className="inicio-mascote" viewBox="0 0 96 96" role="img" aria-label="Mascote do NegocIA acenando">
      <g className="inicio-mascote-corpo">
        <path d="M70 52c10-4 16-12 17-22" fill="none" stroke="var(--marca-ia)" strokeWidth="7" strokeLinecap="round" className="inicio-mascote-braco" />
        <rect x="18" y="22" width="56" height="56" rx="26" fill="var(--ilustra-jaleco)" stroke="var(--marca-ia)" strokeWidth="3" />
        <rect x="30" y="58" width="32" height="14" rx="7" fill="var(--info-suave)" opacity="0.85" />
        <g className="inicio-mascote-olhos">
          <circle cx="38" cy="46" r="4.5" fill="var(--info)" />
          <circle cx="54" cy="46" r="4.5" fill="var(--info)" />
        </g>
        <path d="M40 56c4 3 8 3 12 0" fill="none" stroke="var(--info)" strokeWidth="3" strokeLinecap="round" />
        <path d="M46 22c0-7 5-11 11-12" fill="none" stroke="var(--marca-ia)" strokeWidth="5" strokeLinecap="round" />
        <circle cx="59" cy="10" r="5" fill="var(--marca-ia)" />
      </g>
    </svg>
  );
}


/** Bichinhos pequenos brincando com coisas de medico, embaixo do numero. */
function Bichinhos() {
  return (
    <svg className="inicio-bichinhos" viewBox="0 0 260 92" role="img" aria-label="Bichinhos brincando com estetoscópio e prancheta">
      <ellipse cx="130" cy="84" rx="112" ry="6" fill="var(--info-suave)" opacity="0.7" />
      {/* gatinho com estetoscopio */}
      <g className="inicio-bichinho is-gato">
        <path d="M38 34l-6-14 14 7M70 34l6-14-14 7" fill="#f4b183" stroke="#d98a4b" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="54" cy="48" r="24" fill="#f8c79b" stroke="#d98a4b" strokeWidth="2" />
        <g className="inicio-bichinho-olhos is-gato">
          <circle cx="46" cy="46" r="3" fill="var(--info)" />
          <circle cx="62" cy="46" r="3" fill="var(--info)" />
        </g>
        <path d="M50 54c3 2 5 2 8 0" fill="none" stroke="#d98a4b" strokeWidth="2" strokeLinecap="round" />
        <g className="inicio-bichinho-esteto">
          <path d="M40 62c0 10 6 16 14 16s14-6 14-16" fill="none" stroke="var(--marca-ia)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="68" cy="80" r="5" fill="var(--superficie)" stroke="var(--marca-ia)" strokeWidth="3" />
        </g>
      </g>
      {/* coelhinho com cruz medica */}
      <g className="inicio-bichinho is-coelho">
        <g className="inicio-bichinho-orelha is-esquerda">
          <ellipse cx="118" cy="18" rx="7" ry="16" fill="#e7defa" stroke="var(--marca-ia)" strokeWidth="2" transform="rotate(-10 118 18)" />
          <ellipse cx="118" cy="20" rx="3" ry="10" fill="#f6c9d8" transform="rotate(-10 118 20)" />
        </g>
        <g className="inicio-bichinho-orelha is-direita">
          <ellipse cx="140" cy="18" rx="7" ry="16" fill="#e7defa" stroke="var(--marca-ia)" strokeWidth="2" transform="rotate(10 140 18)" />
          <ellipse cx="140" cy="20" rx="3" ry="10" fill="#f6c9d8" transform="rotate(10 140 20)" />
        </g>
        <circle cx="129" cy="52" r="23" fill="#f3efff" stroke="var(--marca-ia)" strokeWidth="2" />
        <g className="inicio-bichinho-olhos is-coelho">
          <circle cx="121" cy="50" r="3" fill="var(--info)" />
          <circle cx="137" cy="50" r="3" fill="var(--info)" />
        </g>
        <path d="M125 58c3 2 5 2 8 0" fill="none" stroke="var(--marca-ia)" strokeWidth="2" strokeLinecap="round" />
        <g className="inicio-bichinho-braco">
          <path d="M148 58c8-2 13-7 15-14" fill="none" stroke="var(--marca-ia)" strokeWidth="5" strokeLinecap="round" />
        </g>
        <path d="M129 64v12M123 70h12" stroke="#e05b7a" strokeWidth="5" strokeLinecap="round" />
      </g>
      {/* passarinho com prancheta */}
      <g className="inicio-bichinho is-passaro">
        <circle cx="204" cy="50" r="22" fill="#bfe3f2" stroke="#5aa7c7" strokeWidth="2" />
        <path className="inicio-bichinho-topete" d="M196 30c2-7 8-10 14-9" fill="none" stroke="#5aa7c7" strokeWidth="4" strokeLinecap="round" />
        <g className="inicio-bichinho-olhos is-passaro">
          <circle cx="197" cy="48" r="3" fill="var(--info)" />
          <circle cx="211" cy="48" r="3" fill="var(--info)" />
        </g>
        <path className="inicio-bichinho-asa" d="M186 58c-7 2-11 8-11 15 7 1 13-2 16-8z" fill="#8fd0ea" stroke="#5aa7c7" strokeWidth="2" strokeLinejoin="round" />
        <path d="M200 55l8 3-8 3z" fill="#f2a541" />
        <g className="inicio-bichinho-prancheta">
          <rect x="218" y="56" width="24" height="30" rx="4" fill="var(--superficie)" stroke="#5aa7c7" strokeWidth="2" transform="rotate(8 230 71)" />
          <path d="M224 66h12M224 73h12M224 80h8" stroke="#5aa7c7" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

interface Clima {
  temp: number;
  codigo: number;
  dia: boolean;
  local: string;
}

const CLIMA_TEXTO: Record<string, string> = {
  sol: "Ensolarado",
  nublado: "Nublado",
  neblina: "Neblina",
  garoa: "Garoa",
  chuva: "Chovendo",
  tempestade: "Tempestade",
};

function tipoClima(codigo: number): keyof typeof CLIMA_TEXTO {
  if (codigo === 0) return "sol";
  if (codigo <= 3) return "nublado";
  if (codigo === 45 || codigo === 48) return "neblina";
  if (codigo >= 51 && codigo <= 57) return "garoa";
  if (codigo >= 95) return "tempestade";
  return "chuva";
}


/** Clima do dia sem chave (Open-Meteo): geolocalizacao se permitir, senao Presidente Prudente. */
function useClima(): Clima | null {
  const [clima, setClima] = useState<Clima | null>(null);
  useEffect(() => {
    let cancelado = false;
    async function buscar(lat: number, lon: number, local: string) {
      // O servidor busca o clima (Open-Meteo/MET Norway, sem chave).
      try {
        const r = await fetch(`/api/admin/clima?lat=${lat}&lon=${lon}`, { credentials: "same-origin" });
        if (!r.ok) return;
        const j = await r.json();
        if (cancelado || j?.temp === undefined) return;
        setClima({ temp: j.temp, codigo: j.codigo, dia: Boolean(j.dia), local });
      } catch {
        // Sem clima, sem efeito: a tela abre normal.
      }
    }
    const padrao = () => void buscar(-22.1256, -51.3889, "Presidente Prudente");
    if (!navigator.geolocation) {
      padrao();
    } else {
      navigator.geolocation.getCurrentPosition(
        (pos) => void buscar(pos.coords.latitude, pos.coords.longitude, "sua região"),
        padrao,
        { timeout: 2500, maximumAge: 30 * 60 * 1000 },
      );
    }
    return () => {
      cancelado = true;
    };
  }, []);
  return clima;
}

function ClimaEfeito({ clima }: { clima: Clima }) {
  const tipo = tipoClima(clima.codigo);
  const Icone =
    tipo === "sol" ? Sun : tipo === "chuva" ? CloudRain : tipo === "garoa" ? CloudDrizzle : tipo === "tempestade" ? CloudLightning : tipo === "neblina" ? CloudFog : clima.dia ? CloudSun : Cloud;
  return (
    <div className="inicio-clima" role="status" aria-label={`Clima: ${clima.temp} graus, ${CLIMA_TEXTO[tipo]} em ${clima.local}`}>
      {tipo === "sol" && clima.dia && (
        <span className="inicio-sol" aria-hidden="true">
          <span className="inicio-sol-raios" />
          <span className="inicio-sol-centro" />
        </span>
      )}
      {(tipo === "chuva" || tipo === "garoa" || tipo === "tempestade") && (
        <span className="inicio-chuva" aria-hidden="true">
          <span className="inicio-nuvem" />
          {Array.from({ length: 14 }).map((_, i) => (
            <span key={i} className="inicio-gota" style={{ left: `${6 + i * 6.5}%`, animationDelay: `${(i % 7) * 0.16}s` }} />
          ))}
        </span>
      )}
      <span className="inicio-clima-chip">
        <Icone size={16} aria-hidden="true" />
        {clima.temp}°C · {CLIMA_TEXTO[tipo]} em {clima.local}
      </span>
    </div>
  );
}

export function AdminInicio({ ctx, space, accesses, overview }: AdminInicioProps) {
  const [fila, setFila] = useState<FilaItem[] | null>(null);
  const [caixa, setCaixa] = useState<CaixaHoje | null>(null);
  const [tarefas, setTarefas] = useState<TarefaRecepcao[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [cadastrados, setCadastrados] = useState<Array<{ id: string; name: string; phone?: string }>>([]);
  const buscaTocada = useRef(false);

  const podeFila = accesses.some((a) => ["recepcao", "enfermagem", "profissional", "gestao", "suporte"].includes(a));
  const podeCaixa = accesses.some((a) => ["recepcao", "financeiro", "gestao", "suporte"].includes(a));
  const clinico = space === "profissional" || space === "enfermagem";
  const podeAgenda = SPACES[space].sections.includes("agenda");
  // Encaixe/demanda espontânea é caminho da recepção (e da gestão).
  const podeEncaixar = space === "recepcao" || space === "gestao";
  const clima = useClima();

  // Fundo da faixa: função/especialidade de quem entrou manda (dentista em
  // clínica médica vê odonto), especialidade da clínica é reserva.
  const meuProfissional = ctx.professionals.find((p) => p.id === professionalIdOf(ctx.clinics, ctx.clinic.id));
  const fundo = fundoDaFaixa(space, {
    especialidadePessoa: [meuProfissional?.role, meuProfissional?.specialty, meuProfissional?.title].filter(Boolean).join(" "),
    especialidadeClinica: ctx.clinic.specialty || "",
  });

  // Parallax discreto da faixa: camadas se movem poucos pixels com o mouse.
  function parallaxHero(e: React.MouseEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    e.currentTarget.style.setProperty("--par-x", x.toFixed(3));
    e.currentTarget.style.setProperty("--par-y", y.toFixed(3));
  }
  function parallaxHeroFim(e: React.MouseEvent<HTMLElement>) {
    e.currentTarget.style.setProperty("--par-x", "0");
    e.currentTarget.style.setProperty("--par-y", "0");
  }

  // Atalho: clicar no paciente leva a Agenda Blindada focando nele.
  function irParaAgenda(id: string, startsAt?: string) {
    const data = startsAt?.slice(0, 10);
    const params = new URLSearchParams({ foco: id });
    if (data && /^\d{4}-\d{2}-\d{2}$/.test(data)) params.set("data", data);
    navigate(`/admin/agenda?${params.toString()}`);
  }

  const carregarFila = useCallback(async () => {
    if (!podeFila) return;
    try {
      const r = await api.fila.list(clinico ? { mine: "1" } : undefined);
      setFila(r.items);
    } catch {
      setErro("Não foi possível carregar a fila de hoje. Atualize a página para tentar de novo.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.clinic.id, space]);

  useEffect(() => {
    let cancelado = false;
    const jobs: Promise<unknown>[] = [];
    if (podeFila) {
      jobs.push(carregarFila());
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

  // Busca viva: ao digitar, a lista de hoje atualiza sozinha (sem F5) e,
  // para a recepção, procura também o paciente já cadastrado para encaixar
  // quem veio sem horário hoje.
  useEffect(() => {
    if (!buscaTocada.current) return;
    const termo = busca.trim();
    const t = window.setTimeout(() => {
      void carregarFila();
      if (!podeEncaixar || termo.length < 2) {
        setCadastrados([]);
        return;
      }
      api.admin
        .listPatients({ search: termo })
        .then((r) => {
          const lista = (r as { patients?: Array<{ id: string; name: string; phone?: string }> }).patients || [];
          setCadastrados(lista.slice(0, 5));
        })
        .catch(() => setCadastrados([]));
    }, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);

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
  const emAtendimento = ativos.filter((i) => i.status === "in_progress").length;
  const concluidos = ativos.filter((i) => i.status === "completed").length;
  const pixHoje = caixa ? caixa.porForma?.pix ?? caixa.porForma?.Pix ?? 0 : 0;

  // Ordem única da fila, a mesma da Agenda Blindada, da Minha fila e da TV:
  // risco, preferencial por critério, horário, chegada como desempate.
  const aguardandoLista = ativos
    .filter((i) => i.status === "waiting" || i.status === "called")
    .sort((a, b) =>
      compararFila(
        { id: a.id, risk: a.risk, preferential: a.patient?.preferential, startsAt: a.startsAt, arrivedAt: a.arrivedAt },
        { id: b.id, risk: b.risk, preferential: b.patient?.preferential, startsAt: b.startsAt, arrivedAt: b.arrivedAt },
      ),
    );
  const proximoFila = aguardandoLista[0] || null;
  const preferenciaisAguardando = aguardandoLista.filter((i) => i.patient?.preferential).length;
  const esperaLonga = aguardandoLista.filter((i) =>
    esperaLongaNormal({ preferential: i.patient?.preferential, arrivedAt: i.arrivedAt }),
  );

  // Pacientes na clínica agora: aguardando + chamados + em atendimento.
  const naClinicaAgora = podeFila
    ? aguardando + emAtendimento
    : overview
      ? overview.today.waiting + overview.today.called
      : null;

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
  // Busca rápida da recepção: paciente falou o nome, acha na lista de hoje
  // (até 10 nomes, avisando se houver mais). Quem não tem horário hoje cai
  // no caminho do encaixe, com o cadastro já procurado abaixo.
  const normalizar = (t: string) =>
    t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const buscaLimpa = normalizar(busca.trim());
  const pacientesHoje = ativos
    .filter((i) => ["scheduled", "confirmed", "waiting", "called", "in_progress"].includes(i.status))
    .sort((a, b) => a.time.localeCompare(b.time));
  const achadosHoje = buscaLimpa
    ? pacientesHoje.filter((i) => normalizar(i.patient?.name || "").includes(buscaLimpa))
    : proximos;
  const listaDestaque = achadosHoje.slice(0, buscaLimpa ? 10 : 5);
  const idsHoje = new Set(pacientesHoje.map((i) => i.patient?.id).filter(Boolean));
  const cadastradosSemHorario = cadastrados.filter((p) => !idsHoje.has(p.id));
  const atalhos = ATALHOS.filter((a) => SPACES[space].sections.includes(a.section)).slice(0, 6);

  return (
    <div className="inicio-page">
      <header className="inicio-hero" onMouseMove={parallaxHero} onMouseLeave={parallaxHeroFim}>
        <div className="inicio-hero-texto">
          <p className="inicio-data">{hoje}</p>
          <h1 className="inicio-saudacao">
            {saudacao()}, {primeiroNome(ctx.user.name)}
          </h1>
          <p className="inicio-sub">
            {SPACES[space].label} · {ctx.clinic.name}
          </p>
          {podeFila && (
            <button type="button" className="inicio-hero-btn" onClick={() => navigate("/admin/agenda")}>
              <Tv size={16} aria-hidden="true" /> Sala de espera
            </button>
          )}
        </div>
        <span className="inicio-hero-camada" aria-hidden="true">
          <img className="inicio-hero-fundo" src={`/fundos/${fundo}-cenario.webp`} alt="" />
          <img key={fundo} className="inicio-hero-fundo inicio-hero-pessoa" src={`/fundos/${fundo}-pessoa.webp`} alt="" />
          <span className="inicio-hero-veu" />
        </span>
        <span className="inicio-hero-orbe is-um" aria-hidden="true" />
        <span className="inicio-hero-orbe is-dois" aria-hidden="true" />
        {clima && <ClimaEfeito clima={clima} />}
        <div className="inicio-hero-arte" aria-hidden="false">
          <Mascote />
        </div>
      </header>

      {erro && (
        <div className="inicio-aviso" role="alert">
          {erro}
        </div>
      )}

      <section className="inicio-destaque" aria-label="Pacientes na clínica agora">
        <div className="inicio-destaque-esquerda">
          <div className="inicio-destaque-numero">
            <span className="inicio-card-icone">
              <Users size={20} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div>
              <strong>{naClinicaAgora === null ? "—" : naClinicaAgora}</strong>
              <span>paciente{naClinicaAgora === 1 ? "" : "s"} na clínica agora</span>
              <small>
                {podeFila
                  ? `${aguardando} aguardando · ${emAtendimento} em atendimento`
                  : "Aguardando ou chamados na recepção"}
              </small>
            </div>
          </div>
          <div className="inicio-bichinhos-area">
            <span className="inicio-bichinhos-cena" aria-hidden="false">
              <span className="inicio-bichinhos-blob" aria-hidden="true" />
              <Bichinhos />
            </span>
            {podeFila && (
            <p className="inicio-resumo-fila">
              {proximoFila
                ? <>Próximo da fila: <strong>{proximoFila.patient?.name || "Paciente"}</strong> às {proximoFila.time}{proximoFila.patient?.preferential ? ` · Preferencial${proximoFila.patient.preferentialReason ? ` · ${proximoFila.patient.preferentialReason}` : ""}` : ""}. </>
                : "Ninguém aguardando agora. "}
              {preferenciaisAguardando > 0
                ? `${preferenciaisAguardando} preferencia${preferenciaisAguardando === 1 ? "l" : "is"} aguardando.`
                : "Nenhum preferencial aguardando."}
              {esperaLonga.length > 0 && (
                <>
                  {" "}
                  <span className="inicio-espera-longa">
                    {esperaLonga[0].patient?.name || "Paciente"} esperando há{" "}
                    {minutosEsperando(esperaLonga[0].arrivedAt)} min
                    {esperaLonga.length > 1 ? ` (e mais ${esperaLonga.length - 1})` : ""}.
                  </span>
                </>
              )}
            </p>
            )}
          </div>
        </div>

        <div className="inicio-chegou">
          <h2>Pacientes de hoje</h2>
          <p className="inicio-chegou-dica">
            {podeAgenda
              ? "Paciente chegou e falou o nome? Busque, clique nele e marque que chegou na Agenda Blindada. Veio sem hora marcada? A busca mostra o caminho do encaixe."
              : "Horários de hoje na clínica."}
          </p>
          {podeFila && (
            <label className="inicio-busca">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={busca}
                onFocus={() => void carregarFila()}
                onChange={(e) => {
                  buscaTocada.current = true;
                  setBusca(e.target.value);
                }}
                placeholder="Buscar paciente pelo nome"
                aria-label="Buscar paciente pelo nome"
              />
            </label>
          )}
          {!podeFila ? (
            <p className="inicio-vazio">A lista de pacientes fica com a recepção e a equipe de atendimento.</p>
          ) : fila === null ? (
            <p className="inicio-vazio">Carregando os próximos horários.</p>
          ) : listaDestaque.length === 0 ? (
            <p className="inicio-vazio">
              {buscaLimpa ? "Nenhum paciente com horário hoje com esse nome." : "Nenhum atendimento restante hoje."}
            </p>
          ) : (
            <ul className="inicio-lista">
              {listaDestaque.map((i) => {
                const conteudo = (
                  <>
                    <span className="inicio-hora">{i.time}</span>
                    <span className="inicio-item-texto">
                      <strong>{i.patient?.name || "Paciente"}</strong>
                      <small>
                        {i.service}
                        {i.professional?.name ? ` · ${i.professional.name}` : ""}
                      </small>
                    </span>
                    {i.patient?.preferential && (
                      <span className="inicio-preferencial">Preferencial{i.patient.preferentialReason ? ` · ${i.patient.preferentialReason}` : ""}</span>
                    )}
                    <span className={`inicio-status is-${i.status}`}>{STATUS_LABEL[i.status] || i.status}</span>
                    {podeAgenda && (
                      <span className="inicio-ir-agenda">
                        Ir para a agenda <ArrowRight size={14} aria-hidden="true" />
                      </span>
                    )}
                  </>
                );
                return (
                  <li key={i.id}>
                    {podeAgenda ? (
                      <button
                        type="button"
                        className="inicio-paciente-btn"
                        onClick={() => irParaAgenda(i.id, i.startsAt)}
                        aria-label={`Ver ${i.patient?.name || "paciente"} na Agenda Blindada`}
                      >
                        {conteudo}
                      </button>
                    ) : (
                      conteudo
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {podeFila && buscaLimpa && achadosHoje.length > listaDestaque.length && (
            <p className="inicio-busca-mais">
              Mostrando {listaDestaque.length} de {achadosHoje.length} pacientes de hoje. Continue digitando para
              afunilar.
            </p>
          )}
          {podeEncaixar && busca.trim().length >= 2 && (
            <div className="inicio-encaixe">
              {cadastradosSemHorario.length > 0 && (
                <>
                  <p className="inicio-encaixe-titulo">Já é paciente da clínica, sem horário hoje:</p>
                  <ul className="inicio-lista">
                    {cadastradosSemHorario.map((p) => (
                      <li key={p.id}>
                        <span className="inicio-item-texto">
                          <strong>{p.name}</strong>
                          {p.phone && <small>{p.phone}</small>}
                        </span>
                        <button
                          type="button"
                          className="inicio-encaixe-btn"
                          onClick={() =>
                            navigate(
                              `/admin/atendimentos?encaixe=1&paciente=${encodeURIComponent(p.id)}&nome=${encodeURIComponent(p.name)}`,
                            )
                          }
                        >
                          <UserPlus size={14} aria-hidden="true" /> Encaixar
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p className="inicio-encaixe-dica">
                Veio sem hora marcada (ou o horário é de outro dia)? Adicione como encaixe, na demanda espontânea.
              </p>
              <button
                type="button"
                className="inicio-encaixe-btn is-principal"
                onClick={() => navigate(`/admin/atendimentos?encaixe=1&busca=${encodeURIComponent(busca.trim())}`)}
              >
                <UserPlus size={15} aria-hidden="true" /> Adicionar como encaixe
              </button>
            </div>
          )}
        </div>
      </section>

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
                {proximos.map((i) => {
                  const conteudo = (
                    <>
                      <span className="inicio-hora">{i.time}</span>
                      <span className="inicio-item-texto">
                        <strong>{i.patient?.name || "Paciente"}</strong>
                        <small>
                          {i.service}
                          {i.professional?.name ? ` · ${i.professional.name}` : ""}
                        </small>
                      </span>
                      <span className={`inicio-status is-${i.status}`}>{STATUS_LABEL[i.status] || i.status}</span>
                      {podeAgenda && <ArrowRight size={15} aria-hidden="true" className="inicio-ir-seta" />}
                    </>
                  );
                  return (
                    <li key={i.id}>
                      {podeAgenda ? (
                        <button
                          type="button"
                          className="inicio-paciente-btn"
                          onClick={() => irParaAgenda(i.id, i.startsAt)}
                          aria-label={`Ver ${i.patient?.name || "paciente"} na Agenda Blindada`}
                        >
                          {conteudo}
                        </button>
                      ) : (
                        conteudo
                      )}
                    </li>
                  );
                })}
              </ul>
            )
          ) : agendaOverview.length === 0 ? (
            <p className="inicio-vazio">Nenhum atendimento restante hoje.</p>
          ) : (
            <ul className="inicio-lista">
              {agendaOverview.map((a) => {
                const conteudo = (
                  <>
                    <span className="inicio-hora">{a.time}</span>
                    <span className="inicio-item-texto">
                      <strong>{a.patient?.name || a.title || "Paciente"}</strong>
                      <small>{a.professional?.name || ""}</small>
                    </span>
                    <span className={`inicio-status is-${a.status}`}>{STATUS_LABEL[a.status] || a.status}</span>
                    {podeAgenda && <ArrowRight size={15} aria-hidden="true" className="inicio-ir-seta" />}
                  </>
                );
                return (
                  <li key={a.id}>
                    {podeAgenda ? (
                      <button
                        type="button"
                        className="inicio-paciente-btn"
                        onClick={() => irParaAgenda(a.id)}
                        aria-label={`Ver ${a.patient?.name || a.title || "paciente"} na Agenda Blindada`}
                      >
                        {conteudo}
                      </button>
                    ) : (
                      conteudo
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="inicio-coluna">
          <section className="inicio-painel inicio-perfil" aria-label="Seu perfil">
            <span className="inicio-perfil-iniciais" aria-hidden="true">
              {iniciais(ctx.user.name)}
            </span>
            <div className="inicio-perfil-texto">
              <strong>{ctx.user.name}</strong>
              <small>
                {SPACES[space].label} · {ctx.clinic.name}
              </small>
            </div>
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
    </div>
  );
}
