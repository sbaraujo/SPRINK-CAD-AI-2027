import React, { useMemo, useState } from 'react';
import { Download, Wrench, AlertOctagon, CheckCircle2, Box, RefreshCw } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { detectInterferences } from '../engines/interferenceEngine';
import { boqToCsv, boqToExcelSpreadsheet, generateFabricationSpools, generateProjectBoq, spoolsToCsv } from '../engines/materialsEngine';
import { triggerFileDownload } from '../engines/cadIoEngine';

export const ClashDetectionView: React.FC = () => {
  const { project, resolveClash, resolveAllCriticalClashes, setActiveTab } = useProjectStore();
  const clashes = useMemo(() => detectInterferences(project), [project]);
  const criticalCount = clashes.filter((c) => c.severity === 'CRITICA').length;

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Deteção de Interferências 3D (Tubagens × Estrutura)</h2>
          <p className="text-xs text-[#94A3B8]">
            Análise AABB 3D contínua em todos os pavimentos. Aplicar um desvio atualiza as cotas no modelo e invalida o cálculo hidráulico anterior.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('BIM3D')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] text-xs text-white hover:bg-[#334155] cursor-pointer"
          >
            <Box className="w-3.5 h-3.5" /> Ver no BIM 3D
          </button>
          {criticalCount > 0 && (
            <button
              onClick={() => resolveAllCriticalClashes(clashes)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" /> Desviar {criticalCount} Crítica(s)
            </button>
          )}
        </div>
      </div>

      {clashes.length === 0 ? (
        <div className="p-10 rounded-lg bg-[#0F1623] border border-[#1E293B] text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-[#34D399] mx-auto" />
          <div className="text-sm font-semibold text-white">Sem interferências detetadas</div>
          <p className="text-xs text-[#94A3B8]">Todas as tubagens mantêm folga segura face a vigas, pilares e obstáculos registados.</p>
        </div>
      ) : (
        <div className="rounded-lg bg-[#0F1623] border border-[#1E293B] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
              <tr>
                <th className="px-3 py-2.5 font-medium">Severidade</th>
                <th className="px-3 py-2.5 font-medium">Tubagem</th>
                <th className="px-3 py-2.5 font-medium">Elemento</th>
                <th className="px-3 py-2.5 font-medium">Folga</th>
                <th className="px-3 py-2.5 font-medium">Coordenadas (m)</th>
                <th className="px-3 py-2.5 font-medium">Solução Proposta</th>
                <th className="px-3 py-2.5 font-medium">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]">
              {clashes.map((c) => (
                <tr key={c.id}>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span className={`inline-flex items-center gap-1 font-medium ${c.severity === 'CRITICA' ? 'text-[#F87171]' : c.severity === 'MEDIA' ? 'text-[#F59E0B]' : 'text-[#94A3B8]'}`}>
                      <AlertOctagon className="w-3.5 h-3.5" /> {c.severity}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-white">{c.pipeTag}</td>
                  <td className="px-3 py-2.5 text-[#CBD5E1]">{c.elementName} <span className="text-[#64748B]">({c.elementType})</span></td>
                  <td className="px-3 py-2.5 font-mono text-[#CBD5E1]">{c.clearanceMm} mm</td>
                  <td className="px-3 py-2.5 font-mono text-[#94A3B8]">{c.location.x}, {c.location.y}, {c.location.z}</td>
                  <td className="px-3 py-2.5 font-mono text-[#38BDF8]">ΔZ {c.proposedElevationOffsetM.toFixed(2)} m</td>
                  <td className="px-3 py-2.5">
                    <button
                      onClick={() => resolveClash(c)}
                      className="px-2.5 py-1 rounded bg-[#1E293B] text-[11px] text-white hover:bg-[#2563EB] whitespace-nowrap cursor-pointer"
                    >
                      Aplicar desvio
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const MaterialsBoqView: React.FC = () => {
  const { project, updateMetadata, fetchLiveEurBrlRate } = useProjectStore();
  const [fxLoading, setFxLoading] = useState(false);
  const boq = useMemo(() => generateProjectBoq(project), [project]);
  const spools = useMemo(() => generateFabricationSpools(project), [project]);

  const handleRefreshFx = async () => {
    setFxLoading(true);
    try {
      await fetchLiveEurBrlRate();
    } finally {
      setFxLoading(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Quantificação, BOQ e Orçamento Estimado</h2>
          <p className="text-xs text-[#94A3B8]">
            Preços de referência configuráveis ({boq.priceDate}).{' '}
            {boq.currency === 'BRL' && (
              <span className="font-mono text-[#38BDF8]">
                Câmbio: 1 EUR = R$ {boq.fxRateApplied.toFixed(4)} ({boq.fxRateSource})
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={project.metadata.currency}
            onChange={(e) => updateMetadata({ currency: e.target.value as 'EUR' | 'BRL' | 'USD' })}
            className="px-2.5 py-1.5 rounded bg-[#0F1623] border border-[#263142] text-xs font-mono text-white cursor-pointer"
          >
            <option value="EUR">EUR (€)</option>
            <option value="BRL">BRL (R$)</option>
            <option value="USD">USD ($)</option>
          </select>
          {project.metadata.currency === 'BRL' && (
            <>
              <input
                type="number"
                step="0.01"
                min="1"
                max="20"
                title="Taxa EUR → BRL manual (R$ por 1 EUR)"
                value={project.metadata.eurToBrlRate ?? boq.fxRateApplied}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    updateMetadata({ eurToBrlRate: val, fxRateSource: 'Taxa manual do engenheiro' });
                  }
                }}
                className="w-20 px-2 py-1.5 rounded bg-[#0F1623] border border-[#263142] text-xs font-mono text-white"
              />
              <button
                onClick={handleRefreshFx}
                disabled={fxLoading}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#064E3B]/70 border border-[#10B981]/50 text-xs font-medium text-[#A7F3D0] hover:bg-[#065F46] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fxLoading ? 'animate-spin' : ''}`} />
                {fxLoading ? 'Atualizando...' : 'Atualizar Câmbio do Dia (R$)'}
              </button>
            </>
          )}
          <button
            onClick={() => triggerFileDownload(`${project.metadata.code}_BOQ.csv`, boqToCsv(boq), 'text/csv;charset=utf-8')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] text-xs font-medium text-white hover:bg-[#334155] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            onClick={() =>
              triggerFileDownload(
                `${project.metadata.code}_BOQ_Corte6m.xls`,
                boqToExcelSpreadsheet(boq, project.metadata.name),
                'application/vnd.ms-excel'
              )
            }
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Excel (.xls)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Comprimento Total Tubagens</span>
          <span className="text-lg text-white">{boq.totalPipeLengthM.toFixed(1)} m</span>
        </div>
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Peso Aproximado</span>
          <span className="text-lg text-white">{boq.totalPipeWeightKg.toFixed(0)} kg</span>
        </div>
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Materiais + Desp. ({project.metadata.wasteFactorPct}%)</span>
          <span className="text-lg text-[#38BDF8]">{boq.materialSubtotal.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} {boq.currency}</span>
        </div>
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Total c/ Mão de Obra ({project.metadata.laborCostPct}%)</span>
          <span className="text-lg text-[#34D399]">{boq.totalEstimate.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} {boq.currency}</span>
        </div>
      </div>

      <div className="rounded-lg bg-[#0F1623] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
            <tr>
              <th className="px-3 py-2.5 font-medium">Categoria</th>
              <th className="px-3 py-2.5 font-medium">Descrição</th>
              <th className="px-3 py-2.5 font-medium text-right">Qtd Líq.</th>
              <th className="px-3 py-2.5 font-medium text-right">Desp. %</th>
              <th className="px-3 py-2.5 font-medium text-right">Qtd Total</th>
              <th className="px-3 py-2.5 font-medium text-right">P. Unit. ({boq.currency})</th>
              <th className="px-3 py-2.5 font-medium text-right">Subtotal ({boq.currency})</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B] font-mono tabular-nums">
            {boq.items.map((it) => (
              <tr key={it.code} className="hover:bg-[#162032]">
                <td className="px-3 py-2 text-[#94A3B8] font-sans text-[11px]">{it.category}</td>
                <td className="px-3 py-2 text-white font-sans">{it.description}</td>
                <td className="px-3 py-2 text-right text-[#CBD5E1]">{it.quantityNet} {it.unit}</td>
                <td className="px-3 py-2 text-right text-[#64748B]">{it.wastePct}%</td>
                <td className="px-3 py-2 text-right text-white">{it.quantityTotal} {it.unit}</td>
                <td className="px-3 py-2 text-right text-[#CBD5E1]">{it.unitPrice.toFixed(2)}</td>
                <td className="px-3 py-2 text-right text-[#38BDF8]">{it.subtotal.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Optimized 6.0 m Pipe Bar Cut-List (Stocklisting FFD) */}
      <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <h3 className="font-semibold text-white">Plano de Corte Otimizado — Barras Comerciais de 6,0 m (Stocklisting FFD)</h3>
            <p className="text-[#94A3B8]">
              Suportes: <span className="font-mono text-white">{boq.totalHangers} un</span> · Contraventamentos sísmicos (≥DN65): <span className="font-mono text-white">{boq.seismicBracesCount} un</span> · Risers: <span className="font-mono text-white">{boq.riserLengthM.toFixed(1)} m</span> · Drops: <span className="font-mono text-white">{boq.dropCount} un</span>
            </p>
          </div>
          <div className="font-mono text-[11px] text-[#38BDF8]">
            {boq.totalBars6m} barra(s) · Sobra: {boq.totalScrapM.toFixed(2)} m ({boq.scrapPct.toFixed(1)}%)
          </div>
        </div>
        {boq.optimizedBars6m.length > 0 ? (
          <div className="rounded bg-[#0B0F17] border border-[#1E293B] overflow-x-auto">
            <table className="w-full text-left text-[11px] font-mono tabular-nums">
              <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                <tr>
                  <th className="px-3 py-2 font-medium font-sans">Material</th>
                  <th className="px-3 py-2 font-medium">DN</th>
                  <th className="px-3 py-2 font-medium text-right">Barras 6 m</th>
                  <th className="px-3 py-2 font-medium text-right">Comp. Útil</th>
                  <th className="px-3 py-2 font-medium text-right">Sobra (m)</th>
                  <th className="px-3 py-2 font-medium text-right">Perda %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {boq.optimizedBars6m.map((p) => (
                  <tr key={`${p.material}-${p.dn}`}>
                    <td className="px-3 py-1.5 font-sans text-white">{p.material}</td>
                    <td className="px-3 py-1.5 text-[#38BDF8]">DN{p.dn}</td>
                    <td className="px-3 py-1.5 text-right text-white">{p.barsNeeded}</td>
                    <td className="px-3 py-1.5 text-right text-[#CBD5E1]">{p.totalUsedM.toFixed(2)} m</td>
                    <td className="px-3 py-1.5 text-right text-[#94A3B8]">{p.totalScrapM.toFixed(2)} m</td>
                    <td className={`px-3 py-1.5 text-right ${p.scrapPct <= 10 ? 'text-[#34D399]' : 'text-[#F59E0B]'}`}>{p.scrapPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-[#64748B]">Sem tubagens para otimizar corte em barras de 6 m.</p>
        )}
      </div>

      {/* Fabrication Spools & Bundles */}
      <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <h3 className="font-semibold text-white">Spools e Fabricação (Etiquetas / Bundles)</h3>
            <p className="text-[#94A3B8]">
              Agrupamento por piso, função, material e DN (máx. 6 trechos ou 12,0 m por spool):{' '}
              <span className="font-mono text-white">{spools.length} spool(s)</span>
            </p>
          </div>
          {spools.length > 0 && (
            <button
              onClick={() => triggerFileDownload(`${project.metadata.code}_SPOOLS.csv`, spoolsToCsv(spools), 'text/csv;charset=utf-8')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] text-xs font-medium text-[#38BDF8] hover:bg-[#334155] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Exportar Spools CSV
            </button>
          )}
        </div>
        {spools.length > 0 ? (
          <div className="rounded bg-[#0B0F17] border border-[#1E293B] overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-left text-[11px] font-mono tabular-nums">
              <thead className="bg-[#111824] text-[#94A3B8] sticky top-0 border-b border-[#1E293B]">
                <tr>
                  <th className="px-3 py-2 font-medium">Spool</th>
                  <th className="px-3 py-2 font-medium">Bundle</th>
                  <th className="px-3 py-2 font-medium">Piso</th>
                  <th className="px-3 py-2 font-medium">Função</th>
                  <th className="px-3 py-2 font-medium">DN</th>
                  <th className="px-3 py-2 font-medium text-right">Pç</th>
                  <th className="px-3 py-2 font-medium text-right">Comp.</th>
                  <th className="px-3 py-2 font-medium text-right">Peso</th>
                  <th className="px-3 py-2 font-medium text-right">Conex.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {spools.map((sp) => (
                  <tr key={sp.spoolId}>
                    <td className="px-3 py-1.5 text-white">{sp.spoolId}</td>
                    <td className="px-3 py-1.5 text-[#94A3B8]">{sp.bundleCode}</td>
                    <td className="px-3 py-1.5 text-[#CBD5E1]">{sp.floorCode}</td>
                    <td className="px-3 py-1.5 text-[#94A3B8]">{sp.role}</td>
                    <td className="px-3 py-1.5 text-[#38BDF8]">DN{sp.dnMm}</td>
                    <td className="px-3 py-1.5 text-right text-white">{sp.segmentCount}</td>
                    <td className="px-3 py-1.5 text-right text-[#CBD5E1]">{sp.totalLengthM.toFixed(2)} m</td>
                    <td className="px-3 py-1.5 text-right text-[#CBD5E1]">{sp.weightKg.toFixed(1)} kg</td>
                    <td className="px-3 py-1.5 text-right text-[#94A3B8]">{sp.fittingsCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-[#64748B]">Sem tubagens para gerar spools de fabricação.</p>
        )}
      </div>
    </div>
  );
};
