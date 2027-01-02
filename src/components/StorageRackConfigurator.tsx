import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Warehouse } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { DEFAULT_STORAGE_CONFIG, evaluateStorageProtection } from '../engines/storageEngine';
import type { StorageArrangementType, StorageCommodityClass } from '../types/projectModel';

export const StorageRackConfigurator: React.FC = () => {
  const { project, activeFloorId, updateStorageConfig, updateFloor } = useProjectStore();
  const activeFloor = project.floors.find((f) => f.id === activeFloorId) ?? project.floors[0];
  const cfg = project.storageConfig ?? {
    ...DEFAULT_STORAGE_CONFIG,
    ceilingHeightM: activeFloor?.ceilingHeight ?? 9.0,
    installationDropM: activeFloor?.installationDropM ?? 0.35,
  };

  const evalRes = useMemo(
    () => evaluateStorageProtection(cfg, project.metadata.standard),
    [cfg, project.metadata.standard]
  );

  const setField = (patch: Partial<typeof cfg>) => {
    updateStorageConfig(patch);
    if (patch.ceilingHeightM !== undefined && activeFloor) {
      updateFloor(activeFloorId, {
        ceilingHeight: patch.ceilingHeightM,
        height: Math.max(patch.ceilingHeightM + 0.3, activeFloor.height),
      });
    }
    if (patch.installationDropM !== undefined && activeFloor) {
      updateFloor(activeFloorId, { installationDropM: patch.installationDropM });
    }
  };

  return (
    <section className="rounded-lg border border-[#1E293B] bg-[#0F1623] overflow-hidden text-xs">
      {/* Header bar */}
      <div className="px-4 py-3 bg-[#111824] border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Warehouse className="w-4 h-4 text-[#F59E0B]" />
          <div>
            <h3 className="text-sm font-semibold text-white">
              Dados de Armazenagem, Estantes / Racks &amp; Alturas (NFPA 13 — High-Piled Storage)
            </h3>
            <p className="text-[11px] text-[#94A3B8]">
              Solicita altura do teto, diferença teto − instalação (Δh) e todos os 11 conjuntos de dados de racks para definir ESFR, CMSA, CMDA ou In-Rack.
            </p>
          </div>
        </div>
        <label className="flex items-center gap-2 px-3 py-1.5 rounded bg-[#0B0F17] border border-[#263142] cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.enabled}
            onChange={(e) => setField({ enabled: e.target.checked })}
            className="accent-[#F59E0B]"
          />
          <span className="font-semibold text-white">Ativar Estantes / Racks (3D &amp; Corte)</span>
        </label>
      </div>

      <div className="p-4 space-y-5">
        {/* Live Engineering Evaluation Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 font-mono tabular-nums">
          <div className="p-3 rounded bg-[#0B0F17] border border-[#1E293B]">
            <span className="font-sans text-[11px] text-[#94A3B8] block">Classificação</span>
            <span className={`text-xs font-bold ${evalRes.isHighPiled ? 'text-[#F59E0B]' : 'text-[#34D399]'}`}>
              {evalRes.isHighPiled ? 'HIGH-PILED' : 'LOW-PILED'}
            </span>
          </div>
          <div className="p-3 rounded bg-[#0B0F17] border border-[#1E293B]">
            <span className="font-sans text-[11px] text-[#94A3B8] block">Cota Defletor (H_inst)</span>
            <span className="text-sm font-bold text-[#38BDF8]">{evalRes.sprinklerDeflectorHeightM.toFixed(2)} m</span>
            <span className="block font-sans text-[10px] text-[#64748B]">Teto − Δh</span>
          </div>
          <div className="p-3 rounded bg-[#0B0F17] border border-[#1E293B]">
            <span className="font-sans text-[11px] text-[#94A3B8] block">Clearance Livre</span>
            <span className={`text-sm font-bold ${evalRes.clearanceOk ? 'text-[#34D399]' : 'text-[#EF4444]'}`}>
              {evalRes.clearanceM.toFixed(2)} m
            </span>
            <span className="block font-sans text-[10px] text-[#64748B]">
              mín. {(evalRes.minRequiredClearanceM * 1000).toFixed(0)} mm
            </span>
          </div>
          <div className="p-3 rounded bg-[#0B0F17] border border-[#1E293B]">
            <span className="font-sans text-[11px] text-[#94A3B8] block">Sistema Recomendado</span>
            <span className="text-xs font-bold text-white">{evalRes.recommendedSystem}</span>
            <span className="block font-sans text-[10px] text-[#64748B]">
              {evalRes.recommendedInRack ? 'Requer In-Rack' : 'Apenas teto'}
            </span>
          </div>
          <div className="p-3 rounded bg-[#0B0F17] border border-[#1E293B]">
            <span className="font-sans text-[11px] text-[#94A3B8] block">Reserva Est. (+Hose)</span>
            <span className="text-sm font-bold text-[#FCD34D]">{evalRes.estimatedWaterReserveM3.toFixed(1)} m³</span>
            <span className="block font-sans text-[10px] text-[#64748B]">
              {evalRes.recommendedHoseStreamGpm} gpm · {evalRes.recommendedDurationMin} min
            </span>
          </div>
        </div>

        {/* Inputs Grid — 4 Compact Engineering Columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* 1. Mercadoria & Embalagem */}
          <div className="p-3 rounded bg-[#0B0F17] border border-[#1E293B] space-y-2.5">
            <div className="font-semibold text-[#38BDF8] uppercase tracking-wider text-[10px]">
              1. Mercadoria &amp; Pallet (Pior Caso)
            </div>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Classificação</span>
              <select
                value={cfg.commodityClass}
                onChange={(e) => setField({ commodityClass: e.target.value as StorageCommodityClass })}
                className="w-full px-2 py-1.5 rounded bg-[#0F1623] border border-[#263142] text-white"
              >
                <option value="CLASSE_I">Classe I</option>
                <option value="CLASSE_II">Classe II</option>
                <option value="CLASSE_III">Classe III</option>
                <option value="CLASSE_IV">Classe IV</option>
                <option value="PLASTICO_A_NAO_EXPANDIDO">Plástico Grupo A (Não Expandido)</option>
                <option value="PLASTICO_A_EXPANDIDO">Plástico Grupo A (Expandido)</option>
                <option value="PLASTICO_B">Plástico Grupo B</option>
                <option value="PLASTICO_C">Plástico Grupo C</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[#94A3B8]">% Plástico</span>
                <input
                  type="number" min={0} max={100} value={cfg.plasticPercent}
                  onChange={(e) => setField({ plasticPercent: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Pallet</span>
                <select
                  value={cfg.palletType}
                  onChange={(e) => setField({ palletType: e.target.value as typeof cfg.palletType })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] text-white"
                >
                  <option value="MADEIRA">Madeira</option>
                  <option value="PLASTICO">Plástico</option>
                  <option value="METAL">Metal</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Embalagem</span>
                <select
                  value={cfg.packaging}
                  onChange={(e) => setField({ packaging: e.target.value as typeof cfg.packaging })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] text-white"
                >
                  <option value="PAPELAO">Papelão</option>
                  <option value="PLASTICO">Plástico</option>
                  <option value="MADEIRA">Madeira</option>
                  <option value="ENCAPSULADO">Encapsulado</option>
                  <option value="MISTA">Mista</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Encapsulamento</span>
                <select
                  value={cfg.encapsulation}
                  onChange={(e) => setField({ encapsulation: e.target.value as typeof cfg.encapsulation })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] text-white"
                >
                  <option value="NONE">Não</option>
                  <option value="PARTIAL">Parcial</option>
                  <option value="FULL">Completo</option>
                </select>
              </label>
            </div>
          </div>

          {/* 2. Alturas & Arranjo */}
          <div className="p-3 rounded bg-[#0B0F17] border border-[#1E293B] space-y-2.5">
            <div className="font-semibold text-[#F59E0B] uppercase tracking-wider text-[10px]">
              2. Alturas &amp; Arranjo do Rack
            </div>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Configuração</span>
              <select
                value={cfg.arrangement}
                onChange={(e) => setField({ arrangement: e.target.value as StorageArrangementType })}
                className="w-full px-2 py-1.5 rounded bg-[#0F1623] border border-[#263142] text-white"
              >
                <option value="SINGLE_ROW_RACK">Single-row rack</option>
                <option value="DOUBLE_ROW_RACK">Double-row rack</option>
                <option value="MULTIPLE_ROW_RACK">Multiple-row rack</option>
                <option value="DRIVE_IN_THROUGH">Drive-in / Drive-through</option>
                <option value="PUSH_BACK_FLOW">Push-back / Pallet flow</option>
                <option value="CANTILEVER">Cantilever</option>
                <option value="PORTABLE_RACK">Portable racks</option>
                <option value="BIN_BOX_SHELF">Bin-box / Shelf storage</option>
                <option value="SOLID_PILED">Solid-piled (pilha sólida)</option>
                <option value="PALLETIZED">Palletized (paletizado)</option>
                <option value="OPEN_TOP_CONTAINERS">Open-top containers</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[#94A3B8]">H_teto (m)</span>
                <input
                  type="number" step="0.1" min={2.5} max={25} value={cfg.ceilingHeightM}
                  onChange={(e) => setField({ ceilingHeightM: Math.max(2.5, Number(e.target.value) || 4) })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Δh Teto−Inst (m)</span>
                <input
                  type="number" step="0.05" min={0.05} max={2.5} value={cfg.installationDropM}
                  onChange={(e) => setField({ installationDropM: Math.max(0.05, Number(e.target.value) || 0.3) })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">H máx. carga (m)</span>
                <input
                  type="number" step="0.1" min={0.5} max={20} value={cfg.maxStorageHeightM}
                  onChange={(e) => setField({ maxStorageHeightM: Number(e.target.value) || 1 })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Nº níveis</span>
                <input
                  type="number" min={1} max={12} value={cfg.tierCount}
                  onChange={(e) => setField({ tierCount: Math.max(1, Number(e.target.value) || 1) })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                />
              </label>
            </div>
          </div>

          {/* 3. Corredores, Flues & Prateleiras */}
          <div className="p-3 rounded bg-[#0B0F17] border border-[#1E293B] space-y-2.5">
            <div className="font-semibold text-[#34D399] uppercase tracking-wider text-[10px]">
              3. Corredores, Flues &amp; Prateleiras
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Corredor Princ. (m)</span>
                <input
                  type="number" step="0.1" min={0.8} value={cfg.mainAisleWidthM}
                  onChange={(e) => setField({ mainAisleWidthM: Number(e.target.value) || 1.2 })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Flue Long. (mm)</span>
                <input
                  type="number" step={25} min={0} value={cfg.longitudinalFlueMm}
                  onChange={(e) => setField({ longitudinalFlueMm: Number(e.target.value) || 0, hasLongitudinalFlue: Number(e.target.value) > 0 })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Flue Transv. (mm)</span>
                <input
                  type="number" step={25} min={0} value={cfg.transverseFlueMm}
                  onChange={(e) => setField({ transverseFlueMm: Number(e.target.value) || 0, hasTransverseFlue: Number(e.target.value) > 0 })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Prof. Rack (m)</span>
                <input
                  type="number" step="0.1" min={0.6} value={cfg.rackDepthM}
                  onChange={(e) => setField({ rackDepthM: Number(e.target.value) || 1.2 })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Prateleira</span>
                <select
                  value={cfg.shelfType}
                  onChange={(e) => setField({ shelfType: e.target.value as 'OPEN' | 'SOLID' })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] text-white"
                >
                  <option value="OPEN">Aberta (Open)</option>
                  <option value="SOLID">Sólida (Solid)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Área sólida (m²)</span>
                <input
                  type="number" step="0.2" min={0} value={cfg.solidShelfAreaM2} disabled={cfg.shelfType === 'OPEN'}
                  onChange={(e) => setField({ solidShelfAreaM2: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white disabled:opacity-40"
                />
              </label>
            </div>
          </div>

          {/* 4. Sistema, In-Rack & Hidráulica */}
          <div className="p-3 rounded bg-[#0B0F17] border border-[#1E293B] space-y-2.5">
            <div className="font-semibold text-[#F87171] uppercase tracking-wider text-[10px]">
              4. Sistema, In-Rack &amp; Água
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Proteção</span>
                <select
                  value={cfg.protectionSystem}
                  onChange={(e) => setField({ protectionSystem: e.target.value as typeof cfg.protectionSystem })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] text-white"
                >
                  <option value="ESFR">ESFR</option>
                  <option value="CMSA">CMSA</option>
                  <option value="CMDA">CMDA</option>
                  <option value="CMDA_IN_RACK">CMDA + In-Rack</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Tipo Rede</span>
                <select
                  value={cfg.pipeSystemType}
                  onChange={(e) => setField({ pipeSystemType: e.target.value as typeof cfg.pipeSystemType })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] text-white"
                >
                  <option value="WET">Molhada (Wet)</option>
                  <option value="DRY">Seca (Dry)</option>
                  <option value="PREACTION">Pré-Ação</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Hose (gpm)</span>
                <select
                  value={cfg.hoseStreamGpm}
                  onChange={(e) => setField({ hoseStreamGpm: Number(e.target.value) })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                >
                  <option value={100}>100 gpm</option>
                  <option value={250}>250 gpm</option>
                  <option value={500}>500 gpm</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#94A3B8]">Duração (min)</span>
                <select
                  value={cfg.durationMin}
                  onChange={(e) => setField({ durationMin: Number(e.target.value) })}
                  className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] font-mono text-white"
                >
                  <option value={60}>60 min</option>
                  <option value={90}>90 min</option>
                  <option value={120}>120 min</option>
                </select>
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Materiais especiais / AHJ</span>
              <input
                type="text"
                placeholder="Ex.: pneus, aerossóis, bobinas..."
                value={cfg.specialCommodities}
                onChange={(e) => setField({ specialCommodities: e.target.value })}
                className="w-full px-2 py-1 rounded bg-[#0F1623] border border-[#263142] text-white placeholder:text-[#475569]"
              />
            </label>
          </div>
        </div>

        {/* Warnings & Recommendations */}
        {(evalRes.warnings.length > 0 || evalRes.notes.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {evalRes.warnings.length > 0 && (
              <div className="p-3 rounded bg-[#451A03]/30 border border-[#F59E0B]/40 space-y-1 text-[#FDE68A]">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24]" />
                  Alertas Técnicos NFPA 13 ({evalRes.warnings.length})
                </div>
                {evalRes.warnings.map((w, i) => (
                  <div key={i} className="text-[11px] leading-snug">• {w}</div>
                ))}
              </div>
            )}
            <div className="p-3 rounded bg-[#064E3B]/20 border border-[#10B981]/35 space-y-1 text-[#A7F3D0]">
              <div className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" />
                Síntese Geométrica e Hidráulica
              </div>
              {evalRes.notes.map((n, i) => (
                <div key={i} className="text-[11px] leading-snug">• {n}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
