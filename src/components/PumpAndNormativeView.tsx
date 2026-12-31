import React, { useMemo } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Wrench, ShieldAlert } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { analyzePumpAndSupply } from '../engines/pumpAndReservoir';
import { runNormativeAudit } from '../engines/normativeEngine';
import { barToMeterH2O } from '../engines/units';
import type { NormativeStandardId } from '../types/projectModel';

export const PumpsView: React.FC = () => {
  const { project, updatePump, updateReservoir } = useProjectStore();
  const h = project.hydraulicResults;
  const sysDemand = h?.totalDemandLmin ?? 1200;
  const sysHeadM = h ? barToMeterH2O(h.sourcePressureRequiredBar) : 52;
  const staticLiftM = Math.max(0, (project.floors[project.floors.length - 1]?.elevation ?? 0) - project.reservoir.waterLevelM);

  const analysis = useMemo(
    () => analyzePumpAndSupply(project.pump, project.reservoir, sysDemand, sysHeadM, staticLiftM),
    [project.pump, project.reservoir, sysDemand, sysHeadM, staticLiftM]
  );

  // SVG chart scaling
  const cw = 640;
  const ch = 260;
  const pad = { l: 48, r: 20, t: 20, b: 36 };
  const maxQ = Math.max(100, ...analysis.curvePoints.map((p) => p.flowLmin));
  const maxH = Math.max(20, ...analysis.curvePoints.map((p) => Math.max(p.pumpHeadM, p.systemHeadM) * 1.15));
  const px = (q: number) => pad.l + (q / maxQ) * (cw - pad.l - pad.r);
  const py = (hm: number) => ch - pad.b - (hm / maxH) * (ch - pad.t - pad.b);

  const pumpPath = analysis.curvePoints.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${px(pt.flowLmin).toFixed(1)} ${py(pt.pumpHeadM).toFixed(1)}`).join(' ');
  const sysPath = analysis.curvePoints.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${px(pt.flowLmin).toFixed(1)} ${py(pt.systemHeadM).toFixed(1)}`).join(' ');

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-white">Casa de Bombas, Curva do Sistema e Reserva de Água</h2>
          <p className="text-xs text-[#94A3B8]">Interseção analítica Bomba × Sistema e verificações indicativas NFPA 20.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Curve Chart */}
        <div className="xl:col-span-2 p-4 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <div className="flex items-center justify-between mb-3 text-xs">
            <span className="font-semibold text-white">Curva Característica (H × Q)</span>
            <div className="flex items-center gap-4 text-[11px]">
              <span className="text-[#38BDF8]">— Bomba</span>
              <span className="text-[#F59E0B]">— Sistema</span>
              <span className="text-[#10B981]">● Ponto Operação</span>
            </div>
          </div>
          <svg viewBox={`0 0 ${cw} ${ch}`} className="w-full h-auto bg-[#090D14] rounded border border-[#1E293B]">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = pad.t + t * (ch - pad.t - pad.b);
              const val = maxH * (1 - t);
              return (
                <g key={t}>
                  <line x1={pad.l} y1={y} x2={cw - pad.r} y2={y} stroke="rgba(148,163,184,0.1)" />
                  <text x={pad.l - 6} y={y + 4} textAnchor="end" fill="#64748B" fontSize="10" fontFamily="monospace">{val.toFixed(0)}m</text>
                </g>
              );
            })}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const x = pad.l + t * (cw - pad.l - pad.r);
              return (
                <text key={t} x={x} y={ch - 14} textAnchor="middle" fill="#64748B" fontSize="10" fontFamily="monospace">{Math.round(maxQ * t)}</text>
              );
            })}
            <path d={pumpPath} fill="none" stroke="#38BDF8" strokeWidth="2.5" />
            <path d={sysPath} fill="none" stroke="#F59E0B" strokeWidth="2" strokeDasharray="6,4" />
            <circle cx={px(analysis.dutyFlowLmin)} cy={py(analysis.dutyHeadM)} r="5.5" fill="#10B981" stroke="#FFF" strokeWidth="1.5" />
            <text x={px(analysis.dutyFlowLmin) + 9} y={py(analysis.dutyHeadM) - 6} fill="#34D399" fontSize="10" fontFamily="monospace">
              {analysis.dutyFlowLmin.toFixed(0)} L/min @ {analysis.dutyHeadM.toFixed(1)} m
            </text>
          </svg>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs font-mono tabular-nums">
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[11px] text-[#94A3B8] block">Ponto de Operação</span>
              <span className="text-white">{analysis.dutyPressureBar.toFixed(2)} bar</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[11px] text-[#94A3B8] block">Potência Hidráulica</span>
              <span className="text-white">{analysis.hydraulicPowerKw.toFixed(1)} kW</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[11px] text-[#94A3B8] block">Potência no Veio</span>
              <span className="text-[#38BDF8]">{analysis.shaftPowerKw.toFixed(1)} kW</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[11px] text-[#94A3B8] block">Autonomia Reserva</span>
              <span className={analysis.reservoirAutonomyMin >= project.reservoir.durationRequiredMin ? 'text-[#34D399]' : 'text-[#F87171]'}>
                {analysis.reservoirAutonomyMin.toFixed(0)} min
              </span>
            </div>
          </div>
        </div>

        {/* Editable Parameters */}
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3 text-xs">
          <h3 className="font-semibold text-white">Parâmetros da Bomba e Reservatório</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Caudal Nominal (L/min)</span>
              <input type="number" value={project.pump.ratedFlowLmin} onChange={(e) => updatePump({ ratedFlowLmin: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">HMT Nominal (m)</span>
              <input type="number" value={project.pump.ratedHeadM} onChange={(e) => updatePump({ ratedHeadM: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Shutoff 0% (m)</span>
              <input type="number" value={project.pump.shutoffHeadM} onChange={(e) => updatePump({ shutoffHeadM: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Sobrecarga 150% (m)</span>
              <input type="number" value={project.pump.overloadHeadM} onChange={(e) => updatePump({ overloadHeadM: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Rendimento (%)</span>
              <input type="number" value={project.pump.efficiencyPct} onChange={(e) => updatePump({ efficiencyPct: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Acionamento</span>
              <select value={project.pump.driverType} onChange={(e) => updatePump({ driverType: e.target.value as 'ELECTRIC' | 'DIESEL' })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white">
                <option value="ELECTRIC">Elétrico</option>
                <option value="DIESEL">Diesel</option>
              </select>
            </label>
          </div>
          <div className="pt-2 border-t border-[#1E293B] grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Volume Útil (m³)</span>
              <input type="number" value={project.reservoir.usableVolumeM3} onChange={(e) => updateReservoir({ usableVolumeM3: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Duração Req. (min)</span>
              <input type="number" value={project.reservoir.durationRequiredMin} onChange={(e) => updateReservoir({ durationRequiredMin: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
          </div>
        </div>
      </div>

      {/* NFPA 20 Verification Table */}
      <div className="rounded-lg bg-[#0F1623] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
            <tr>
              <th className="px-4 py-2.5 font-medium">Verificação (NFPA 20 — Indicativa)</th>
              <th className="px-4 py-2.5 font-medium">Referência</th>
              <th className="px-4 py-2.5 font-medium">Valor Medido</th>
              <th className="px-4 py-2.5 font-medium">Critério</th>
              <th className="px-4 py-2.5 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {analysis.nfpa20Checks.map((c, i) => (
              <tr key={i}>
                <td className="px-4 py-2.5 text-white">{c.rule}</td>
                <td className="px-4 py-2.5 text-[#94A3B8]">{c.reference}</td>
                <td className="px-4 py-2.5 font-mono text-[#CBD5E1]">{c.measured}</td>
                <td className="px-4 py-2.5 font-mono text-[#94A3B8]">{c.target}</td>
                <td className="px-4 py-2.5">
                  {c.passed ? (
                    <span className="inline-flex items-center gap-1 text-[#34D399]"><CheckCircle2 className="w-3.5 h-3.5" /> Conforme</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#F87171]"><XCircle className="w-3.5 h-3.5" /> Rever</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const NormativeAuditView: React.FC = () => {
  const { project, updateMetadata, updatePump, updateReservoir, upgradePipeDn, runHydraulics } = useProjectStore();
  const checks = useMemo(() => runNormativeAudit(project), [project]);

  const counts = {
    ok: checks.filter((c) => c.status === 'CONFORME').length,
    fail: checks.filter((c) => c.status === 'NAO_CONFORME').length,
    pending: checks.filter((c) => c.status === 'PENDENTE').length,
    prof: checks.filter((c) => c.status === 'REVISAO_PROFISSIONAL').length,
  };

  const applyRemediation = (action: NonNullable<(typeof checks)[number]['remediationAction']>) => {
    if (action.type === 'UPGRADE_PIPE_DN' && action.targetId) {
      upgradePipeDn(action.targetId);
    } else if (action.type === 'SET_PUMP_HEAD' && action.value) {
      updatePump({ ratedHeadM: action.value, shutoffHeadM: Math.round(action.value * 1.2), overloadHeadM: Math.round(action.value * 0.76) });
      runHydraulics();
    } else if (action.type === 'INCREASE_RESERVOIR' && action.value) {
      updateReservoir({ usableVolumeM3: action.value });
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Auditoria Normativa e Verificações Rastreáveis</h2>
          <p className="text-xs text-[#94A3B8]">Separação explícita entre verificação matemática, geométrica, normativa e revisão profissional. Não constitui certificação legal.</p>
        </div>
        <select
          value={project.metadata.standard}
          onChange={(e) => updateMetadata({ standard: e.target.value as NormativeStandardId })}
          className="px-3 py-1.5 rounded bg-[#0F1623] border border-[#263142] text-xs text-white cursor-pointer"
        >
          <option value="NFPA13">NFPA 13 (Referência)</option>
          <option value="NBR10897">ABNT NBR 10897 (Referência)</option>
          <option value="EN12845">EN 12845 (Referência)</option>
          <option value="NFPA20">NFPA 20 (Bombas)</option>
        </select>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded bg-[#0F1623] border border-[#1E293B]"><span className="text-[#94A3B8]">Conformes</span><div className="text-lg font-mono text-[#34D399]">{counts.ok}</div></div>
        <div className="p-3 rounded bg-[#0F1623] border border-[#1E293B]"><span className="text-[#94A3B8]">Não Conformes</span><div className="text-lg font-mono text-[#F87171]">{counts.fail}</div></div>
        <div className="p-3 rounded bg-[#0F1623] border border-[#1E293B]"><span className="text-[#94A3B8]">Pendentes</span><div className="text-lg font-mono text-[#F59E0B]">{counts.pending}</div></div>
        <div className="p-3 rounded bg-[#0F1623] border border-[#1E293B]"><span className="text-[#94A3B8]">Revisão Profissional</span><div className="text-lg font-mono text-[#38BDF8]">{counts.prof}</div></div>
      </div>

      <div className="rounded-lg bg-[#0F1623] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
            <tr>
              <th className="px-3 py-2.5 font-medium">Categoria</th>
              <th className="px-3 py-2.5 font-medium">Regra / Referência</th>
              <th className="px-3 py-2.5 font-medium">Medido</th>
              <th className="px-3 py-2.5 font-medium">Alvo</th>
              <th className="px-3 py-2.5 font-medium">Estado</th>
              <th className="px-3 py-2.5 font-medium">Ação Assistida</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {checks.map((c) => (
              <tr key={c.id} className="align-top">
                <td className="px-3 py-2.5 font-mono text-[11px] text-[#94A3B8]">{c.category}</td>
                <td className="px-3 py-2.5">
                  <div className="text-white font-medium">{c.rule}</div>
                  <div className="text-[11px] text-[#64748B]">{c.reference} · {c.evidence}</div>
                </td>
                <td className="px-3 py-2.5 font-mono text-[#CBD5E1]">{c.measuredValue}</td>
                <td className="px-3 py-2.5 font-mono text-[#94A3B8]">{c.targetValue}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {c.status === 'CONFORME' && <span className="inline-flex items-center gap-1 text-[#34D399]"><CheckCircle2 className="w-3.5 h-3.5" /> Conforme</span>}
                  {c.status === 'NAO_CONFORME' && <span className="inline-flex items-center gap-1 text-[#F87171]"><XCircle className="w-3.5 h-3.5" /> Não conforme</span>}
                  {c.status === 'PENDENTE' && <span className="inline-flex items-center gap-1 text-[#F59E0B]"><AlertTriangle className="w-3.5 h-3.5" /> Pendente</span>}
                  {c.status === 'REVISAO_PROFISSIONAL' && <span className="inline-flex items-center gap-1 text-[#38BDF8]"><ShieldAlert className="w-3.5 h-3.5" /> Revisão Prof.</span>}
                </td>
                <td className="px-3 py-2.5">
                  {c.remediationAction ? (
                    <button
                      onClick={() => applyRemediation(c.remediationAction!)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#2563EB]/20 border border-[#2563EB]/50 text-[11px] text-[#93C5FD] hover:bg-[#2563EB] hover:text-white whitespace-nowrap cursor-pointer"
                    >
                      <Wrench className="w-3 h-3" /> {c.remediationAction.label}
                    </button>
                  ) : (
                    <span className="text-[#475569]">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
