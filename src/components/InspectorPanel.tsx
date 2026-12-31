import React from 'react';
import { Eye, EyeOff, Lock, Unlock, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { getAvailableDns, HAZARD_DESIGN_CRITERIA, PIPE_MATERIALS } from '../engines/catalog';
import type { HazardClass, PipeMaterialId, SprinklerOrientation } from '../types/projectModel';

export const InspectorPanel: React.FC = () => {
  const {
    project,
    selected,
    updateSprinkler,
    updatePipe,
    updateZone,
    updateArchElement,
    deleteSelected,
    toggleLayerVisibility,
    toggleLayerLock,
  } = useProjectStore();

  const selSpr = selected?.kind === 'SPRINKLER' ? project.sprinklers.find((s) => s.id === selected.id) : undefined;
  const selPipe = selected?.kind === 'PIPE' ? project.pipes.find((p) => p.id === selected.id) : undefined;
  const selArch = selected?.kind === 'ARCH' ? project.archElements.find((a) => a.id === selected.id) : undefined;
  const selZone = selected?.kind === 'ZONE' ? project.zones.find((z) => z.id === selected.id) : undefined;

  const pipeHydro = selPipe && project.hydraulicResultsValid ? project.hydraulicResults?.pipeResults[selPipe.id] : undefined;
  const sprNode = selSpr ? project.nodes.find((n) => n.sprinklerId === selSpr.id) : undefined;
  const sprHydro = sprNode && project.hydraulicResultsValid ? project.hydraulicResults?.nodeResults[sprNode.id] : undefined;

  return (
    <aside className="w-72 shrink-0 flex flex-col bg-[#0F1623] border-l border-[#1E293B] overflow-y-auto">
      {/* Properties section */}
      <div className="p-3.5 border-b border-[#1E293B]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold text-[#E6ECF4]">Propriedades</h3>
          {selected && (
            <button
              onClick={deleteSelected}
              className="flex items-center gap-1 text-[11px] text-[#F87171] hover:text-white cursor-pointer"
              title="Remover elemento selecionado"
            >
              <Trash2 className="w-3 h-3" /> Remover
            </button>
          )}
        </div>

        {!selected && (
          <p className="text-xs text-[#64748B] leading-relaxed">
            Selecione um sprinkler, tubagem, viga ou pilar no desenho 2D/3D para inspecionar e editar parâmetros.
          </p>
        )}

        {selSpr && (
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between text-[#94A3B8]">
              <span>Tag</span>
              <span className="font-mono text-white font-semibold">{selSpr.tag}</span>
            </div>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Orientação</span>
              <select
                value={selSpr.orientation}
                onChange={(e) => updateSprinkler(selSpr.id, { orientation: e.target.value as SprinklerOrientation })}
                className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
              >
                <option value="PENDENT">Pendent</option>
                <option value="UPRIGHT">Upright</option>
                <option value="SIDEWALL">Sidewall</option>
                <option value="ESFR">ESFR</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Fator K (métrico L/min/√bar)</span>
              <select
                value={selSpr.kFactorMetric}
                onChange={(e) => updateSprinkler(selSpr.id, { kFactorMetric: Number(e.target.value) })}
                className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white font-mono"
              >
                {[57, 80, 115, 160, 200, 240].map((k) => (
                  <option key={k} value={k}>K{k}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[#94A3B8]">X (m)</span>
                <input type="number" step="0.1" value={selSpr.x} onChange={(e) => updateSprinkler(selSpr.id, { x: Number(e.target.value) })} className="w-full px-2 py-1 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
              </label>
              <label className="block space-y-1">
                <span className="text-[#94A3B8]">Y (m)</span>
                <input type="number" step="0.1" value={selSpr.y} onChange={(e) => updateSprinkler(selSpr.id, { y: Number(e.target.value) })} className="w-full px-2 py-1 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Cota Z absoluta (m)</span>
              <input type="number" step="0.05" value={selSpr.elevation} onChange={(e) => updateSprinkler(selSpr.id, { elevation: Number(e.target.value) })} className="w-full px-2 py-1 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={selSpr.activeInRemoteArea}
                onChange={(e) => updateSprinkler(selSpr.id, { activeInRemoteArea: e.target.checked })}
                className="accent-[#EF4444]"
              />
              <span className="text-[#CBD5E1]">Ativo na área remota de cálculo</span>
            </label>
            {sprHydro && (
              <div className="pt-2 mt-2 border-t border-[#1E293B] space-y-1 font-mono tabular-nums text-[11px]">
                <div className="flex justify-between"><span className="text-[#94A3B8]">Pressão calc.</span><span className="text-[#38BDF8]">{sprHydro.pressureBar.toFixed(2)} bar</span></div>
                <div className="flex justify-between"><span className="text-[#94A3B8]">Caudal calc.</span><span className="text-white">{sprHydro.sprinklerFlowLmin.toFixed(1)} L/min</span></div>
              </div>
            )}
          </div>
        )}

        {selPipe && (
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between text-[#94A3B8]">
              <span>Trecho</span>
              <span className="font-mono text-white font-semibold">{selPipe.tag} · {selPipe.role}</span>
            </div>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Material</span>
              <select
                value={selPipe.material}
                onChange={(e) => updatePipe(selPipe.id, { material: e.target.value as PipeMaterialId })}
                className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
              >
                {Object.values(PIPE_MATERIALS).map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Diâmetro Nominal (DN)</span>
              <select
                value={selPipe.nominalDiameterMm}
                onChange={(e) => updatePipe(selPipe.id, { nominalDiameterMm: Number(e.target.value) })}
                className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white font-mono"
              >
                {getAvailableDns(selPipe.material).map((dn) => (
                  <option key={dn} value={dn}>DN{dn}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2 font-mono text-[11px] pt-1">
              <div><span className="text-[#64748B] block">D. interno</span><span className="text-white">{selPipe.internalDiameterMm.toFixed(1)} mm</span></div>
              <div><span className="text-[#64748B] block">Comp. geom.</span><span className="text-white">{selPipe.lengthM.toFixed(2)} m</span></div>
              <div><span className="text-[#64748B] block">Comp. equiv.</span><span className="text-white">{selPipe.equivalentLengthM.toFixed(2)} m</span></div>
              <div><span className="text-[#64748B] block">C (H-W)</span><span className="text-white">{selPipe.cFactor}</span></div>
            </div>
            {pipeHydro && (
              <div className="pt-2 mt-2 border-t border-[#1E293B] space-y-1 font-mono tabular-nums text-[11px]">
                <div className="flex justify-between"><span className="text-[#94A3B8]">Caudal</span><span className="text-white">{Math.abs(pipeHydro.flowLmin).toFixed(1)} L/min</span></div>
                <div className="flex justify-between"><span className="text-[#94A3B8]">Velocidade</span><span className={pipeHydro.velocityMs > project.metadata.maxVelocityMs ? 'text-[#F87171]' : 'text-[#34D399]'}>{pipeHydro.velocityMs.toFixed(2)} m/s</span></div>
                <div className="flex justify-between"><span className="text-[#94A3B8]">Perda ΔP</span><span className="text-[#38BDF8]">{pipeHydro.frictionLossBar.toFixed(3)} bar</span></div>
                <div className="flex justify-between"><span className="text-[#94A3B8]">Reynolds</span><span className="text-[#CBD5E1]">{Math.round(pipeHydro.reynoldsNumber).toLocaleString()}</span></div>
              </div>
            )}
          </div>
        )}

        {selArch && (
          <div className="space-y-2.5 text-xs">
            <div className="font-medium text-white">{selArch.name} ({selArch.type})</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[#94A3B8]">Largura (m)</span>
                <input type="number" step="0.05" value={selArch.width} onChange={(e) => updateArchElement(selArch.id, { width: Number(e.target.value) })} className="w-full px-2 py-1 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
              </label>
              <label className="block space-y-1">
                <span className="text-[#94A3B8]">Altura (m)</span>
                <input type="number" step="0.05" value={selArch.height} onChange={(e) => updateArchElement(selArch.id, { height: Number(e.target.value) })} className="w-full px-2 py-1 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Base rel. ao piso (m)</span>
              <input type="number" step="0.05" value={selArch.elevationBase} onChange={(e) => updateArchElement(selArch.id, { elevationBase: Number(e.target.value) })} className="w-full px-2 py-1 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
          </div>
        )}

        {selZone && (
          <div className="space-y-2.5 text-xs">
            <div className="font-medium text-white">{selZone.name}</div>
            <label className="block space-y-1">
              <span className="text-[#94A3B8]">Classificação de risco</span>
              <select
                value={selZone.hazardClass}
                onChange={(e) => updateZone(selZone.id, { hazardClass: e.target.value as HazardClass })}
                className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
              >
                {Object.entries(HAZARD_DESIGN_CRITERIA).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </label>
            <div className="font-mono text-[11px] text-[#94A3B8] space-y-1">
              <div className="flex justify-between"><span>Área</span><span className="text-white">{selZone.areaM2.toFixed(1)} m²</span></div>
              <div className="flex justify-between"><span>Densidade</span><span className="text-white">{selZone.designDensityMmMin} mm/min</span></div>
            </div>
          </div>
        )}
      </div>

      {/* Layers Manager */}
      <div className="p-3.5">
        <h3 className="text-xs font-semibold text-[#E6ECF4] mb-2.5">Layers do Desenho</h3>
        <div className="space-y-1">
          {project.layers.map((layer) => (
            <div
              key={layer.id}
              className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-[#162032] text-[11px]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: layer.color }} />
                <span className={`truncate ${layer.visible ? 'text-[#CBD5E1]' : 'text-[#64748B] line-through'}`}>
                  {layer.name}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => toggleLayerVisibility(layer.id)}
                  className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
                  title={layer.visible ? 'Ocultar layer' : 'Mostrar layer'}
                >
                  {layer.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </button>
                <button
                  onClick={() => toggleLayerLock(layer.id)}
                  className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
                  title={layer.locked ? 'Desbloquear layer' : 'Bloquear layer'}
                >
                  {layer.locked ? <Lock className="w-3 h-3 text-[#F59E0B]" /> : <Unlock className="w-3 h-3" />}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};
