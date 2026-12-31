import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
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
