import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  ExternalLink,
  Moon,
  ShieldCheck,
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
  const hora = new Date().getHours();
  const saudacao = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
  const mensagemDia =
    hora < 12
      ? "Que hoje a clínica flua leve, do primeiro paciente ao último."
      : hora < 18
        ? "Que o resto do dia siga leve e organizado na clínica."
        : "Que a noite feche o dia com tudo em ordem na clínica.";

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

  // Particulas da arte de fundo: posicoes fixas para a animacao ser leve e estavel.
  const particulas = [
    { x: "6%", s: 5, d: "11s", atraso: "0s" },
    { x: "14%", s: 3, d: "14s", atraso: "2.4s" },
    { x: "23%", s: 6, d: "12s", atraso: "5s" },
    { x: "32%", s: 3, d: "16s", atraso: "1.2s" },
    { x: "41%", s: 4, d: "13s", atraso: "7s" },
    { x: "50%", s: 3, d: "15s", atraso: "3.6s" },
    { x: "58%", s: 5, d: "11.5s", atraso: "6.2s" },
    { x: "66%", s: 3, d: "14.5s", atraso: "0.8s" },
    { x: "74%", s: 4, d: "12.5s", atraso: "4.4s" },
    { x: "82%", s: 6, d: "16.5s", atraso: "2s" },
    { x: "89%", s: 3, d: "13.5s", atraso: "8s" },
    { x: "95%", s: 4, d: "12s", atraso: "5.6s" },
  ];

  return (
    <div className="auth-stage">
      {/* Arte de fundo animada: formas organicas ondulando, brilhos flutuando
          e as mulheres da recepcao deslizando ao abrir. */}
      <div className="auth-arte" aria-hidden="true">
        <span className="auth-arte-orbe auth-arte-orbe-a" />
        <span className="auth-arte-orbe auth-arte-orbe-b" />
        <span className="auth-arte-orbe auth-arte-orbe-c" />
        <img className="auth-arte-fundo" src="/fundo-recepcao.jpg" alt="" />
        <svg className="auth-arte-ondas" viewBox="0 0 2880 320" preserveAspectRatio="none" focusable="false">
          <path
            className="auth-onda auth-onda-1"
            d="M0,190 C240,110 480,270 720,190 C960,110 1200,270 1440,190 C1680,110 1920,270 2160,190 C2400,110 2640,270 2880,190 L2880,320 L0,320 Z"
          />
          <path
            className="auth-onda auth-onda-2"
            d="M0,230 C240,160 480,300 720,230 C960,160 1200,300 1440,230 C1680,160 1920,300 2160,230 C2400,160 2640,300 2880,230 L2880,320 L0,320 Z"
          />
          <path
            className="auth-onda auth-onda-3"
            d="M0,268 C240,214 480,318 720,268 C960,214 1200,318 1440,268 C1680,214 1920,318 2160,268 C2400,214 2640,318 2880,268 L2880,320 L0,320 Z"
          />
        </svg>
        {particulas.map((p, i) => (
          <span
            key={i}
            className="auth-particula"
            style={
              {
                "--px": p.x,
                "--ps": `${p.s}px`,
                "--pd": p.d,
                "--patraso": p.atraso,
              } as React.CSSProperties
            }
          />
        ))}
        <div className="auth-arte-legenda">
          <p className="auth-rail-frase">Sua clínica organizada, do agendamento ao retorno.</p>
          <span className="auth-rail-seguranca">
            <ShieldCheck size={14} strokeWidth={2} aria-hidden="true" />
            Acesso protegido da sua equipe
          </span>
        </div>
      </div>

      <div className="auth-shell">
        <main className="auth-form-pane">
          <div className="auth-form-top">
            <div>
              <div className="auth-brand">
                <NegocIALogo size={34} />
                <span className="fx-brand-name auth-brand-name">
                  Negoc<span className="fx-brand-ia">IA</span>
                </span>
              </div>
              <h2 className="auth-form-title">
                {needsSetup ? "Criar conta administradora." : `${saudacao}, bem-vinda.`}
              </h2>
              <p className="auth-form-sub">
                {needsSetup
                  ? "Defina o responsável da instalação. Leva menos de 30 segundos."
                  : mensagemDia}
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
                    : "Entrar"}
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