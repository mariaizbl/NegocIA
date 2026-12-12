import crypto from "node:crypto";
import { ensureDemoDay } from "./demo-day.mjs";
import express from "express";
import {
  getDummyPasswordHash,
  hashPassword,
  hashSecret,
  makeId,
  makeToken,
  passwordNeedsRehash,
  safeJsonParse,
  verifyPassword,
  verifyPasswordAsync,
} from "./db.mjs";
import {
  DEMO_EMAIL,
  DEMO_PASSWORD,
  audit,
  checkSetupToken,
  getClientIp,
  getSessionPolicy,
  getSetupToken,
  isDemoEnabled,
  isSetupTokenRequired,
  lembrarOrigem,
} from "./security.mjs";

export { getClientIp } from "./security.mjs";

export const SESSION_COOKIE_NAME = "negocia_session";
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 min
const RATE_LIMIT_MAX_ATTEMPTS = 12;
const LOGIN_MAX_FAILS_PER_ACCOUNT = 8; // por conta, de qualquer IP
const LOGIN_MAX_FAILS_PER_IP = 30; // por IP, somando todas as contas
const MIN_PASSWORD_LENGTH = 10;
const LAST_SEEN_WRITE_INTERVAL_MS = 60 * 1000;

export function createRateLimiter({
  windowMs = RATE_LIMIT_WINDOW_MS,
  maxAttempts = RATE_LIMIT_MAX_ATTEMPTS,
} = {}) {
  const buckets = new Map();

  function cleanup(now) {
    if (buckets.size < 250) return;
    for (const [key, entry] of buckets.entries()) {
      if (now - entry.windowStart >= windowMs) {
        buckets.delete(key);
      }
    }
  }

  return {
    check(key) {
      const now = Date.now();
      cleanup(now);
      const entry = buckets.get(key);
      if (!entry || now - entry.windowStart >= windowMs) {
        return { allowed: true, remaining: maxAttempts, retryAfterSec: 0 };
      }
      if (entry.count >= maxAttempts) {
        const retryAfterSec = Math.max(1, Math.ceil((entry.windowStart + windowMs - now) / 1000));
        return { allowed: false, remaining: 0, retryAfterSec };
      }
      return { allowed: true, remaining: maxAttempts - entry.count, retryAfterSec: 0 };
    },
    hit(key) {
      const now = Date.now();
      const entry = buckets.get(key);
      if (!entry || now - entry.windowStart >= windowMs) {
        buckets.set(key, { count: 1, windowStart: now });
      } else {
        entry.count += 1;
      }
    },
    reset(key) {
      buckets.delete(key);
    },
  };
}

export function parseCookies(req) {
  const header = req.headers?.cookie;
  const result = {};
  if (!header || typeof header !== "string") return result;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    try {
      result[name] = decodeURIComponent(rawValue);
    } catch {
      result[name] = rawValue;
    }
  }
  return result;
}

export function setSessionCookie(req, res, rawToken, maxAgeSeconds = getSessionPolicy().maxSeconds) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    "Path=/",
    "HttpOnly",
    // Strict: o cookie nunca acompanha requisicao iniciada por outro site.
    "SameSite=Strict",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  // req.secure respeita o "trust proxy" (antes o X-Forwarded-Proto era aceito de qualquer um).
  if (req.secure) {
    parts.push("Secure");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(req, res) {
  setSessionCookie(req, res, "", 0);
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    defaultClinicId: user.default_clinic_id || null,
    avatarUrl: user.avatar_url || "",
    createdAt: user.created_at,
  };
}

// ---------------------------------------------------------------------------
// Isolamento multi-clinica: cada usuario so enxerga as clinicas em que e membro.
// ---------------------------------------------------------------------------

export function getMembershipRole(db, userId, clinicId) {
  if (!userId || !clinicId) return null;
  const row = db
    .prepare("SELECT role FROM clinic_members WHERE user_id = ? AND clinic_id = ? LIMIT 1")
    .get(userId, clinicId);
  return row ? row.role : null;
}

export function addClinicMember(db, userId, clinicId, role = "owner") {
  db.prepare(
    "INSERT OR IGNORE INTO clinic_members (user_id, clinic_id, role, created_at) VALUES (?, ?, ?, ?)",
  ).run(userId, clinicId, role, new Date().toISOString());
}

export function listClinicsForUser(db, userId) {
  if (!userId) return [];
  return db
    .prepare(`
      SELECT c.id, c.slug, c.name, c.specialty, c.logo_url, c.palette, c.primary_color, c.city, c.state, c.is_demo,
             m.role AS member_role, m.accesses AS member_accesses, m.professional_id AS member_professional_id
      FROM clinics c
      JOIN clinic_members m ON m.clinic_id = c.id AND m.user_id = ?
      ORDER BY c.is_demo DESC, c.created_at ASC
    `)
    .all(userId)
    .map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      specialty: c.specialty,
      logoUrl: c.logo_url || "",
      palette: c.palette,
      primaryColor: c.primary_color,
      city: c.city,
      state: c.state,
      isDemo: Boolean(c.is_demo),
      role: c.member_role,
      accesses: [...parseAccesses(c.member_accesses, c.member_role, c.member_professional_id)],
      professionalId: c.member_professional_id || null,
    }));
}

function pickDefaultClinicId(db, user, clinics) {
  const preferred = user?.defaultClinicId || user?.default_clinic_id;
  if (preferred && clinics.some((c) => c.id === preferred)) return preferred;
  return clinics[0]?.id || null;
}

/**
 * Resolve a clinica ativa SOMENTE entre as clinicas do usuario logado.
 * Retorna { clinic } ou { error: 403|404 }.
 */
