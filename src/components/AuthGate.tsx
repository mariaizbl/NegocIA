import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarCheck2,
  Eye,
  EyeOff,
  ExternalLink,
  HeartHandshake,
  MonitorPlay,
  Moon,
  Sun,
} from "lucide-react";
import { api, ApiError, type AuthMeResponse } from "../lib/api";
import { navigate } from "../lib/router";
import { NegocIALogo } from "./NegocIALogo";

const MIN_PASSWORD_LENGTH = 10;

interface AuthGateProps {
  needsSetup: boolean;
  setupTokenRequired?: boolean;
  demoAvailable: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onAuthenticated: (payload: AuthMeResponse) => void;
}

function passwordStrengthLabel(pwd: string): { text: string; tone: "err" | "warn" | "ok" } {
  if (!pwd) return { text: "", tone: "warn" };
  let score = 0;
  if (pwd.length >= MIN_PASSWORD_LENGTH) score += 1;
  if (pwd.length >= 14) score += 1;
  if (/[A-Za-zÀ-ÿ]/.test(pwd) && /\d/.test(pwd)) score += 1;
  if (/[^A-Za-zÀ-ÿ0-9]/.test(pwd)) score += 1;
  if (pwd.length < MIN_PASSWORD_LENGTH) return { text: `Use pelo menos ${MIN_PASSWORD_LENGTH} caracteres`, tone: "err" };
  if (score <= 1) return { text: "Senha fraca — misture letras, numeros e simbolos", tone: "err" };
  if (score === 2) return { text: "Forca moderada", tone: "warn" };
  return { text: "Senha forte", tone: "ok" };
}

