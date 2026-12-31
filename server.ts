import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import {
  deriveAccessCodeFromDigest,
  formatAccessCodeInput,
  isValidAccessCodeFormat,
  isValidEmail,
  validateRegistrationInput,
} from './src/engines/accessControl.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

let cachedAi: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

const SYSTEM_PROMPT = `Você é o Copiloto de Engenharia do SYGMA SprinkCAD AI (Advanced Engineering Pro 2027), especialista em proteção contra incêndios, sistemas de sprinklers, cálculo hidráulico (Hazen-Williams, Darcy-Weisbach, Newton-Raphson nodal, Hardy-Cross), bombas NFPA 20, auditoria normativa (NFPA 13, ABNT NBR 10897, EN 12845), BIM/IFC e quantificação de materiais.

REGRAS OBRIGATÓRIAS:
1. Responda sempre em Português técnico claro, objetivo e estruturado.
2. Nunca invente cláusulas normativas, dimensões não fornecidas ou resultados hidráulicos que não constem do contexto enviado.
3. Distinga explicitamente:
   - [DADOS DO PROJETO] — valores lidos do modelo enviado
   - [CÁLCULO] — valores do solver determinístico
   - [RECOMENDAÇÃO] — sugestões técnicas que requerem aprovação do utilizador
   - [AVISO] — limitações ou revisão profissional obrigatória
4. Nunca declare aprovação ou certificação legal automática.
5. Caso o utilizador peça otimização, recálculo, resolução de interferências ou ajuste de sprinklers, forneça um resumo técnico e sugira uma ação recomendada (proposedActionType) entre: NONE | RUN_HYDRAULICS | OPTIMIZE_PIPES | RESOLVE_CLASHES | AUTO_SPRINKLERS.`;

const ACCESS_CODE_SECRET = process.env.ACCESS_CODE_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const SESSION_SIGNING_KEY = crypto.randomBytes(32);
const SESSION_TTL_MS = 12 * 3600_000;
const RATE_LIMIT_WINDOW_MS = 5 * 60_000;
const RATE_LIMIT_MAX_REQ = 25;

interface IssuedAccessRecord {
  codeHash: Buffer;
  name: string;
  email: string;
  maskedCpf: string;
  issuedAt: number;
}

interface ActiveSession {
  tokenHash: string;
  name: string;
  email: string;
  maskedCpf: string;
  expiresAt: number;
}

const issuedCodesByEmail = new Map<string, IssuedAccessRecord>();
const activeSessions = new Map<string, ActiveSession>();
const rateHitsByIp = new Map<string, number[]>();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sha256Buf(value: string): Buffer {
  return crypto.createHash('sha256').update(value).digest();
}

function hashToken(token: string): string {
  return crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(token).digest('hex');
}

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length >= 20 ? token : null;
}

function getAuthenticatedSession(req: express.Request): ActiveSession | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const key = hashToken(token);
  const sess = activeSessions.get(key);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    activeSessions.delete(key);
    return null;
  }
  return sess;
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = (rateHitsByIp.get(ip) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (prev.length >= RATE_LIMIT_MAX_REQ) {
    rateHitsByIp.set(ip, prev);
    return false;
  }
  prev.push(now);
  rateHitsByIp.set(ip, prev);
  return true;
}