export function resolveClinicForUser(db, req) {
  const userId = req.user?.id;
  const requested = String(
    req.query?.clinicId || req.headers?.["x-clinic-id"] || req.body?.clinicId || "",
  ).trim();

  if (requested) {
    const found = db
      .prepare(`
        SELECT c.* FROM clinics c
        JOIN clinic_members m ON m.clinic_id = c.id AND m.user_id = ?
        WHERE c.id = ? OR c.slug = ?
        LIMIT 1
      `)
      .get(userId, requested, requested);
    // Mesma resposta para "nao existe" e "nao e sua": nao revela ids de outras clinicas.
    if (!found) return { error: 403 };
    return { clinic: found };
  }

  const fallback =
    (req.user?.defaultClinicId &&
      db
        .prepare(`
          SELECT c.* FROM clinics c
          JOIN clinic_members m ON m.clinic_id = c.id AND m.user_id = ?
          WHERE c.id = ? LIMIT 1
        `)
        .get(userId, req.user.defaultClinicId)) ||
    db
      .prepare(`
        SELECT c.* FROM clinics c
        JOIN clinic_members m ON m.clinic_id = c.id AND m.user_id = ?
        ORDER BY c.is_demo DESC, c.created_at ASC LIMIT 1
      `)
      .get(userId);
  return fallback ? { clinic: fallback } : { error: 404 };
}

/*
 * Acessos por equipe (no espirito das lotacoes do PEC/e-SUS APS). Uma pessoa pode ter varios.
 * - recepcao: agenda, fila, conversas, cadastro, tarefas, baixa do pagamento do dia e chamar na TV para a recepcao ou o consultorio. Nunca prontuario.
 * - enfermagem: fila, escuta inicial, prontuario.
 * - profissional: fila, atendimento, prontuario, exames.
 * - financeiro: Pix, caixa, orcamentos, contratos e relatorios. Nunca prontuario nem token.
 * - gestao: tudo da clinica (dono e administrador), menos segredo tecnico.
 * - suporte: NegocIA/superadmin — API, token, webhooks e integracoes tecnicas.
 * O seletor de espaco do painel e so interface: aqui vale a soma dos acessos da pessoa.
 */
export const ACCESSES = ["recepcao", "enfermagem", "profissional", "financeiro", "gestao", "suporte"];

export function parseAccesses(raw, role, professionalId = null) {
  const list = String(raw || "")
    .split(",")
    .map((a) => a.trim())
    .filter((a) => ACCESSES.includes(a));
  const set = new Set(list);
  if (set.size === 0) {
    if (role === "atendente") set.add("recepcao");
    else {
      set.add("gestao");
      if (professionalId) set.add("profissional");
    }
  }
  // O dono nunca perde a gestao da propria clinica.
  if (role === "owner") set.add("gestao");
  return set;
}

export function getMembership(db, userId, clinicId) {
  if (!userId || !clinicId) return null;
  const row = db
    .prepare("SELECT role, accesses, professional_id FROM clinic_members WHERE user_id = ? AND clinic_id = ? LIMIT 1")
    .get(userId, clinicId);
  if (!row) return null;
  return {
    role: row.role,
    professionalId: row.professional_id || null,
    accesses: parseAccesses(row.accesses, row.role, row.professional_id),
  };
}

/** Quem pode ver dado clinico (prontuario, alergia, queixa, sinais vitais, resultado de exame). */
export function hasClinicalAccess(req) {
  const a = req.clinicAccesses;
  return Boolean(a && (a.has("gestao") || a.has("profissional") || a.has("enfermagem")));
}

export function hasAccess(req, ...names) {
  const a = req.clinicAccesses;
  return Boolean(a && (a.has("gestao") || a.has("suporte") || names.some((n) => a.has(n))));
}

/** Segredo tecnico (API/token/integracao): so suporte NegocIA, nem dono/gestao. */
export function hasSuporte(req) {
  return Boolean(req.clinicAccesses?.has("suporte"));
}