export const AuthGate: React.FC<AuthGateProps> = ({
  needsSetup,
  setupTokenRequired = false,
  demoAvailable,
  theme,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState<false | "gestao" | "recepcao" | "enfermagem" | "medico" | "financeiro">(false);
  const [error, setError] = useState("");

  const strength = passwordStrengthLabel(password);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (needsSetup) {
      if (name.trim().length < 2) {
        setError("Informe seu nome completo para criar a conta administradora.");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError("Informe um e-mail valido.");
        return;
      }
      if (password.length < MIN_PASSWORD_LENGTH) {
        setError(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
        return;
      }
      if (setupTokenRequired && !setupToken.trim()) {
        setError("Informe o código de instalação que aparece no log do servidor.");
        return;
      }
      if (password !== confirmPassword) {
        setError("As senhas digitadas nao coincidem.");
        return;
      }
    } else {
      if (!email.trim() || !password) {
        setError("Informe seu login e sua senha para entrar.");
        return;
      }
    }

    setBusy(true);
    try {
      const payload = needsSetup
        ? await api.auth.setup({
            name: name.trim(),
            email: email.trim(),
            password,
            setupToken: setupTokenRequired ? setupToken.trim() : undefined,
          })
        : await api.auth.login({ email: email.trim(), password });
      onAuthenticated(payload);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Nao foi possivel concluir o acesso. Tente novamente.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoLogin(as?: "recepcao" | "enfermagem" | "medico" | "financeiro") {
    setError("");
    setDemoBusy(as || "gestao");
    try {
      const payload = await api.auth.demoLogin(as);
      onAuthenticated(payload);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Nao foi possivel abrir o ambiente demonstrativo.");
      }
    } finally {
      setDemoBusy(false);
    }
  }

  // Sem botão de demo na tela. Para entrar na demo local (só fora de produção): /admin?demo ou ?demo=medico.
  // Com a demo disponível, o atalho entra direto, sem travar no primeiro acesso.
  useEffect(() => {
    if (!demoAvailable) return;
    const q = new URLSearchParams(window.location.search);
    if (!q.has("demo")) return;
    const as = q.get("demo");
    void handleDemoLogin(as === "recepcao" || as === "enfermagem" || as === "medico" || as === "financeiro" ? as : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="auth-stage">
      <div className="auth-shell">
        <aside className="auth-rail" aria-label="Resumo do NegocIA">
          <div className="auth-rail-top">
            <div className="auth-rail-brand">
              <NegocIALogo size={34} />
              <span className="fx-brand-name auth-rail-name">
                Negoc<span className="fx-brand-ia">IA</span>
              </span>
            </div>

            <h1 className="auth-rail-title">
              Sua clínica organizada, do agendamento ao retorno.
            </h1>

            <p className="auth-rail-desc">
              Gestão e controle dos pacientes em um só lugar, para a recepção,
              o consultório e o financeiro trabalharem no mesmo ritmo.
            </p>

            <ul className="auth-rail-list">
              <li>
                <span className="auth-rail-ico">
                  <CalendarCheck2 size={16} strokeWidth={2} />
                </span>
                <span>O paciente agenda pelo site, vê os horários livres e paga o sinal no Pix.</span>
              </li>
              <li>
                <span className="auth-rail-ico">
                  <MonitorPlay size={16} strokeWidth={2} />
                </span>
                <span>Fila da recepção organizada e painel de TV chamando o paciente.</span>
              </li>
              <li>
                <span className="auth-rail-ico">
                  <HeartHandshake size={16} strokeWidth={2} />
                </span>
                <span>Retorno marcado e recuperação de quem faltou ou parou no orçamento.</span>
              </li>
            </ul>
          </div>

          <div className="auth-rail-art" aria-hidden="true">
            <svg viewBox="0 0 340 250" role="presentation" focusable="false">
              <circle cx="52" cy="52" r="30" className="auth-art-blob" />
              <circle cx="298" cy="70" r="18" className="auth-art-blob" />
              <circle cx="282" cy="150" r="8" className="auth-art-dot" />
              <circle cx="44" cy="150" r="6" className="auth-art-dot" />
              <g className="auth-art-plus">
                <rect x="272" y="24" width="34" height="34" rx="10" />
                <path d="M289 33v16M281 41h16" />
              </g>
              {/* pedestal */}
              <path d="M62 198v18c0 14 48 26 108 26s108-12 108-26v-18" className="auth-art-pedestal-side" />
              <ellipse cx="170" cy="198" rx="108" ry="25" className="auth-art-pedestal-top" />
              <ellipse cx="170" cy="196" rx="82" ry="17" className="auth-art-pedestal-inner" />
              {/* estetoscópio */}
              <path d="M126 34c0 44 10 68 34 82" className="auth-art-tube" />
              <path d="M214 34c0 44-10 68-34 82" className="auth-art-tube" />
              <path d="M170 116v22c0 26 16 40 40 40 16 0 27-8 32-22" className="auth-art-tube" />
              <circle cx="126" cy="30" r="9" className="auth-art-ear" />
              <circle cx="214" cy="30" r="9" className="auth-art-ear" />
              <circle cx="170" cy="118" r="10" className="auth-art-joint" />
              <circle cx="246" cy="146" r="24" className="auth-art-chest" />
              <circle cx="246" cy="146" r="14" className="auth-art-chest-inner" />
              <circle cx="246" cy="146" r="5" className="auth-art-chest-dot" />
              <path d="M84 176h34l8-14 12 26 9-12h30" className="auth-art-pulse" />
            </svg>
          </div>

          <div className="auth-rail-foot">
            <span>Agenda, recepção, prontuário e financeiro da clínica, juntos.</span>
          </div>
        </aside>

        <main className="auth-form-pane">
          <div className="auth-form-top">
            <div>
              <p className="page-eyebrow">
                {needsSetup ? "Instalação inicial" : "Painel administrativo"}
              </p>
              <h2 className="auth-form-title">
                {needsSetup ? "Criar conta administradora." : "Entrar na operação."}
              </h2>
              <p className="auth-form-sub">
                {needsSetup
                  ? "Defina o responsável da instalação. Leva menos de 30 segundos."
                  : "Acesse o Raio-X, a Agenda Blindada, o CRM e o Radar SUS."}
              </p>
            </div>

            <button
              type="button"
              className="negocia-icon-btn"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
              title={theme === "dark" ? "Tema claro" : "Tema escuro"}
            >
              {theme === "dark" ? <Sun size={18} strokeWidth={1.8} /> : <Moon size={18} strokeWidth={1.8} />}
            </button>
          </div>

          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {needsSetup && setupTokenRequired && (
              <div className="field">
                <label className="field-label" htmlFor="auth-setup-token">
                  Código de instalação
                </label>
                <input
                  id="auth-setup-token"
                  className="input"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Aparece no log do servidor ao iniciar"
                  value={setupToken}
                  onChange={(e) => setSetupToken(e.target.value)}
                  required
                />
                <span className="field-hint">
                  Garante que só quem administra o servidor cria a conta dona.
                </span>
              </div>
            )}

            {needsSetup && (
              <div className="field">
                <label className="field-label" htmlFor="auth-name">
                  Seu nome
                </label>
                <input
                  id="auth-name"
                  className="input"
                  type="text"
                  autoComplete="name"
                  placeholder="Ex.: Dra. Helena Vilar"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="field">
              <label className="field-label" htmlFor="auth-email">
                {needsSetup ? "E-mail de acesso" : "E-mail ou usuário"}
              </label>
              <input
                id="auth-email"
                className="input"
                type={needsSetup ? "email" : "text"}
                autoComplete={needsSetup ? "email" : "username"}
                autoCapitalize="none"
                spellCheck={false}
                placeholder={needsSetup ? "voce@suaclinica.com.br" : "Seu e-mail ou usuário"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="auth-password">
                Senha
              </label>
              <div className="auth-pwd-wrap">
                <input
                  id="auth-password"
                  className="input"
                  type={showPwd ? "text" : "password"}
                  autoComplete={needsSetup ? "new-password" : "current-password"}
                  placeholder={needsSetup ? `Mínimo de ${MIN_PASSWORD_LENGTH} caracteres` : "Digite sua senha"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-pwd-toggle"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? "Ocultar senha" : "Mostrar senha"}
                >
                  {showPwd ? <EyeOff size={18} strokeWidth={1.8} /> : <Eye size={18} strokeWidth={1.8} />}
                </button>
              </div>
              {needsSetup && strength.text && (
                <span className="field-hint">{strength.text}</span>
              )}
            </div>

            {needsSetup && (
              <div className="field">
                <label className="field-label" htmlFor="auth-password-confirm">
                  Confirmar senha
                </label>
                <input
                  id="auth-password-confirm"
                  className="input"
                  type={showPwd ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Repita a senha"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              disabled={busy || Boolean(demoBusy)}
            >
              <span>
                {busy
                  ? needsSetup
                    ? "Criando conta..."
                    : "Entrando..."
                  : needsSetup
                    ? "Criar conta e abrir o NegocIA"
                    : "Entrar com e-mail e senha"}
              </span>
              <ArrowRight size={18} strokeWidth={2} />
            </button>
          </form>

          <p className="auth-legal">
            Ao usar o NegocIA você concorda com os{" "}
            <a href="/termos-de-uso.html" target="_blank" rel="noopener noreferrer">termos de uso</a> e o{" "}
            <a href="/privacidade.html" target="_blank" rel="noopener noreferrer">aviso de privacidade</a>.
          </p>

          <div className="auth-links-row">
            <a
              className="auth-text-link"
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate("/");
              }}
            >
              <ExternalLink size={15} strokeWidth={1.9} />
              <span>Ver Landing Page pública</span>
            </a>
          </div>
        </main>
      </div>
    </div>
  );
};