async function sendAccessCodeEmail(params: {
  toEmail: string;
  fullName: string;
  maskedCpf: string;
  accessCode: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      sent: false,
      reason: 'Serviço de e-mail não configurado no servidor (defina RESEND_API_KEY em Settings > Secrets).',
    };
  }
  const fromAddress = process.env.MAIL_FROM?.trim() || 'SYGMA SprinkCAD AI <onboarding@resend.dev>';
  const safeName = escapeHtml(params.fullName);
  const safeCode = escapeHtml(params.accessCode);
  const safeCpf = escapeHtml(params.maskedCpf);

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [params.toEmail],
        subject: 'SYGMA SprinkCAD AI — Seu Código de Acesso (23 caracteres)',
        text: `Olá ${params.fullName},\n\nSeu código pessoal de acesso ao SYGMA SprinkCAD AI (CPF ${params.maskedCpf}) é:\n\n${params.accessCode}\n\nEste código possui 23 caracteres e é vinculado aos seus dados cadastrais.\n\nSYGMA AIS — Artificial Intelligence Systems`,
        html: `<div style="font-family:Segoe UI,Arial,sans-serif;background:#0b0f17;color:#e6ecf4;padding:24px;border-radius:10px;max-width:560px;margin:0 auto;border:1px solid #2b1114">
          <h2 style="margin:0 0 8px;color:#ffffff">SYGMA SprinkCAD AI</h2>
          <p style="margin:0 0 16px;color:#94a3b8;font-size:13px">Advanced Engineering Pro · Acesso Pessoal</p>
          <p style="font-size:14px">Olá <strong>${safeName}</strong>,</p>
          <p style="font-size:13px;color:#cbd5e1">Seu código exclusivo de acesso (23 caracteres) vinculado ao CPF <code>${safeCpf}</code>:</p>
          <div style="margin:20px 0;padding:14px;background:#1f0a0c;border:1px solid #dc2626;border-radius:8px;text-align:center;font-family:monospace;font-size:20px;letter-spacing:2px;color:#ffffff">${safeCode}</div>
          <p style="font-size:12px;color:#94a3b8">Informe este código na tela de acesso junto ao seu e-mail para liberar o sistema.</p>
          <hr style="border:none;border-top:1px solid #1e293b;margin:20px 0"/>
          <p style="margin:0;font-size:11px;color:#64748b">SYGMA AIS — Artificial Intelligence Systems</p>
        </div>`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      return {
        sent: false,
        reason: `Falha no provedor de e-mail (${resp.status}): ${errBody.slice(0, 120) || 'verifique RESEND_API_KEY e MAIL_FROM.'}`,
      };
    }
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      reason: `Erro ao conectar ao serviço de e-mail: ${err instanceof Error ? err.message : 'timeout'}.`,
    };
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
      emailConfigured: Boolean(process.env.RESEND_API_KEY),
    });
  });

  app.post('/api/access/generate-code', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.' });
      return;
    }

    const { fullName, birthDate, email, cpf } = req.body ?? {};
    const validation = validateRegistrationInput({
      fullName: typeof fullName === 'string' ? fullName : '',
      birthDate: typeof birthDate === 'string' ? birthDate : '',
      email: typeof email === 'string' ? email : '',
      cpf: typeof cpf === 'string' ? cpf : '',
    });

    if (!validation.valid) {
      res.status(400).json({
        error: 'Verifique os dados informados.',
        fieldErrors: validation.errors,
      });
      return;
    }

    const digest = crypto
      .createHmac('sha256', ACCESS_CODE_SECRET)
      .update(validation.canonical)
      .digest();
    const accessCode = deriveAccessCodeFromDigest(digest);

    issuedCodesByEmail.set(validation.normalized.email, {
      codeHash: sha256Buf(accessCode),
      name: validation.normalized.fullName,
      email: validation.normalized.email,
      maskedCpf: validation.normalized.maskedCpf,
      issuedAt: Date.now(),
    });

    const mailResult = await sendAccessCodeEmail({
      toEmail: validation.normalized.email,
      fullName: validation.normalized.fullName,
      maskedCpf: validation.normalized.maskedCpf,
      accessCode,
    });

    res.json({
      ok: true,
      email: validation.normalized.email,
      maskedCpf: validation.normalized.maskedCpf,
      codeLength: accessCode.length,
      emailSent: mailResult.sent,
      emailNotice: mailResult.sent
        ? `Código de 23 caracteres enviado para ${validation.normalized.email}.`
        : mailResult.reason,
      // Only return previewAccessCode when email delivery is unavailable in the server environment
      previewAccessCode: mailResult.sent ? undefined : accessCode,
    });
  });

  app.post('/api/access/verify-code', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
      return;
    }

    const { email, accessCode } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const formattedCode = formatAccessCodeInput(typeof accessCode === 'string' ? accessCode : '');

    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Informe um e-mail válido.' });
      return;
    }
    if (!isValidAccessCodeFormat(formattedCode)) {
      res.status(400).json({ error: 'O código de acesso deve conter exatamente 23 caracteres (XXXXX-XXXXX-XXXXX-XXXXX).' });
      return;
    }

    const record = issuedCodesByEmail.get(cleanEmail);
    if (!record) {
      res.status(401).json({ error: 'Nenhum código ativo encontrado para este e-mail. Solicite um novo código.' });
      return;
    }

    const incomingHash = sha256Buf(formattedCode);
    const match =
      incomingHash.length === record.codeHash.length &&
      crypto.timingSafeEqual(incomingHash, record.codeHash);

    if (!match) {
      res.status(401).json({ error: 'Código de acesso inválido para este usuário.' });
      return;
    }

    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    activeSessions.set(tokenHash, {
      tokenHash,
      name: record.name,
      email: record.email,
      maskedCpf: record.maskedCpf,
      expiresAt: Date.now() + SESSION_TTL_MS,
    });

    res.json({
      ok: true,
      token,
      user: {
        name: record.name,
        email: record.email,
        maskedCpf: record.maskedCpf,
      },
    });
  });

  app.get('/api/access/session', (req, res) => {
    const sess = getAuthenticatedSession(req);
    if (!sess) {
      res.status(401).json({ ok: false, error: 'Sessão inválida ou expirada.' });
      return;
    }
    res.json({
      ok: true,
      user: { name: sess.name, email: sess.email, maskedCpf: sess.maskedCpf },
    });
  });

  app.post('/api/access/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      activeSessions.delete(hashToken(token));
    }
    res.json({ ok: true });
  });

  // Live daily EUR -> BRL exchange rate cache (1 hour TTL)
  let fxCache: { rate: number; source: string; updatedAt: string; fetchedAtMs: number } | null = null;
  app.get('/api/fx/eur-brl', async (_req, res) => {
    const now = Date.now();
    if (fxCache && now - fxCache.fetchedAtMs < 3600_000) {
      res.json({ rate: fxCache.rate, source: fxCache.source, updatedAt: fxCache.updatedAt, live: true, cached: true });
      return;
    }
    try {
      const r1 = await fetch('https://economia.awesomeapi.com.br/json/last/EUR-BRL', {
        signal: AbortSignal.timeout(5000),
      });
      if (r1.ok) {
        const j = (await r1.json()) as { EURBRL?: { bid?: string; create_date?: string } };
        const bid = Number(j?.EURBRL?.bid);
        if (Number.isFinite(bid) && bid > 1 && bid < 20) {
          fxCache = {
            rate: Number(bid.toFixed(4)),
            source: 'AwesomeAPI (EUR-BRL)',
            updatedAt: j?.EURBRL?.create_date ?? new Date().toISOString(),
            fetchedAtMs: now,
          };
          res.json({ rate: fxCache.rate, source: fxCache.source, updatedAt: fxCache.updatedAt, live: true, cached: false });
          return;
        }
      }
    } catch {
      // Fallback to Frankfurter below
    }
    try {
      const r2 = await fetch('https://api.frankfurter.app/latest?from=EUR&to=BRL', {
        signal: AbortSignal.timeout(5000),
      });
      if (r2.ok) {
        const j2 = (await r2.json()) as { date?: string; rates?: { BRL?: number } };
        const brl = Number(j2?.rates?.BRL);
        if (Number.isFinite(brl) && brl > 1 && brl < 20) {
          fxCache = {
            rate: Number(brl.toFixed(4)),
            source: 'BCE / Frankfurter (EUR-BRL)',
            updatedAt: j2?.date ?? new Date().toISOString(),
            fetchedAtMs: now,
          };
          res.json({ rate: fxCache.rate, source: fxCache.source, updatedAt: fxCache.updatedAt, live: true, cached: false });
          return;
        }
      }
    } catch {
      // Offline or blocked
    }
    if (fxCache) {
      res.json({ rate: fxCache.rate, source: `${fxCache.source} (cache anterior)`, updatedAt: fxCache.updatedAt, live: false, cached: true });
      return;
    }
    res.status(503).json({
      error: 'Não foi possível consultar a cotação diária EUR/BRL no momento. Informe a taxa manualmente.',
    });
  });

  app.post('/api/ai/copilot', async (req, res) => {
    const sess = getAuthenticatedSession(req);
    if (!sess) {
      res.status(401).json({ error: 'Acesso não autorizado. Valide seu código de 23 caracteres.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Chave de IA não configurada no servidor (Defina GEMINI_API_KEY em Settings > Secrets).',
      });
      return;
    }

    const { prompt, projectContext } = req.body ?? {};
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Comando em texto obrigatório.' });
      return;
    }

    try {
      const contextStr = JSON.stringify(projectContext ?? {}, null, 2).slice(0, 12000);
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: SYSTEM_PROMPT,
        input: `CONTEXTO ATIVO DO PROJETO (SYGMA ENGINEERING PROJECT MODEL):\n${contextStr}\n\nPEDIDO DO ENGENHEIRO:\n${prompt.trim()}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: {
                type: 'string',
                description: 'Resposta técnica estruturada em português, distinguindo dados reais, cálculos e recomendações.',
              },
              proposedActionType: {
                type: 'string',
                enum: ['NONE', 'RUN_HYDRAULICS', 'OPTIMIZE_PIPES', 'RESOLVE_CLASHES', 'AUTO_SPRINKLERS'],
                description: 'Ação determinística sugerida para aprovação explícita do utilizador.',
              },
              proposedActionLabel: {
                type: 'string',
                description: 'Etiqueta curta em português da ação sugerida (ou string vazia se NONE).',
              },
            },
            required: ['answer', 'proposedActionType', 'proposedActionLabel'],
          },
        },
        store: false,
      });

      const raw = interaction.output_text?.trim() ?? '';
      let parsed: { answer: string; proposedActionType: string; proposedActionLabel: string };
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = {
          answer: raw || 'Sem resposta estruturada do modelo.',
          proposedActionType: 'NONE',
          proposedActionLabel: '',
        };
      }

      res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido ao contactar o serviço de IA.';
      console.error('AI Copilot error:', message);
      res.status(502).json({
        error: `Falha ao consultar o serviço de IA: ${message}`,
      });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SYGMA SprinkCAD AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