/** Rotas de /api/admin que cada acesso alcanca. Tecnico e so do suporte. */
export function isAllowedByAccess(req) {
  const a = req.clinicAccesses || new Set();
  const path = String(req.originalUrl || "").split("?")[0].replace(/^\/api\/admin/, "") || "/";
  const m = req.method;
  const R = a.has("recepcao");
  const F = a.has("financeiro");
  const clinical = a.has("profissional") || a.has("enfermagem");

  // API, token, webhook, agencia multi-clinica e conexao tecnica: so suporte NegocIA.
  const tecnico =
    /^\/(api-keys|webhooks|agency)(\/|$)/.test(path) ||
    /^\/whatsapp\/(config|provider|connect|disconnect|webhook-token|agents)(\/|$)/.test(path) ||
    /^\/whatsapp\/ai(\/|$)/.test(path) ||
    /^\/sus\/(sync|packages|status|clinica|simulate|diff|municipios)(\/|$)/.test(path);
  // Criar a propria clinica (primeiro acesso) e da gestao; listar/clonar/apagar agencia e do suporte.
  if (path === "/agency/clinics" && m === "POST") return a.has("gestao") || a.has("suporte");
  if (tecnico) {
    // Gasto de IA e numero, nao segredo: financeiro e gestao tambem veem.
    if (path === "/whatsapp/ai/gastos" && m === "GET") return F || a.has("gestao") || a.has("suporte");
    return a.has("suporte");
  }
  if (a.has("gestao") || a.has("suporte")) return true;

  if (path === "/context") return m === "GET";
  if (path === "/clima") return m === "GET";
  if (path === "/overview") return m === "GET" && F;
  // Fila, tarefas, exames e anexos: o roteador de atendimento confere acesso por acao.
  if (/^\/(fila|tarefas|exames|anexos)(\/|$)/.test(path)) return R || clinical;
  if (path === "/patients") return m === "GET" ? R || clinical || F : m === "POST" && R;
  // Ficha: recepcao/financeiro recebem a versao sem dado clinico e nao gravam campo clinico.
  if (/^\/patients\/[^/]+$/.test(path)) return m === "GET" ? R || clinical || F : m === "PATCH" && (R || clinical);
  if (/^\/patients\/[^/]+\/stage$/.test(path)) return R;
  if (/^\/patients\/[^/]+\/notes(\/|$)/.test(path)) return clinical;
  if (/^\/patients\/[^/]+\/problemas(\/|$)/.test(path)) return m === "GET" ? clinical : a.has("profissional");
  // Orcamentos: recepcao monta, financeiro cobra, profissional indica.
  if (/^\/patients\/[^/]+\/proposals$/.test(path) || /^\/proposals(\/|$)/.test(path)) return R || F || a.has("profissional");
  if (path === "/appointments" || path.startsWith("/appointments/")) {
    if (R) return true;
    if (/\/call-tv$/.test(path)) return m === "POST" && clinical;
    if (/\/(status|checkin)$/.test(path)) return m === "POST" && clinical;
    if (/\/preferential$/.test(path)) return m === "POST" && clinical;
    if (/\/confirm-deposit$/.test(path)) return m === "POST" && F;
    if (/\/payer$/.test(path)) return m === "PUT" && F;
    return m === "GET" && (clinical || F);
  }
  // Conversas sim; configuracao do WhatsApp nunca (tecnico, acima).
  if (path.startsWith("/whatsapp/")) {
    if (!R) return false;
    return /^\/whatsapp\/(conversations|team|status|media|recovery-send)(\/|$)/.test(path);
  }
  if (/^\/sus\/(search|procedures|cids)(\/|$)/.test(path)) return clinical;
  if (path === "/sus/validate") return m === "POST" && clinical;
  if (path === "/me/perfil") return m === "GET" || m === "PUT";
  if (path === "/midia/minha-foto") return m === "POST";
  if (path === "/clinic-services") return m === "GET" && (clinical || R || F);
  // Financeiro: Pix, caixa, contratos, relatorios e recuperacao de valores.
  if (/^\/finance(\/|$)/.test(path)) return F || (R && path === "/finance/pix-charge" && m === "POST");
  if (/^\/reports(\/|$)/.test(path)) return F && m === "GET";
  if (/^\/recovery(\/|$)/.test(path)) return F || R;
  if (path === "/contracts/payers") return m === "GET" && (R || clinical || F);
  if (/^\/contracts(\/|$)/.test(path)) return F || (R && /^\/contracts\/[^/]+\/parcelas\/[^/]+\/(pix|recebido)$/.test(path) && m === "POST");
  if (path === "/caixa/hoje") return (R || F) && m === "GET";
  if (path === "/tv/chave") return m === "GET" && (R || a.has("profissional"));
  if (path === "/studio/services") return (R || F) && m === "GET";
  return false;
}

function roleGuard(db, req, res, next) {
  if (!isAllowedByAccess(req)) {
    audit(db, req, "access.denied_role", { meta: { accesses: [...(req.clinicAccesses || [])] }, status: 403 });
    return res.status(403).json({ error: "Seu acesso nesta clínica não inclui esta área.", code: "ROLE_FORBIDDEN" });
  }
  return next();
}

export const VER_COMO = ["recepcao", "enfermagem", "profissional", "financeiro"];

/**
 * Modo visitante: a gestão vê o sistema como uma equipe (cabeçalho X-NegocIA-Ver-Como).
 * O servidor passa a tratar a requisição com os acessos dessa equipe, então o que aparece é o que ela vê de verdade.
 * Só para olhar: nada é gravado nesse modo.
 */
function applyVerComo(db, req) {
  const ver = String(req.headers?.["x-negocia-ver-como"] || "").trim();
  if (!ver) return null;
  if (!req.clinicAccesses.has("gestao") || !VER_COMO.includes(ver)) {
    return { status: 403, body: { error: "Só a gestão usa o modo visitante.", code: "VISITOR_FORBIDDEN" } };
  }
  req.verComo = ver;
  req.clinicAccesses = new Set([ver]);
  req.clinicRole = "atendente";
  if (ver === "profissional") {
    const wanted = String(req.headers?.["x-negocia-ver-como-prof"] || "").trim();
    const prof =
      (wanted && db.prepare("SELECT id FROM professionals WHERE id = ? AND clinic_id = ? AND active = 1").get(wanted, req.clinic.id)) ||
      db.prepare("SELECT id FROM professionals WHERE clinic_id = ? AND active = 1 ORDER BY name LIMIT 1").get(req.clinic.id);
    req.professionalId = prof?.id || null;
  } else {
    req.professionalId = null;
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return { status: 403, body: { error: "Modo visitante: aqui é só para ver. Saia do modo visitante para fazer alterações.", code: "VISITOR_READ_ONLY" } };
  }
  return null;
}

