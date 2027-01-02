import React, { useMemo } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Wrench, ShieldAlert, Upload, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { analyzePumpAndSupply, parsePumpCurveCsv } from '../engines/pumpAndReservoir';
import { validateImportFile } from '../engines/cadIoEngine';
import {
  BRAZILIAN_HYDRANT_CRITERIA,
  calculateCompletePumpRoom,
  DEFAULT_CONTROL_STATION,
  DEFAULT_HYDRANT_CONFIG,
  DEFAULT_PUMP_ROOM,
} from '../engines/fireProtectionExtras';
import { buildCompliancePanel, runNormativeAudit } from '../engines/normativeEngine';
import { getNormativeEditionLabel, NORMATIVE_LIBRARY } from '../engines/normativeLibrary';
import { LPC_HISTORICAL_BULLETINS } from '../engines/standards/lpcRules';
import { barToMeterH2O } from '../engines/units';
import { InstallationDetailsPanel } from './InstallationDetailsView';
import type { ControlStationType, NormativeStandardId, PumpDriverOption } from '../types/projectModel';

export const PumpsView: React.FC = () => {
  const { project, updateMetadata, updatePump, updateReservoir, updateControlStation, updatePumpRoom, setToast } = useProjectStore();
  const h = project.hydraulicResults;
  const cmi = useMemo(() => calculateCompletePumpRoom(project), [project]);
  const csCfg = project.controlStation ?? DEFAULT_CONTROL_STATION;
  const prCfg = project.pumpRoom ?? DEFAULT_PUMP_ROOM;
  const hCfg = project.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG;
  const hCrit = BRAZILIAN_HYDRANT_CRITERIA[hCfg.riskClass];

  const sysDemand = Math.max(h?.totalDemandLmin ?? 1200, cmi.combinedFlowLmin);
  const sysHeadM = Math.max(h ? barToMeterH2O(h.sourcePressureRequiredBar) : 52, cmi.combinedRequiredHmtMca);
  const staticLiftM = Math.max(0, (project.floors[project.floors.length - 1]?.elevation ?? 0) - project.reservoir.waterLevelM);

  const analysis = useMemo(
    () =>
      analyzePumpAndSupply(project.pump, project.reservoir, sysDemand, sysHeadM, staticLiftM, {
        fluidTempC: project.metadata.fluidTempC ?? 20,
        altitudeM: project.metadata.altitudeM ?? 0,
        suctionPipeDnMm: prCfg.suctionDiameterMm,
        suctionLengthM: prCfg.suctionLengthM,
        suctionLiftM: prCfg.suctionType === 'NEGATIVE_LIFT' ? prCfg.suctionLiftM : undefined,
      }),
    [project.pump, project.reservoir, sysDemand, sysHeadM, staticLiftM, project.metadata.fluidTempC, project.metadata.altitudeM, prCfg]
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
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">Curva Característica (H × Q)</span>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] ${
                  analysis.curveSource === 'FABRICANTE_CSV'
                    ? 'bg-[#064E3B]/70 text-[#6EE7B7] border border-[#10B981]/40'
                    : 'bg-[#1E293B] text-[#94A3B8]'
                }`}
              >
                {analysis.curveSource === 'FABRICANTE_CSV'
                  ? `Curva Fabricante (${project.pump.customCurvePoints?.length ?? 0} pts)`
                  : 'Ajuste Quadrático Nominal'}
              </span>
            </div>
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
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Temp. Água NPSH (°C)</span>
              <input type="number" value={project.metadata.fluidTempC ?? 20} onChange={(e) => updateMetadata({ fluidTempC: Number(e.target.value) }, true)} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Altitude Local (m)</span>
              <input type="number" value={project.metadata.altitudeM ?? 0} onChange={(e) => updateMetadata({ altitudeM: Number(e.target.value) }, true)} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
          </div>
          {analysis.warnings.length > 0 && (
            <div className="p-2.5 rounded bg-[#271D0D] border border-[#F59E0B]/40 text-[11px] text-[#FDE68A] space-y-1">
              {analysis.warnings.map((w, i) => (
                <div key={i}>⚠ {w}</div>
              ))}
            </div>
          )}
          <div className="pt-2 border-t border-[#1E293B] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#94A3B8]">Curva do Fabricante (CSV)</span>
              {project.pump.customCurvePoints && project.pump.customCurvePoints.length > 0 && (
                <button
                  onClick={() => {
                    updatePump({ customCurvePoints: undefined, customCurveSource: undefined });
                    setToast({ text: 'Curva CSV removida; ajuste quadrático nominal restaurado.', tone: 'info' });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-[#F87171] hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Limpar Curva
                </button>
              )}
            </div>
            <label className="flex items-center justify-center gap-1.5 w-full px-2.5 py-2 rounded bg-[#0B0F17] border border-dashed border-[#334155] hover:border-[#38BDF8] text-[#CBD5E1] cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Importar Curva CSV (Q L/min, H m[, η %])</span>
              <input
                type="file"
                accept=".csv,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const text = String(reader.result ?? '');
                    const check = validateImportFile(text, 'CSV');
                    if (!check.valid) {
                      setToast({ text: check.error ?? 'Ficheiro CSV inválido.', tone: 'error' });
                      return;
                    }
                    const parsed = parsePumpCurveCsv(text);
                    if (parsed.error || parsed.points.length < 3) {
                      setToast({ text: parsed.error ?? 'Curva CSV inválida.', tone: 'error' });
                      return;
                    }
                    updatePump({
                      customCurvePoints: parsed.points,
                      customCurveSource: file.name,
                    });
                    setToast({
                      text: `Curva do fabricante "${file.name}" importada (${parsed.points.length} pontos).`,
                      tone: 'success',
                    });
                  };
                  reader.readAsText(file);
                  e.target.value = '';
                }}
              />
            </label>
            {project.pump.customCurveSource && (
              <div className="text-[10px] font-mono text-[#6EE7B7] truncate">
                Origem ativa: {project.pump.customCurveSource}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Control Station (VGA) + Dual-Motor Pump Room + Jockey + Generator */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 text-xs">
        {/* Control Station (Posto de Controle / VGA) */}
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-white">Posto de Controle — VGA ({csCfg.tag})</h3>
            <label className="inline-flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer">
              <input type="checkbox" checked={csCfg.enabled} onChange={(e) => updateControlStation({ enabled: e.target.checked })} />
              Ativo
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Tipo</span>
              <select value={csCfg.type} onChange={(e) => updateControlStation({ type: e.target.value as ControlStationType })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white">
                <option value="VGA_WET">VGA Úmida</option>
                <option value="DRY_PIPE">Tubo Seco</option>
                <option value="PREACTION">Pré-Ação</option>
                <option value="DELUGE">Dilúvio</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">DN (mm)</span>
              <select value={csCfg.nominalDiameterMm} onChange={(e) => updateControlStation({ nominalDiameterMm: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white">
                {[65, 80, 100, 150, 200].map((d) => <option key={d} value={d}>DN{d}</option>)}
              </select>
            </label>
            <div className="p-2 rounded bg-[#111824] border border-[#2563EB]/40 font-mono tabular-nums">
              <span className="font-sans text-[10px] text-[#93C5FD] block">Perda VGA</span>
              <span className="text-sm text-white font-semibold">{cmi.controlStation.headLossMca.toFixed(2)} mca</span>
              <span className="block text-[10px] text-[#64748B]">{cmi.controlStation.headLossBar.toFixed(3)} bar · {cmi.controlStation.headLossKpa.toFixed(1)} kPa</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-[#CBD5E1]">
            <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={csCfg.hasButterflyValve} onChange={(e) => updateControlStation({ hasButterflyValve: e.target.checked })} /> Borboleta</label>
            <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={csCfg.hasCheckValve} onChange={(e) => updateControlStation({ hasCheckValve: e.target.checked })} /> Retenção</label>
            <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={csCfg.hasFlowSwitch} onChange={(e) => updateControlStation({ hasFlowSwitch: e.target.checked })} /> Chave Fluxo</label>
            <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={csCfg.hasRetardChamber} onChange={(e) => updateControlStation({ hasRetardChamber: e.target.checked })} /> Retardo/Gongo</label>
            <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={csCfg.hasMainDrain50mm} onChange={(e) => updateControlStation({ hasMainDrain50mm: e.target.checked })} /> Dreno 2&quot;</label>
          </div>
          <div className="rounded bg-[#0B0F17] border border-[#1E293B] overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="text-[#94A3B8] border-b border-[#1E293B]">
                <tr><th className="px-2.5 py-1.5">Componente do Posto</th><th className="px-2.5 py-1.5">DN</th><th className="px-2.5 py-1.5 text-right">Leq (m)</th></tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] font-mono">
                {cmi.controlStation.components.map((cc, i) => (
                  <tr key={i}><td className="px-2.5 py-1 font-sans text-[#CBD5E1]">{cc.name}</td><td className="px-2.5 py-1 text-[#94A3B8]">DN{cc.dnMm}</td><td className="px-2.5 py-1 text-right text-[#38BDF8]">{cc.subtotalEqM.toFixed(2)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Dual-Motor Pump Room + Generator + Jockey */}
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
          <h3 className="font-semibold text-white">Casa de Bombas (2 Motores + Gerador + Bomba Jockey)</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Bomba Principal 01</span>
              <select value={prCfg.mainPump1Driver} onChange={(e) => updatePumpRoom({ mainPump1Driver: e.target.value as 'ELECTRIC_GRID' | 'ELECTRIC_GENERATOR' })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white">
                <option value="ELECTRIC_GRID">Elétrica (Rede Indep.)</option>
                <option value="ELECTRIC_GENERATOR">Elétrica + Gerador</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Bomba Principal 02 (Reserva)</span>
              <select value={prCfg.mainPump2Driver} onChange={(e) => updatePumpRoom({ mainPump2Driver: e.target.value as PumpDriverOption })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white">
                <option value="DIESEL">Diesel Estacionária</option>
                <option value="ELECTRIC_GENERATOR">Elétrica + Gerador</option>
                <option value="ELECTRIC_GRID">Elétrica (Rede Indep.)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Sucção</span>
              <select value={prCfg.suctionType} onChange={(e) => updatePumpRoom({ suctionType: e.target.value as 'FLOODED' | 'NEGATIVE_LIFT' })} className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white">
                <option value="FLOODED">Afogada (positiva)</option>
                <option value="NEGATIVE_LIFT">Negativa (c/ escorva)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">DN Sucção / Recalque (mm)</span>
              <div className="flex gap-1.5">
                <input type="number" value={prCfg.suctionDiameterMm} onChange={(e) => updatePumpRoom({ suctionDiameterMm: Number(e.target.value) || 150 })} className="w-1/2 px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
                <input type="number" value={prCfg.dischargeDiameterMm} onChange={(e) => updatePumpRoom({ dischargeDiameterMm: Number(e.target.value) || 100 })} className="w-1/2 px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
              </div>
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-[11px]">
            <div className="p-2 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Motor Principal (×2)</span>
              <span className="text-white">{cmi.recommendedMotorHp} HP</span>
              <span className="block text-[10px] text-[#94A3B8]">{cmi.motorPowerCv.toFixed(1)} cv · {cmi.motorPowerKw.toFixed(1)} kW</span>
            </div>
            <div className="p-2 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Bomba Jockey</span>
              <span className="text-[#A78BFA]">{cmi.jockeyFlowLmin} L/min</span>
              <span className="block text-[10px] text-[#94A3B8]">{cmi.jockeyHeadMca} mca · {Math.max(1.5, cmi.jockeyPowerHp).toFixed(1)} HP</span>
            </div>
            <div className="p-2 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Gerador Emerg.</span>
              <span className={cmi.generatorRequired ? 'text-[#FCD34D]' : 'text-[#64748B]'}>
                {cmi.generatorRequired ? `${cmi.generatorRecommendedKva} kVA` : 'N/A'}
              </span>
              <span className="block text-[10px] text-[#94A3B8]">{cmi.generatorRequired ? `Pico ${cmi.generatorPeakKva} kVA` : 'Diesel reserva'}</span>
            </div>
            <div className="p-2 rounded bg-[#111824] border border-[#1E293B]">
              <span className="font-sans text-[#64748B] block">Perdas CMI</span>
              <span className="text-[#38BDF8]">{(cmi.suctionLossMca + cmi.dischargeLossMca).toFixed(2)} mca</span>
              <span className="block text-[10px] text-[#94A3B8]">Suc {cmi.suctionLossMca} / Rec {cmi.dischargeLossMca}</span>
            </div>
          </div>
          {/* Pressure Setpoints Ladder */}
          <div className="p-2.5 rounded bg-[#0B0F17] border border-[#1E293B] text-[11px] font-mono flex flex-wrap justify-between gap-2">
            <span className="text-[#94A3B8]">Pressostatos:</span>
            <span className="text-[#DDD6FE]">Jockey Desl. {cmi.setpointsBar.jockeyStop} b</span>
            <span className="text-[#A78BFA]">Jockey Liga {cmi.setpointsBar.jockeyStart} b</span>
            <span className="text-[#34D399]">BP-01 Liga {cmi.setpointsBar.main1Start} b</span>
            <span className="text-[#FCD34D]">BP-02 Res. {cmi.setpointsBar.backup2Start} b</span>
          </div>
        </div>
      </div>

      {/* Full Pump Room Component List */}
      <div className="rounded-lg bg-[#0F1623] border border-[#1E293B] overflow-x-auto">
        <div className="px-4 py-2.5 border-b border-[#1E293B] text-xs font-semibold text-white">
          Lista Completa de Componentes da Casa de Bombas (CMI — NBR 13714 / COSCIP-RJ / NFPA 20)
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
            <tr>
              <th className="px-3 py-2 font-medium">Componente</th>
              <th className="px-3 py-2 font-medium">Especificação Técnica</th>
              <th className="px-3 py-2 font-medium text-right">Qtd</th>
              <th className="px-3 py-2 font-medium">Observação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {cmi.components.map((comp, idx) => (
              <tr key={idx}>
                <td className="px-3 py-2 text-white font-medium">{comp.item}</td>
                <td className="px-3 py-2 text-[#CBD5E1] font-mono text-[11px]">{comp.spec}</td>
                <td className="px-3 py-2 text-right font-mono text-[#38BDF8]">{comp.qty}</td>
                <td className="px-3 py-2 text-[#94A3B8]">{comp.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Vector Installation Details */}
      <InstallationDetailsPanel
        pumpRoom={cmi}
        hoseLengthM={hCfg.hoseLengthM}
        hoseDiameterMm={hCfg.hoseDiameterMm}
        cabinetDims={hCrit.cabinetDimensions}
      />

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
  const panel = useMemo(() => buildCompliancePanel(project), [project]);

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

  const lightStyles = {
    VERDE: 'border-[#10B981]/50 bg-[#064E3B]/25 text-[#6EE7B7]',
    AMARELO: 'border-[#F59E0B]/50 bg-[#78350F]/25 text-[#FDE68A]',
    VERMELHO: 'border-[#EF4444]/60 bg-[#7F1D1D]/25 text-[#FCA5A5]',
    CINZA: 'border-[#334155] bg-[#1E293B]/40 text-[#94A3B8]',
  } as const;

  const dotColors = {
    VERDE: 'bg-[#10B981]',
    AMARELO: 'bg-[#F59E0B]',
    VERMELHO: 'bg-[#EF4444]',
    CINZA: 'bg-[#64748B]',
  } as const;

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Auditoria Normativa e Verificações Rastreáveis</h2>
          <p className="text-xs text-[#94A3B8]">
            Biblioteca isolada ativa: <span className="font-mono text-[#38BDF8]">{getNormativeEditionLabel(project.metadata.standard)}</span> · {NORMATIVE_LIBRARY[project.metadata.standard].scope} Não constitui certificação legal.
          </p>
        </div>
        <select
          value={project.metadata.standard}
          onChange={(e) => updateMetadata({ standard: e.target.value as NormativeStandardId })}
          className="px-3 py-1.5 rounded bg-[#0F1623] border border-[#263142] text-xs text-white cursor-pointer"
        >
          <option value="NFPA13">NFPA 13 (2019 Edition)</option>
          <option value="NBR10897">ABNT NBR 10897 (2020 — Fig. 42 / §9.4)</option>
          <option value="EN12845">EN 12845:2015 (Seção 13)</option>
          <option value="LPC">LPC Rules (TB históricos isolados)</option>
          <option value="NFPA20">NFPA 20 (2022 — Bombas)</option>
          <option value="UNI10779">UNI 10779:2021</option>
          <option value="CUSTOM">Critério Personalizado</option>
        </select>
      </div>

      {/* Painel Final de Conformidade — 10 indicadores independentes (SEM percentual global que oculte falhas críticas!) */}
      <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-white">
            Painel Final de Conformidade — 10 Indicadores Independentes
          </h3>
          <span className="text-[11px] font-mono text-[#94A3B8]">
            Sem média global · Qualquer indicador VERMELHO representa bloqueio crítico
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          {panel.map((ind) => (
            <div key={ind.domain} className={`p-2.5 rounded border ${lightStyles[ind.state]} space-y-1`}>
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-semibold text-[11px] leading-tight text-white">{ind.label}</span>
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotColors[ind.state]}`} title={ind.state} />
              </div>
              <div className="font-mono text-[10px] font-semibold tracking-wider">{ind.state}</div>
              <div className="text-[10px] text-[#CBD5E1] leading-snug">{ind.summary}</div>
              {ind.blockers.length > 0 && (
                <div className="text-[10px] text-[#FCA5A5] border-t border-[#EF4444]/30 pt-1">
                  {ind.blockers[0]}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {project.metadata.standard === 'LPC' && (
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#334155] space-y-2 text-xs">
          <div className="font-semibold text-[#FDE68A]">Boletins Técnicos Históricos LPC (separados da norma base)</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {LPC_HISTORICAL_BULLETINS.map((tb) => (
              <div key={tb.code} className="p-2 rounded bg-[#0B0F17] border border-[#1E293B]">
                <span className="font-mono text-[#38BDF8] font-semibold">{tb.code}</span> · <span className="text-white">{tb.title}</span>
                <div className="text-[11px] text-[#94A3B8] mt-0.5">{tb.note}</div>
              </div>
            ))}
          </div>
        </div>
      )}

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
