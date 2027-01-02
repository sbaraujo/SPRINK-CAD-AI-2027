import React, { useMemo } from 'react';
import { Flame, Sparkles, Trash2, Zap, FileText, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import {
  BRAZILIAN_HYDRANT_CRITERIA,
  calculateCompletePumpRoom,
  DEFAULT_HYDRANT_CONFIG,
} from '../engines/fireProtectionExtras';
import { generateExecutiveMemorialPdf } from '../engines/cadIoEngine';
import type { BrazilianHydrantRiskClass, NetworkTopologyType } from '../types/projectModel';

export const HydrantsView: React.FC = () => {
  const {
    project,
    activeFloorId,
    updateHydrantConfig,
    autoPlaceHydrants,
    autoRouteHydrantsForFloor,
    clearFloorHydrants,
    removeHydrant,
    runNfpa13AutoSizing,
    setActiveTool,
    setActiveTab,
    setToast,
  } = useProjectStore();

  const cfg = project.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG;
  const crit = BRAZILIAN_HYDRANT_CRITERIA[cfg.riskClass];
  const calc = useMemo(() => calculateCompletePumpRoom(project), [project]);
  const hyd = calc.hydrants;
  const floorById = new Map(project.floors.map((f) => [f.id, f]));

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Rede de Hidrantes (Normas Brasileiras) &amp; Cálculo Combinado com Sprinklers</h2>
          <p className="text-xs text-[#94A3B8]">
            Dimensionamento conforme ABNT NBR 13714 / COSCIP-RJ (CBMERJ) no padrão SPM Engenharia, com distribuição automática em planta e soma final Hidrantes + Sprinklers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => autoPlaceHydrants(activeFloorId)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#DC2626] text-xs font-semibold text-white hover:bg-[#B91C1C] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> Distribuir no Piso Ativo
          </button>
          <button
            onClick={() => autoPlaceHydrants(undefined)}
            className="px-3 py-1.5 rounded bg-[#1E293B] text-xs text-white hover:bg-[#334155] cursor-pointer"
          >
            Todos os Pisos
          </button>
          <button
            onClick={() => autoRouteHydrantsForFloor(activeFloorId)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#B91C1C] border border-[#EF4444]/60 text-xs font-semibold text-white hover:bg-[#991B1B] cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5" /> Traçar Rede (90°)
          </button>
          <button
            onClick={() => {
              setActiveTool('HYDRANT');
              setActiveTab('CAD');
            }}
            className="px-3 py-1.5 rounded bg-[#1E293B] text-xs text-[#FCA5A5] hover:bg-[#334155] cursor-pointer"
          >
            Inserir no CAD
          </button>
          <button
            onClick={() => runNfpa13AutoSizing()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" /> Auto Size Pipes (NFPA 13)
          </button>
          <button
            onClick={() => {
              generateExecutiveMemorialPdf(project);
              setToast({ text: 'PDF Executivo (Memorial + Hidrantes + Sprinklers + CMI) gerado.', tone: 'success' });
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#10B981] text-xs font-semibold text-[#052E16] hover:bg-[#34D399] cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" /> PDF Executivo
          </button>
        </div>
      </div>

      {/* Combined Final Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Vazão Hidrantes ({hyd.simultaneousCount}×)</span>
          <span className="text-lg text-[#FCA5A5]">{hyd.totalFlowLmin.toFixed(0)} L/min</span>
          <span className="block text-[10px] text-[#64748B]">{hyd.totalFlowM3h.toFixed(1)} m³/h · {hyd.hydrantCount} hidr.</span>
        </div>
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Vazão Sprinklers</span>
          <span className="text-lg text-[#38BDF8]">{calc.sprinklerFlowLmin.toFixed(0)} L/min</span>
          <span className="block text-[10px] text-[#64748B]">ΔP VGA: +{calc.controlStation.headLossMca.toFixed(2)} mca</span>
        </div>
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#2563EB]/50">
          <span className="font-sans text-[#93C5FD] block">FINAL: Hidrantes + SPK</span>
          <span className="text-lg text-white font-bold">{calc.combinedFlowLmin.toFixed(0)} L/min</span>
          <span className="block text-[10px] text-[#94A3B8]">{calc.combinedFlowM3h.toFixed(1)} m³/h</span>
        </div>
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#2563EB]/50">
          <span className="font-sans text-[#93C5FD] block">HMT Total (c/ VGA + CMI)</span>
          <span className="text-lg text-[#34D399] font-bold">{calc.combinedRequiredHmtMca.toFixed(1)} mca</span>
          <span className="block text-[10px] text-[#94A3B8]">{calc.combinedRequiredBar.toFixed(2)} bar · {calc.recommendedMotorHp} HP</span>
        </div>
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">RTI Combinada</span>
          <span className="text-lg text-[#FCD34D]">{calc.totalCombinedReserveM3.toFixed(1)} m³</span>
          <span className="block text-[10px] text-[#64748B]">SPK {calc.sprinklerReserveM3} + HID {calc.hydrantReserveM3}</span>
        </div>
      </div>

      {/* Coverage warnings */}
      {hyd.coverageWarnings.length > 0 && (
        <div className="p-3.5 rounded-lg bg-[#78350F]/25 border border-[#F59E0B]/40 text-xs text-[#FCD34D] space-y-1">
          {hyd.coverageWarnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Parameters & Calculation details */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 text-xs">
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-white flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-[#EF4444]" /> Critérios Normativos Brasileiros
            </h3>
            <label className="inline-flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.enabled}
                onChange={(e) => updateHydrantConfig({ enabled: e.target.checked })}
              />
              Ativo
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="col-span-2 space-y-1">
              <span className="text-[#94A3B8]">Classificação de Risco (NBR 13714 / COSCIP-RJ)</span>
              <select
                value={cfg.riskClass}
                onChange={(e) => updateHydrantConfig({ riskClass: e.target.value as BrazilianHydrantRiskClass })}
                className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
              >
                {Object.values(BRAZILIAN_HYDRANT_CRITERIA).map((c) => (
                  <option key={c.id} value={c.id}>{c.label} — {c.flowPerHydrantLmin} L/min</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Vazão por hidrante (L/min)</span>
              <input type="number" value={cfg.flowPerHydrantLmin} onChange={(e) => updateHydrantConfig({ flowPerHydrantLmin: Number(e.target.value) || 200 })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Hidrantes simultâneos</span>
              <input type="number" min={1} max={4} value={cfg.simultaneousCount} onChange={(e) => updateHydrantConfig({ simultaneousCount: Number(e.target.value) || 2 })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Ø Mangueira (mm)</span>
              <select value={cfg.hoseDiameterMm} onChange={(e) => updateHydrantConfig({ hoseDiameterMm: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white">
                <option value={25}>25 mm (1")</option>
                <option value={38}>38 mm (1.1/2")</option>
                <option value={63}>63 mm (2.1/2")</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Comp. Mangueira (m)</span>
              <input type="number" value={cfg.hoseLengthM} onChange={(e) => updateHydrantConfig({ hoseLengthM: Number(e.target.value) || 30 })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Ø Esguicho / Requinte (mm)</span>
              <select value={cfg.nozzleDiameterMm} onChange={(e) => updateHydrantConfig({ nozzleDiameterMm: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white">
                {[10, 13, 16, 19, 22, 25, 32].map((d) => <option key={d} value={d}>{d} mm</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">DN Tubulação Rede (mm)</span>
              <select value={cfg.distributionPipeDnMm} onChange={(e) => updateHydrantConfig({ distributionPipeDnMm: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white">
                {[65, 80, 100, 150].map((d) => <option key={d} value={d}>DN{d}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Comp. Ramal Principal (m)</span>
              <input type="number" step="0.5" value={cfg.distributionLengthM} onChange={(e) => updateHydrantConfig({ distributionLengthM: Number(e.target.value) || 30 })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Topologia Rede (NBR 13714)</span>
              <select
                value={cfg.topology ?? 'LOOP'}
                onChange={(e) => updateHydrantConfig({ topology: e.target.value as NetworkTopologyType })}
                className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
              >
                <option value="LOOP">Anel / Loop (Recomendada)</option>
                <option value="GRID">Malha / Grid (Máxima Confiab.)</option>
                <option value="TREE">Árvore / Dead-End</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Modo Cálculo Final</span>
              <select value={cfg.simultaneousMode} onChange={(e) => updateHydrantConfig({ simultaneousMode: e.target.value as 'COMBINADO_SIMULTANEO' | 'MAIOR_DEMANDA' })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white">
                <option value="COMBINADO_SIMULTANEO">Simultâneo (SPK + Hidrantes)</option>
                <option value="MAIOR_DEMANDA">Maior Demanda Individual</option>
              </select>
            </label>
          </div>
          <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
            <input type="checkbox" checked={cfg.includeWithSprinklers} onChange={(e) => updateHydrantConfig({ includeWithSprinklers: e.target.checked })} />
            Somar demanda dos hidrantes no dimensionamento final da Casa de Bombas e RTI
          </label>
        </div>

        {/* SPM / CBMERJ style calculation sheet summary */}
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-white">Memória de Cálculo — Hidrante Mais Desfavorável</h3>
            <span className={`inline-flex items-center gap-1 text-[11px] font-mono ${hyd.floorsCoveredOk ? 'text-[#34D399]' : 'text-[#F59E0B]'}`}>
              {hyd.floorsCoveredOk ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              Raio máx. {crit.maxTravelDistanceM} m
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 font-mono tabular-nums text-[11px]">
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Perda Mangueira</span>
              <span className="text-white">{hyd.hoseLossMca.toFixed(2)} mca</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Perda Esguicho</span>
              <span className="text-white">{hyd.nozzleLossMca.toFixed(2)} mca</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Fator k Esguicho</span>
              <span className="text-[#38BDF8]">{hyd.nozzleKFactor.toFixed(2)}</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Pressão Ponta Esq.</span>
              <span className="text-white">{hyd.nozzleTipPressureMca.toFixed(2)} mca</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Veloc. / Alcance Jato</span>
              <span className="text-[#34D399]">{hyd.nozzleJetVelocityMs} m/s · {hyd.nozzleReachTheoreticalM} m</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Válv. Angular 45°</span>
              <span className="text-white">{hyd.valveLossMca.toFixed(2)} mca (Leq {hyd.angularValveEqLengthM}m)</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Pressão no Registro</span>
              <span className="text-[#FCA5A5]">{hyd.pressureAtValveMca.toFixed(2)} mca</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Perda Rede + Desnível</span>
              <span className="text-white">{(hyd.branchLossMca + hyd.elevationLossMca).toFixed(2)} mca</span>
            </div>
            <div className="p-2.5 rounded bg-[#111824] border border-[#2563EB]/40">
              <span className="font-sans text-[#93C5FD] block">Req. Entrada Hidrantes</span>
              <span className="text-white font-semibold">{hyd.totalRequiredHeadMca.toFixed(2)} mca</span>
            </div>
          </div>
          <p className="text-[11px] text-[#64748B]">
            Referência: {crit.reference}. Abrigo {crit.cabinetDimensions} · Teste hidrostático {crit.hydroTestKgfCm2} kgf/cm² por 2 h · Veloc. na rede: {hyd.mainVelocityMs.toFixed(2)} m/s.
          </p>
        </div>
      </div>

      {/* Hydrant points table */}
      <div className="rounded-lg bg-[#0F1623] border border-[#1E293B] overflow-x-auto">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1E293B] text-xs">
          <span className="font-semibold text-white">Pontos de Hidrantes no Projeto ({(project.hydrants ?? []).length})</span>
          <button
            onClick={() => clearFloorHydrants(activeFloorId)}
            className="flex items-center gap-1 text-[#94A3B8] hover:text-[#F87171] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Limpar Piso Ativo
          </button>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
            <tr>
              <th className="px-3 py-2 font-medium">Tag</th>
              <th className="px-3 py-2 font-medium">Piso</th>
              <th className="px-3 py-2 font-medium">Tipo</th>
              <th className="px-3 py-2 font-medium">Coordenadas (m)</th>
              <th className="px-3 py-2 font-medium">Especificação do Abrigo</th>
              <th className="px-3 py-2 font-medium text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B] font-mono">
            {(project.hydrants ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center font-sans text-[#64748B]">
                  Nenhum hidrante lançado. Clique em &ldquo;Distribuir no Piso Ativo&rdquo; ou use a ferramenta Hidrante no CAD 2D.
                </td>
              </tr>
            ) : (
              (project.hydrants ?? []).map((hp) => (
                <tr key={hp.id}>
                  <td className="px-3 py-2 text-[#FCA5A5] font-semibold">{hp.tag}</td>
                  <td className="px-3 py-2 text-[#94A3B8]">{floorById.get(hp.floorId)?.code ?? hp.floorId}</td>
                  <td className="px-3 py-2 text-white">{hp.kind}</td>
                  <td className="px-3 py-2 text-[#CBD5E1]">({hp.x.toFixed(1)}, {hp.y.toFixed(1)}, z={hp.z.toFixed(1)})</td>
                  <td className="px-3 py-2 font-sans text-[#CBD5E1]">{hp.cabinetSpec}</td>
                  <td className="px-3 py-2 text-right">
                    <button onClick={() => removeHydrant(hp.id)} className="text-[#64748B] hover:text-[#F87171] cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5 inline" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
