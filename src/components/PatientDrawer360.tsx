import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Download,
  FileText,
  FlaskConical,
  LayoutDashboard,
  MessageCircle,
  Paperclip,
  Plus,
  Printer,
  Save,
  Stethoscope,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  api,
  formatCurrency,
  formatDateBr,
  type AdminContextResponse,
} from "../lib/api";
import { BodyMap, bodyMarkSummary, type BodyMark, type BodyMarkHistory } from "./BodyMap";
import { ExamesPanel } from "./ExamesPanel";
import { AnexosPanel } from "./AnexosPanel";
import { ProblemasPanel } from "./ProblemasPanel";
import { FolhaDeRosto } from "./FolhaDeRosto";
import { DocumentoClinico } from "./DocumentoClinico";
import { accessesOf, canSeeClinical } from "../lib/spaces";

interface PatientDetailPayload {
  clinic?: {
    name?: string;
    logoUrl?: string;
    specialty?: string;
    address?: string;
    city?: string;
    state?: string;
    phone?: string;
    email?: string;
  };
  patient: {
    id: string;
    name: string;
    phone: string;
    email?: string;
    cpf?: string;
    birthDate?: string;
    preferentialCondition?: string;
    preferentialReason?: string;
    stage: string;
    estimatedValueCents: number;
    source?: string;
    allergies?: string;
    medications?: string;
    bloodType?: string;
    chiefComplaint?: string;
    triage?: Record<string, unknown>;
    tags?: string[];
    notes?: string;
    whatsappUrl?: string;
  };
  redacted?: boolean;
  appointments?: Array<{
    id: string;
    startsAt: string;
    status: string;
    checkedInAt?: string | null;
    startedAt?: string | null;
    finishedAt?: string | null;
    risk?: string;
    escuta?: import("../lib/api").Escuta;
    serviceTitle?: string;
    professionalName?: string;
    priceCents?: number;
    depositStatus?: string;
  }>;
  notes?: Array<{
    id: string;
    createdAt: string;
    appointmentId?: string | null;
    arrivedAt?: string | null;
    startedAt?: string | null;
    finishedAt?: string | null;
    draft?: boolean;
    professionalName?: string;
    professionalRole?: string;
    professionalRegistry?: string;
    type?: string;
    subjective?: string;
    objective?: string;
    assessment?: string;
    plan?: string;
    cidCode?: string;
    cidLabel?: string;
    sigtapCode?: string;
    sigtapLabel?: string;
    prescription?: Array<{ drug?: string; medication?: string; dosage: string; instructions: string }>;
    bodyMarks?: BodyMark[];
  }>;
  proposals?: Array<{
    id: string;
    token: string;
    title: string;
    status: string;
    totalCents: number;
    createdAt: string;
    publicUrl?: string;
    items?: Array<{ title: string; qty?: number; unitCents?: number; totalCents?: number }>;
  }>;
  transactions?: Array<{
    id: string;
    description: string;
    type: string;
    status: string;
    amountCents: number;
    method?: string;
    dueDate?: string;
    paidAt?: string | null;
  }>;
}

const STAGES = [
  { key: "lead_site", label: "Lead do Site" },
  { key: "agendado", label: "Agendado" },
  { key: "confirmado_pix", label: "Confirmado (Pix)" },
  { key: "avaliado", label: "Avaliado" },
  { key: "em_tratamento", label: "Em Tratamento" },
  { key: "retorno_vip", label: "Retorno VIP" },
];

type DrawerTab = "folha" | "resumo" | "prontuario" | "exames" | "anexos" | "propostas" | "financeiro";

/** Item de prescrição com campos estruturados; o texto da receita é gerado deles. */
interface RxItem {
  drug: string;
  dose: string;
  via: string;
  viaOutra: string;
  frequencia: string;
  frequenciaOutra: string;
  duracaoDias: string;
  quantidade: string;
  orientacao: string;
}

const novoRx = (): RxItem => ({
  drug: "",
  dose: "",
  via: "",
  viaOutra: "",
  frequencia: "",
  frequenciaOutra: "",
  duracaoDias: "",
  quantidade: "",
  orientacao: "",
});

const VIAS: Array<[string, string]> = [
  ["VO", "VO — via oral"],
  ["IM", "IM — intramuscular"],
  ["IV", "IV — intravenosa"],
  ["SC", "SC — subcutânea"],
  ["topica", "Tópica"],
  ["inalatoria", "Inalatória"],
  ["outra", "Outra"],
];

const VIA_TEXTO: Record<string, string> = {
  VO: "Via oral (VO)",
  IM: "Via intramuscular (IM)",
  IV: "Via intravenosa (IV)",
  SC: "Via subcutânea (SC)",
  topica: "Uso tópico",
  inalatoria: "Via inalatória",
};

const FREQUENCIAS = [
  "1x ao dia",
  "2x ao dia",
  "3x ao dia",
  "de 4 em 4 horas",
  "de 6 em 6 horas",
  "de 8 em 8 horas",
  "de 12 em 12 horas",
  "de 24 em 24 horas",
  "em dias alternados",
  "uso contínuo",
  "se necessário (SOS)",
];

const frase = (s: string) => {
  const t = s.trim();
  if (!t) return "";
  const cap = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(cap) ? cap : `${cap}.`;
};

/**
 * Converte o item estruturado no formato já salvo/impresso
 * (medication/dosage/instructions), para a Receita A4 e o prontuário
 * continuarem iguais: dose ao lado do medicamento, o resto como orientação.
 */
const rxParaSalvar = (r: RxItem) => {
  const via = r.via === "outra" ? frase(r.viaOutra).replace(/\.$/, "") : VIA_TEXTO[r.via] || "";
  const frequencia = r.frequencia === "outra" ? r.frequenciaOutra.trim() : r.frequencia;
  const dias = Math.floor(Number(r.duracaoDias));
  const duracao = dias > 0 ? `por ${dias} dia${dias > 1 ? "s" : ""}` : "";
  const uso = [via, frequencia, duracao].filter(Boolean).join(", ");
  const instructions = [
    uso ? frase(uso) : "",
    r.quantidade.trim() ? frase(`Quantidade: ${r.quantidade.trim()}`) : "",
    frase(r.orientacao),
  ]
    .filter(Boolean)
    .join(" ");
  return { medication: r.drug.trim(), dosage: r.dose.trim(), instructions };
};

const rxPreenchido = (r: RxItem) => Object.values(r).some((v) => v.trim());

type DesfechoTipo = "liberar" | "retorno" | "encaminhar";

interface SusMatch {
  code: string;
  formattedCode?: string;
  label: string;
  priceCents?: number;
}

