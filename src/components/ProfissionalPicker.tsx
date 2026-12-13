import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import type { ProfessionalItem } from "../lib/api";

/** "José Ávila" -> "jose avila": busca sem acento e sem caixa. */
const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const soDigitos = (s: string) => s.replace(/\D/g, "");

/** Função exibida ao lado do registro: cargo, título ou especialidade, o que houver. */
const funcaoDe = (p: ProfessionalItem) => p.role || p.title || p.specialty || "";

/**
 * Casa o termo com o profissional por nome/função (sem acento, palavra a
 * palavra) ou pelo número do registro: só dígitos, tolerante a pontuação —
 * "184.920", "184920" e "CRM 184920" encontram "CRM-SP 184.920 · RQE 88.210".
 */
export function profissionalCasa(p: ProfessionalItem, termo: string): boolean {
  const q = semAcento(termo);
  if (!q) return true;
  const texto = semAcento([p.name, funcaoDe(p), p.specialty || "", p.registry || ""].join(" "));
  const digitosTermo = soDigitos(termo);
  // Termo com número: o registro precisa conter esses dígitos (na ordem),
  // e as palavras sem número (ex.: "crm", "rqe", nome) também precisam casar.
  if (digitosTermo.length >= 2) {
    const registro = soDigitos(p.registry || "");
    if (!registro.includes(digitosTermo)) return false;
    const palavras = q.split(/\s+/).filter((w) => w && !/^\d+$/.test(w.replace(/\D/g, "")) && soDigitos(w).length === 0);
    return palavras.every((w) => texto.includes(w));
  }
  return q.split(/\s+/).every((w) => texto.includes(w));
}

/**
 * Campo de busca de profissional: digita nome ou número do CRM/registro,
 * escolhe na lista e devolve o id. Substitui o <select> de profissional
 * onde a clínica tem gente demais para rolar uma lista simples.
 */
export const ProfissionalPicker: React.FC<{
  professionals: ProfessionalItem[];
  value: string;
  onChange: (id: string) => void;
  id?: string;
  placeholder?: string;
  required?: boolean;
}> = ({ professionals, value, onChange, id, placeholder = "Buscar por nome ou CRM", required }) => {
  const [aberto, setAberto] = useState(false);
  // null = mostrando o profissional escolhido; texto = busca em andamento.
  const [busca, setBusca] = useState<string | null>(null);
  const [destaque, setDestaque] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const escolhido = professionals.find((p) => p.id === value) || null;
  const filtrados = useMemo(
    () => professionals.filter((p) => profissionalCasa(p, busca ?? "")),
    [professionals, busca],
  );

  useEffect(() => {
    setDestaque(0);
  }, [busca]);

  const fechar = () => {
    setAberto(false);
    setBusca(null);
  };

  const escolher = (p: ProfessionalItem) => {
    onChange(p.id);
    fechar();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!aberto) {
        setAberto(true);
        return;
      }
      setDestaque((d) => {
        const n = filtrados.length;
        if (!n) return 0;
        return e.key === "ArrowDown" ? (d + 1) % n : (d - 1 + n) % n;
      });
    } else if (e.key === "Enter" && aberto) {
      const p = filtrados[destaque];
      if (p) {
        e.preventDefault();
        escolher(p);
      }
    } else if (e.key === "Escape" && aberto) {
      e.preventDefault();
      fechar();
    }
  };

  const detalheEscolhido = escolhido
    ? [escolhido.registry, funcaoDe(escolhido)].filter(Boolean).join(" · ")
    : "";

  return (
    <div
      ref={wrapRef}
      style={{ position: "relative" }}
      onBlur={(e) => {
        if (!wrapRef.current?.contains(e.relatedTarget as Node)) fechar();
      }}
    >
      <div className="at-search">
        <Search size={15} aria-hidden="true" />
        <input
          ref={inputRef}
          id={id}
          className="input"
          type="text"
          role="combobox"
          aria-expanded={aberto}
          aria-controls={id ? `${id}-lista` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={professionals.length ? placeholder : "Nenhum profissional cadastrado"}
          style={{ paddingRight: 36 }}
          required={required}
          value={busca ?? escolhido?.name ?? ""}
          onFocus={(e) => {
            setAberto(true);
            e.target.select();
          }}
          onChange={(e) => {
            setBusca(e.target.value);
            setAberto(true);
          }}
          onKeyDown={onKeyDown}
        />
        <ChevronDown
          size={15}
          aria-hidden="true"
          style={{
            position: "absolute",
            right: 12,
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--tinta-3)",
            pointerEvents: "none",
          }}
        />
      </div>

      {!aberto && detalheEscolhido && (
        <p className="field-hint" style={{ margin: "4px 0 0" }}>
          {detalheEscolhido}
        </p>
      )}

      {aberto && (
        <div
          className="ag-patient-list"
          id={id ? `${id}-lista` : undefined}
          role="listbox"
          aria-label="Profissionais"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            right: 0,
            zIndex: 40,
            width: "min(340px, 86vw)",
            maxHeight: 240,
            backgroundColor: "var(--superficie)",
            boxShadow: "0 12px 32px rgba(17, 24, 39, 0.18)",
          }}
        >
          {filtrados.map((p, i) => {
            const detalhe = [p.registry, funcaoDe(p)].filter(Boolean).join(" · ");
            return (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={p.id === value}
                className={`ag-patient-opt ${p.id === value ? "is-selected" : ""}`}
                style={i === destaque ? { backgroundColor: "var(--rebaixo)" } : undefined}
                onMouseEnter={() => setDestaque(i)}
                onClick={() => escolher(p)}
              >
                <span>
                  <strong>{p.name}</strong>
                  {detalhe && <small>{detalhe}</small>}
                </span>
                {p.id === value && <Check size={15} aria-hidden="true" />}
              </button>
            );
          })}
          {filtrados.length === 0 && (
            <p className="ag-picker-empty">
              Nenhum profissional com esse nome ou registro. Confira o número do CRM ou limpe a busca.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
