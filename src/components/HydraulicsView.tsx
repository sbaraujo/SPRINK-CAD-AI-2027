import React, { useMemo, useState } from 'react';
import { Play, Zap, FlaskConical, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { computeFluidDeliveryTime, runHydraulicBenchmarks, runMonteCarloSensitivity } from '../engines/hydraulicEngine';
import { analyzePumpAndSupply } from '../engines/pumpAndReservoir';
import { generateProjectBoq } from '../engines/materialsEngine';
import { BAR_PER_METER_H2O, formatFlow, formatPressure, formatVelocity } from '../engines/units';
import type { HydraulicMethod, MonteCarloResult, NormativeStandardId, SprinklerSystemType } from '../types/projectModel';

export const HydraulicsView: React.FC = () => {
  const { project, updateMetadata, runHydraulics, runNfpa13AutoSizing, setSelected, setActiveTab } = useProjectStore();
  const [subTab, setSubTab] = useState<'PIPES' | 'NODES' | 'CHARTS' | 'MONTE_CARLO' | 'BENCHMARKS'>('PIPES');
  const [mcResult, setMcResult] = useState<MonteCarloResult | null>(null);
  const [mcRunning, setMcRunning] = useState(false);

  const units = project.metadata.unitSystem;
  const h = project.hydraulicResults;
  const benchmarks = useMemo(() => runHydraulicBenchmarks(), []);
  const fdt = useMemo(() => computeFluidDeliveryTime(project), [project]);
  const boq = useMemo(() => generateProjectBoq(project), [project]);
  const pumpAnalysis = useMemo(() => {
    const demand = h?.totalDemandLmin ?? project.pump.ratedFlowLmin;
    const reqHead = (h?.sourcePressureRequiredBar ?? 5.5) / BAR_PER_METER_H2O;
    const maxZ = Math.max(0, ...project.floors.map((f) => f.elevation + f.ceilingHeight));
    return analyzePumpAndSupply(project.pump, project.reservoir, demand, reqHead, maxZ, {
      fluidTempC: project.metadata.fluidTempC ?? 20,
      altitudeM: project.metadata.altitudeM ?? 0,
      suctionPipeDnMm: project.pumpRoom?.suctionDiameterMm,
      suctionLengthM: project.pumpRoom?.suctionLengthM,
      suctionLiftM: project.pumpRoom?.suctionType === 'NEGATIVE_LIFT' ? project.pumpRoom.suctionLiftM : undefined,
    });
  }, [project.pump, project.reservoir, project.floors, project.metadata.fluidTempC, project.metadata.altitudeM, project.pumpRoom, h]);

  const handleRunMonteCarlo = () => {
    setMcRunning(true);
    setTimeout(() => {
      setMcResult(runMonteCarloSensitivity(project, 80, 0.08, 0.05));
      setMcRunning(false);
    }, 20);
  };

  return (
    <div className="h-full flex flex-col bg-[#0B0F17] overflow-hidden">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-[#0F1623] border-b border-[#1E293B]">
        <div>
          <h2 className="text-sm font-semibold text-white">Motor Hidráulico Duplo (Newton-Raphson Nodal + Hardy-Cross)</h2>
          <p className="text-xs text-[#94A3B8]">
            {h
              ? project.hydraulicResultsValid
                ? `Atualizado · Rev.${h.version} · Motor ${h.engineVersion} · ${h.iterations} iterações`
                : `DESATUALIZADO (modelo Rev.${project.modelRevision} ≠ cálculo Rev.${h.version}) — Recalcule antes de validar`
              : 'Nenhum cálculo executado neste modelo.'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={project.metadata.systemType ?? 'WET'}
            onChange={(e) => updateMetadata({ systemType: e.target.value as SprinklerSystemType }, true)}
            className="px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-xs text-white cursor-pointer"
            title="Tipo de sistema"
          >
            <option value="WET">Molhado (Wet)</option>
            <option value="DRY">Seco (Dry)</option>
            <option value="PREACTION">Pré-Ação</option>
            <option value="DELUGE">Dilúvio</option>
            <option value="FOAM">Espuma</option>
            <option value="MIXED">Misto</option>
          </select>
          <select
            value={project.metadata.standard}
            onChange={(e) => updateMetadata({ standard: e.target.value as NormativeStandardId }, true)}
            className="px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-xs text-white cursor-pointer"
            title="Norma de referência"
          >
            <option value="NFPA13">NFPA 13:2019</option>
            <option value="NFPA20">NFPA 20</option>
            <option value="NBR10897">NBR 10897:2020</option>
            <option value="EN12845">EN 12845:2015</option>
            <option value="LPC">LPC Rules (TB isolados)</option>
            <option value="UNI10779">UNI 10779</option>
            <option value="CUSTOM">Customizada</option>
          </select>
          <select
            value={project.metadata.hydraulicMethod}
            onChange={(e) => {
              updateMetadata({ hydraulicMethod: e.target.value as HydraulicMethod }, true);
            }}
            className="px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-xs text-white cursor-pointer"
          >
            <option value="HAZEN_WILLIAMS">Hazen-Williams (SI)</option>
            <option value="DARCY_WEISBACH">Darcy-Weisbach + Colebrook-White</option>
          </select>
          <button
            onClick={() => {
              runNfpa13AutoSizing();
              setActiveTab('TUBAGENS');
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] text-xs font-medium text-[#38BDF8] hover:bg-[#263142] whitespace-nowrap cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" /> Dimensionar (NFPA 13)
          </button>
          <button
            onClick={runHydraulics}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> Calcular Rede
          </button>
        </div>
      </div>

      {/* Warning banner if invalidated */}
      {!project.hydraulicResultsValid && (
        <div className="flex items-center justify-between gap-3 px-5 py-2 bg-[#F59E0B]/10 border-b border-[#F59E0B]/30 text-xs text-[#FCD34D]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>A geometria ou propriedades da rede foram alteradas. Os valores abaixo são da revisão anterior até executar novo cálculo.</span>
          </div>
          <button onClick={runHydraulics} className="underline font-medium hover:text-white cursor-pointer whitespace-nowrap">Recalcular agora</button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Top KPI summary row */}
        {h && (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-lg bg-[#111824] border border-[#1E293B]">
              <div className="text-[11px] text-[#94A3B8]">Procura Total</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-white mt-0.5">{formatFlow(h.totalDemandLmin, units)}</div>
              <div className="text-[10px] font-mono text-[#64748B]">SPK {h.sprinklerDemandLmin.toFixed(0)} + Hidr. {h.hoseAllowanceLmin.toFixed(0)}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#111824] border border-[#1E293B]">
              <div className="text-[11px] text-[#94A3B8]">Pressão Mín. Sprinkler</div>
              <div className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${h.minSprinklerPressureBar >= project.metadata.minSprinklerPressureBar ? 'text-[#34D399]' : 'text-[#F87171]'}`}>
                {formatPressure(h.minSprinklerPressureBar, units)}
              </div>
              <div className="text-[10px] font-mono text-[#64748B]">Nó: {h.nodeResults[h.mostRemoteNodeId]?.tag ?? '—'}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#111824] border border-[#1E293B]">
              <div className="text-[11px] text-[#94A3B8]">Pressão Fonte Requerida</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-[#38BDF8] mt-0.5">{formatPressure(h.sourcePressureRequiredBar, units)}</div>
              <div className="text-[10px] font-mono text-[#64748B]">Alvo mín. {project.metadata.minSprinklerPressureBar.toFixed(2)} bar</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#111824] border border-[#1E293B]">
              <div className="text-[11px] text-[#94A3B8]">Velocidade Máxima</div>
              <div className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${h.maxVelocityMs <= project.metadata.maxVelocityMs ? 'text-white' : 'text-[#F59E0B]'}`}>
                {formatVelocity(h.maxVelocityMs, units)}
              </div>
              <div className="text-[10px] font-mono text-[#64748B]">Limite: {project.metadata.maxVelocityMs.toFixed(1)} m/s</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#111824] border border-[#1E293B]">
              <div className="text-[11px] text-[#94A3B8]">Convergência & Balanço</div>
              <div className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${h.converged ? 'text-[#34D399]' : 'text-[#F87171]'}`}>
                {h.converged ? 'Convergiu' : 'Falhou'}
              </div>
              <div className="text-[10px] font-mono text-[#64748B]">Res. {h.maxMassResidualLmin.toExponential(1)} L/min</div>
            </div>
          </div>
        )}

        {/* Dual Solver Comparison Summary */}
        {h?.comparison.executed && (
          <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B] text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="font-semibold text-white">Verificação Cruzada Independente</div>
              <div className="text-[#94A3B8]">{h.comparison.notes}</div>
            </div>
            <div className="flex items-center gap-5 font-mono tabular-nums text-[11px]">
              <div><span className="text-[#64748B] block">Malhas (Hardy-Cross)</span><span className="text-white">{h.comparison.loopCount}</span></div>
              <div><span className="text-[#64748B] block">Erro fecho malha</span><span className="text-[#34D399]">{h.comparison.maxLoopClosureErrorM.toExponential(2)} m</span></div>
              <div><span className="text-[#64748B] block">ΔP (H-W vs D-W)</span><span className="text-[#38BDF8]">{h.comparison.maxPressureDiffBar.toFixed(3)} bar</span></div>
            </div>
          </div>
        )}

        {/* FDT & NPSH Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#0F1623] border border-[#1E293B] flex items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-white">Tempo de Entrega de Fluido (FDT)</div>
              <div className="text-[11px] text-[#94A3B8]">{fdt.note}</div>
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <div className={`text-sm font-semibold ${!fdt.applicable ? 'text-[#94A3B8]' : fdt.passed ? 'text-[#34D399]' : 'text-[#F87171]'}`}>
                {fdt.applicable ? `${fdt.tripTimeSec.toFixed(1)} s` : 'N/A'}
              </div>
              <div className="text-[10px] text-[#64748B]">Vol. {fdt.totalPipeVolumeL.toFixed(0)} L · Lim. {fdt.limitSec} s</div>
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#0F1623] border border-[#1E293B] flex items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-white">Verificação NPSH (Sucção da Bomba)</div>
              <div className="text-[11px] text-[#94A3B8]">
                NPSHa {pumpAnalysis.npshAvailableM.toFixed(2)} m · Margem {pumpAnalysis.npshMarginM >= 0 ? '+' : ''}{pumpAnalysis.npshMarginM.toFixed(2)} m
              </div>
            </div>
            <span className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold ${pumpAnalysis.npshOk ? 'bg-[#064E3B]/60 text-[#6EE7B7]' : 'bg-[#7F1D1D]/70 text-[#FECACA]'}`}>
              {pumpAnalysis.npshOk ? 'NPSH OK' : 'RISCO CAVIT.'}
            </span>
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0F1623] border border-[#1E293B] w-fit">
          {([
            ['PIPES', 'Tubagens'],
            ['NODES', 'Nós e Sprinklers'],
            ['CHARTS', 'Gráficos Técnicos'],
            ['MONTE_CARLO', 'Sensibilidade (Monte Carlo)'],
            ['BENCHMARKS', 'Benchmarks Analíticos'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap cursor-pointer ${
                subTab === id ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Pipes table */}
        {subTab === 'PIPES' && h && (
          <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Trecho</th>
                  <th className="px-3 py-2.5 font-medium">Material</th>
                  <th className="px-3 py-2.5 font-medium text-right">D int. (mm)</th>
                  <th className="px-3 py-2.5 font-medium text-right">L + Leq (m)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Caudal</th>
                  <th className="px-3 py-2.5 font-medium text-right">Veloc.</th>
                  <th className="px-3 py-2.5 font-medium text-right">ΔP atrito</th>
                  <th className="px-3 py-2.5 font-medium text-right">Pv (bar)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Reynolds</th>
                  <th className="px-3 py-2.5 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] font-mono tabular-nums">
                {Object.values(h.pipeResults).map((pr) => (
                  <tr
                    key={pr.pipeId}
                    onClick={() => {
                      setSelected({ kind: 'PIPE', id: pr.pipeId });
                      setActiveTab('CAD');
                    }}
                    className="hover:bg-[#162032] cursor-pointer"
                  >
                    <td className="px-3 py-2 text-white font-medium">{pr.tag}</td>
                    <td className="px-3 py-2 text-[#94A3B8] font-sans">{pr.material}</td>
                    <td className="px-3 py-2 text-right text-[#CBD5E1]">{pr.internalDiameterMm.toFixed(1)}</td>
                    <td className="px-3 py-2 text-right text-[#CBD5E1]">{(pr.lengthM + pr.equivalentLengthM).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right text-white">{Math.abs(pr.flowLmin).toFixed(1)}</td>
                    <td className={`px-3 py-2 text-right ${pr.velocityMs > project.metadata.maxVelocityMs ? 'text-[#F87171]' : 'text-[#CBD5E1]'}`}>
                      {pr.velocityMs.toFixed(2)} m/s
                    </td>
                    <td className="px-3 py-2 text-right text-[#38BDF8]">{pr.frictionLossBar.toFixed(3)} bar</td>
                    <td className="px-3 py-2 text-right text-[#A78BFA]">{(pr.velocityPressureBar ?? 0).toFixed(3)}</td>
                    <td className="px-3 py-2 text-right text-[#64748B]">{Math.round(pr.reynoldsNumber).toLocaleString()}</td>
                    <td className={`px-3 py-2 font-sans text-[11px] ${pr.status === 'OK' ? 'text-[#34D399]' : pr.status === 'ZERO_FLOW' ? 'text-[#64748B]' : 'text-[#F59E0B]'}`}>
                      {pr.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Nodes table */}
        {subTab === 'NODES' && h && (
          <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Nó</th>
                  <th className="px-3 py-2.5 font-medium text-right">Cota Z (m)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Carga H (m)</th>
                  <th className="px-3 py-2.5 font-medium text-right">Pressão</th>
                  <th className="px-3 py-2.5 font-medium text-right">Caudal SPK</th>
                  <th className="px-3 py-2.5 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] font-mono tabular-nums">
                {Object.values(h.nodeResults).map((nr) => (
                  <tr key={nr.nodeId} className="hover:bg-[#162032]">
                    <td className="px-3 py-2 text-white font-medium">{nr.tag}</td>
                    <td className="px-3 py-2 text-right text-[#CBD5E1]">{nr.elevationM.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right text-[#CBD5E1]">{nr.headM.toFixed(2)}</td>
                    <td className={`px-3 py-2 text-right font-semibold ${nr.status === 'LOW_PRESSURE' ? 'text-[#F87171]' : 'text-[#38BDF8]'}`}>
                      {formatPressure(nr.pressureBar, units)}
                    </td>
                    <td className="px-3 py-2 text-right text-white">{nr.sprinklerFlowLmin.toFixed(1)} L/min</td>
                    <td className={`px-3 py-2 font-sans text-[11px] ${nr.status === 'OK' ? 'text-[#34D399]' : nr.status === 'DISCONNECTED' ? 'text-[#F87171]' : 'text-[#F59E0B]'}`}>
                      {nr.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Technical SVG Charts */}
        {subTab === 'CHARTS' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            {/* 1. Pump vs System Curve */}
            <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
              <div className="font-semibold text-white">1. Curva Bomba vs Sistema (NFPA 20)</div>
              {(() => {
                const pts = pumpAnalysis.curvePoints;
                const maxQ = Math.max(100, ...pts.map((p) => p.flowLmin));
                const maxH = Math.max(10, ...pts.map((p) => Math.max(p.pumpHeadM, p.systemHeadM))) * 1.1;
                const W = 420;
                const H = 175;
                const pad = 28;
                const sx = (q: number) => pad + (q / maxQ) * (W - pad - 14);
                const sy = (hd: number) => H - 22 - (hd / maxH) * (H - 36);
                const pumpPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.flowLmin).toFixed(1)},${sy(p.pumpHeadM).toFixed(1)}`).join(' ');
                const sysPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.flowLmin).toFixed(1)},${sy(p.systemHeadM).toFixed(1)}`).join(' ');
                return (
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto bg-[#0B0F17] rounded border border-[#1E293B]">
                    <line x1={pad} y1={14} x2={pad} y2={H - 22} stroke="#334155" strokeWidth="1" />
                    <line x1={pad} y1={H - 22} x2={W - 14} y2={H - 22} stroke="#334155" strokeWidth="1" />
                    <path d={pumpPath} fill="none" stroke="#38BDF8" strokeWidth="2.2" />
                    <path d={sysPath} fill="none" stroke="#F59E0B" strokeWidth="2" strokeDasharray="5 3" />
                    <circle cx={sx(pumpAnalysis.dutyFlowLmin)} cy={sy(pumpAnalysis.dutyHeadM)} r="4" fill="#10B981" />
                    <text x={pad + 6} y={14} fill="#94A3B8" fontSize="9">H (mca) · Azul=Bomba · Âmbar=Sistema</text>
                    <text x={W - 14} y={H - 6} fill="#94A3B8" fontSize="9" textAnchor="end">Q max {maxQ.toFixed(0)} L/min</text>
                  </svg>
                );
              })()}
            </div>

            {/* 2. Node Residual Pressure Profile */}
            <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
              <div className="font-semibold text-white">2. Perfil de Pressão Residual nos Nós (bar)</div>
              {(() => {
                const nodes = h ? Object.values(h.nodeResults).slice(0, 14) : [];
                if (nodes.length === 0) return <p className="text-[#64748B] py-10 text-center">Calcule a rede para visualizar o perfil.</p>;
                const maxP = Math.max(project.metadata.minSprinklerPressureBar * 1.5, ...nodes.map((n) => n.pressureBar));
                return (
                  <div className="bg-[#0B0F17] rounded border border-[#1E293B] p-3 space-y-1.5">
                    {nodes.map((n) => (
                      <div key={n.nodeId} className="flex items-center gap-2 font-mono text-[10px]">
                        <span className="w-16 text-[#94A3B8] truncate">{n.tag}</span>
                        <div className="flex-1 h-2.5 bg-[#1E293B] rounded overflow-hidden relative">
                          <div
                            className={`h-full ${n.pressureBar < project.metadata.minSprinklerPressureBar ? 'bg-[#EF4444]' : 'bg-[#38BDF8]'}`}
                            style={{ width: `${Math.max(2, Math.min(100, (n.pressureBar / maxP) * 100))}%` }}
                          />
                        </div>
                        <span className="w-12 text-right text-white">{n.pressureBar.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* 3. Pipe Velocity vs Limit */}
            <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
              <div className="font-semibold text-white">3. Velocidade nos Trechos vs Limite ({project.metadata.maxVelocityMs.toFixed(1)} m/s)</div>
              {(() => {
                const pipes = h ? Object.values(h.pipeResults).sort((a, b) => b.velocityMs - a.velocityMs).slice(0, 12) : [];
                if (pipes.length === 0) return <p className="text-[#64748B] py-10 text-center">Sem resultados hidráulicos.</p>;
                const maxV = Math.max(project.metadata.maxVelocityMs * 1.2, ...pipes.map((p) => p.velocityMs));
                return (
                  <div className="bg-[#0B0F17] rounded border border-[#1E293B] p-3 space-y-1.5">
                    {pipes.map((p) => (
                      <div key={p.pipeId} className="flex items-center gap-2 font-mono text-[10px]">
                        <span className="w-16 text-[#94A3B8] truncate">{p.tag}</span>
                        <div className="flex-1 h-2.5 bg-[#1E293B] rounded overflow-hidden">
                          <div
                            className={`h-full ${p.velocityMs > project.metadata.maxVelocityMs ? 'bg-[#F59E0B]' : 'bg-[#10B981]'}`}
                            style={{ width: `${Math.max(2, Math.min(100, (p.velocityMs / maxV) * 100))}%` }}
                          />
                        </div>
                        <span className="w-12 text-right text-white">{p.velocityMs.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* 4. Friction Loss & BOQ Cost Share */}
            <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-4">
              <div className="space-y-2">
                <div className="font-semibold text-white">4. Maiores Perdas de Carga por Atrito (bar)</div>
                {(() => {
                  const pipes = h ? Object.values(h.pipeResults).sort((a, b) => b.frictionLossBar - a.frictionLossBar).slice(0, 6) : [];
                  if (pipes.length === 0) return <p className="text-[#64748B] text-[11px]">Sem resultados hidráulicos.</p>;
                  const maxF = Math.max(0.05, ...pipes.map((p) => p.frictionLossBar));
                  return (
                    <div className="space-y-1 font-mono text-[10px]">
                      {pipes.map((p) => (
                        <div key={p.pipeId} className="flex items-center gap-2">
                          <span className="w-16 text-[#94A3B8] truncate">{p.tag}</span>
                          <div className="flex-1 h-2 bg-[#1E293B] rounded overflow-hidden">
                            <div className="h-full bg-[#A78BFA]" style={{ width: `${Math.max(2, (p.frictionLossBar / maxF) * 100)}%` }} />
                          </div>
                          <span className="w-12 text-right text-white">{p.frictionLossBar.toFixed(3)}</span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
              <div className="space-y-2 pt-2 border-t border-[#1E293B]">
                <div className="font-semibold text-white">5. Distribuição de Custos do BOQ (EUR)</div>
                {(() => {
                  const cats = new Map<string, number>();
                  boq.items.forEach((l) => cats.set(l.category, (cats.get(l.category) ?? 0) + l.subtotal));
                  const arr = Array.from(cats.entries()).sort((a, b) => b[1] - a[1]);
                  const maxC = Math.max(1, ...arr.map((x) => x[1]));
                  return (
                    <div className="space-y-1 font-mono text-[10px]">
                      {arr.map(([cat, val]) => (
                        <div key={cat} className="flex items-center gap-2">
                          <span className="w-24 text-[#94A3B8] truncate font-sans">{cat}</span>
                          <div className="flex-1 h-2 bg-[#1E293B] rounded overflow-hidden">
                            <div className="h-full bg-[#2563EB]" style={{ width: `${Math.max(2, (val / maxC) * 100)}%` }} />
                          </div>
                          <span className="w-16 text-right text-white">{val.toFixed(0)} €</span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* Monte Carlo Sensitivity Lab */}
        {subTab === 'MONTE_CARLO' && (
          <div className="p-5 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">Laboratório de Sensibilidade (Monte Carlo)</h3>
                <p className="text-xs text-[#94A3B8]">Simula 80 cenários variando fator C (±8%) e procura (±5%) com semente reproduzível.</p>
              </div>
              <button
                onClick={handleRunMonteCarlo}
                disabled={mcRunning}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-50"
              >
                <FlaskConical className="w-3.5 h-3.5" /> {mcRunning ? 'A simular...' : 'Executar 80 Amostras'}
              </button>
            </div>

            {mcResult && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 rounded bg-[#111824] border border-[#1E293B]">
                    <span className="text-[#94A3B8] block font-sans">Pressão P5 (pessimista)</span>
                    <span className="text-base text-[#F59E0B]">{mcResult.pressureP5Bar.toFixed(2)} bar</span>
                  </div>
                  <div className="p-3 rounded bg-[#111824] border border-[#1E293B]">
                    <span className="text-[#94A3B8] block font-sans">Pressão P50 (mediana)</span>
                    <span className="text-base text-white">{mcResult.pressureP50Bar.toFixed(2)} bar</span>
                  </div>
                  <div className="p-3 rounded bg-[#111824] border border-[#1E293B]">
                    <span className="text-[#94A3B8] block font-sans">Pressão P95 (otimista)</span>
                    <span className="text-base text-[#34D399]">{mcResult.pressureP95Bar.toFixed(2)} bar</span>
                  </div>
                  <div className="p-3 rounded bg-[#111824] border border-[#1E293B]">
                    <span className="text-[#94A3B8] block font-sans">Abaixo do mínimo</span>
                    <span className={`text-base ${mcResult.probabilityBelowMinPct > 5 ? 'text-[#F87171]' : 'text-[#34D399]'}`}>
                      {mcResult.probabilityBelowMinPct.toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* SVG Histogram */}
                <div className="p-4 rounded bg-[#0B0F17] border border-[#1E293B]">
                  <div className="text-[11px] text-[#94A3B8] mb-3">Distribuição da Pressão Mínima no Nó Crítico (bar)</div>
                  <div className="flex items-end gap-2 h-36">
                    {mcResult.histogram.map((bin, idx) => {
                      const maxC = Math.max(1, ...mcResult.histogram.map((b) => b.count));
                      const pctH = (bin.count / maxC) * 100;
                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <span className="text-[10px] font-mono text-[#94A3B8]">{bin.count}</span>
                          <div className="w-full rounded-t bg-[#2563EB]" style={{ height: `${Math.max(4, pctH)}%` }} />
                          <span className="text-[10px] font-mono text-[#64748B]">{bin.binLabel}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <p className="text-[11px] text-[#94A3B8]">{mcResult.limitations}</p>
              </div>
            )}
          </div>
        )}

        {/* Independent Analytical Benchmarks */}
        {subTab === 'BENCHMARKS' && (
          <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                <tr>
                  <th className="px-3 py-2.5 font-medium">ID</th>
                  <th className="px-3 py-2.5 font-medium">Teste Analítico</th>
                  <th className="px-3 py-2.5 font-medium">Esperado</th>
                  <th className="px-3 py-2.5 font-medium">Calculado</th>
                  <th className="px-3 py-2.5 font-medium">Resíduo</th>
                  <th className="px-3 py-2.5 font-medium">Resultado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {benchmarks.map((bm) => (
                  <tr key={bm.id}>
                    <td className="px-3 py-2.5 font-mono text-[#94A3B8]">{bm.id}</td>
                    <td className="px-3 py-2.5">
                      <div className="text-white font-medium">{bm.name}</div>
                      <div className="text-[11px] text-[#64748B]">{bm.description}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#CBD5E1]">{bm.expected}</td>
                    <td className="px-3 py-2.5 font-mono text-[#38BDF8]">{bm.measured}</td>
                    <td className="px-3 py-2.5 font-mono text-[#94A3B8]">{bm.residual}</td>
                    <td className="px-3 py-2.5">
                      {bm.passed ? (
                        <span className="inline-flex items-center gap-1 text-[#34D399] font-medium"><CheckCircle2 className="w-3.5 h-3.5" /> Aprovado</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#F87171] font-medium"><XCircle className="w-3.5 h-3.5" /> Falhou</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
