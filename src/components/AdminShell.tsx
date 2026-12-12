import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  CircleHelp,
  HeartHandshake,
  Home,
  Kanban,
  Landmark,
  LogOut,
  Menu,
  MessageCircle,
  Contact,
  ListOrdered,
  Moon,
  Palette,
  Settings,
  SlidersHorizontal,
  UserRound,
  BookOpenCheck,
  UserCog,
  Radar,
  Search,
  Sun,
  Tv,
  Wallet,
  X,
  Stethoscope,
  BarChart3,
  FileSignature,
  Sparkles,
} from "lucide-react";
import { api, type AuthUser, type ClinicBrief } from "../lib/api";
import { SPACES, type Access } from "../lib/spaces";
import { adminPathFor, navigate, type AdminSection } from "../lib/router";
import { NegocIALogo } from "./NegocIALogo";

export interface AdminShellBadges {
  riskCount?: number;
  susChangesCount?: number;
}

interface AdminShellProps {
  section: AdminSection;
  user: AuthUser;
  clinic: ClinicBrief | null;
  clinics: ClinicBrief[];
  theme: "light" | "dark";
  badges?: AdminShellBadges;
  onSelectClinic: (clinicId: string) => void;
  onToggleTheme: () => void;
  onLogout: () => void;
  /** Espaco de trabalho atual (Recepcao, Enfermagem, Consultorio, Gestao) e os acessos da pessoa. */
  space: Access;
  accesses: Access[];
  onSpaceChange: (space: Access) => void;
  children: React.ReactNode;
}

interface NavDef {
  id: AdminSection;
  label: string;
  shortDesc: string;
  group: "operacao" | "pacientes" | "faturamento" | "crescimento" | "sistema";
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}

const ALL_NAV_ITEMS: NavDef[] = [
  {
    id: "inicio",
    label: "Início",
    shortDesc: "Resumo do dia e atalhos da sua área",
    group: "operacao",
    icon: Home,
  },
  {
    id: "dashboard",
    label: "Raio-X do Dia",
    shortDesc: "Caixa garantido, sangria e fila imediata",
    group: "operacao",
    icon: Activity,
  },
  {
    id: "atendimentos",
    label: "Atendimentos",
    shortDesc: "Fila do dia, escuta inicial, exames e tarefas",
    group: "operacao",
    icon: ListOrdered,
  },
  {
    id: "agenda",
    label: "Agenda Blindada",
    shortDesc: "Horários, encaixes, sala de espera e TV",
    group: "operacao",
    icon: CalendarClock,
  },
  {
    id: "conversas",
    label: "Conversas",
    shortDesc: "WhatsApp da clínica com a ficha do paciente",
    group: "operacao",
    icon: MessageCircle,
  },
  {
    id: "pacientes",
    label: "Pacientes",
    shortDesc: "Base de pacientes, segmentos e exportação",
    group: "pacientes",
    icon: Contact,
  },
  {
    id: "crm",
    label: "CRM Kanban",
    shortDesc: "Pipeline de pacientes, Ficha 360° e prontuário",
    group: "pacientes",
    icon: Kanban,
  },
  {
    id: "radar",
    label: "Recuperação",
    shortDesc: "Anti-no-show, orçamentos parados e retornos",
    group: "pacientes",
    icon: Radar,
  },
  {
    id: "financeiro",
    label: "Financeiro & Pix",
    shortDesc: "Conciliação, repasses e cobrança Pix EMVCo",
    group: "faturamento",
    icon: Wallet,
  },
  {
    id: "servicos",
    label: "Serviços",
    shortDesc: "Consultas, exames e procedimentos, com preço e código SUS",
    group: "faturamento",
    icon: Stethoscope,
  },
  {
    id: "contratos",
    label: "Contratos",
    shortDesc: "Pacotes de pacientes e contratos com convênio e prefeitura",
    group: "faturamento",
    icon: FileSignature,
  },
  {
    id: "relatorios",
    label: "Relatórios",
    shortDesc: "O mês da clínica: atendimentos, faltas, dinheiro e equipe",
    group: "faturamento",
    icon: BarChart3,
  },
  {
    id: "sus",
    label: "Radar SUS",
    shortDesc: "Diff mensal DATASUS, anti-glosa e edital A4",
    group: "faturamento",
    icon: Landmark,
  },
  {
    id: "site",
    label: "Estúdio do Site",
    shortDesc: "Editor split-screen da Landing Page pública",
    group: "crescimento",
    icon: Palette,
  },
  {
    id: "agencia",
    label: "Agência & API",
    shortDesc: "Clonar clínicas-demo, chaves API v1 e webhooks",
    group: "crescimento",
    icon: Building2,
  },
  {
    id: "consulta",
    label: "Consulta SUS",
    shortDesc: "CID-10, procedimentos SIGTAP e se o SUS aceita",
    group: "pacientes",
    icon: BookOpenCheck,
  },
  {
    id: "perfil",
    label: "Meu perfil",
    shortDesc: "Seu nome, registro, sala e intervalo da agenda",
    group: "sistema",
    icon: UserCog,
  },
  {
    id: "ia",
    label: "IA da clínica",
    shortDesc: "Agentes, modelo de cada uso, permissões e gasto",
    group: "sistema",
    icon: Sparkles,
  },
  {
    id: "configuracoes",
    label: "Configurações",
    shortDesc: "Funcionários, WhatsApp, atendimento e IA",
    group: "sistema",
    icon: Settings,
  },
];