export function createActiveClinicMiddleware(db) {
  return function activeClinic(req, res, next) {
    if (req.clinic) return roleGuard(db, req, res, next);
    const result = resolveClinicForUser(db, req);
    if (result.clinic) {
      req.clinic = result.clinic;
      const membership = getMembership(db, req.user?.id, result.clinic.id);
      req.clinicRole = membership?.role || null;
      req.clinicAccesses = membership?.accesses || new Set();
      req.professionalId = membership?.professionalId || null;
      const visitor = applyVerComo(db, req);
      if (visitor) return res.status(visitor.status).json(visitor.body);
      return roleGuard(db, req, res, next);
    }
    if (result.error === 403) {
      audit(db, req, "access.denied_clinic", {
        meta: { requested: String(req.headers?.["x-clinic-id"] || req.query?.clinicId || "").slice(0, 80) },
        status: 403,
      });
      return res.status(403).json({
        error: "Voce nao tem acesso a esta clinica.",
        code: "CLINIC_FORBIDDEN",
      });
    }
    return res.status(404).json({
      error: "Nenhuma clinica vinculada a sua conta.",
      code: "CLINIC_NOT_FOUND",
    });
  };
}

// ---------------------------------------------------------------------------
// Sessoes
// ---------------------------------------------------------------------------

export function createSession(db, userId, req) {
  // Quem entra é da equipe: o endereço por onde entrou vira o dos links que vão para o paciente.
  if (req) lembrarOrigem(db, req);
  const rawToken = makeToken(32);
  const tokenHash = hashSecret(rawToken);
  const now = new Date();
  const { maxSeconds } = getSessionPolicy();
  const expiresAt = new Date(now.getTime() + maxSeconds * 1000).toISOString();

  try {
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now.toISOString());
  } catch {
    // ignora
  }

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, expires_at, ip, user_agent, created_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    makeId("ses"),
    userId,
    tokenHash,
    expiresAt,
    getClientIp(req),
    String(req.headers["user-agent"] || "").slice(0, 200),
    now.toISOString(),
    now.toISOString(),
  );

  return { rawToken, expiresAt };
}

export function getSessionUser(db, req) {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = hashSecret(rawToken);
  const row = db
    .prepare(`
      SELECT
        s.id AS session_id,
        s.expires_at,
        s.last_seen_at,
        s.created_at AS session_created_at,
        u.id, u.name, u.email, u.role, u.default_clinic_id, u.active, u.created_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
      LIMIT 1
    `)
    .get(tokenHash);

  if (!row || !row.active) return null;
  const now = Date.now();
  const lastSeen = new Date(row.last_seen_at || row.session_created_at).getTime();
  const expired = new Date(row.expires_at).getTime() <= now;
  const idle = now - lastSeen > getSessionPolicy().idleMs;
  if (expired || idle) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(row.session_id);
    return null;
  }
  if (now - lastSeen > LAST_SEEN_WRITE_INTERVAL_MS) {
    db.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?").run(new Date(now).toISOString(), row.session_id);
  }

  return {
    sessionId: row.session_id,
    user: sanitizeUser(row),
  };
}

// ---------------------------------------------------------------------------
// Chaves de API v1
// ---------------------------------------------------------------------------

export function authenticateApiKey(db, req) {
  const authHeader = String(req.headers.authorization || "");
  const headerKey = String(req.headers["x-api-key"] || "");
  let rawKey = "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    rawKey = authHeader.slice(7).trim();
  } else if (headerKey.trim()) {
    rawKey = headerKey.trim();
  }
  if (!rawKey || !rawKey.startsWith("pls_")) return null;

  const keyHash = hashSecret(rawKey);
  const row = db
    .prepare(`
      SELECT id, clinic_id, name, key_prefix, scopes_json, active
      FROM api_keys
      WHERE key_hash = ? AND active = 1
      LIMIT 1
    `)
    .get(keyHash);

  if (!row) return null;

  try {
    db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      row.id,
    );
  } catch {
    // ignora
  }

  return {
    id: row.id,
    clinicId: row.clinic_id,
    name: row.name,
    keyPrefix: row.key_prefix,
    scopes: safeJsonParse(row.scopes_json, ["read", "write"]),
  };
}

export function createRequireAuth(db) {
  return function requireAuth(req, res, next) {
    const session = getSessionUser(db, req);
    if (session) {
      req.user = session.user;
      req.sessionId = session.sessionId;
      return next();
    }
    return res.status(401).json({
      error: "Sessao expirada ou nao autenticada. Faca login para continuar.",
      code: "UNAUTHORIZED",
    });
  };
}

// Chave errada em sequência (adivinhação): 20 tentativas por IP a cada 10 minutos.
const apiKeyFailures = createRateLimiter({ windowMs: 10 * 60 * 1000, maxAttempts: 20 });

export function createRequireApiKey(db, requiredScope = "read") {
  return function requireApiKey(req, res, next) {
    const ipKey = `apikey:${getClientIp(req)}`;
    const limite = apiKeyFailures.check(ipKey);
    if (!limite.allowed) {
      res.setHeader("Retry-After", String(limite.retryAfterSec));
      return res.status(429).json({ error: "Muitas tentativas com chave inválida. Espere alguns minutos.", code: "RATE_LIMITED" });
    }
    const apiKey = authenticateApiKey(db, req);
    if (!apiKey) {
      apiKeyFailures.hit(ipKey);
      return res.status(401).json({
        error: "Chave API ausente ou invalida. Envie Authorization: Bearer pls_...",
        code: "INVALID_API_KEY",
      });
    }
    if (requiredScope && !apiKey.scopes.includes(requiredScope) && !apiKey.scopes.includes("*")) {
      return res.status(403).json({
        error: `Esta chave API nao possui permissao '${requiredScope}'.`,
        code: "INSUFFICIENT_SCOPE",
      });
    }
    req.apiKey = apiKey;
    return next();
  };
}

// ---------------------------------------------------------------------------
// Endurecimento na inicializacao
// ---------------------------------------------------------------------------

