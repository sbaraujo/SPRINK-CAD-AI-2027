import React, { useState } from 'react';
import { Send, Check, X, Bot, AlertCircle } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { detectInterferences } from '../engines/interferenceEngine';
import { runNormativeAudit } from '../engines/normativeEngine';
import { generateProjectBoq } from '../engines/materialsEngine';

const QUICK_PROMPTS = [
  'Analise a rede hidráulica e identifique os pontos críticos.',
  'Identifique interferências entre as tubagens e as vigas.',
  'Proponha uma alternativa para reduzir as perdas de carga.',
  'Explique o estado normativo e os itens pendentes de revisão.',
];

export const AiCopilotView: React.FC<{ authToken?: string }> = ({ authToken }) => {
  const { project, addAiEntry, approveAiAction, rejectAiAction } = useProjectStore();
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sendPrompt = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;
    setLoading(true);
    setErrorMsg(null);
    setPrompt('');

    try {
      const clashes = detectInterferences(project);
      const audit = runNormativeAudit(project);
      const boq = generateProjectBoq(project);

      const projectContext = {
        metadata: {
          name: project.metadata.name,
          standard: project.metadata.standard,
          hydraulicMethod: project.metadata.hydraulicMethod,
          topologyType: project.metadata.topologyType,
          minSprinklerPressureBar: project.metadata.minSprinklerPressureBar,
          maxVelocityMs: project.metadata.maxVelocityMs,
        },
        counts: {
          floors: project.floors.length,
          zones: project.zones.length,
          sprinklers: project.sprinklers.length,
          pipes: project.pipes.length,
        },
        hydraulicValid: project.hydraulicResultsValid,
        hydraulicSummary: project.hydraulicResults
          ? {
              converged: project.hydraulicResults.converged,
              totalDemandLmin: project.hydraulicResults.totalDemandLmin,
              minSprinklerPressureBar: project.hydraulicResults.minSprinklerPressureBar,
              maxSprinklerPressureBar: project.hydraulicResults.maxSprinklerPressureBar,
              maxVelocityMs: project.hydraulicResults.maxVelocityMs,
              mostRemoteNode: project.hydraulicResults.nodeResults[project.hydraulicResults.mostRemoteNodeId]?.tag,
              maxMassResidualLmin: project.hydraulicResults.maxMassResidualLmin,
              warnings: project.hydraulicResults.warnings,
            }
          : null,
        clashes: clashes.slice(0, 8).map((c) => ({
          severity: c.severity,
          pipeTag: c.pipeTag,
          elementName: c.elementName,
          offsetM: c.proposedElevationOffsetM,
        })),
        nonConformities: audit.filter((a) => a.status === 'NAO_CONFORME').map((a) => `${a.rule}: ${a.measuredValue}`),
        boqTotalEstimate: `${boq.totalEstimate} ${boq.currency}`,
      };

      const res = await fetch('/api/ai/copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ prompt: clean, projectContext }),
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        throw new Error(
          'Copiloto de IA indisponível em hospedagem estática (requer servidor Node/Express com GEMINI_API_KEY).',
        );
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao comunicar com o servidor de IA.');
      }

      const validAction =
        data.proposedActionType && data.proposedActionType !== 'NONE'
          ? {
              type: data.proposedActionType as 'OPTIMIZE_PIPES' | 'AUTO_SPRINKLERS' | 'RESOLVE_CLASHES' | 'RUN_HYDRAULICS',
              label: data.proposedActionLabel || data.proposedActionType,
            }
          : undefined;

      addAiEntry({
        prompt: clean,
        response: data.answer || 'Sem resposta.',
        classification: 'RECOMENDACAO',
        status: validAction ? 'PENDENTE' : 'APROVADA',
        proposedAction: validAction,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha de ligação ao serviço de IA.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#0B0F17]">
      <div className="px-5 py-3.5 bg-[#0F1623] border-b border-[#1E293B]">
        <h2 className="text-sm font-semibold text-white">SYGMA AI Engineering Copilot</h2>
        <p className="text-xs text-[#94A3B8]">
          Assistente contextual sobre o modelo ativo. Não altera cálculos silenciosamente — qualquer ação sugerida exige aprovação explícita.
        </p>
      </div>

      {/* History / Chat stream */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {project.aiHistory.length === 0 && (
          <div className="max-w-2xl mx-auto py-8 space-y-4 text-center">
            <Bot className="w-8 h-8 text-[#38BDF8] mx-auto" />
            <div className="text-sm font-medium text-white">Consulte o projeto ativo em linguagem natural</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  onClick={() => sendPrompt(q)}
                  className="p-3 rounded-lg bg-[#0F1623] border border-[#1E293B] text-xs text-[#CBD5E1] hover:border-[#2563EB] hover:text-white transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#FCA5A5] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {project.aiHistory.map((item) => (
          <div key={item.id} className="max-w-3xl space-y-2 p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] text-xs">
            <div className="flex items-center justify-between text-[#94A3B8]">
              <span className="font-medium text-[#38BDF8]">Pergunta do Engenheiro</span>
              <span className="font-mono text-[10px]">{new Date(item.createdAt).toLocaleTimeString('pt-PT')}</span>
            </div>
            <div className="text-white">{item.prompt}</div>
            <div className="pt-2 border-t border-[#1E293B] whitespace-pre-wrap leading-relaxed text-[#CBD5E1]">
              {item.response}
            </div>
            {item.proposedAction && (
              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E293B]">
                <span className="text-[11px] text-[#FCD34D]">Ação recomendada: {item.proposedAction.label}</span>
                {item.status === 'PENDENTE' ? (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => approveAiAction(item.id)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#10B981] text-[#052E16] font-semibold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Aprovar e Executar
                    </button>
                    <button
                      onClick={() => rejectAiAction(item.id)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#1E293B] text-[#94A3B8] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" /> Rejeitar
                    </button>
                  </div>
                ) : (
                  <span className={`font-mono text-[11px] ${item.status === 'APROVADA' ? 'text-[#34D399]' : 'text-[#64748B]'}`}>
                    {item.status}
                  </span>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Input composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(prompt);
        }}
        className="p-4 bg-[#0F1623] border-t border-[#1E293B] flex items-center gap-2"
      >
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ex.: Analise os trechos com maior perda de carga ou proponha melhorias..."
          className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-[#263142] text-xs text-white focus:outline-none focus:border-[#2563EB]"
        />
        <button
          type="submit"
          disabled={loading || !prompt.trim()}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" /> {loading ? 'A analisar...' : 'Enviar'}
        </button>
      </form>
    </div>
  );
};