const GROUP_LABELS: Record<NavDef["group"], string> = {
  operacao: "Operação",
  pacientes: "Pacientes",
  faturamento: "Caixa & SUS",
  crescimento: "Crescimento",
  sistema: "Sistema",
};

const MINI_STORAGE_KEY = "negocia_sidebar_mini";

type CmdHit = { id: string; group: string; label: string; sub: string; run: () => void };

function getInitials(name: string): string {
  const parts = String(name || "P")
    .replace(/^(Dra?\.|Clínica)\s+/i, "")
    .trim()
    .split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const AdminShell: React.FC<AdminShellProps> = ({
  section,
  user,
  clinic,
  clinics,
  theme,
  badges,
  onSelectClinic,
  onToggleTheme,
  onLogout,
  space,
  accesses,
  onSpaceChange,
  children,
}) => {
  const spaceDef = SPACES[space] || SPACES.gestao;
  // Telão é coisa da recepção e da gestão; quem atende não precisa do botão.
  const tvOk = space === "gestao" || space === "recepcao";
  const quemAtende = space === "profissional" || space === "enfermagem";
  // Fora da gestao, o menu segue a ordem do espaco (o que a equipe mais usa vem primeiro).
  const NAV_ITEMS = (
    space === "gestao"
      ? ALL_NAV_ITEMS.filter((i) => spaceDef.sections.includes(i.id))
      : spaceDef.sections.map((id) => ALL_NAV_ITEMS.find((i) => i.id === id)).filter((i): i is NavDef => Boolean(i))
  ).map((i) => (quemAtende && i.id === "agenda" ? { ...i, label: space === "profissional" ? "Minha agenda" : "Agenda do dia" } : i));
  const [mini, setMini] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(MINI_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isNarrow, setIsNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 960px)").matches);
  // No celular o menu abre sempre expandido, mesmo se no desktop ficou recolhido.
  const compact = mini && !isNarrow;
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdIndex, setCmdIndex] = useState(0);
  const cmdInputRef = useRef<HTMLInputElement | null>(null);
  const [remoteHits, setRemoteHits] = useState<CmdHit[]>([]);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profilePos, setProfilePos] = useState<{ left: number; bottom: number } | null>(null);
  const profileBtnRef = useRef<HTMLButtonElement | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  const toggleMini = () => {
    setMini((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(MINI_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 960px)");
    const onChange = () => setIsNarrow(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((open) => !open);
        setCmdQuery("");
        setCmdIndex(0);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
        setMobileOpen(false);
        setProfileOpen((open) => {
          if (open) window.setTimeout(() => profileBtnRef.current?.focus(), 0);
          return false;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (cmdOpen) {
      window.setTimeout(() => cmdInputRef.current?.focus(), 20);
    }
  }, [cmdOpen]);

  useEffect(() => {
    if (!profileOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!profileMenuRef.current?.contains(target) && !profileBtnRef.current?.contains(target)) {
        setProfileOpen(false);
      }
    };
    const close = () => setProfileOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", close);
    window.setTimeout(() => profileMenuRef.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus(), 20);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", close);
    };
  }, [profileOpen]);

  const toggleProfileMenu = () => {
    if (profileOpen) {
      setProfileOpen(false);
      return;
    }
    const rect = profileBtnRef.current?.getBoundingClientRect();
    if (rect) {
      setProfilePos({
        left: Math.max(12, Math.min(rect.right + 10, window.innerWidth - 276)),
        bottom: Math.max(12, window.innerHeight - rect.bottom),
      });
    }
    setProfileOpen(true);
  };

  const closeProfileAndGo = (sectionId: AdminSection) => {
    setProfileOpen(false);
    setMobileOpen(false);
    navigate(adminPathFor(sectionId));
  };

  const clinicSlug = clinic?.slug || clinics[0]?.slug || "dra-helena-vilar";
  const activeNav = NAV_ITEMS.find((item) => item.id === section) || NAV_ITEMS[0];

  // Busca de verdade: pacientes e, para quem atende, CID e procedimento SUS.
  useEffect(() => {
    const q = cmdQuery.trim();
    if (!cmdOpen || q.length < 2) {
      setRemoteHits([]);
      return;
    }
    let alive = true;
    const t = window.setTimeout(async () => {
      const hits: CmdHit[] = [];
      try {
        const r = (await api.admin.listPatients({ q, limit: 8 })) as { patients?: Array<{ id: string; name: string; phone?: string; birthDate?: string }> };
        const ql = q.toLowerCase();
        for (const p of (r.patients || []).filter((p) => p.name.toLowerCase().includes(ql) || String(p.phone || "").includes(q)).slice(0, 6)) {
          hits.push({
            id: `pat-${p.id}`,
            group: "Paciente",
            label: p.name,
            sub: p.birthDate ? `Nascimento ${p.birthDate.split("-").reverse().join("/")}` : "Abrir ficha",
            run: () => navigate(`/admin/pacientes/${encodeURIComponent(p.id)}`),
          });
        }
      } catch {
        /* sem acesso ou sem rede */
      }
      if (space !== "recepcao" && space !== "gestao") {
        try {
          const r = (await api.sus.search({ q, type: "all", limit: 4 })) as unknown as {
            procedures?: Array<{ codigo: string; codigoFormatado: string; descricao: string }>;
            cids?: Array<{ codigo: string; descricao: string }>;
          };
          for (const c of (r.cids || []).slice(0, 4)) {
            hits.push({ id: `cid-${c.codigo}`, group: "CID-10", label: c.descricao, sub: "Ver na Consulta SUS", run: () => navigate(`/admin/consulta/${encodeURIComponent(c.codigo)}`) });
          }
          for (const p of (r.procedures || []).slice(0, 4)) {
            hits.push({ id: `sig-${p.codigo}`, group: "SIGTAP", label: p.descricao, sub: p.codigoFormatado, run: () => navigate(`/admin/consulta/${encodeURIComponent(p.codigo)}`) });
          }
        } catch {
          /* base SUS fora do ar */
        }
      }
      if (alive) setRemoteHits(hits);
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [cmdQuery, cmdOpen, space]);

  const commandActions = useMemo(() => {
    const list: Array<{
      id: string;
      group: string;
      label: string;
      sub: string;
      run: () => void;
    }> = [];

    for (const item of NAV_ITEMS) {
      list.push({
        id: `nav-${item.id}`,
        group: "Tela",
        label: item.label,
        sub: item.shortDesc,
        run: () => navigate(adminPathFor(item.id)),
      });
    }

    for (const c of clinics) {
      list.push({
        id: `clinic-${c.id}`,
        group: "Clínica",
        label: c.name,
        sub: `${c.specialty}${c.city ? ` · ${c.city}` : ""}`,
        run: () => onSelectClinic(c.id),
      });
    }

    list.push({
      id: "open-site",
      group: "Ação",
      label: "Abrir Landing Page pública",
      sub: `/c/${clinicSlug}`,
      run: () => navigate(`/c/${clinicSlug}`),
    });
    if (tvOk)
      list.push({
        id: "open-tv",
        group: "Ação",
        label: "Abrir Modo TV de Recepção",
        sub: `/tv/${clinicSlug}`,
        run: () => navigate(`/tv/${clinicSlug}`),
      });
    list.push({
      id: "toggle-theme",
      group: "Ação",
      label: theme === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro",
      sub: "Alterna superfície clara e escura",
      run: () => onToggleTheme(),
    });

    const q = cmdQuery.trim().toLowerCase();
    if (!q) return list;
    return [
      ...list.filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          a.sub.toLowerCase().includes(q) ||
          a.group.toLowerCase().includes(q),
      ),
      ...remoteHits,
    ];
  }, [clinics, clinicSlug, cmdQuery, onSelectClinic, onToggleTheme, theme, space, remoteHits]);

  useEffect(() => {
    setCmdIndex(0);
  }, [cmdQuery]);

  const handleCmdKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCmdIndex((i) => Math.min(commandActions.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCmdIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && commandActions[cmdIndex]) {
      e.preventDefault();
      commandActions[cmdIndex].run();
      setCmdOpen(false);
    }
  };

  const renderBadge = (id: AdminSection) => {
    if (id === "radar" && badges?.riskCount && badges.riskCount > 0) {
      return <span className="fx-nav-badge">{badges.riskCount}</span>;
    }
    if (id === "sus" && badges?.susChangesCount && badges.susChangesCount > 0) {
      return <span className="fx-nav-badge">{badges.susChangesCount}</span>;
    }
    return null;
  };

  const groups = (["operacao", "pacientes", "faturamento", "crescimento", "sistema"] as NavDef["group"][]).filter((g) => NAV_ITEMS.some((i) => i.group === g));

  return (
    <div className={`negocia-shell fx-shell${compact ? " is-compact" : ""}`}>
      {mobileOpen && (
        <button
          type="button"
          className="negocia-mobile-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-label="Fechar menu lateral"
        />
      )}

      {/* ================= SIDEBAR ESCURA (ESTILO FLUX + MEDIX) ================= */}
      <div className={`negocia-sidebar-wrap fx-sidebar-wrap${mobileOpen ? " is-mobile-open" : ""}`}>
        <aside className="negocia-sidebar fx-sidebar" aria-label="Navegação principal">
          <div className="fx-brand-row">
            <button
              type="button"
              className="fx-brand-btn"
              onClick={() => {
                navigate(adminPathFor("inicio"));
                setMobileOpen(false);
              }}
              title="NegocIA — Raio-X do Dia"
            >
              <span className="fx-brand-mark" aria-hidden="true">
                <NegocIALogo size={28} />
              </span>
              {!compact && <span className="fx-brand-name">Negoc<span className="fx-brand-ia">IA</span></span>}
            </button>
            <button
              type="button"
              className="px-icon-btn px-collapse"
              onClick={toggleMini}
              aria-label={compact ? "Expandir menu lateral" : "Recolher menu lateral"}
              title={compact ? "Expandir menu" : "Recolher menu"}
            >
              {compact ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>
          </div>

          <label className="px-clinic" title={clinic?.name}>
            <span className={`px-clinic-avatar${clinic?.logoUrl ? " has-logo" : ""}`} aria-hidden="true">
              {clinic?.logoUrl ? <img src={clinic.logoUrl} alt="" /> : getInitials(clinic?.name || user.name)}
            </span>
            {!compact && (
              <span className="px-clinic-meta">
                <span className="px-clinic-name">{clinic?.name || "Clínica"}</span>
                <span className="px-clinic-sub">{clinic?.specialty || user.email}</span>
              </span>
            )}
            {!compact && clinics.length > 1 && <ChevronDown size={15} className="px-clinic-chev" aria-hidden="true" />}
            <select
              className="px-clinic-select"
              aria-label="Selecionar clínica ativa"
              value={clinic?.id || ""}
              onChange={(e) => onSelectClinic(e.target.value)}
              disabled={clinics.length < 2}
            >
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="px-search"
            onClick={() => {
              setCmdOpen(true);
              setCmdQuery("");
              setMobileOpen(false);
            }}
            aria-label="Busca rápida (Ctrl+K)"
            title="Busca rápida (Ctrl+K)"
          >
            <Search size={15} strokeWidth={2} />
            {!compact && (
              <>
                <span className="px-search-text">Busca rápida</span>
                <kbd className="px-kbd">⌘K</kbd>
              </>
            )}
          </button>

          {accesses.length > 1 && (
            <div className={`px-spaces${compact ? " is-compact" : ""}`} role="radiogroup" aria-label="Espaço de trabalho">
              {accesses.map((a) => {
                const def = SPACES[a];
                const on = a === space;
                return (
                  <button
                    key={a}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className={`px-space c-${def.color}${on ? " is-on" : ""}`}
                    title={`${def.label}: ${def.hint}`}
                    onClick={() => {
                      onSpaceChange(a);
                      setMobileOpen(false);
                    }}
                  >
                    <span className="px-space-dot" aria-hidden="true" />
                    {!compact && <span>{def.label}</span>}
                  </button>
                );
              })}
            </div>
          )}
          {accesses.length === 1 && !compact && (
            <div className={`px-space-tag c-${spaceDef.color}`}>
              <span className="px-space-dot" aria-hidden="true" />
              {spaceDef.label}
            </div>
          )}
          <nav className="fx-nav" aria-label="Módulos do painel">
            {groups.map((grp) => (
              <div key={grp} className="fx-nav-group">
                {!compact && <div className="fx-nav-group-label">{GROUP_LABELS[grp]}</div>}
                {NAV_ITEMS.filter((i) => i.group === grp).map((item) => {
                  const Icon = item.icon;
                  const active = item.id === section;
                  return (
                    <a
                      key={item.id}
                      href={adminPathFor(item.id)}
                      className={`fx-nav-item${active ? " is-active" : ""}`}
                      aria-current={active ? "page" : undefined}
                      title={compact ? item.label : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(adminPathFor(item.id));
                        setMobileOpen(false);
                      }}
                    >
                      <span className="fx-nav-icon" aria-hidden="true">
                        <Icon size={18} strokeWidth={active ? 2.1 : 1.75} />
                      </span>
                      {!compact && <span className="fx-nav-label">{item.label}</span>}
                      {renderBadge(item.id)}
                    </a>
                  );
                })}
              </div>
            ))}
          </nav>

          {!compact && (
            <section className="px-help-card" aria-label="Ajuda do NegocIA">
              <span className="px-help-icon" aria-hidden="true"><Sparkles size={16} strokeWidth={2} /></span>
              <strong>Central <span className="fx-brand-name">Negoc<span className="fx-brand-ia">IA</span></span></strong>
              <p>Busca, atalhos e ajustes da clínica em um só lugar.</p>
              <button
                type="button"
                className="px-help-btn"
                onClick={() => { setCmdOpen(true); setCmdQuery(""); setMobileOpen(false); }}
              >
                <CircleHelp size={15} strokeWidth={2} /> Abrir busca rápida
              </button>
            </section>
          )}

          <div className="px-profile-wrap">
            <button
              ref={profileBtnRef}
              type="button"
              className={`px-profile-btn${profileOpen ? " is-open" : ""}`}
              onClick={toggleProfileMenu}
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              aria-controls="negocia-profile-menu"
              title={compact ? `${user.name} — ${user.email}` : undefined}
            >
              <span className="px-profile-avatar" aria-hidden="true">
                {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : getInitials(user.name)}
              </span>
              {!compact && (
                <span className="px-profile-meta">
                  <span className="px-profile-name">{user.name}</span>
                  <span className="px-profile-email">{user.email}</span>
                </span>
              )}
              {!compact && <ChevronDown size={15} className="px-profile-chev" aria-hidden="true" />}
            </button>
          </div>

          <div className="px-foot">
            {tvOk && (
            <a
              href={`/tv/${clinicSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-icon-btn"
              title="Abrir Modo TV da Recepção"
              aria-label="Abrir Modo TV da Recepção"
            >
              <Tv size={16} strokeWidth={1.9} />
            </a>
            )}
            <a
              href={`/c/${clinicSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-icon-btn"
              title="Abrir site público da clínica"
              aria-label="Abrir site público da clínica"
            >
              <ExternalLink size={16} strokeWidth={1.9} />
            </a>
            <button
              type="button"
              className="px-icon-btn"
              onClick={onToggleTheme}
              title={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
              aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
            >
              {theme === "dark" ? <Sun size={16} strokeWidth={1.9} /> : <Moon size={16} strokeWidth={1.9} />}
            </button>
          </div>
        </aside>
      </div>

      {/* ================= CANVAS PRINCIPAL ================= */}
      <div className="fx-content-col">
        <header className="px-mobile-bar">
          <button type="button" className="px-icon-btn" onClick={() => setMobileOpen(true)} aria-label="Abrir navegação">
            <Menu size={18} strokeWidth={1.9} />
          </button>
          <span className="px-mobile-title">
            <span className="fx-brand-mark" aria-hidden="true">
              <NegocIALogo size={15} />
            </span>
            {activeNav.label}
          </span>
          <button
            type="button"
            className="px-icon-btn"
            onClick={() => {
              setCmdOpen(true);
              setCmdQuery("");
            }}
            aria-label="Busca rápida"
          >
            <Search size={17} strokeWidth={1.9} />
          </button>
        </header>

        <main className="negocia-main fx-main">
          <div className="negocia-main-inner fx-main-inner">{children}</div>
        </main>
      </div>

      {profileOpen && profilePos && (
        <div
          ref={profileMenuRef}
          id="negocia-profile-menu"
          className="px-profile-menu"
          role="menu"
          aria-label="Menu do usuário"
          style={{ left: profilePos.left, bottom: profilePos.bottom }}
          onKeyDown={(e) => {
            const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[role='menuitem']"));
            const idx = items.indexOf(document.activeElement as HTMLElement);
            if (e.key === "ArrowDown") { e.preventDefault(); items[(idx + 1) % items.length]?.focus(); }
            if (e.key === "ArrowUp") { e.preventDefault(); items[(idx - 1 + items.length) % items.length]?.focus(); }
            if (e.key === "Home") { e.preventDefault(); items[0]?.focus(); }
            if (e.key === "End") { e.preventDefault(); items[items.length - 1]?.focus(); }
          }}
        >
          <div className="px-profile-menu-head">
            <span className="px-profile-avatar" aria-hidden="true">
              {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : getInitials(user.name)}
            </span>
            <span className="px-profile-meta">
              <span className="px-profile-name">{user.name}</span>
              <span className="px-profile-email">{user.email}</span>
            </span>
          </div>
          {NAV_ITEMS.some((i) => i.id === "perfil") && (
            <button type="button" role="menuitem" className="px-profile-item" onClick={() => closeProfileAndGo("perfil")}>
              <UserRound size={16} strokeWidth={1.9} /> Meu perfil
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="px-profile-item"
            onClick={() => { onToggleTheme(); setProfileOpen(false); }}
          >
            <SlidersHorizontal size={16} strokeWidth={1.9} /> Preferências: tema {theme === "dark" ? "claro" : "escuro"}
          </button>
          {NAV_ITEMS.some((i) => i.id === "configuracoes") && (
            <button type="button" role="menuitem" className="px-profile-item" onClick={() => closeProfileAndGo("configuracoes")}>
              <Settings size={16} strokeWidth={1.9} /> Configurações
            </button>
          )}
          <div className="px-profile-sep" role="separator" />
          <button type="button" role="menuitem" className="px-profile-item" onClick={() => { setProfileOpen(false); onLogout(); }}>
            <LogOut size={16} strokeWidth={1.9} /> Sair
          </button>
        </div>
      )}

      {/* ================= COMMAND PALETTE (CTRL+K) ================= */}
      {cmdOpen && (
        <div
          className="cmd-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Busca rápida e comandos"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCmdOpen(false);
          }}
        >
          <div className="cmd-dialog">
            <div className="cmd-search-bar">
              <Search size={18} strokeWidth={1.9} />
              <input
                ref={cmdInputRef}
                className="cmd-input"
                type="text"
                placeholder={space === "gestao" ? "Paciente, tela, clínica ou ação..." : space === "recepcao" ? "Paciente ou tela..." : "Paciente, CID, procedimento SUS ou tela..."}
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={handleCmdKeyDown}
              />
              <button
                type="button"
                className="negocia-icon-btn"
                onClick={() => setCmdOpen(false)}
                aria-label="Fechar busca rápida"
              >
                <X size={16} strokeWidth={1.8} />
              </button>
            </div>

            <div className="cmd-list" role="listbox">
              {commandActions.length === 0 ? (
                <div style={{ padding: "24px 16px", color: "var(--tinta-2)" }}>
                  Nada encontrado para "{cmdQuery}".
                </div>
              ) : (
                commandActions.map((act, idx) => (
                  <button
                    key={act.id}
                    type="button"
                    role="option"
                    aria-selected={idx === cmdIndex}
                    className={`cmd-item${idx === cmdIndex ? " is-selected" : ""}`}
                    onMouseEnter={() => setCmdIndex(idx)}
                    onClick={() => {
                      act.run();
                      setCmdOpen(false);
                    }}
                  >
                    <span className="cmd-item-left">
                      <span style={{ display: "flex", flexDirection: "column" }}>
                        <strong>{act.label}</strong>
                        <span className="cmd-item-sub">{act.sub}</span>
                      </span>
                    </span>
                    <span className="badge badge-neutro">{act.group}</span>
                  </button>
                ))
              )}
            </div>

            <div className="cmd-footer">
              <span>Use ↑ ↓ para navegar e Enter para abrir</span>
              <span className="mono">Esc fecha</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