/**
 * Fora do modo demo: desativa a conta demo se ela ainda usa a senha publica e,
 * se a instalacao ainda nao tem dono, imprime o codigo de instalacao no log.
 */
/**
 * Equipe de demonstração: uma pessoa de cada acesso na clínica demo, para ver o
 * NegocIA como a recepção, a enfermagem e o médico veem. Não têm senha conhecida
 * (senha aleatória): só entram pelo botão da demo, e só com o modo demo ligado.
 */
export const DEMO_TEAM = {
  recepcao: { id: "usr_demo_recepcao", email: "recepcao@demo.negocia.clinic", name: "Rita Souza", accesses: "recepcao", professionalId: null },
  enfermagem: { id: "usr_demo_enfermagem", email: "enfermagem@demo.negocia.clinic", name: "Enf. Lia Martins", accesses: "enfermagem", professionalId: null },
  medico: { id: "usr_demo_medico", email: "medico@demo.negocia.clinic", name: "Dr. Rafael Nogueira", accesses: "profissional", professionalId: "prof_rafael" },
  financeiro: { id: "usr_demo_financeiro", email: "financeiro@demo.negocia.clinic", name: "Paula Financeiro", accesses: "financeiro", professionalId: null },
};
const DEMO_CLINIC_ID = "cli_helena";

