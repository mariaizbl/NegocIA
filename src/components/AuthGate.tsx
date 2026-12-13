import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  ExternalLink,
  Moon,
  Sun,
} from "lucide-react";
import { api, ApiError, type AuthMeResponse } from "../lib/api";
import { navigate } from "../lib/router";
import { NegocIALogo } from "./NegocIALogo";

const MIN_PASSWORD_LENGTH = 10;

/** Mensagem de abertura conforme o horario de quem esta entrando. */
function greetingForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return "Bom dia! Vamos começar o dia bem?";
  if (hour >= 12 && hour < 18) return "Boa tarde! Vamos seguir o dia bem?";
  return "Boa noite! Vamos encerrar o dia bem?";
}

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
  // Esqueci minha senha: sem e-mail transacional ainda, o código aparece no log
  // do servidor e o suporte entrega. A tela explica isso sem fingir envio.
  const [mode, setMode] = useState<"login" | "forgot">("login");
  const [codeRequested, setCodeRequested] = useState(false);
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [notice, setNotice] = useState("");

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

  function openForgot() {
    setError("");
    setNotice("");
    setCodeRequested(false);
    setResetCode("");
    setNewPassword("");
    setConfirmNewPassword("");
    setMode("forgot");
  }

  function backToLogin() {
    setError("");
    setMode("login");
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!email.trim()) {
      setError("Informe o e-mail da sua conta.");
      return;
    }
    setBusy(true);
    try {
      if (!codeRequested) {
        const res = await api.auth.forgotPassword({ email: email.trim() });
        setNotice(res.message);
        setCodeRequested(true);
      } else {
        if (!resetCode.trim()) {
          setError("Digite o código que o suporte passou para você.");
          return;
        }
        if (newPassword.length < MIN_PASSWORD_LENGTH) {
          setError(`A nova senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
          return;
        }
        if (newPassword !== confirmNewPassword) {
          setError("As senhas digitadas nao coincidem.");
          return;
        }
        await api.auth.resetPassword({
          email: email.trim(),
          code: resetCode.trim(),
          newPassword,
        });
        setPassword("");
        setNotice("Senha trocada. Entre com a nova senha.");
        setMode("login");
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Nao foi possivel concluir a recuperacao. Tente novamente.");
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

  const greeting = greetingForHour(new Date().getHours());

  return (
    <div className="auth-stage">
      <aside className="auth-panel" aria-hidden="true">
        <div className="auth-panel-texto">
          <p className="auth-panel-titulo">Sua clínica organizada, do agendamento ao retorno.</p>
          <p className="auth-panel-sub">
            Agenda, recepção, painel de TV e financeiro em um só lugar, com gestão e controle dos pacientes.
          </p>
        </div>
      </aside>
      <main className="auth-card">
        <button
          type="button"
          className="negocia-icon-btn auth-theme-toggle"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
          title={theme === "dark" ? "Tema claro" : "Tema escuro"}
        >
          {theme === "dark" ? <Sun size={18} strokeWidth={1.8} /> : <Moon size={18} strokeWidth={1.8} />}
        </button>

        <div className="auth-brand">
          <NegocIALogo size={46} />
          <span className="fx-brand-name auth-brand-name">
            Negoc<span className="fx-brand-ia">IA</span>
          </span>
        </div>

        <div className="auth-head">
          <p className="page-eyebrow">
            {needsSetup ? "Instalação inicial" : mode === "forgot" ? "Recuperar acesso" : "Painel administrativo"}
          </p>
          <h1 className="auth-title">
            {needsSetup
              ? "Criar conta administradora."
              : mode === "forgot"
                ? "Esqueci minha senha."
                : greeting}
          </h1>
          <p className="auth-sub">
            {needsSetup
              ? "Defina o responsável da instalação. Leva menos de 30 segundos."
              : mode === "forgot"
                ? "Ainda não enviamos e-mail de recuperação. O código aparece no log do servidor: peça ao suporte que administra a hospedagem e digite aqui."
                : "Entre para cuidar da agenda, da recepção e dos pacientes da sua clínica, tudo organizado em um só lugar."}
          </p>
        </div>

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
        {notice && !error && (
          <div className="auth-ok" role="status">
            {notice}
          </div>
        )}

        {!needsSetup && mode === "forgot" ? (
          <form className="auth-form" onSubmit={handleForgotSubmit} noValidate>
            <div className="field">
              <label className="field-label" htmlFor="auth-forgot-email">
                E-mail da sua conta
              </label>
              <input
                id="auth-forgot-email"
                className="input"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="voce@suaclinica.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <span className="field-hint">
                Funcionário pede a redefinição para a gestão. Este caminho é para quem é dona da conta.
              </span>
            </div>

            {codeRequested && (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="auth-reset-code">
                    Código de recuperação
                  </label>
                  <input
                    id="auth-reset-code"
                    className="input"
                    type="text"
                    autoComplete="one-time-code"
                    autoCapitalize="characters"
                    spellCheck={false}
                    placeholder="Ex.: ABCD-2345"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    required
                  />
                  <span className="field-hint">Vale por 30 minutos e só pode ser usado uma vez.</span>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="auth-new-password">
                    Nova senha
                  </label>
                  <div className="auth-pwd-wrap">
                    <input
                      id="auth-new-password"
                      className="input"
                      type={showPwd ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder={`Mínimo de ${MIN_PASSWORD_LENGTH} caracteres`}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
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
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="auth-new-password-confirm">
                    Confirmar nova senha
                  </label>
                  <input
                    id="auth-new-password-confirm"
                    className="input"
                    type={showPwd ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Repita a nova senha"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
              <span>
                {busy
                  ? codeRequested
                    ? "Trocando a senha..."
                    : "Gerando o código..."
                  : codeRequested
                    ? "Trocar a senha"
                    : "Gerar código de recuperação"}
              </span>
              <ArrowRight size={18} strokeWidth={2} />
            </button>

            <button type="button" className="auth-text-link" onClick={backToLogin}>
              <span>Voltar para o login</span>
            </button>
          </form>
        ) : (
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

          {!needsSetup && (
            <div className="auth-forgot-row">
              <button type="button" className="auth-text-link" onClick={openForgot}>
                <span>Esqueci minha senha</span>
              </button>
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
        )}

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
  );
};