export const PatientDrawer360: React.FC<{
  patientId: string | null;
  context: AdminContextResponse | null;
  onClose: () => void;
  onChanged: () => void;
  /** Aberta pela fila: o profissional esta atendendo esta consulta e finaliza por aqui. */
  atendimento?: { appointmentId: string; onFinished?: () => void } | null;
  /** Tela cheia (pagina do atendimento), em vez da gaveta por cima da lista. */
  asPage?: boolean;
}> = ({ patientId, context, onClose, onChanged, atendimento = null, asPage = false }) => {
  const accesses = accessesOf(context?.clinics, context?.clinic?.id);
  const isGestao = accesses.includes("gestao");
  const canMoney = isGestao || accesses.includes("recepcao");
  const canPlans = canMoney || accesses.includes("profissional");
  const canProblems = isGestao || accesses.includes("profissional");
  const myProfessionalId = context?.clinics?.find((c) => c.id === context?.clinic?.id)?.professionalId || "";
  const [data, setData] = useState<PatientDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<DrawerTab>("resumo");
  const [desfecho, setDesfecho] = useState<{ open: boolean; tipo: DesfechoTipo; retornoDias: string; encaminhamento: string; recado: string; busy: boolean }>({
    open: false,
    tipo: "liberar",
    retornoDias: "30",
    encaminhamento: "",
    recado: "",
    busy: false,
  });
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  // Resumo editable form
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    cpf: "",
    birthDate: "",
    preferentialCondition: "",
    bloodType: "",
    allergies: "",
    medications: "",
    chiefComplaint: "",
    estimatedValueReais: "",
    notes: "",
  });

  // Prontuário SOAP + CID-10 + SIGTAP
  const [soap, setSoap] = useState({
    type: "evolucao",
    professionalId: "",
    subjective: "",
    objective: "",
    assessment: "",
    plan: "",
  });
  // Assistente de IA do atendimento: lê o rascunho e põe texto num campo do SOAP.
  const soapRef = useRef(soap);
  soapRef.current = soap;
  useEffect(() => {
    const pedir = (e: Event) => {
      const d = (e as CustomEvent<{ soap?: Record<string, string> }>).detail;
      if (d) d.soap = { subjective: soapRef.current.subjective, objective: soapRef.current.objective, assessment: soapRef.current.assessment, plan: soapRef.current.plan };
    };
    const inserir = (e: Event) => {
      const { campo, texto } = (e as CustomEvent<{ campo: "subjective" | "objective" | "assessment" | "plan"; texto: string }>).detail || {};
      if (!campo || !texto) return;
      setSoap((prev) => ({ ...prev, [campo]: prev[campo] ? `${prev[campo].trimEnd()}\n${texto}` : texto }));
    };
    window.addEventListener("negocia:soap-pedir", pedir);
    window.addEventListener("negocia:soap-inserir", inserir);
    return () => {
      window.removeEventListener("negocia:soap-pedir", pedir);
      window.removeEventListener("negocia:soap-inserir", inserir);
    };
  }, []);
  const [cidQuery, setCidQuery] = useState("");
  const [cidMatches, setCidMatches] = useState<SusMatch[]>([]);
  const [selectedCid, setSelectedCid] = useState<SusMatch | null>(null);
  const [sigtapQuery, setSigtapQuery] = useState("");
  const [sigtapMatches, setSigtapMatches] = useState<SusMatch[]>([]);
  const [selectedSigtap, setSelectedSigtap] = useState<SusMatch | null>(null);
  // Serviços da clínica que já têm código SUS: atalho para o procedimento mais comum.
  const [clinicSvcs, setClinicSvcs] = useState<Array<{ name: string; code: string; label: string }>>([]);
  const [bodyMarks, setBodyMarks] = useState<BodyMark[]>([]);
  const [rxItems, setRxItems] = useState<RxItem[]>([novoRx()]);

  // Nova Proposta
  const [propTitle, setPropTitle] = useState("");
  const [propNotes, setPropNotes] = useState("");
  const [propItems, setPropItems] = useState<Array<{ title: string; qty: number; unitReais: string }>>([
    { title: "", qty: 1, unitReais: "" },
  ]);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Impressão A4
  const [printDoc, setPrintDoc] = useState<{
    kind: "receita" | "atestado" | "guia" | "relatorio";
    note: NonNullable<PatientDetailPayload["notes"]>[number];
  } | null>(null);

  const loadPatient = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    try {
      const raw = (await api.admin.getPatient(patientId)) as unknown as PatientDetailPayload & {
        clinicalNotes?: PatientDetailPayload["notes"];
      };
      // O servidor devolve as evolucoes em "clinicalNotes".
      const res: PatientDetailPayload = { ...raw, notes: raw.notes || raw.clinicalNotes || [] };
      setData(res);
      const p = res.patient;
      setForm({
        name: p.name || "",
        phone: p.phone || "",
        email: p.email || "",
        cpf: p.cpf || "",
        birthDate: p.birthDate || "",
        preferentialCondition: p.preferentialCondition || "",
        bloodType: p.bloodType || "",
        allergies: p.allergies || "",
        medications: p.medications || "",
        chiefComplaint: p.chiefComplaint || "",
        estimatedValueReais: p.estimatedValueCents ? (p.estimatedValueCents / 100).toFixed(2) : "",
        notes: p.notes || "",
      });
      if (!soap.professionalId && (myProfessionalId || context?.professionals?.[0]?.id)) {
        setSoap((prev) => ({ ...prev, professionalId: myProfessionalId || context!.professionals[0].id }));
      }
    } catch (err) {
      setFeedback({
        kind: "err",
        msg: err instanceof Error ? err.message : "Erro ao carregar ficha do paciente.",
      });
    } finally {
      setLoading(false);
    }
  }, [patientId, context]);

  useEffect(() => {
    if (patientId) {
      setTab(canSeeClinical(accesses) ? (atendimento ? "prontuario" : "folha") : "resumo");
      setDesfecho((d) => ({ ...d, open: false, tipo: "liberar", recado: "", encaminhamento: "" }));
      setFeedback(null);
      loadPatient();
    }
  }, [patientId, loadPatient]);

  // Autocomplete CID-10 real (15.615 códigos)
  useEffect(() => {
    const q = cidQuery.trim();
    if (q.length < 2) {
      setCidMatches([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.sus.search({ q, type: "cid", limit: 8 });
        const rows = (res.cids || []) as Array<Record<string, unknown>>;
        setCidMatches(
          rows.map((r) => ({
            code: String(r.codigo || r.code || ""),
            label: String(r.descricao || r.label || ""),
          })),
        );
      } catch {
        setCidMatches([]);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [cidQuery]);

  useEffect(() => {
    // Só quem tem acesso clínico usa o campo SIGTAP (a recepção nem vê o prontuário).
    if (!canSeeClinical(accesses) || !patientId) return;
    let alive = true;
    api.growth
      .clinicServices()
      .then((r) => {
        if (!alive) return;
        setClinicSvcs(r.services.filter((sv) => sv.sigtapCode).map((sv) => ({ name: sv.name, code: sv.sigtapCode, label: sv.sigtapName || sv.name })));
      })
      .catch(() => alive && setClinicSvcs([]));
    return () => {
      alive = false;
    };
  }, [accesses.join(), patientId]);

  const fmtSigtap = (c: string) =>
    c.length === 10 ? `${c.slice(0, 2)}.${c.slice(2, 4)}.${c.slice(4, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c;

  // Autocomplete SIGTAP/SUS real (5.572 procedimentos)
  useEffect(() => {
    const q = sigtapQuery.trim();
    if (q.length < 2) {
      setSigtapMatches([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.sus.search({ q, type: "sigtap", limit: 8 });
        const rows = ((res as unknown as { procedures?: Array<Record<string, unknown>> }).procedures || res.sigtap || []) as Array<Record<string, unknown>>;
        setSigtapMatches(
          rows.map((r) => ({
            code: String(r.codigo || ""),
            formattedCode: String(r.codigoFormatado || r.codigo || ""),
            label: String(r.descricao || ""),
            priceCents: Number(r.valorTotalCents || r.valorAmbCents || 0),
          })),
        );
      } catch {
        setSigtapMatches([]);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [sigtapQuery]);

  if (!patientId) return null;

  const patient = data?.patient;
  const hasRealAllergy =
    Boolean(patient?.allergies) &&
    !/^(nenhuma|nao|não|sem alergia|nada|n\/a)/i.test((patient?.allergies || "").trim());

  // LGPD: o paciente pode pedir os dados dele e pedir para sair do cadastro.
  const baixarDados = async () => {
    if (!patient) return;
    try {
      const dados = await api.admin.exportPatient(patient.id);
      const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `dados-${patient.name.normalize("NFD").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setFeedback({ kind: "ok", msg: "Arquivo baixado. Entregue ao paciente por um canal seguro." });
    } catch (err) {
      setFeedback({ kind: "err", msg: err instanceof Error ? err.message : "Não deu para gerar o arquivo." });
    }
  };

  const removerPaciente = async () => {
    if (!patient) return;
    const ok = window.confirm(
      `Remover ${patient.name} do cadastro?\n\nSe já foi atendido, a ficha é arquivada: some das listas e do CRM, e o prontuário fica guardado por 20 anos (lei). Se nunca foi atendido, os dados são apagados.`,
    );
    if (!ok) return;
    try {
      const r = await api.admin.deletePatient(patient.id);
      setFeedback({ kind: "ok", msg: r.message });
      onChanged();
      window.setTimeout(onClose, 1400);
    } catch (err) {
      setFeedback({ kind: "err", msg: err instanceof Error ? err.message : "Não deu para remover." });
    }
  };

  const handleStageChange = async (newStage: string) => {
    if (!patient) return;
    try {
      await api.admin.movePatientStage(patient.id, newStage);
      setFeedback({ kind: "ok", msg: "Etapa atualizada no funil." });
      await loadPatient();
      onChanged();
    } catch (err) {
      setFeedback({ kind: "err", msg: err instanceof Error ? err.message : "Erro ao mudar etapa." });
    }
  };

  const handleSaveResumo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return;
    try {
      const valCents = Math.round(
        (parseFloat(form.estimatedValueReais.replace(",", ".")) || 0) * 100,
      );
      const cadastro: Record<string, unknown> = {
        name: form.name,
        phone: form.phone,
        email: form.email,
        cpf: form.cpf,
        birthDate: form.birthDate,
        preferentialCondition: form.preferentialCondition,
      };
      if (canMoney) cadastro.estimatedValueCents = valCents;
      if (clinical) {
        Object.assign(cadastro, {
          bloodType: form.bloodType,
          allergies: form.allergies,
          medications: form.medications,
          chiefComplaint: form.chiefComplaint,
          notes: form.notes,
        });
      }
      await api.admin.updatePatient(patient.id, cadastro);
      setFeedback({ kind: "ok", msg: clinical ? "Ficha salva." : "Cadastro salvo." });
      await loadPatient();
      onChanged();
    } catch (err) {
      setFeedback({ kind: "err", msg: err instanceof Error ? err.message : "Erro ao salvar." });
    }
  };

  // Rascunho da evolução: qualquer texto/item ainda não registrado. Finalizar
  // com rascunho aberto nunca pode descartar o que o profissional escreveu.
  const evolucaoNaoSalva = Boolean(
    soap.subjective.trim() ||
      soap.objective.trim() ||
      soap.assessment.trim() ||
      soap.plan.trim() ||
      bodyMarks.length > 0 ||
      rxItems.some(rxPreenchido) ||
      selectedCid ||
      selectedSigtap,
  );

  const salvarEvolucao = async (): Promise<boolean> => {
    if (!patient) return false;
    if (
      !soap.subjective.trim() &&
      !soap.objective.trim() &&
      !soap.assessment.trim() &&
      !soap.plan.trim() &&
      bodyMarks.length === 0 &&
      !rxItems.some((r) => r.drug.trim())
    ) {
      setFeedback({ kind: "err", msg: "Preencha ao menos um campo da evolução, a prescrição ou marque uma região do corpo." });
      return false;
    }
    // Item de receita preenchido sem o medicamento: avisar em vez de descartar em silêncio.
    if (rxItems.some((r) => rxPreenchido(r) && !r.drug.trim())) {
      setFeedback({ kind: "err", msg: "Informe o medicamento de cada item da prescrição, ou apague o item incompleto." });
      return false;
    }
    try {
      const cleanRx = rxItems.filter((r) => r.drug.trim()).map(rxParaSalvar);
      await api.admin.addClinicalNote(patient.id, {
        type: soap.type,
        // Liga a evolução a esta consulta: é ela que alimenta Receita/Atestado/Guia/Relatório da barra.
        appointmentId: atendimento?.appointmentId,
        professionalId: soap.professionalId || context?.professionals?.[0]?.id,
        subjective: soap.subjective,
        objective: soap.objective,
        assessment: soap.assessment,
        plan: soap.plan,
        cidCode: selectedCid?.code || "",
        cidLabel: selectedCid?.label || "",
        sigtapCode: selectedSigtap?.code || "",
        sigtapLabel: selectedSigtap?.label || "",
        prescription: cleanRx,
        bodyMarks,
      });
      setSoap((s) => ({ ...s, subjective: "", objective: "", assessment: "", plan: "" }));
      setSelectedCid(null);
      setSelectedSigtap(null);
      setCidQuery("");
      setSigtapQuery("");
      setRxItems([novoRx()]);
      setBodyMarks([]);
      setFeedback({ kind: "ok", msg: "Evolução registrada no prontuário." });
      await loadPatient();
      onChanged();
      return true;
    } catch (err) {
      setFeedback({ kind: "err", msg: err instanceof Error ? err.message : "Erro ao registrar nota." });
      return false;
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    await salvarEvolucao();
  };

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return;
    const validItems = propItems
      .filter((it) => it.title.trim())
      .map((it) => ({
        title: it.title.trim(),
        qty: Math.max(1, Number(it.qty) || 1),
        unitCents: Math.round((parseFloat(it.unitReais.replace(",", ".")) || 0) * 100),
      }));
    if (!propTitle.trim() || validItems.length === 0) {
      setFeedback({ kind: "err", msg: "Informe o título e ao menos um item do plano." });
      return;
    }
    try {
      await api.admin.createProposal(patient.id, {
        title: propTitle.trim(),
        notes: propNotes.trim(),
        items: validItems,
      });
      setPropTitle("");
      setPropNotes("");
      setPropItems([{ title: "", qty: 1, unitReais: "" }]);
      setFeedback({ kind: "ok", msg: "Proposta criada com link Pix pronto." });
      await loadPatient();
      onChanged();
    } catch (err) {
      setFeedback({ kind: "err", msg: err instanceof Error ? err.message : "Erro ao criar proposta." });
    }
  };

  const copyProposalLink = (token: string) => {
    const url = `${window.location.origin}/p/${token}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedToken(token);
    window.setTimeout(() => setCopiedToken(null), 2000);
  };

  const finalizar = async () => {
    if (!atendimento) return;
    if (desfecho.tipo === "encaminhar" && !desfecho.encaminhamento.trim()) {
      setFeedback({ kind: "err", msg: "Diga para onde o paciente vai ser encaminhado." });
      return;
    }
    setDesfecho((d) => ({ ...d, busy: true }));
    try {
      // Evolução escrita e não registrada: salva antes de finalizar, senão o
      // texto some. Se salvar falhar, não finaliza — o profissional decide.
      if (evolucaoNaoSalva) {
        setFeedback({ kind: "ok", msg: "Salvando a evolução que você escreveu antes de finalizar…" });
        const salvou = await salvarEvolucao();
        if (!salvou) {
          setDesfecho((d) => ({ ...d, busy: false }));
          return;
        }
      }
      await api.fila.finalizar(atendimento.appointmentId, {
        tipo: desfecho.tipo,
        retornoDias: desfecho.tipo === "retorno" ? Number(desfecho.retornoDias) || 30 : undefined,
        encaminhamento: desfecho.encaminhamento,
        recado: desfecho.recado,
      });
      atendimento.onFinished?.();
      onChanged();
      onClose();
    } catch (err) {
      setFeedback({ kind: "err", msg: err instanceof Error ? err.message : "Não deu para finalizar." });
      setDesfecho((d) => ({ ...d, busy: false }));
    }
  };

  const markHistory: BodyMarkHistory[] = (data?.notes || []).flatMap((n) =>
    (n.bodyMarks || []).map((m) => ({ ...m, date: n.createdAt })),
  );

  const clinical = canSeeClinical(accesses) && !data?.redacted;

  // Documentos da barra de finalizar: sempre a evolução DESTA consulta (ligada
  // ao agendamento) ou a de hoje — nunca a última salva de outra consulta antiga.
  // Com rascunho aberto, o documento sai do que está escrito na tela.
  const consultaAtual = atendimento
    ? (data?.appointments || []).find((a) => a.id === atendimento.appointmentId)
    : undefined;
  const horariosDaConsulta = {
    arrivedAt: consultaAtual?.checkedInAt || null,
    startedAt: consultaAtual?.startedAt || null,
    finishedAt: consultaAtual?.finishedAt || null,
  };
  const ehHoje = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
  const evolucaoDaConsulta =
    (data?.notes || []).find((n) => atendimento && n.appointmentId === atendimento.appointmentId) ||
    (data?.notes || []).find((n) => ehHoje(n.createdAt)) ||
    null;
  const profissionalDoRascunho =
    context?.professionals?.find((p) => p.id === (soap.professionalId || myProfessionalId)) ||
    context?.professionals?.[0];
  const notaDoDocumento: NonNullable<PatientDetailPayload["notes"]>[number] | null = evolucaoNaoSalva
    ? {
        id: "rascunho",
        createdAt: new Date().toISOString(),
        draft: true,
        ...horariosDaConsulta,
        professionalName: profissionalDoRascunho?.name,
        professionalRole: profissionalDoRascunho?.role || profissionalDoRascunho?.title,
        professionalRegistry: profissionalDoRascunho?.registry,
        subjective: soap.subjective,
        objective: soap.objective,
        assessment: soap.assessment,
        plan: soap.plan,
        cidCode: selectedCid?.code || "",
        cidLabel: selectedCid?.label || "",
        sigtapCode: selectedSigtap?.code || "",
        sigtapLabel: selectedSigtap?.label || "",
        prescription: rxItems.filter((r) => r.drug.trim()).map(rxParaSalvar),
        bodyMarks,
      }
    : evolucaoDaConsulta
      ? { ...evolucaoDaConsulta, ...horariosDaConsulta }
      : null;
  // Documento de uma evolução do histórico: horários reais da consulta dela, se houver.
  const notaComHorarios = (n: NonNullable<PatientDetailPayload["notes"]>[number]) => {
    const appt = n.appointmentId
      ? (data?.appointments || []).find((a) => a.id === n.appointmentId)
      : undefined;
    return {
      ...n,
      arrivedAt: appt?.checkedInAt || null,
      startedAt: appt?.startedAt || null,
      finishedAt: appt?.finishedAt || null,
    };
  };
  const tituloDocumento = evolucaoNaoSalva
    ? "Da evolução que você está escrevendo (ainda não salva)"
    : evolucaoDaConsulta
      ? "Da evolução de hoje, desta consulta"
      : "Registre a evolução de hoje para gerar o documento";

  const totalPaidCents = (data?.transactions || [])
    .filter((t) => t.type === "income" && t.status === "paid")
    .reduce((acc, t) => acc + t.amountCents, 0);

  return (
    <>
      <div
        className={asPage ? "p360-page" : "drawer-backdrop"}
        onMouseDown={(e) => {
          if (!asPage && e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={`drawer drawer-360${asPage ? " is-page" : ""}`}
          role={asPage ? "region" : "dialog"}
          aria-modal={asPage ? undefined : true}
          aria-label={asPage ? "Atendimento" : "Ficha 360 do paciente"}
        >
          <div className="drawer-head">
            <div className="p360-head-stack">
              <div className="p360-head-top">
                <div className="p360-title-wrap">
                  <h2 className="p360-name">{patient?.name || "Carregando ficha..."}</h2>
                  <div className="p360-contact-line">
                    <span className="mono">{patient?.phone || "—"}</span>
                    {patient?.email && <span>· {patient.email}</span>}
                    {patient?.cpf && <span className="mono">· CPF {patient.cpf}</span>}
                  </div>
                </div>
                {asPage ? (
                  <button type="button" className="btn btn-secondary btn-sm p360-back" onClick={onClose}>
                    <ArrowLeft size={15} /> Voltar para a fila
                  </button>
                ) : (
                  <button type="button" className="negocia-icon-btn" onClick={onClose} aria-label="Fechar ficha">
                    <X size={18} />
                  </button>
                )}
              </div>

              {patient && (
                <div className="p360-stage-row">
                  <div className="p360-stage-picker">
                    <label htmlFor="p360-stage" className="field-label" style={{ margin: 0 }}>
                      Etapa:
                    </label>
                    <select
                      id="p360-stage"
                      className="p360-stage-select"
                      value={patient.stage}
                      onChange={(e) => handleStageChange(e.target.value)}
                    >
                      {STAGES.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {isGestao && (
                    <>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={baixarDados} title="Cópia de tudo o que a clínica guarda deste paciente (LGPD)">
                        <Download size={14} />
                        Baixar dados
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={removerPaciente} title="O paciente pediu para sair do cadastro">
                        <Trash2 size={14} />
                        Remover
                      </button>
                    </>
                  )}

                  {patient.whatsappUrl && (
                    <a
                      href={patient.whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      <MessageCircle size={14} />
                      WhatsApp
                    </a>
                  )}
                </div>
              )}

              {clinical && hasRealAllergy && (
                <div className="p360-allergy-banner" role="alert">
                  <AlertTriangle size={16} />
                  <span>
                    <strong>Alergia registrada:</strong> {patient?.allergies}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="p360-tabs" role="tablist">
            {clinical && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "folha"}
                className={`p360-tab${tab === "folha" ? " is-active" : ""}`}
                onClick={() => setTab("folha")}
              >
                <LayoutDashboard size={14} /> Folha de rosto
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={tab === "resumo"}
              className={`p360-tab${tab === "resumo" ? " is-active" : ""}`}
              onClick={() => setTab("resumo")}
            >
              {clinical ? "Cadastro & Triagem" : "Cadastro"}
            </button>
            {clinical && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "prontuario"}
                className={`p360-tab${tab === "prontuario" ? " is-active" : ""}`}
                onClick={() => setTab("prontuario")}
              >
                <Stethoscope size={14} /> Prontuário ({data?.notes?.length || 0})
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={tab === "exames"}
              className={`p360-tab${tab === "exames" ? " is-active" : ""}`}
              onClick={() => setTab("exames")}
            >
              <FlaskConical size={14} /> Exames
            </button>
            {clinical && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "anexos"}
                className={`p360-tab${tab === "anexos" ? " is-active" : ""}`}
                onClick={() => setTab("anexos")}
              >
                <Paperclip size={14} /> Anexos
              </button>
            )}
            {canPlans && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === "propostas"}
              className={`p360-tab${tab === "propostas" ? " is-active" : ""}`}
              onClick={() => setTab("propostas")}
            >
              <FileText size={14} /> Planos ({data?.proposals?.length || 0})
            </button>
            )}
            {canMoney && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === "financeiro"}
              className={`p360-tab${tab === "financeiro" ? " is-active" : ""}`}
              onClick={() => setTab("financeiro")}
            >
              <Wallet size={14} /> Financeiro
            </button>
            )}
          </div>

          <div className="drawer-body">
            {feedback && (
              <div className={feedback.kind === "ok" ? "p360-feedback-ok" : "p360-feedback-err"}>
                {feedback.msg}
              </div>
            )}

            {loading && !data ? (
              <div style={{ padding: 24, color: "var(--tinta-2)" }}>Carregando histórico 360°...</div>
            ) : (
              <>
                {canMoney && (
                <div className="p360-kpi-strip">
                  <div className="p360-kpi-cell">
                    <span className="p360-kpi-label">Valor em Jogo</span>
                    <span className="p360-kpi-val mono">
                      {formatCurrency(patient?.estimatedValueCents || 0)}
                    </span>
                  </div>
                  <div className="p360-kpi-cell">
                    <span className="p360-kpi-label">Já Pago</span>
                    <span className="p360-kpi-val mono">{formatCurrency(totalPaidCents)}</span>
                  </div>
                  <div className="p360-kpi-cell">
                    <span className="p360-kpi-label">Consultas</span>
                    <span className="p360-kpi-val mono">{data?.appointments?.length || 0}</span>
                  </div>
                </div>
                )}

                {tab === "folha" && clinical && patient && (
                  <FolhaDeRosto
                    patientId={patient.id}
                    allergies={patient.allergies}
                    medications={patient.medications}
                    bloodType={patient.bloodType}
                    notes={data?.notes || []}
                    appointments={(data?.appointments || []) as never}
                    onOpenTab={(t) => setTab(t)}
                    canEditProblems={canProblems}
                  />
                )}

                {tab === "exames" && patient && (
                  <ExamesPanel patientId={patient.id} accesses={accesses} appointmentId={atendimento?.appointmentId} />
                )}

                {tab === "anexos" && patient && clinical && (
                  <AnexosPanel patientId={patient.id} appointmentId={atendimento?.appointmentId} canDeleteAll={isGestao} />
                )}

                {tab === "resumo" && (
                  <form className="p360-section" onSubmit={handleSaveResumo}>
                    <div className="p360-section-head">
                      <h3 className="p360-section-title">{clinical ? "Cadastro e dados clínicos" : "Cadastro do paciente"}</h3>
                      <button type="submit" className="btn btn-primary btn-sm">
                        <Save size={14} /> Salvar ficha
                      </button>
                    </div>
                    <div className="p360-form-grid">
                      <div>
                        <label className="field-label">Nome completo</label>
                        <input
                          className="input"
                          value={form.name}
                          onChange={(e) => setForm({ ...form, name: e.target.value })}
                          required
                        />
                      </div>
                      <div>
                        <label className="field-label">Telefone / WhatsApp</label>
                        <input
                          className="input mono"
                          value={form.phone}
                          onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">E-mail</label>
                        <input
                          className="input"
                          value={form.email}
                          onChange={(e) => setForm({ ...form, email: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">CPF</label>
                        <input
                          className="input mono"
                          value={form.cpf}
                          onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">Nascimento</label>
                        <input
                          type="date"
                          className="input"
                          value={form.birthDate}
                          onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="field-label">Condição preferencial</label>
                        <select
                          className="input"
                          value={form.preferentialCondition}
                          onChange={(e) => setForm({ ...form, preferentialCondition: e.target.value })}
                        >
                          <option value="">Nenhuma (normal)</option>
                          <option value="preferencial">Preferencial (sem motivo informado)</option>
                          <option value="tea">TEA / autismo</option>
                          <option value="deficiencia">Deficiência</option>
                          <option value="gestante">Gestante</option>
                          <option value="lactante">Lactante</option>
                          <option value="crianca_colo">Com criança de colo</option>
                          <option value="mobilidade_reduzida">Mobilidade reduzida</option>
                        </select>
                        <small className="field-hint">Idade 60+ já é preferencial automático pela data de nascimento. Sem critério, o paciente é normal.</small>
                      </div>
                      {canMoney && (
                      <div>
                        <label className="field-label">Valor estimado (R$)</label>
                        <input
                          className="input mono"
                          value={form.estimatedValueReais}
                          onChange={(e) => setForm({ ...form, estimatedValueReais: e.target.value })}
                        />
                      </div>
                      )}
                      {clinical && (
                      <>
                      <div className="p360-span-2">
                        <label className="field-label">Alergias (destaque vermelho no topo)</label>
                        <input
                          className="input"
                          value={form.allergies}
                          onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                          placeholder="Ex: Dipirona, Penicilina ou Nenhuma conhecida"
                        />
                      </div>
                      <div className="p360-span-2">
                        <label className="field-label">Medicamentos em uso</label>
                        <input
                          className="input"
                          value={form.medications}
                          onChange={(e) => setForm({ ...form, medications: e.target.value })}
                        />
                      </div>
                      <div className="p360-span-2">
                        <label className="field-label">Queixa principal</label>
                        <textarea
                          className="textarea"
                          rows={2}
                          value={form.chiefComplaint}
                          onChange={(e) => setForm({ ...form, chiefComplaint: e.target.value })}
                        />
                      </div>
                      </>
                      )}
                    </div>

                    {!clinical && (
                      <p className="ex-privacy">
                        Alergias, queixa, triagem e prontuário ficam com a equipe clínica. A recepção cuida do cadastro.
                      </p>
                    )}

                    {clinical && patient?.triage && Object.keys(patient.triage).length > 0 && (
                      <div className="p360-triage-box">
                        <div className="p360-section-title" style={{ marginBottom: 8 }}>
                          Pré-Triagem Digital Preenchida
                        </div>
                        <div className="p360-triage-grid">
                          {Object.entries(patient.triage).map(([k, v]) => (
                            <div key={k}>
                              <span className="p360-triage-key">{k}: </span>
                              <span>{String(v)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </form>
                )}

                {tab === "prontuario" && clinical && (
                  <div className="p360-section">
                    <section className="p360-section p360-problemas">
                      <div className="p360-section-head">
                        <h3 className="p360-section-title">Problemas do paciente</h3>
                        <span className="p360-hint">Marque “Resolvido” quando a queixa acabar. O histórico fica guardado.</span>
                      </div>
                      {patient && <ProblemasPanel patientId={patient.id} canEdit={canProblems} refreshKey={data?.notes?.length || 0} />}
                    </section>
                    <form onSubmit={handleAddNote} className="p360-section">
                      <div className="p360-section-head">
                        <h3 className="p360-section-title">Nova evolução</h3>
                        <button type="submit" className="btn btn-primary btn-sm">
                          <Plus size={14} /> Registrar evolução
                        </button>
                      </div>

                      <div className="p360-bodymap">
                        <div className="p360-bodymap-head">
                          <span className="field-label">Mapa do corpo</span>
                          {bodyMarks.length > 0 && (
                            <span className="badge badge-info">
                              {bodyMarks.length} {bodyMarks.length === 1 ? "região" : "regiões"}
                            </span>
                          )}
                        </div>
                        <BodyMap marks={bodyMarks} onChange={setBodyMarks} history={markHistory} />
                      </div>

                      <div className="p360-form-grid">
                        <div className="p360-sus-field">
                          <label className="field-label">CID-10 Oficial (15.615 códigos)</label>
                          {selectedCid ? (
                            <div className="p360-selected-chip">
                              <span className="mono">{selectedCid.code}</span> — {selectedCid.label}
                              <button
                                type="button"
                                className="p360-chip-clear"
                                onClick={() => setSelectedCid(null)}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <>
                              <input
                                className="input"
                                placeholder="Buscar CID (ex: I10, diabetes, enxaqueca)..."
                                value={cidQuery}
                                onChange={(e) => setCidQuery(e.target.value)}
                              />
                              {cidMatches.length > 0 && (
                                <div className="p360-sus-dropdown">
                                  {cidMatches.map((m) => (
                                    <button
                                      key={m.code}
                                      type="button"
                                      className="p360-sus-opt"
                                      onClick={() => {
                                        setSelectedCid(m);
                                        setCidMatches([]);
                                        setCidQuery("");
                                      }}
                                    >
                                      <div className="p360-sus-opt-main">
                                        <span className="p360-sus-code">{m.code}</span>
                                        <span className="p360-sus-desc">{m.label}</span>
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        <div className="p360-sus-field">
                          <label className="field-label">Procedimento SIGTAP / SUS</label>
                          {selectedSigtap ? (
                            <div className="p360-selected-chip">
                              <span className="mono">{selectedSigtap.formattedCode || selectedSigtap.code}</span>{" "}
                              — {selectedSigtap.label}
                              <button
                                type="button"
                                className="p360-chip-clear"
                                onClick={() => setSelectedSigtap(null)}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <>
                              <input
                                className="input"
                                placeholder="Buscar SIGTAP (ex: eletrocardiograma, 030101)..."
                                value={sigtapQuery}
                                onChange={(e) => setSigtapQuery(e.target.value)}
                              />
                              {!sigtapQuery.trim() && clinicSvcs.length > 0 && (
                                <div className="p360-svc-chips" aria-label="Serviços da clínica">
                                  {clinicSvcs.slice(0, 8).map((sv) => (
                                    <button
                                      key={sv.code + sv.name}
                                      type="button"
                                      className="p360-svc-chip"
                                      title={`${fmtSigtap(sv.code)} — ${sv.label}`}
                                      onClick={() => setSelectedSigtap({ code: sv.code, formattedCode: fmtSigtap(sv.code), label: sv.label })}
                                    >
                                      {sv.name}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {sigtapMatches.length > 0 && (
                                <div className="p360-sus-dropdown">
                                  {sigtapMatches.map((m) => (
                                    <button
                                      key={m.code}
                                      type="button"
                                      className="p360-sus-opt"
                                      onClick={() => {
                                        setSelectedSigtap(m);
                                        setSigtapMatches([]);
                                        setSigtapQuery("");
                                      }}
                                    >
                                      <div className="p360-sus-opt-main">
                                        <span className="p360-sus-code">{m.formattedCode}</span>
                                        <span className="p360-sus-desc">{m.label}</span>
                                      </div>
                                      {m.priceCents ? (
                                        <span className="p360-sus-price">
                                          {formatCurrency(m.priceCents)}
                                        </span>
                                      ) : null}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        <div>
                          <label className="field-label">S · Subjetivo (relato)</label>
                          <textarea
                            className="textarea"
                            rows={2}
                            value={soap.subjective}
                            onChange={(e) => setSoap({ ...soap, subjective: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="field-label">O · Objetivo (exame físico)</label>
                          <textarea
                            className="textarea"
                            rows={2}
                            value={soap.objective}
                            onChange={(e) => setSoap({ ...soap, objective: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="field-label">A · Avaliação / Hipótese</label>
                          <textarea
                            className="textarea"
                            rows={2}
                            value={soap.assessment}
                            onChange={(e) => setSoap({ ...soap, assessment: e.target.value })}
                          />
                        </div>
                        <div>
                          <label className="field-label">P · Plano / Conduta</label>
                          <textarea
                            className="textarea"
                            rows={2}
                            value={soap.plan}
                            onChange={(e) => setSoap({ ...soap, plan: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="p360-rx-editor">
                        <div className="p360-section-head">
                          <span className="field-label" style={{ margin: 0 }}>
                            Prescrição (para Receita A4)
                          </span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setRxItems([...rxItems, novoRx()])}
                          >
                            <Plus size={13} /> Item
                          </button>
                        </div>
                        {rxItems.map((rx, idx) => {
                          const set = (patch: Partial<RxItem>) => {
                            const next = [...rxItems];
                            next[idx] = { ...rx, ...patch };
                            setRxItems(next);
                          };
                          const previa = rxParaSalvar(rx);
                          const campo: React.CSSProperties = { flex: "1 1 150px", minWidth: 0 };
                          return (
                            <div
                              key={idx}
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 8,
                                padding: 10,
                                border: "1px solid var(--linha)",
                                borderRadius: "var(--raio-controle)",
                                backgroundColor: "var(--superficie)",
                              }}
                            >
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                <input
                                  className="input"
                                  style={{ flex: "2 1 220px", minWidth: 0 }}
                                  placeholder="Medicamento"
                                  aria-label={`Medicamento do item ${idx + 1}`}
                                  value={rx.drug}
                                  onChange={(e) => set({ drug: e.target.value })}
                                />
                                <input
                                  className="input"
                                  style={campo}
                                  placeholder="Dose (ex.: 500 mg, 1 comprimido)"
                                  aria-label={`Dose do item ${idx + 1}`}
                                  value={rx.dose}
                                  onChange={(e) => set({ dose: e.target.value })}
                                />
                                {rxItems.length > 1 && (
                                  <button
                                    type="button"
                                    className="negocia-icon-btn"
                                    aria-label={`Remover item ${idx + 1} da prescrição`}
                                    title="Remover item"
                                    onClick={() => setRxItems(rxItems.filter((_, i) => i !== idx))}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                <select
                                  className="input"
                                  style={campo}
                                  aria-label={`Via do item ${idx + 1}`}
                                  value={rx.via}
                                  onChange={(e) => set({ via: e.target.value })}
                                >
                                  <option value="">Via</option>
                                  {VIAS.map(([v, l]) => (
                                    <option key={v} value={v}>
                                      {l}
                                    </option>
                                  ))}
                                </select>
                                {rx.via === "outra" && (
                                  <input
                                    className="input"
                                    style={campo}
                                    placeholder="Qual via"
                                    aria-label={`Outra via do item ${idx + 1}`}
                                    value={rx.viaOutra}
                                    onChange={(e) => set({ viaOutra: e.target.value })}
                                  />
                                )}
                                <select
                                  className="input"
                                  style={{ flex: "1 1 180px", minWidth: 0 }}
                                  aria-label={`Frequência do item ${idx + 1}`}
                                  value={rx.frequencia}
                                  onChange={(e) => set({ frequencia: e.target.value })}
                                >
                                  <option value="">Frequência / intervalo</option>
                                  {FREQUENCIAS.map((f) => (
                                    <option key={f} value={f}>
                                      {f}
                                    </option>
                                  ))}
                                  <option value="outra">Outra</option>
                                </select>
                                {rx.frequencia === "outra" && (
                                  <input
                                    className="input"
                                    style={campo}
                                    placeholder="Qual frequência"
                                    aria-label={`Outra frequência do item ${idx + 1}`}
                                    value={rx.frequenciaOutra}
                                    onChange={(e) => set({ frequenciaOutra: e.target.value })}
                                  />
                                )}
                                <input
                                  className="input mono"
                                  style={{ flex: "0 1 130px", minWidth: 0 }}
                                  type="number"
                                  min={1}
                                  max={365}
                                  placeholder="Duração (dias)"
                                  aria-label={`Duração em dias do item ${idx + 1}`}
                                  value={rx.duracaoDias}
                                  onChange={(e) => set({ duracaoDias: e.target.value })}
                                />
                                <input
                                  className="input"
                                  style={campo}
                                  placeholder="Quantidade (ex.: 21 comprimidos)"
                                  aria-label={`Quantidade do item ${idx + 1}`}
                                  value={rx.quantidade}
                                  onChange={(e) => set({ quantidade: e.target.value })}
                                />
                              </div>
                              <input
                                className="input"
                                placeholder="Orientação (ex.: tomar após as refeições)"
                                aria-label={`Orientação do item ${idx + 1}`}
                                value={rx.orientacao}
                                onChange={(e) => set({ orientacao: e.target.value })}
                              />
                              {previa.medication && (previa.dosage || previa.instructions) && (
                                <p className="field-hint" style={{ margin: 0 }}>
                                  Na receita: <strong>{previa.medication}</strong>
                                  {previa.dosage ? ` — ${previa.dosage}` : ""}
                                  {previa.instructions ? `. ${previa.instructions}` : ""}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </form>

                    <div className="p360-list" style={{ marginTop: 16 }}>
                      {(data?.notes || []).length === 0 ? (
                        <div style={{ color: "var(--tinta-2)", padding: 12 }}>
                          Nenhuma evolução clínica registrada ainda.
                        </div>
                      ) : (
                        (data?.notes || []).map((n) => (
                          <div key={n.id} className="p360-list-row">
                            <div className="p360-row-top">
                              <strong>
                                {formatDateBr(n.createdAt)} · {n.professionalName || "Profissional"}
                              </strong>
                              <div className="p360-inline-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => setPrintDoc({ kind: "relatorio", note: notaComHorarios(n) })}
                                >
                                  <Printer size={13} /> Relatório
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => setPrintDoc({ kind: "receita", note: notaComHorarios(n) })}
                                >
                                  Receita
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => setPrintDoc({ kind: "atestado", note: notaComHorarios(n) })}
                                >
                                  Atestado
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => setPrintDoc({ kind: "guia", note: notaComHorarios(n) })}
                                >
                                  Guia
                                </button>
                              </div>
                            </div>
                            {(n.cidCode || n.sigtapCode) && (
                              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
                                {n.cidCode && (
                                  <span className="badge badge-info mono">
                                    CID {n.cidCode} {n.cidLabel ? `· ${n.cidLabel}` : ""}
                                  </span>
                                )}
                                {n.sigtapCode && (
                                  <span className="badge badge-neutral mono">
                                    SIGTAP {n.sigtapCode} {n.sigtapLabel ? `· ${n.sigtapLabel}` : ""}
                                  </span>
                                )}
                              </div>
                            )}
                            {(n.bodyMarks || []).length > 0 && (
                              <div className="p360-mark-chips">
                                {(n.bodyMarks || []).map((m, i) => (
                                  <span key={i} className={`p360-mark-chip k-${m.kind}`}>
                                    {bodyMarkSummary(m)}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="p360-soap-block">
                              {n.subjective && (
                                <div className="p360-soap-line">
                                  <strong>S:</strong> {n.subjective}
                                </div>
                              )}
                              {n.objective && (
                                <div className="p360-soap-line">
                                  <strong>O:</strong> {n.objective}
                                </div>
                              )}
                              {n.assessment && (
                                <div className="p360-soap-line">
                                  <strong>A:</strong> {n.assessment}
                                </div>
                              )}
                              {n.plan && (
                                <div className="p360-soap-line">
                                  <strong>P:</strong> {n.plan}
                                </div>
                              )}
                              {(n.prescription || []).map((r, i) => (
                                <div key={i} className="p360-soap-line">
                                  <strong>Rx:</strong> {r.medication || r.drug}
                                  {r.dosage ? ` — ${r.dosage}` : ""}
                                  {r.instructions ? `. ${r.instructions}` : ""}
                                </div>
                              ))}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {tab === "propostas" && canPlans && (
                  <div className="p360-section">
                    <form onSubmit={handleCreateProposal} className="p360-section">
                      <div className="p360-section-head">
                        <h3 className="p360-section-title">Novo Plano / Orçamento com Pix</h3>
                        <button type="submit" className="btn btn-primary btn-sm">
                          <Plus size={14} /> Gerar proposta
                        </button>
                      </div>
                      <div className="p360-form-grid">
                        <div className="p360-span-2">
                          <label className="field-label">Título do plano</label>
                          <input
                            className="input"
                            placeholder="Ex: Protocolo Longevidade 90 dias"
                            value={propTitle}
                            onChange={(e) => setPropTitle(e.target.value)}
                          />
                        </div>
                      </div>
                      {propItems.map((it, idx) => (
                        <div key={idx} className="p360-prop-item-row">
                          <input
                            className="input"
                            placeholder="Procedimento / etapa"
                            value={it.title}
                            onChange={(e) => {
                              const next = [...propItems];
                              next[idx] = { ...it, title: e.target.value };
                              setPropItems(next);
                            }}
                          />
                          <input
                            type="number"
                            min={1}
                            className="input mono"
                            value={it.qty}
                            onChange={(e) => {
                              const next = [...propItems];
                              next[idx] = { ...it, qty: Number(e.target.value) || 1 };
                              setPropItems(next);
                            }}
                          />
                          <input
                            className="input mono"
                            placeholder="Valor R$"
                            value={it.unitReais}
                            onChange={(e) => {
                              const next = [...propItems];
                              next[idx] = { ...it, unitReais: e.target.value };
                              setPropItems(next);
                            }}
                          />
                          {propItems.length > 1 && (
                            <button
                              type="button"
                              className="negocia-icon-btn"
                              onClick={() => setPropItems(propItems.filter((_, i) => i !== idx))}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ alignSelf: "flex-start" }}
                        onClick={() =>
                          setPropItems([...propItems, { title: "", qty: 1, unitReais: "" }])
                        }
                      >
                        <Plus size={13} /> Adicionar item
                      </button>
                    </form>

                    <div className="p360-list" style={{ marginTop: 16 }}>
                      {(data?.proposals || []).length === 0 ? (
                        <div style={{ color: "var(--tinta-2)", padding: 12 }}>
                          Nenhum orçamento enviado para este paciente.
                        </div>
                      ) : (
                        (data?.proposals || []).map((pr) => (
                          <div key={pr.id} className="p360-list-row">
                            <div className="p360-row-top">
                              <div>
                                <strong>{pr.title}</strong>
                                <div style={{ fontSize: 12, color: "var(--tinta-2)" }}>
                                  {formatDateBr(pr.createdAt)} ·{" "}
                                  <span className="mono">{formatCurrency(pr.totalCents)}</span>
                                </div>
                              </div>
                              <div className="p360-inline-actions">
                                <span className="badge badge-neutral">{pr.status}</span>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => copyProposalLink(pr.token)}
                                >
                                  {copiedToken === pr.token ? <Check size={13} /> : <Copy size={13} />}
                                  {copiedToken === pr.token ? "Copiado" : "Link /p/"}
                                </button>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {tab === "financeiro" && canMoney && (
                  <div className="p360-section">
                    <h3 className="p360-section-title">Agendamentos ({data?.appointments?.length || 0})</h3>
                    <div className="p360-list">
                      {(data?.appointments || []).map((a) => (
                        <div key={a.id} className="p360-list-row">
                          <div className="p360-row-top">
                            <span>
                              <Calendar size={13} style={{ verticalAlign: "middle", marginRight: 6 }} />
                              <strong>{a.serviceTitle || "Consulta"}</strong> · {formatDateBr(a.startsAt)}
                            </span>
                            <span className="badge badge-neutral">{a.status}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <h3 className="p360-section-title" style={{ marginTop: 16 }}>
                      Transações ({data?.transactions?.length || 0})
                    </h3>
                    <div className="p360-list">
                      {(data?.transactions || []).map((tx) => (
                        <div key={tx.id} className="p360-list-row">
                          <div className="p360-row-top">
                            <div>
                              <strong>{tx.description}</strong>
                              <div style={{ fontSize: 12, color: "var(--tinta-2)" }}>
                                {tx.method || "pix"} · {tx.dueDate ? formatDateBr(tx.dueDate) : "—"}
                              </div>
                            </div>
                            <div style={{ textAlign: "right" }}>
                              <div className="mono" style={{ fontWeight: 700 }}>
                                {formatCurrency(tx.amountCents)}
                              </div>
                              <span
                                className={`badge ${tx.status === "paid" ? "badge-ok" : "badge-warn"}`}
                              >
                                {tx.status === "paid" ? "Pago" : "Pendente"}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {atendimento && clinical && (
            <div className={`p360-atend${desfecho.open ? " is-open" : ""}`}>
              {!desfecho.open ? (
                <div className="p360-atend-bar">
                  <span className="p360-atend-live" aria-hidden="true" />
                  <span className="p360-atend-text">
                    <strong>Em atendimento</strong>
                    <span>
                      {evolucaoNaoSalva
                        ? "Evolução escrita e ainda não salva — ela é salva ao finalizar."
                        : "Registre a evolução e finalize quando terminar."}
                    </span>
                  </span>
                  {(
                    [
                      ["receita", "Receita"],
                      ["atestado", "Atestado"],
                      ["guia", "Guia"],
                      ["relatorio", "Relatório"],
                    ] as Array<["receita" | "atestado" | "guia" | "relatorio", string]>
                  ).map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!notaDoDocumento}
                      title={`${label} — ${tituloDocumento.toLowerCase()}`}
                      onClick={() => notaDoDocumento && setPrintDoc({ kind, note: notaDoDocumento })}
                    >
                      {kind === "relatorio" ? <Printer size={14} /> : null} {label}
                    </button>
                  ))}
                  <button type="button" className="btn btn-primary" onClick={() => setDesfecho((d) => ({ ...d, open: true }))}>
                    <Check size={16} /> Finalizar atendimento
                  </button>
                </div>
              ) : (
                <div className="p360-desfecho">
                  <div className="p360-desfecho-head">
                    <strong>Desfecho</strong>
                    <span>O que a recepção faz depois</span>
                  </div>
                  {evolucaoNaoSalva && (
                    <p className="p360-desfecho-aviso" role="alert">
                      Você escreveu a evolução e ainda não registrou. Ao finalizar, ela é salva no prontuário primeiro — nada se perde.
                    </p>
                  )}
                  {feedback?.kind === "err" && (
                    <p className="p360-feedback-err" role="alert">
                      {feedback.msg}
                    </p>
                  )}
                  <div className="p360-desfecho-opts" role="radiogroup" aria-label="Desfecho do atendimento">
                    {(
                      [
                        ["liberar", "Liberar", "Atendimento concluído"],
                        ["retorno", "Retorno", "A recepção agenda"],
                        ["encaminhar", "Encaminhar", "Outro serviço"],
                      ] as Array<[DesfechoTipo, string, string]>
                    ).map(([k, label, hint]) => (
                      <button
                        key={k}
                        type="button"
                        role="radio"
                        aria-checked={desfecho.tipo === k}
                        className={`p360-desfecho-opt${desfecho.tipo === k ? " is-on" : ""}`}
                        onClick={() => setDesfecho((d) => ({ ...d, tipo: k }))}
                      >
                        <strong>{label}</strong>
                        <span>{hint}</span>
                      </button>
                    ))}
                  </div>
                  {desfecho.tipo === "retorno" && (
                    <div className="p360-desfecho-row">
                      <label className="field-label" htmlFor="ret-dias">
                        Retorno em
                      </label>
                      <div className="p360-ret-chips">
                        {["7", "15", "30", "60", "90", "180"].map((d) => (
                          <button
                            key={d}
                            type="button"
                            className={`ex-chip${desfecho.retornoDias === d ? " is-on" : ""}`}
                            onClick={() => setDesfecho((x) => ({ ...x, retornoDias: d }))}
                          >
                            {d} dias
                          </button>
                        ))}
                        <input
                          id="ret-dias"
                          className="input mono p360-ret-input"
                          inputMode="numeric"
                          value={desfecho.retornoDias}
                          onChange={(e) => setDesfecho((x) => ({ ...x, retornoDias: e.target.value.replace(/\D/g, "").slice(0, 3) }))}
                          aria-label="Dias até o retorno"
                        />
                      </div>
                    </div>
                  )}
                  {desfecho.tipo === "encaminhar" && (
                    <div className="p360-desfecho-row">
                      <label className="field-label" htmlFor="encaminha">
                        Encaminhar para
                      </label>
                      <input
                        id="encaminha"
                        className="input"
                        value={desfecho.encaminhamento}
                        onChange={(e) => setDesfecho((x) => ({ ...x, encaminhamento: e.target.value }))}
                        placeholder="Ex: Cardiologia, UPA, fisioterapia"
                      />
                    </div>
                  )}
                  <div className="p360-desfecho-row">
                    <label className="field-label" htmlFor="recado-rec">
                      Recado para a recepção (sem dado clínico)
                    </label>
                    <input
                      id="recado-rec"
                      className="input"
                      value={desfecho.recado}
                      onChange={(e) => setDesfecho((x) => ({ ...x, recado: e.target.value }))}
                      placeholder="Ex: trazer os exames no retorno"
                    />
                  </div>
                  <div className="p360-desfecho-foot">
                    <button type="button" className="btn btn-ghost" onClick={() => setDesfecho((d) => ({ ...d, open: false }))}>
                      Voltar
                    </button>
                    <button type="button" className="btn btn-primary" disabled={desfecho.busy} onClick={() => void finalizar()}>
                      <Check size={16} />{" "}
                      {desfecho.busy
                        ? "Finalizando…"
                        : evolucaoNaoSalva
                          ? "Salvar evolução e finalizar"
                          : "Finalizar e avisar a recepção"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {printDoc && patient && (
        <DocumentoClinico
          kind={printDoc.kind}
          note={printDoc.note}
          clinic={data?.clinic}
          patient={{ name: patient.name, cpf: patient.cpf, birthDate: patient.birthDate, phone: patient.phone }}
          onClose={() => setPrintDoc(null)}
        />
      )}
    </>
  );
};