function ensureDemoMember(db, key) {
  const p = DEMO_TEAM[key];
  if (!p) return null;
  if (!db.prepare("SELECT 1 FROM clinics WHERE id = ?").get(DEMO_CLINIC_ID)) return null;
  const prof = p.professionalId ? db.prepare("SELECT 1 FROM professionals WHERE id = ? AND clinic_id = ?").get(p.professionalId, DEMO_CLINIC_ID) : null;
  const now = new Date().toISOString();
  let row = db.prepare("SELECT * FROM users WHERE id = ?").get(p.id);
  if (!row) {
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, default_clinic_id, active, created_at)
      VALUES (?, ?, ?, ?, 'atendente', ?, 1, ?)
    `).run(p.id, p.name, p.email, hashPassword(crypto.randomBytes(24).toString("base64url")), DEMO_CLINIC_ID, now);
  } else if (!row.active) {
    db.prepare("UPDATE users SET active = 1 WHERE id = ?").run(p.id);
  }
  db.prepare(`
    INSERT INTO clinic_members (user_id, clinic_id, role, accesses, professional_id, created_at)
    VALUES (?, ?, 'atendente', ?, ?, ?)
    ON CONFLICT(user_id, clinic_id) DO UPDATE SET accesses = excluded.accesses, professional_id = excluded.professional_id
  `).run(p.id, DEMO_CLINIC_ID, p.accesses, prof ? p.professionalId : null, now);
  return db.prepare("SELECT * FROM users WHERE id = ?").get(p.id);
}

export function hardenInstallation(db, { log = console } = {}) {
  if (!isDemoEnabled()) {
    // Equipe da demo fora do ar quando a demo está desligada.
    for (const p of Object.values(DEMO_TEAM)) {
      db.prepare("UPDATE users SET active = 0 WHERE id = ? AND active = 1").run(p.id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(p.id);
    }
    const demo = db
      .prepare("SELECT id, password_hash FROM users WHERE lower(email) = ? AND active = 1 LIMIT 1")
      .get(DEMO_EMAIL);
    if (demo && verifyPassword(DEMO_PASSWORD, demo.password_hash)) {
      db.prepare("UPDATE users SET active = 0 WHERE id = ?").run(demo.id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(demo.id);
      log.warn?.(
        `[negocia] Conta demo ${DEMO_EMAIL} (senha publica) foi DESATIVADA porque o modo demo esta desligado.`,
      );
    }
  }
  const activeUsers = db.prepare("SELECT COUNT(*) AS n FROM users WHERE active = 1").get()?.n || 0;
  const totalUsers = db.prepare("SELECT COUNT(*) AS n FROM users").get()?.n || 0;
  if (totalUsers === 0 && isSetupTokenRequired()) {
    log.log?.(
      `\n[negocia] Instalacao sem administrador. Codigo de instalacao: ${getSetupToken()}\n` +
        "        Abra /admin e informe esse codigo para criar a conta dona.\n",
    );
  } else if (activeUsers === 0 && totalUsers > 0) {
    log.warn?.(
      "[negocia] Nenhum usuario ativo. Crie um com: node scripts/usuario.mjs --email voce@clinica.com --senha 'SuaSenhaForte'",
    );
  }
}

// ---------------------------------------------------------------------------
// Rotas /api/auth
// ---------------------------------------------------------------------------

function tooMany(res, retryAfterSec, message) {
  res.setHeader("Retry-After", String(retryAfterSec));
  return res.status(429).json({
    error: message || `Muitas tentativas de acesso. Tente novamente em ${retryAfterSec} segundos.`,
    code: "RATE_LIMITED",
    retryAfterSec,
  });
}

/*
 * Recuperação de senha sem serviço de e-mail (decisão registrada em docs/RECUPERACAO-DE-SENHA.md):
 * - "Esqueci minha senha" gera um código curto, de uso único, válido por 30 minutos,
 *   guardado só como hash. O código aparece no LOG DO SERVIDOR (mesmo canal do código
 *   de instalação): quem administra a hospedagem/suporte entrega para a dona.
 * - Nada finge enviar e-mail. Quando houver domínio + e-mail transacional, o mesmo
 *   código passa a ir por e-mail e o log deixa de ser o canal.
 * - A resposta é igual exista ou não a conta (não revela quem tem cadastro).
 */
const RESET_CODE_TTL_MS = 30 * 60 * 1000;
const RESET_CODE_MAX_ATTEMPTS = 5;

function ensurePasswordResetsTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
}

function makeResetCode() {
  // Sem 0/O, 1/I/L: código ditado por telefone/WhatsApp pelo suporte sem confusão.
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let raw = "";
  for (let i = 0; i < 8; i += 1) raw += alphabet[crypto.randomInt(alphabet.length)];
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

const normalizeResetCode = (value) => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function createAuthRouter(db, { rateLimiter = createRateLimiter() } = {}) {
  const router = express.Router();
  const accountLimiter = createRateLimiter({ maxAttempts: LOGIN_MAX_FAILS_PER_ACCOUNT });
  const ipLimiter = createRateLimiter({ maxAttempts: LOGIN_MAX_FAILS_PER_IP });
  const forgotLimiter = createRateLimiter({ maxAttempts: 5 });
  const resetLimiter = createRateLimiter({ maxAttempts: 10 });
  ensurePasswordResetsTable(db);

  function getAuthMeta() {
    const userCount = db.prepare("SELECT COUNT(*) AS total FROM users").get()?.total || 0;
    const demoUser = db
      .prepare("SELECT id FROM users WHERE lower(email) = ? AND active = 1 LIMIT 1")
      .get(DEMO_EMAIL);
    return {
      needsSetup: userCount === 0,
      setupTokenRequired: userCount === 0 && isSetupTokenRequired(),
      demoAvailable: isDemoEnabled() && Boolean(demoUser),
      // Pessoas da equipe demo que dá para "ser" no login (só com a clínica demo).
      demoRoles:
        isDemoEnabled() && demoUser && db.prepare("SELECT 1 FROM clinics WHERE id = ?").get(DEMO_CLINIC_ID)
          ? ["gestao", ...Object.keys(DEMO_TEAM)]
          : [],
    };
  }

  function authPayload(userRow) {
    const user = sanitizeUser(userRow);
    // Sem foto própria: quem atende usa a foto que a clínica já mostra no site.
    if (!user.avatarUrl) {
      const prof = db
        .prepare(`
          SELECT p.avatar_url FROM clinic_members m JOIN professionals p ON p.id = m.professional_id
          WHERE m.user_id = ? AND p.avatar_url != '' ORDER BY (m.clinic_id = ?) DESC LIMIT 1
        `)
        .get(user.id, user.defaultClinicId || "");
      if (prof?.avatar_url) user.avatarUrl = prof.avatar_url;
    }
    const clinics = listClinicsForUser(db, user.id);
    return {
      authenticated: true,
      user,
      clinics,
      activeClinicId: pickDefaultClinicId(db, user, clinics),
    };
  }

  router.get("/me", (req, res) => {
    const meta = getAuthMeta();
    const session = getSessionUser(db, req);
    if (!session) {
      return res.json({ authenticated: false, user: null, ...meta });
    }
    const clinics = listClinicsForUser(db, session.user.id);
    return res.json({
      authenticated: true,
      user: session.user,
      clinics,
      activeClinicId: pickDefaultClinicId(db, session.user, clinics),
      ...meta,
    });
  });

  router.post("/setup", (req, res) => {
    const ip = getClientIp(req);
    const gate = ipLimiter.check(`setup:${ip}`);
    if (!gate.allowed) return tooMany(res, gate.retryAfterSec);

    const existingCount = db.prepare("SELECT COUNT(*) AS total FROM users").get()?.total || 0;
    if (existingCount > 0) {
      return res.status(409).json({
        error: "O administrador inicial ja foi configurado. Use a tela de login.",
        code: "ALREADY_CONFIGURED",
      });
    }

    if (!checkSetupToken(req.body?.setupToken)) {
      ipLimiter.hit(`setup:${ip}`);
      audit(db, req, "auth.setup_denied", { status: 403 });
      return res.status(403).json({
        error: "Codigo de instalacao invalido. Ele aparece no log do servidor ao iniciar.",
        code: "INVALID_SETUP_TOKEN",
      });
    }

    const name = String(req.body?.name || "").trim().slice(0, 120);
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 160);
    const password = String(req.body?.password || "");

    if (name.length < 2) {
      return res.status(400).json({ error: "Informe o nome do responsavel.", code: "INVALID_NAME" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Informe um e-mail valido.", code: "INVALID_EMAIL" });
    }
    if (password.length < MIN_PASSWORD_LENGTH || password.length > 256) {
      return res.status(400).json({
        error: `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
        code: "WEAK_PASSWORD",
      });
    }

    const firstClinic = db.prepare("SELECT id FROM clinics ORDER BY created_at ASC LIMIT 1").get();
    const userId = makeId("usr");
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, default_clinic_id, active, created_at)
      VALUES (?, ?, ?, ?, 'owner', ?, 1, ?)
    `).run(userId, name, email, hashPassword(password), firstClinic?.id || null, nowIso);

    // O dono da instalacao assume as clinicas que ja existem nela.
    for (const c of db.prepare("SELECT id FROM clinics").all()) addClinicMember(db, userId, c.id, "owner");

    const { rawToken } = createSession(db, userId, req);
    setSessionCookie(req, res, rawToken);
    audit(db, req, "auth.setup", { userId, status: 201 });

    const userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    return res.status(201).json(authPayload(userRow));
  });

  router.post("/login", async (req, res) => {
    const ip = getClientIp(req);
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 160);
    const password = String(req.body?.password || "").slice(0, 256);
    const ipKey = `login-ip:${ip}`;
    const accountKey = `login-acct:${email || "_"}`;

    const ipGate = ipLimiter.check(ipKey);
    if (!ipGate.allowed) return tooMany(res, ipGate.retryAfterSec);
    const accountGate = accountLimiter.check(accountKey);
    if (!accountGate.allowed) {
      audit(db, req, "auth.login_locked", { status: 429, meta: { email } });
      return tooMany(
        res,
        accountGate.retryAfterSec,
        `Conta bloqueada temporariamente por excesso de tentativas. Tente em ${accountGate.retryAfterSec} segundos.`,
      );
    }

    if (!email || !password) {
      ipLimiter.hit(ipKey);
      return res.status(400).json({
        error: "Informe e-mail e senha para entrar.",
        code: "MISSING_CREDENTIALS",
      });
    }

    const userRow = db
      .prepare("SELECT * FROM users WHERE lower(email) = ? AND active = 1 LIMIT 1")
      .get(email);

    // Sempre calcula um hash, mesmo sem usuario: tempo de resposta igual nos dois casos.
    const ok = await verifyPasswordAsync(password, userRow ? userRow.password_hash : getDummyPasswordHash());

    if (!userRow || !ok) {
      ipLimiter.hit(ipKey);
      accountLimiter.hit(accountKey);
      audit(db, req, "auth.login_failed", { userId: userRow?.id || null, status: 401, meta: { email } });
      return res.status(401).json({
        error: "E-mail ou senha incorretos.",
        code: "INVALID_CREDENTIALS",
      });
    }

    accountLimiter.reset(accountKey);
    if (passwordNeedsRehash(userRow.password_hash)) {
      db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(password), userRow.id);
    }

    const { rawToken } = createSession(db, userRow.id, req);
    setSessionCookie(req, res, rawToken);
    audit(db, req, "auth.login", { userId: userRow.id, status: 200 });
    return res.json(authPayload(userRow));
  });

  router.post("/demo-login", (req, res) => {
    if (!isDemoEnabled()) {
      return res.status(403).json({
        error: "O acesso rapido de demonstracao esta desativado neste ambiente.",
        code: "DEMO_DISABLED",
      });
    }

    const ip = getClientIp(req);
    const rateKey = `demo:${ip}`;
    const gate = rateLimiter.check(rateKey);
    if (!gate.allowed) return tooMany(res, gate.retryAfterSec);

    // Somente a conta demo. Nunca cai para "o primeiro usuario" (isso entregaria o dono real).
    const owner = db
      .prepare("SELECT * FROM users WHERE lower(email) = ? AND active = 1 LIMIT 1")
      .get(DEMO_EMAIL);
    // Entrar como alguém da equipe demo (recepção, enfermagem, médico). Só se a dona demo existe.
    const as = String(req.body?.as || "").trim();
    if (as && as !== "gestao" && !DEMO_TEAM[as]) {
      return res.status(400).json({ error: "Escolha recepção, enfermagem ou médico.", code: "INVALID_DEMO_ROLE" });
    }
    const demoUser = owner && DEMO_TEAM[as] ? ensureDemoMember(db, as) : owner;

    if (!demoUser) {
      return res.status(404).json({
        error: "Nenhuma conta de demonstracao disponivel.",
        code: "DEMO_NOT_FOUND",
      });
    }

    rateLimiter.hit(rateKey);
    // Clínica demo sem ninguém marcado hoje: monta um dia com gente em cada etapa.
    try {
      ensureDemoDay(db);
    } catch {
      /* a demo abre mesmo sem o dia montado */
    }
    const { rawToken } = createSession(db, demoUser.id, req);
    setSessionCookie(req, res, rawToken);
    audit(db, req, "auth.demo_login", { userId: demoUser.id, status: 200 });
    return res.json(authPayload(demoUser));
  });

  router.post("/password", async (req, res) => {
    const session = getSessionUser(db, req);
    if (!session) {
      return res.status(401).json({ error: "Faca login para continuar.", code: "UNAUTHORIZED" });
    }
    const current = String(req.body?.currentPassword || "").slice(0, 256);
    const next = String(req.body?.newPassword || "");
    const accountKey = `login-acct:${String(session.user.email).toLowerCase()}`;
    const gate = accountLimiter.check(accountKey);
    if (!gate.allowed) return tooMany(res, gate.retryAfterSec);

    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(session.user.id);
    if (!row || !(await verifyPasswordAsync(current, row.password_hash))) {
      accountLimiter.hit(accountKey);
      audit(db, req, "auth.password_change_failed", { userId: session.user.id, status: 401 });
      return res.status(401).json({ error: "Senha atual incorreta.", code: "INVALID_CREDENTIALS" });
    }
    if (next.length < MIN_PASSWORD_LENGTH || next.length > 256) {
      return res.status(400).json({
        error: `A nova senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
        code: "WEAK_PASSWORD",
      });
    }
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(next), row.id);
    // Troca de senha derruba todas as outras sessoes (ex.: celular roubado).
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(row.id, session.sessionId);
    audit(db, req, "auth.password_changed", { userId: row.id, status: 200 });
    return res.json({ ok: true });
  });

  router.post("/forgot-password", (req, res) => {
    const ip = getClientIp(req);
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 160);
    if (!email) {
      return res.status(400).json({ error: "Informe o e-mail da sua conta.", code: "MISSING_EMAIL" });
    }
    const gate = forgotLimiter.check(`forgot:${ip}:${email}`);
    if (!gate.allowed) return tooMany(res, gate.retryAfterSec, "Muitos pedidos de código. Espere alguns minutos e tente de novo.");
    forgotLimiter.hit(`forgot:${ip}:${email}`);

    const userRow = db
      .prepare("SELECT * FROM users WHERE lower(email) = ? AND active = 1 LIMIT 1")
      .get(email);
    // Conta demo nunca entra aqui: ela não tem senha "de verdade" para recuperar.
    const isDemoAccount =
      email === DEMO_EMAIL || Object.values(DEMO_TEAM).some((p) => p.email === email);

    if (userRow && !isDemoAccount) {
      const code = makeResetCode();
      const now = new Date();
      // Um código vivo por conta: pedir outro invalida o anterior.
      db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(userRow.id);
      db.prepare(`
        INSERT INTO password_resets (id, user_id, code_hash, expires_at, attempts, created_at)
        VALUES (?, ?, ?, ?, 0, ?)
      `).run(
        makeId("rst"),
        userRow.id,
        hashSecret(normalizeResetCode(code)),
        new Date(now.getTime() + RESET_CODE_TTL_MS).toISOString(),
        now.toISOString(),
      );
      // Canal de entrega enquanto não há e-mail transacional: o log do servidor,
      // o mesmo lugar do código de instalação. Só quem administra a hospedagem vê.
      console.log(
        `\n[negocia] Código de recuperação de senha para ${email}: ${code} (válido por 30 minutos, uso único)\n` +
          "        Entregue esse código para a pessoa dona da conta. Ela digita em \"Esqueci minha senha\" no login.\n",
      );
      audit(db, req, "auth.password_reset_requested", { userId: userRow.id, status: 200 });
    } else {
      audit(db, req, "auth.password_reset_requested_unknown", { status: 200, meta: { email } });
    }

    // Mesma resposta exista ou não a conta.
    return res.json({
      ok: true,
      message:
        "Se esse e-mail tiver conta, um código de recuperação foi gerado e aparece no log do servidor. Peça o código ao suporte que administra a hospedagem e digite aqui em até 30 minutos.",
    });
  });

  router.post("/reset-password", (req, res) => {
    const ip = getClientIp(req);
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 160);
    const code = normalizeResetCode(req.body?.code);
    const next = String(req.body?.newPassword || "");

    const gate = resetLimiter.check(`reset:${ip}:${email || "_"}`);
    if (!gate.allowed) return tooMany(res, gate.retryAfterSec, "Muitas tentativas com código. Espere alguns minutos e peça um código novo.");

    if (!email || !code) {
      return res.status(400).json({ error: "Informe o e-mail e o código de recuperação.", code: "MISSING_CODE" });
    }
    if (next.length < MIN_PASSWORD_LENGTH || next.length > 256) {
      return res.status(400).json({
        error: `A nova senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
        code: "WEAK_PASSWORD",
      });
    }
    resetLimiter.hit(`reset:${ip}:${email}`);

    const invalido = () =>
      res.status(400).json({
        error: "Código inválido ou vencido. Confira o código ou peça um novo em \"Esqueci minha senha\".",
        code: "INVALID_RESET_CODE",
      });

    const userRow = db
      .prepare("SELECT * FROM users WHERE lower(email) = ? AND active = 1 LIMIT 1")
      .get(email);
    if (!userRow) {
      audit(db, req, "auth.password_reset_failed", { status: 400, meta: { email } });
      return invalido();
    }

    const reset = db
      .prepare("SELECT * FROM password_resets WHERE user_id = ? ORDER BY created_at DESC LIMIT 1")
      .get(userRow.id);
    if (!reset || new Date(reset.expires_at).getTime() <= Date.now()) {
      if (reset) db.prepare("DELETE FROM password_resets WHERE id = ?").run(reset.id);
      audit(db, req, "auth.password_reset_failed", { userId: userRow.id, status: 400 });
      return invalido();
    }

    const expected = Buffer.from(String(reset.code_hash), "utf8");
    const given = Buffer.from(hashSecret(code), "utf8");
    const matches = expected.length === given.length && crypto.timingSafeEqual(expected, given);
    if (!matches) {
      const attempts = Number(reset.attempts || 0) + 1;
      if (attempts >= RESET_CODE_MAX_ATTEMPTS) {
        // Código queimado: só um novo pedido gera outro.
        db.prepare("DELETE FROM password_resets WHERE id = ?").run(reset.id);
      } else {
        db.prepare("UPDATE password_resets SET attempts = ? WHERE id = ?").run(attempts, reset.id);
      }
      audit(db, req, "auth.password_reset_failed", { userId: userRow.id, status: 400 });
      return invalido();
    }

    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(next), userRow.id);
    db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(userRow.id);
    // Senha nova derruba todas as sessões abertas (mesma regra da troca logada).
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userRow.id);
    accountLimiter.reset(`login-acct:${email}`);
    audit(db, req, "auth.password_reset_done", { userId: userRow.id, status: 200 });
    return res.json({ ok: true });
  });

  router.post("/logout", (req, res) => {
    const cookies = parseCookies(req);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (rawToken) {
      const session = getSessionUser(db, req);
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashSecret(rawToken));
      if (session) audit(db, req, "auth.logout", { userId: session.user.id, status: 200 });
    }
    clearSessionCookie(req, res);
    return res.json({ ok: true, authenticated: false });
  });

  router.post("/logout-all", (req, res) => {
    const session = getSessionUser(db, req);
    if (session) {
      const removed = db.prepare("DELETE FROM sessions WHERE user_id = ?").run(session.user.id);
      audit(db, req, "auth.logout_all", {
        userId: session.user.id,
        status: 200,
        meta: { sessions: Number(removed?.changes || 0) },
      });
    }
    clearSessionCookie(req, res);
    return res.json({ ok: true, authenticated: false });
  });

  return router;
}
