import React, { useMemo, useState } from 'react';
import {
  FileUp,
  Layers,
  Plus,
  Copy,
  Download,
  Upload,
  FileText,
  History,
  RotateCcw,
  Sparkles,
  GitBranch,
  AlertTriangle,
  SlidersHorizontal,
  CheckCircle2,
  Ruler,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { analyzeRemoteArea, analyzeZoneCoverage } from '../engines/sprinklerLayout';
import { findDisconnectedComponents } from '../engines/hydraulicEngine';
import { HAZARD_DESIGN_CRITERIA, PIPE_MATERIALS } from '../engines/catalog';
import {
  exportFloorToDxf,
  generateExecutiveMemorialPdf,
  generateIllustratedManualPdf,
  generateTechnicalPdfReport,
  importDxfText,
  triggerFileDownload,
  validateImportFile,
} from '../engines/cadIoEngine';
import { SYSTEM_AUDIT_INVENTORY } from '../engines/normativeLibrary';
import {
  countNonOrthogonalPipes,
  DEFAULT_NFPA13_SIZING_OPTIONS,
  type Nfpa13SizingMode,
  type Nfpa13SizingOptions,
} from '../engines/pipeRouting';
import { createId } from '../engines/geometry';
import type { NetworkTopologyType, PipeMaterialId, RoofType, SprinklerOrientation } from '../types/projectModel';
import { StorageRackConfigurator } from './StorageRackConfigurator';

export const ProjectOverviewView: React.FC = () => {
  const { project, updateMetadata, startBlankProject, loadTemplate, setActiveTab } = useProjectStore();
  const h = project.hydraulicResults;

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">{project.metadata.name}</h2>
          <p className="text-xs text-[#94A3B8]">
            {project.metadata.code} · Rev. {project.metadata.revision} · {project.metadata.standard} · {project.metadata.company}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={startBlankProject} className="px-3 py-1.5 rounded bg-[#2563EB] text-xs font-medium text-white hover:bg-[#1D4ED8] cursor-pointer">
            Novo Projeto (Planta CAD)
          </button>
          <button onClick={() => loadTemplate('MULTIFLOOR')} className="px-3 py-1.5 rounded bg-[#1E293B] text-xs text-white hover:bg-[#334155] cursor-pointer">
            Exemplo Multipiso (Grid/Tree)
          </button>
          <button onClick={() => loadTemplate('LOOP')} className="px-3 py-1.5 rounded bg-[#1E293B] text-xs text-white hover:bg-[#334155] cursor-pointer">
            Exemplo Armazém (Loop)
          </button>
          <button onClick={() => loadTemplate('TOWER_PODIUM')} className="px-3 py-1.5 rounded bg-[#3B0764] border border-[#7E22CE] text-xs text-[#F3E8FF] hover:bg-[#581C87] cursor-pointer">
            Exemplo Torre sobre Shopping (Plantas Dif.)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Pavimentos / Zonas</span>
          <span className="text-xl text-white">{project.floors.length} / {project.zones.length}</span>
        </div>
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Sprinklers / Tubagens</span>
          <span className="text-xl text-white">{project.sprinklers.length} / {project.pipes.length}</span>
        </div>
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Procura Hidráulica</span>
          <span className="text-xl text-[#38BDF8]">{h ? `${h.totalDemandLmin.toFixed(0)} L/min` : '—'}</span>
        </div>
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B]">
          <span className="font-sans text-[#94A3B8] block">Estado do Modelo</span>
          <span className={`text-sm font-sans font-semibold ${project.hydraulicResultsValid ? 'text-[#34D399]' : 'text-[#F59E0B]'}`}>
            {project.hydraulicResultsValid ? `Cálculo Atualizado (Rev.${project.modelRevision})` : 'Cálculo Pendente'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3 text-xs">
          <h3 className="font-semibold text-white">Identificação e Critérios do Projeto</h3>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Nome do Projeto</span>
              <input value={project.metadata.name} onChange={(e) => updateMetadata({ name: e.target.value })} className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Código</span>
              <input value={project.metadata.code} onChange={(e) => updateMetadata({ code: e.target.value })} className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Cliente</span>
              <input value={project.metadata.client} onChange={(e) => updateMetadata({ client: e.target.value })} className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Empresa</span>
              <input value={project.metadata.company} onChange={(e) => updateMetadata({ company: e.target.value })} className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Responsável Técnico</span>
              <input value={project.metadata.engineerName} onChange={(e) => updateMetadata({ engineerName: e.target.value })} className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Cédula / Registo</span>
              <input value={project.metadata.engineerLicense} onChange={(e) => updateMetadata({ engineerLicense: e.target.value })} className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Pressão Mín. Sprinkler (bar)</span>
              <input type="number" step="0.1" value={project.metadata.minSprinklerPressureBar} onChange={(e) => updateMetadata({ minSprinklerPressureBar: Number(e.target.value) }, true)} className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Velocidade Máx. (m/s)</span>
              <input type="number" step="0.2" value={project.metadata.maxVelocityMs} onChange={(e) => updateMetadata({ maxVelocityMs: Number(e.target.value) }, true)} className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3 text-xs">
          <h3 className="font-semibold text-white">Atalhos de Fluxo de Engenharia</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {([
              ['CAD', 'Abrir Editor CAD 2D'],
              ['SPRINKLERS', 'Distribuição de Sprinklers'],
              ['HIDRANTES', 'Hidrantes + Cálculo Combinado'],
              ['TUBAGENS', 'Traçado & Auto Size NFPA 13'],
              ['HIDRAULICA', 'Cálculo Hidráulico Duplo'],
              ['BOMBAS', 'VGA + Casa de Bombas (2M+J)'],
              ['BIM3D', 'Visualizador BIM 3D / IFC'],
              ['MATERIAIS', 'BOQ & Câmbio BRL (R$)'],
              ['RELATORIOS', 'PDF Executivo & DXF CAD'],
            ] as const).map(([tab, label]) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className="px-3 py-2.5 rounded bg-[#111824] border border-[#1E293B] text-left text-[#CBD5E1] hover:border-[#2563EB] hover:text-white transition-colors cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const ArchitectureImportView: React.FC = () => {
  const {
    project,
    activeFloorId,
    setFloorUnderlay,
    importArchElements,
    scaleFloorArchElements,
    loadTemplate,
    setActiveTool,
    setActiveTab,
    setToast,
  } = useProjectStore();
  const [dxfUnitFactor, setDxfUnitFactor] = useState<number>(1);
  const [customScale, setCustomScale] = useState<string>('1');
  const floor = project.floors.find((f) => f.id === activeFloorId) ?? project.floors[0];
  const underlay = floor?.underlay;
  const floorArch = project.archElements.filter((a) => a.floorId === activeFloorId);

  const boundsSummary = useMemo(() => {
    if (floorArch.length === 0) return null;
    const xs = floorArch.flatMap((a) => [a.x1, a.x2]);
    const ys = floorArch.flatMap((a) => [a.y1, a.y2]);
    return {
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
  }, [floorArch]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onload = () => {
        setFloorUnderlay(activeFloorId, {
          id: createId('UND'),
          fileName: file.name,
          dataUrl,
          widthPx: img.width,
          heightPx: img.height,
          scaleMetersPerPx: 24 / Math.max(100, img.width),
          offsetX: 0,
          offsetY: 0,
          rotationDeg: 0,
          opacity: 0.45,
          calibrated: false,
        });
        setToast({ text: `Planta "${file.name}" carregada. Calibre a escala com 2 pontos no CAD.`, tone: 'info' });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDxfUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const check = validateImportFile(text, 'DXF');
      if (!check.valid) {
        setToast({ text: check.error ?? 'Ficheiro DXF inválido.', tone: 'error' });
        return;
      }
      const els = importDxfText(text, activeFloorId, dxfUnitFactor);
      if (els.length === 0) {
        setToast({ text: 'Nenhuma entidade LINE ou LWPOLYLINE encontrada no DXF.', tone: 'warning' });
        return;
      }
      importArchElements(els);
      setToast({ text: `${els.length} segmentos DXF importados (fator ${dxfUnitFactor}×). Confirme a escala no CAD.`, tone: 'success' });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const startCalibration = () => {
    setActiveTool('CALIBRATE');
    setActiveTab('CAD');
  };

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Arquitetura, Importação de Planta CAD e Escala</h2>
          <p className="text-xs text-[#94A3B8]">
            Comece sem exemplo importando uma planta vetorial (DXF) ou imagem base (PNG/JPEG) no pavimento ativo ({floor?.name}) e calibre a escala real antes de lançar sprinklers e tubagens.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('CAD')}
            className="px-3 py-1.5 rounded bg-[#1E293B] text-xs text-white hover:bg-[#334155] cursor-pointer"
          >
            Abrir CAD 2D
          </button>
          <button
            onClick={() => loadTemplate('MULTIFLOOR')}
            className="px-3 py-1.5 rounded bg-[#111824] border border-[#263142] text-xs text-[#94A3B8] hover:text-white hover:border-[#334155] cursor-pointer"
          >
            Carregar Exemplo Opcional
          </button>
        </div>
      </div>

      {/* Step guide */}
      {!underlay && floorArch.length === 0 && (
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="space-y-1">
            <span className="font-mono text-[#38BDF8]">01 · Importar</span>
            <p className="text-[#CBD5E1]">Carregue o ficheiro DXF (LINE / LWPOLYLINE) ou imagem PNG/JPEG da planta arquitetónica.</p>
          </div>
          <div className="space-y-1">
            <span className="font-mono text-[#38BDF8]">02 · Escalar</span>
            <p className="text-[#CBD5E1]">Converta a unidade de origem (m/cm/mm) ou calibre clicando em 2 pontos de distância conhecida no CAD.</p>
          </div>
          <div className="space-y-1">
            <span className="font-mono text-[#38BDF8]">03 · Projetar e Dimensionar</span>
            <p className="text-[#CBD5E1]">Defina a zona de risco, gere sprinklers, trace a rede e execute o dimensionamento automático NFPA 13.</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <label className="p-6 rounded-lg bg-[#0F1623] border border-dashed border-[#334155] hover:border-[#2563EB] flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors">
          <FileUp className="w-6 h-6 text-[#38BDF8]" />
          <span className="text-sm font-medium text-white">Importar Planta Base (PNG / JPEG)</span>
          <span className="text-xs text-[#64748B]">Fundo calibrável por 2 pontos no editor CAD 2D</span>
          <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
        </label>

        <div className="p-5 rounded-lg bg-[#0F1623] border border-dashed border-[#334155] hover:border-[#10B981] flex flex-col items-center justify-center gap-3 transition-colors">
          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            <span>Unidade do DXF:</span>
            <select
              value={dxfUnitFactor}
              onChange={(e) => setDxfUnitFactor(Number(e.target.value))}
              className="px-2 py-1 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white"
            >
              <option value={1}>Metros (1:1)</option>
              <option value={0.01}>Centímetros (×0.01)</option>
              <option value={0.001}>Milímetros (×0.001)</option>
            </select>
          </div>
          <label className="flex flex-col items-center gap-1.5 cursor-pointer">
            <Upload className="w-6 h-6 text-[#10B981]" />
            <span className="text-sm font-medium text-white">Importar Geometria Vetorial (DXF)</span>
            <span className="text-xs text-[#64748B]">Extrai paredes, vigas e portas (LINE / LWPOLYLINE)</span>
            <input type="file" accept=".dxf,.txt" onChange={handleDxfUpload} className="hidden" />
          </label>
        </div>
      </div>

      {/* Raster underlay calibration panel */}
      {underlay && (
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-white font-semibold">{underlay.fileName}</div>
              <div className="text-[#94A3B8]">
                {underlay.widthPx}×{underlay.heightPx} px · {underlay.calibrated ? `Escala calibrada (${underlay.scaleMetersPerPx.toFixed(4)} m/px)` : 'Não calibrada — confirme a escala'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={startCalibration}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2563EB] text-white font-medium cursor-pointer"
              >
                <Ruler className="w-3.5 h-3.5" /> Calibrar 2 Pontos no CAD
              </button>
              <button
                onClick={() => setFloorUnderlay(activeFloorId, undefined)}
                className="px-3 py-1.5 rounded bg-[#1E293B] text-[#F87171] hover:bg-[#334155] cursor-pointer"
              >
                Remover
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Opacidade ({Math.round(underlay.opacity * 100)}%)</span>
              <input type="range" min="0.1" max="1" step="0.05" value={underlay.opacity} onChange={(e) => setFloorUnderlay(activeFloorId, { ...underlay, opacity: Number(e.target.value) })} className="w-full" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Rotação (°)</span>
              <input type="number" value={underlay.rotationDeg} onChange={(e) => setFloorUnderlay(activeFloorId, { ...underlay, rotationDeg: Number(e.target.value) })} className="w-full px-2 py-1 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Escala (m/px)</span>
              <input type="number" step="0.001" value={underlay.scaleMetersPerPx} onChange={(e) => setFloorUnderlay(activeFloorId, { ...underlay, scaleMetersPerPx: Number(e.target.value) })} className="w-full px-2 py-1 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white" />
            </label>
          </div>
        </div>
      )}

      {/* Vector DXF scaling panel */}
      {floorArch.length > 0 && (
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-white font-semibold">Escala da Geometria Vetorial (DXF / CAD)</div>
              <div className="text-[#94A3B8] font-mono">
                {floorArch.length} elemento(s) · Envolvente atual: {boundsSummary ? `${boundsSummary.width.toFixed(2)} m × ${boundsSummary.height.toFixed(2)} m` : '—'}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={() => scaleFloorArchElements(activeFloorId, 0.001, true)} className="px-2.5 py-1.5 rounded bg-[#1E293B] text-white hover:bg-[#334155] font-mono cursor-pointer">
                mm → m (×0.001)
              </button>
              <button onClick={() => scaleFloorArchElements(activeFloorId, 0.01, true)} className="px-2.5 py-1.5 rounded bg-[#1E293B] text-white hover:bg-[#334155] font-mono cursor-pointer">
                cm → m (×0.01)
              </button>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step="0.01"
                  value={customScale}
                  onChange={(e) => setCustomScale(e.target.value)}
                  className="w-20 px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white"
                  placeholder="Fator"
                />
                <button
                  onClick={() => {
                    const f = parseFloat(customScale);
                    if (Number.isFinite(f) && f > 0) scaleFloorArchElements(activeFloorId, f, true);
                  }}
                  className="px-2.5 py-1.5 rounded bg-[#1E293B] text-[#38BDF8] hover:bg-[#334155] cursor-pointer"
                >
                  Aplicar Fator
                </button>
              </div>
              {!underlay && (
                <button
                  onClick={startCalibration}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2563EB] text-white font-medium cursor-pointer"
                >
                  <Ruler className="w-3.5 h-3.5" /> Calibrar 2 Pontos no CAD
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {floorArch.length > 0 && (
        <div className="rounded-lg bg-[#0F1623] border border-[#1E293B] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
              <tr>
                <th className="px-3 py-2.5 font-medium">Elemento</th>
                <th className="px-3 py-2.5 font-medium">Tipo</th>
                <th className="px-3 py-2.5 font-medium">Origem</th>
                <th className="px-3 py-2.5 font-medium">Dimensões (m)</th>
                <th className="px-3 py-2.5 font-medium">Validação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] font-mono">
              {floorArch.map((el) => (
                <tr key={el.id}>
                  <td className="px-3 py-2 text-white font-sans">{el.name}</td>
                  <td className="px-3 py-2 text-[#94A3B8]">{el.type}</td>
                  <td className="px-3 py-2 text-[#CBD5E1]">{el.origin}</td>
                  <td className="px-3 py-2 text-[#CBD5E1]">L={Math.hypot(el.x2 - el.x1, el.y2 - el.y1).toFixed(2)} · b={el.width.toFixed(2)} · h={el.height.toFixed(2)}</td>
                  <td className={`px-3 py-2 text-[11px] ${el.validationState === 'CONFIRMED' ? 'text-[#34D399]' : 'text-[#F59E0B]'}`}>{el.validationState}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const SprinklersDesignView: React.FC = () => {
  const {
    project,
    activeFloorId,
    autoGenerateSprinklersForFloor,
    updateFloor,
    setFloorRemoteArea,
    autoSelectRemoteArea,
    setActiveTool,
    setActiveTab,
  } = useProjectStore();
  const [orientation, setOrientation] = useState<SprinklerOrientation>('UPRIGHT');
  const [kFactor, setKFactor] = useState<number>(115);

  const activeFloor = project.floors.find((f) => f.id === activeFloorId) ?? project.floors[0];
  const floorZones = project.zones.filter((z) => z.floorId === activeFloorId);
  const analyses = useMemo(
    () => floorZones.map((z) => analyzeZoneCoverage(z, project.sprinklers)),
    [floorZones, project.sprinklers]
  );
  const remoteAnalysis = useMemo(
    () => analyzeRemoteArea(project, activeFloorId),
    [project, activeFloorId]
  );

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Projeto e Cobertura de Sprinklers</h2>
          <p className="text-xs text-[#94A3B8]">Distribuição automática (retangular ou poligonal), telhado plano / 1 água / 2 águas e validação de área remota.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select value={orientation} onChange={(e) => setOrientation(e.target.value as SprinklerOrientation)} className="px-2.5 py-1.5 rounded bg-[#0F1623] border border-[#263142] text-xs text-white">
            <option value="UPRIGHT">Upright</option>
            <option value="PENDENT">Pendent</option>
            <option value="SIDEWALL">Sidewall</option>
            <option value="ESFR">ESFR</option>
          </select>
          <select value={kFactor} onChange={(e) => setKFactor(Number(e.target.value))} className="px-2.5 py-1.5 rounded bg-[#0F1623] border border-[#263142] text-xs font-mono text-white">
            {[57, 80, 115, 160, 240].map((k) => <option key={k} value={k}>K{k}</option>)}
          </select>
          <button
            onClick={() => { setActiveTool('ZONE_POLY'); setActiveTab('CAD'); }}
            className="px-3 py-1.5 rounded bg-[#1E293B] text-xs text-[#38BDF8] hover:bg-[#334155] cursor-pointer"
          >
            Desenhar Zona Poligonal
          </button>
          <button
            onClick={() => autoGenerateSprinklersForFloor(activeFloorId, orientation, kFactor)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> Gerar Distribuição no Piso Ativo
          </button>
        </div>
      </div>

      {/* Roof Geometry + Remote Area Validation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-white">Cobertura / Telhado ({activeFloor?.code})</h3>
            <span className="font-mono text-[11px] text-[#94A3B8]">
              {activeFloor?.roofSlopeDeg > 9.46 && (activeFloor?.roofType ?? 'FLAT') !== 'FLAT' ? 'NFPA 13: +30% área' : 'Sem acréscimo de inclinação'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Tipo</span>
              <select
                value={activeFloor?.roofType ?? (activeFloor?.roofSlopeDeg > 0.1 ? 'SINGLE_SLOPE' : 'FLAT')}
                onChange={(e) => {
                  const rt = e.target.value as RoofType;
                  updateFloor(activeFloorId, {
                    roofType: rt,
                    roofSlopeDeg: rt === 'FLAT' ? 0 : Math.max(5, activeFloor?.roofSlopeDeg || 12),
                  });
                }}
                className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
              >
                <option value="FLAT">Plana</option>
                <option value="SINGLE_SLOPE">1 Água</option>
                <option value="GABLE">2 Águas</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Inclinação (°)</span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="45"
                value={activeFloor?.roofSlopeDeg ?? 0}
                onChange={(e) => updateFloor(activeFloorId, { roofSlopeDeg: Math.max(0, Math.min(45, Number(e.target.value) || 0)) })}
                disabled={(activeFloor?.roofType ?? 'FLAT') === 'FLAT'}
                className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white disabled:opacity-40"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#94A3B8]">Eixo Cumeeira</span>
              <select
                value={activeFloor?.roofRidgeAxis ?? 'X'}
                onChange={(e) => updateFloor(activeFloorId, { roofRidgeAxis: e.target.value as 'X' | 'Y' })}
                disabled={(activeFloor?.roofType ?? 'FLAT') === 'FLAT'}
                className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white disabled:opacity-40"
              >
                <option value="X">Eixo X</option>
                <option value="Y">Eixo Y</option>
              </select>
            </label>
          </div>
          <p className="text-[11px] text-[#64748B]">
            Ao regenerar sprinklers, a cota Z(x,y) de cada bico é calculada automaticamente pela geometria da cobertura e refletida no BIM 3D.
          </p>
        </div>

        <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-white">Área Remota de Cálculo ({activeFloor?.code})</h3>
            <span
              className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold ${
                remoteAnalysis.status === 'OK'
                  ? 'bg-[#064E3B]/60 text-[#6EE7B7]'
                  : remoteAnalysis.status === 'INSUFICIENTE'
                  ? 'bg-[#7F1D1D]/70 text-[#FECACA]'
                  : 'bg-[#78350F]/60 text-[#FCD34D]'
              }`}
            >
              {remoteAnalysis.status}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
            <div>
              <span className="text-[#64748B] font-sans block">Exigida (NFPA)</span>
              <span className="text-white">{remoteAnalysis.requiredAreaM2.toFixed(1)} m²</span>
            </div>
            <div>
              <span className="text-[#64748B] font-sans block">{remoteAnalysis.hasDrawnPolygon ? 'Desenhada' : 'Ativa (bicos)'}</span>
              <span className={remoteAnalysis.status === 'INSUFICIENTE' ? 'text-[#F87171]' : 'text-[#38BDF8]'}>
                {(remoteAnalysis.hasDrawnPolygon ? remoteAnalysis.drawnAreaM2 : remoteAnalysis.effectiveActiveAreaM2).toFixed(1)} m²
              </span>
            </div>
            <div>
              <span className="text-[#64748B] font-sans block">Bicos ativos / rec.</span>
              <span className="text-white">{remoteAnalysis.activeSprinklerCount} / {remoteAnalysis.recommendedHeadCount} un</span>
            </div>
          </div>
          {remoteAnalysis.warnings.length > 0 && (
            <div className="space-y-1 text-[11px] text-[#FCD34D]">
              {remoteAnalysis.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button onClick={() => autoSelectRemoteArea(activeFloorId)} className="px-2.5 py-1 rounded bg-[#2563EB] text-white font-medium hover:bg-[#1D4ED8] cursor-pointer">
              Auto-Selecionar Área Remota
            </button>
            <button onClick={() => { setActiveTool('REMOTE_AREA'); setActiveTab('CAD'); }} className="px-2.5 py-1 rounded bg-[#1E293B] text-[#FCD34D] hover:bg-[#334155] cursor-pointer">
              Desenhar no CAD
            </button>
            {remoteAnalysis.hasDrawnPolygon && (
              <button onClick={() => setFloorRemoteArea(activeFloorId, undefined)} className="px-2.5 py-1 rounded bg-[#1E293B] text-[#94A3B8] hover:text-white cursor-pointer">
                Limpar Área
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {analyses.map((a) => {
          const z = floorZones.find((fz) => fz.id === a.zoneId)!;
          const crit = HAZARD_DESIGN_CRITERIA[z.hazardClass];
          return (
            <div key={a.zoneId} className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="font-semibold text-white">{a.zoneName}</span>
                <span className="font-mono text-[#38BDF8]">{z.hazardClass}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
                <div><span className="text-[#64748B] block font-sans">Sprinklers</span><span className="text-white">{a.sprinklerCount} un</span></div>
                <div><span className="text-[#64748B] block font-sans">Cobertura est.</span><span className={a.coverageRatioPct >= 92 ? 'text-[#34D399]' : 'text-[#F59E0B]'}>{a.coverageRatioPct.toFixed(0)}%</span></div>
                <div><span className="text-[#64748B] block font-sans">S máx / perm.</span><span className="text-white">{a.maxSpacingFoundM.toFixed(2)} / {crit.maxSpacingM} m</span></div>
              </div>
              {a.uncoveredWarnings.length > 0 && (
                <div className="flex items-center gap-1.5 text-[#F59E0B] text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5" /> {a.uncoveredWarnings.join(' ')}
                </div>
              )}
              <button onClick={() => setActiveTab('CAD')} className="text-[11px] text-[#38BDF8] hover:underline cursor-pointer">
                Editar posições no CAD →
              </button>
            </div>
          );
        })}
      </div>

      {/* Configuração de Estocagem / Racks (High-Piled Storage — 11 categorias NFPA 13) */}
      <StorageRackConfigurator />
    </div>
  );
};

export const PipeRoutingView: React.FC = () => {
  const {
    project,
    activeFloorId,
    autoRouteFloorNetwork,
    enforceOrthogonal90,
    runHydraulics,
    runNfpa13AutoSizing,
    runTidyPipeRenumber,
    addWizardPreset,
    lastSizingReport,
    setToast,
  } = useProjectStore();
  const [topology, setTopology] = useState<NetworkTopologyType>(project.metadata.topologyType);
  const [material, setMaterial] = useState<PipeMaterialId>('STEEL_SCH40');
  const [sizingOpts, setSizingOpts] = useState<Nfpa13SizingOptions>(DEFAULT_NFPA13_SIZING_OPTIONS);

  const floorPipes = project.pipes.filter((p) => p.floorId === activeFloorId);
  const activeFloor = project.floors.find((f) => f.id === activeFloorId) ?? project.floors[0];
  const nonOrtho = useMemo(
    () => countNonOrthogonalPipes(project.nodes, project.pipes, activeFloorId).count,
    [project.nodes, project.pipes, activeFloorId]
  );
  const connectivity = useMemo(() => findDisconnectedComponents(project), [project]);

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Traçado e Dimensionamento Automático NFPA 13</h2>
          <p className="text-xs text-[#94A3B8]">Redes estritamente ortogonais em 90° (Tree, Loop ou Grid) com dimensionamento por perda de carga (bar/m) e velocidade (m/s).</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => enforceOrthogonal90(activeFloorId, false)}
            className={`px-3 py-1.5 rounded text-xs font-mono cursor-pointer ${
              nonOrtho > 0
                ? 'bg-[#7F1D1D]/70 text-[#FECACA] hover:bg-[#991B1B]'
                : 'bg-[#064E3B]/50 text-[#6EE7B7] hover:bg-[#065F46]/70'
            }`}
          >
            {nonOrtho > 0 ? `Corrigir 90° (${nonOrtho} incl.)` : '90° Ortogonal OK (0 incl.)'}
          </button>
          <button
            onClick={() => {
              const dxf = exportFloorToDxf(project, activeFloorId);
              triggerFileDownload(`${project.metadata.code}_${activeFloor?.code ?? 'P0'}.dxf`, dxf);
              setToast({ text: 'Planta DXF CAD exportada com tubagens 100% ortogonais (90°).', tone: 'success' });
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] text-xs font-medium text-[#38BDF8] hover:bg-[#334155] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Exportar DXF CAD
          </button>
        </div>
      </div>

      {/* Orthogonal routing */}
      <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] grid grid-cols-1 md:grid-cols-3 gap-4 items-end text-xs">
        <label className="space-y-1">
          <span className="text-[#94A3B8]">Configuração Topológica</span>
          <select value={topology} onChange={(e) => setTopology(e.target.value as NetworkTopologyType)} className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#263142] text-white">
            <option value="GRID">Grelha (Grid — Malhas Múltiplas)</option>
            <option value="LOOP">Anel (Loop — Fecho Perimetral)</option>
            <option value="TREE">Ramificada (Tree — Espinha de Peixe)</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[#94A3B8]">Material da Tubagem</span>
          <select value={material} onChange={(e) => setMaterial(e.target.value as PipeMaterialId)} className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#263142] text-white">
            {Object.values(PIPE_MATERIALS).map((m) => (
              <option key={m.id} value={m.id}>{m.name} (C={m.cFactor})</option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              autoRouteFloorNetwork(activeFloorId, topology, material);
              runHydraulics();
            }}
            className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-[#1E293B] text-white font-semibold hover:bg-[#334155] cursor-pointer"
          >
            <GitBranch className="w-3.5 h-3.5" /> Gerar e Calcular Rede
          </button>
        </div>
      </div>

      {/* Wizards, TidyPipe & Connectivity Audit */}
      <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[#94A3B8] font-medium">Assistentes (Wizards):</span>
          <button onClick={() => addWizardPreset('IN_RACK')} className="px-2.5 py-1.5 rounded bg-[#1E293B] text-white hover:bg-[#334155] cursor-pointer">
            + In-Rack
          </button>
          <button onClick={() => addWizardPreset('HYDRANT_COLUMN')} className="px-2.5 py-1.5 rounded bg-[#1E293B] text-white hover:bg-[#334155] cursor-pointer">
            + Coluna Hidrantes
          </button>
          <button onClick={() => addWizardPreset('DROP_ARMOVER')} className="px-2.5 py-1.5 rounded bg-[#1E293B] text-white hover:bg-[#334155] cursor-pointer">
            + Drops / Arm-overs
          </button>
          <button onClick={runTidyPipeRenumber} className="px-2.5 py-1.5 rounded bg-[#1E293B] text-[#38BDF8] hover:bg-[#334155] cursor-pointer">
            TidyPipe (Renumerar)
          </button>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span className={connectivity.disconnectedNodes.length === 0 ? 'text-[#34D399]' : 'text-[#F59E0B]'}>
            Nós descon.: {connectivity.disconnectedNodes.length}
          </span>
          <span className={connectivity.disconnectedPipes.length === 0 ? 'text-[#34D399]' : 'text-[#F59E0B]'}>
            Tubos descon.: {connectivity.disconnectedPipes.length}
          </span>
          <span className={connectivity.orphanSprinklers.length === 0 ? 'text-[#34D399]' : 'text-[#F59E0B]'}>
            SPK órfãos: {connectivity.orphanSprinklers.length}
          </span>
        </div>
      </div>

      {/* NFPA 13 Automated Pipe Sizing Panel */}
      <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#38BDF8]" />
            <h3 className="font-semibold text-white">Dimensionamento Automático por Perda de Carga & Velocidade (NFPA 13)</h3>
          </div>
          <button
            onClick={() => runNfpa13AutoSizing(sizingOpts)}
            className="flex items-center gap-1.5 px-4 py-2 rounded bg-[#2563EB] text-white font-semibold hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> Dimensionar Rede (NFPA 13)
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <label className="space-y-1">
            <span className="text-[#94A3B8]">Modo</span>
            <select
              value={sizingOpts.mode}
              onChange={(e) => setSizingOpts((o) => ({ ...o, mode: e.target.value as Nfpa13SizingMode }))}
              className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
            >
              <option value="AUTO_UP_AND_DOWN">Ótimo (↑ e ↓)</option>
              <option value="UPGRADE_ONLY">Apenas aumentar (↑)</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[#94A3B8]">V máx. Coletoras (m/s)</span>
            <input
              type="number"
              step="0.5"
              min="1"
              max="15"
              value={sizingOpts.maxVelocityMainMs}
              onChange={(e) => setSizingOpts((o) => ({ ...o, maxVelocityMainMs: Number(e.target.value) || 6.0 }))}
              className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#94A3B8]">V máx. Ramais (m/s)</span>
            <input
              type="number"
              step="0.5"
              min="1"
              max="15"
              value={sizingOpts.maxVelocityBranchMs}
              onChange={(e) => setSizingOpts((o) => ({ ...o, maxVelocityBranchMs: Number(e.target.value) || 9.0 }))}
              className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#94A3B8]">J máx. Coletoras (bar/m)</span>
            <input
              type="number"
              step="0.005"
              min="0.005"
              max="0.5"
              value={sizingOpts.maxFrictionMainBarPerM}
              onChange={(e) => setSizingOpts((o) => ({ ...o, maxFrictionMainBarPerM: Number(e.target.value) || 0.045 }))}
              className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#94A3B8]">J máx. Ramais (bar/m)</span>
            <input
              type="number"
              step="0.005"
              min="0.005"
              max="0.5"
              value={sizingOpts.maxFrictionBranchBarPerM}
              onChange={(e) => setSizingOpts((o) => ({ ...o, maxFrictionBranchBarPerM: Number(e.target.value) || 0.09 }))}
              className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#94A3B8]">DN Mínimo (mm)</span>
            <select
              value={sizingOpts.minPipeDnMm}
              onChange={(e) => setSizingOpts((o) => ({ ...o, minPipeDnMm: Number(e.target.value) }))}
              className="w-full px-2.5 py-1.5 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white"
            >
              {[25, 32, 40, 50].map((dn) => (
                <option key={dn} value={dn}>DN{dn}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
          <input
            type="checkbox"
            checked={sizingOpts.enforceMinSprinklerPressure}
            onChange={(e) => setSizingOpts((o) => ({ ...o, enforceMinSprinklerPressure: e.target.checked }))}
          />
          Reforçar coletora/riser de maior perda caso a pressão mínima no sprinkler mais remoto fique abaixo de {project.metadata.minSprinklerPressureBar.toFixed(2)} bar
        </label>

        {lastSizingReport && (
          <div className="pt-3 border-t border-[#1E293B] space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 font-mono tabular-nums">
              <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
                <span className="font-sans text-[11px] text-[#94A3B8] block">Ajustes Aplicados</span>
                <span className="text-sm text-white">{lastSizingReport.changedCount} ({lastSizingReport.upgradedCount}↑ / {lastSizingReport.downsizedCount}↓)</span>
              </div>
              <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
                <span className="font-sans text-[11px] text-[#94A3B8] block">Velocidade Máx.</span>
                <span className="text-sm text-[#38BDF8]">{lastSizingReport.baseline.maxVelocityMs.toFixed(2)} → {lastSizingReport.final.maxVelocityMs.toFixed(2)} m/s</span>
              </div>
              <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
                <span className="font-sans text-[11px] text-[#94A3B8] block">Perda Unit. Máx.</span>
                <span className="text-sm text-[#38BDF8]">{lastSizingReport.baseline.maxFrictionBarPerM.toFixed(3)} → {lastSizingReport.final.maxFrictionBarPerM.toFixed(3)} bar/m</span>
              </div>
              <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
                <span className="font-sans text-[11px] text-[#94A3B8] block">Delta Custo Ref.</span>
                <span className={`text-sm ${lastSizingReport.costDeltaEur <= 0 ? 'text-[#34D399]' : 'text-[#F59E0B]'}`}>
                  {lastSizingReport.costDeltaEur >= 0 ? '+' : ''}{lastSizingReport.costDeltaEur.toFixed(0)} EUR
                </span>
              </div>
              <div className="p-2.5 rounded bg-[#111824] border border-[#1E293B]">
                <span className="font-sans text-[11px] text-[#94A3B8] block">Violações Restantes</span>
                <span className={`text-sm inline-flex items-center gap-1 ${lastSizingReport.remainingViolations.length === 0 ? 'text-[#34D399]' : 'text-[#F59E0B]'}`}>
                  {lastSizingReport.remainingViolations.length === 0 ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                  {lastSizingReport.remainingViolations.length}
                </span>
              </div>
            </div>

            {lastSizingReport.changes.length > 0 && (
              <div className="rounded bg-[#0B0F17] border border-[#1E293B] overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-[#111824] text-[#94A3B8] sticky top-0 border-b border-[#1E293B]">
                    <tr>
                      <th className="px-2.5 py-2 font-medium">Trecho</th>
                      <th className="px-2.5 py-2 font-medium">Função</th>
                      <th className="px-2.5 py-2 font-medium text-right">Q (L/min)</th>
                      <th className="px-2.5 py-2 font-medium">DN</th>
                      <th className="px-2.5 py-2 font-medium text-right">v (m/s)</th>
                      <th className="px-2.5 py-2 font-medium text-right">J (bar/m)</th>
                      <th className="px-2.5 py-2 font-medium">Critério</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B] font-mono">
                    {lastSizingReport.changes.map((ch) => {
                      const up = ch.newDn > ch.oldDn;
                      return (
                        <tr key={ch.pipeId}>
                          <td className="px-2.5 py-1.5 text-white">{ch.tag}</td>
                          <td className="px-2.5 py-1.5 text-[#94A3B8]">{ch.role}</td>
                          <td className="px-2.5 py-1.5 text-right text-[#CBD5E1]">{ch.flowLmin.toFixed(1)}</td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            <span className="text-[#94A3B8]">DN{ch.oldDn}</span>
                            <span className="mx-1 text-[#475569]">→</span>
                            <span className={`inline-flex items-center gap-0.5 font-semibold ${up ? 'text-[#F59E0B]' : 'text-[#34D399]'}`}>
                              DN{ch.newDn}
                              {up ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-right text-[#CBD5E1]">{ch.oldVelocityMs.toFixed(2)} → {ch.newVelocityMs.toFixed(2)}</td>
                          <td className="px-2.5 py-1.5 text-right text-[#CBD5E1]">{ch.oldFrictionBarPerM.toFixed(3)} → {ch.newFrictionBarPerM.toFixed(3)}</td>
                          <td className="px-2.5 py-1.5 text-[#94A3B8] font-sans">{ch.reason}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="space-y-1 text-[11px] text-[#94A3B8]">
              {lastSizingReport.notes.map((n, i) => (
                <p key={i}>{n}</p>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-lg bg-[#0F1623] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
            <tr>
              <th className="px-3 py-2.5 font-medium">Trecho</th>
              <th className="px-3 py-2.5 font-medium">Função</th>
              <th className="px-3 py-2.5 font-medium">DN</th>
              <th className="px-3 py-2.5 font-medium">Material</th>
              <th className="px-3 py-2.5 font-medium text-right">L (m)</th>
              <th className="px-3 py-2.5 font-medium text-right">L_eq (m)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B] font-mono">
            {floorPipes.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center font-sans text-[#64748B]">
                  Nenhuma tubagem neste pavimento. Posicione sprinklers e clique em &ldquo;Gerar e Calcular Rede&rdquo; ou desenhe no CAD.
                </td>
              </tr>
            ) : (
              floorPipes.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2 text-white">{p.tag}</td>
                  <td className="px-3 py-2 text-[#94A3B8]">{p.role}</td>
                  <td className="px-3 py-2 text-[#38BDF8]">DN{p.nominalDiameterMm}</td>
                  <td className="px-3 py-2 text-[#CBD5E1] font-sans">{p.material}</td>
                  <td className="px-3 py-2 text-right text-white">{p.lengthM.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right text-[#94A3B8]">{p.equivalentLengthM.toFixed(2)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ReportsView: React.FC = () => {
  const { project, activeFloorId, setToast } = useProjectStore();
  const activeFloor = project.floors.find((f) => f.id === activeFloorId) ?? project.floors[0];

  const docs: Array<{ id: 'EXECUTIVO' | 'COMPLETO' | 'HIDRAULICA' | 'NORMATIVO' | 'BOQ' | 'INTERFERENCIAS' | 'MANUAL'; title: string; desc: string }> = [
    { id: 'EXECUTIVO', title: 'PDF Executivo (Memorial + Hidrantes + SPK + CMI)', desc: 'Padrão memoriais brasileiros (NBR 10897 / NBR 13714 / COSCIP-RJ / NFPA 13/20): capa executiva, relação de pranchas, memorial descritivo, planilhas SPK e hidrantes, VGA, casa de bombas (2 motores + gerador + Jockey), cálculo final combinado, minuta de laudo, detalhes vetoriais e BOQ em EUR/R$.' },
    { id: 'COMPLETO', title: 'Dossiê Técnico Completo (PDF)', desc: 'Capa formal, índice, pavimentos, cálculo hidráulico completo, curva vetorial da bomba, matriz normativa, ortogonalidade 90°, colisões, BOQ e assinaturas.' },
    { id: 'HIDRAULICA', title: 'Memória de Cálculo Hidráulico (PDF)', desc: 'Resumo executivo, tabela completa de trechos, nós ativos, balanço de massa e curva da bomba NFPA 20.' },
    { id: 'NORMATIVO', title: 'Matriz de Conformidade Normativa (PDF)', desc: 'Verificações matemáticas, geométricas, normativas indicativas e revisão profissional com códigos coloridos.' },
    { id: 'INTERFERENCIAS', title: 'Ortogonalidade 90° & Colisões 3D (PDF)', desc: 'Verificação de ângulos retos (0 inclinados) e lista de interferências físicas entre tubagens e estrutura.' },
    { id: 'BOQ', title: 'Lista de Materiais e Orçamento (PDF)', desc: 'Quantificação por categoria, comprimentos, pesos, desperdícios, mão de obra e totais.' },
    { id: 'MANUAL', title: 'Manual Técnico de Utilização (PDF)', desc: 'Guia da arquitetura, importação/escala CAD, traçado 90°, motores hidráulicos e dimensionamento NFPA 13.' },
  ];

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Documentação Técnica (PDF) e Exportação CAD (DXF)</h2>
          <p className="text-xs text-[#94A3B8]">Todos os relatórios e ficheiros DXF são compilados diretamente a partir dos dados reais do projeto ativo (tubagens 100% ortogonais em 90°).</p>
        </div>
        <button
          onClick={() => {
            const dxf = exportFloorToDxf(project, activeFloorId);
            triggerFileDownload(`${project.metadata.code}_${activeFloor?.code ?? 'P0'}.dxf`, dxf);
            setToast({ text: `Planta ${activeFloor?.code ?? 'P0'} exportada em DXF CAD (camadas + 90°).`, tone: 'success' });
          }}
          className="flex items-center gap-1.5 px-4 py-2 rounded bg-[#10B981] text-xs font-semibold text-[#052E16] hover:bg-[#34D399] cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Exportar DXF CAD ({activeFloor?.code ?? 'P0'})
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {docs.map((d) => (
          <div key={d.id} className={`p-4 rounded-lg bg-[#0F1623] border flex flex-col justify-between gap-4 ${d.id === 'EXECUTIVO' ? 'border-[#EF4444]/60 md:col-span-2 lg:col-span-3' : 'border-[#1E293B]'}`}>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-white text-sm font-semibold">
                <FileText className={`w-4 h-4 ${d.id === 'EXECUTIVO' ? 'text-[#F87171]' : 'text-[#38BDF8]'}`} /> {d.title}
              </div>
              <p className="text-xs text-[#94A3B8] leading-relaxed">{d.desc}</p>
            </div>
            <button
              onClick={() => {
                if (d.id === 'EXECUTIVO') {
                  generateExecutiveMemorialPdf(project);
                  setToast({ text: 'PDF Executivo gerado com Memorial, Hidrantes, VGA, CMI e BOQ.', tone: 'success' });
                } else if (d.id === 'MANUAL') {
                  void generateIllustratedManualPdf(project, {
                    cadImport: '/src/assets/images/manual_cad_import_scale_1798712015606.jpg',
                    hydraulics: '/src/assets/images/manual_hydraulics_curves_1798712014929.jpg',
                    multifloor: '/src/assets/images/manual_multifloor_bim_1798712014935.jpg',
                  });
                  setToast({ text: 'Manual Técnico Ilustrado (PDF) gerado.', tone: 'success' });
                } else {
                  generateTechnicalPdfReport(project, d.id);
                }
              }}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded text-xs font-medium text-white cursor-pointer ${d.id === 'EXECUTIVO' ? 'bg-[#DC2626] hover:bg-[#B91C1C]' : 'bg-[#2563EB] hover:bg-[#1D4ED8]'}`}
            >
              <Download className="w-3.5 h-3.5" /> {d.id === 'EXECUTIVO' ? 'Exportar PDF Executivo Completo' : d.id === 'MANUAL' ? 'Gerar Manual PDF Ilustrado' : 'Gerar PDF'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ManagementView: React.FC = () => {
  const {
    project,
    addFloor,
    duplicateFloor,
    createSnapshot,
    restoreSnapshot,
    importProjectJson,
    resetLocalStorage,
    loadTemplate,
  } = useProjectStore();
  const [snapLabel, setSnapLabel] = useState('');
  const [newFloorName, setNewFloorName] = useState('');

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => importProjectJson(String(reader.result));
    reader.readAsText(file);
  };

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-[#0B0F17]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Gestão do Projeto, Pavimentos, Versões e Persistência Offline</h2>
          <p className="text-xs text-[#94A3B8]">Auto-salvamento local ativo. Exporte/importe o modelo JSON para backup ou partilha.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => loadTemplate('TOWER_PODIUM')}
            className="px-3 py-1.5 rounded bg-[#3B0764] border border-[#7E22CE] text-xs text-[#F3E8FF] hover:bg-[#581C87] cursor-pointer"
          >
            Torre sobre Shopping
          </button>
          <button
            onClick={() => triggerFileDownload(`${project.metadata.code}.sygma.json`, JSON.stringify(project, null, 2), 'application/json')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] text-xs text-white hover:bg-[#334155] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Exportar JSON
          </button>
          <label className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] text-xs text-white hover:bg-[#334155] cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Importar JSON
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
          <button
            onClick={resetLocalStorage}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] text-xs text-[#F87171] hover:bg-[#334155] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reiniciar Base
          </button>
        </div>
      </div>

      {/* Multi-floor manager */}
      <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-white flex items-center gap-1.5"><Layers className="w-4 h-4 text-[#38BDF8]" /> Gestor Multipavimentos</h3>
          <div className="flex items-center gap-2">
            <input
              placeholder="Nome do novo pavimento"
              value={newFloorName}
              onChange={(e) => setNewFloorName(e.target.value)}
              className="px-2.5 py-1 rounded bg-[#0B0F17] border border-[#263142] text-white"
            />
            <button
              onClick={() => {
                addFloor(newFloorName.trim() || `Piso ${project.floors.length}`, 3.5);
                setNewFloorName('');
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#2563EB] text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Adicionar
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {project.floors.map((fl) => (
            <div key={fl.id} className="p-3 rounded bg-[#111824] border border-[#1E293B] flex items-center justify-between">
              <div>
                <div className="font-medium text-white">{fl.code} — {fl.name}</div>
                <div className="font-mono text-[11px] text-[#94A3B8]">Cota {fl.elevation.toFixed(2)} m · Pé-dir. {fl.height.toFixed(2)} m</div>
              </div>
              <button onClick={() => duplicateFloor(fl.id)} title="Duplicar pavimento" className="p-1.5 rounded hover:bg-[#1E293B] text-[#94A3B8] hover:text-white cursor-pointer">
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Snapshots */}
      <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-white flex items-center gap-1.5"><History className="w-4 h-4 text-[#10B981]" /> Versões / Snapshots</h3>
          <div className="flex items-center gap-2">
            <input placeholder="Nome da revisão..." value={snapLabel} onChange={(e) => setSnapLabel(e.target.value)} className="px-2.5 py-1 rounded bg-[#0B0F17] border border-[#263142] text-white" />
            <button onClick={() => { createSnapshot(snapLabel.trim() || `Rev.${project.modelRevision}`); setSnapLabel(''); }} className="px-3 py-1 rounded bg-[#10B981] text-[#052E16] font-semibold cursor-pointer">
              Guardar Versão
            </button>
          </div>
        </div>
        {project.snapshots.length === 0 ? (
          <p className="text-[#64748B]">Nenhuma versão guardada manualmente ainda.</p>
        ) : (
          <div className="space-y-1.5">
            {project.snapshots.map((s) => (
              <div key={s.id} className="flex items-center justify-between px-3 py-2 rounded bg-[#111824] border border-[#1E293B]">
                <div>
                  <span className="font-medium text-white">{s.label}</span>
                  <span className="ml-2 font-mono text-[11px] text-[#94A3B8]">{s.modelDigest}</span>
                </div>
                <button onClick={() => restoreSnapshot(s.id)} className="px-2.5 py-1 rounded bg-[#1E293B] text-[#38BDF8] hover:bg-[#2563EB] hover:text-white cursor-pointer">
                  Restaurar
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Change Log */}
      <div className="rounded-lg bg-[#0F1623] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
            <tr>
              <th className="px-3 py-2 font-medium">Data/Hora</th>
              <th className="px-3 py-2 font-medium">Objeto</th>
              <th className="px-3 py-2 font-medium">Campo</th>
              <th className="px-3 py-2 font-medium">Novo Valor</th>
              <th className="px-3 py-2 font-medium">Impacto Hidráulico</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B] font-mono text-[11px]">
            {project.changeLog.slice(0, 20).map((entry) => (
              <tr key={entry.id}>
                <td className="px-3 py-2 text-[#94A3B8]">{new Date(entry.timestamp).toLocaleString('pt-PT')}</td>
                <td className="px-3 py-2 text-white">{entry.objectType}</td>
                <td className="px-3 py-2 text-[#CBD5E1]">{entry.field}</td>
                <td className="px-3 py-2 text-[#38BDF8] max-w-xs truncate">{entry.newValue}</td>
                <td className={`px-3 py-2 ${entry.invalidatedHydraulics ? 'text-[#F59E0B]' : 'text-[#64748B]'}`}>
                  {entry.invalidatedHydraulics ? 'Invalidou cálculo' : 'Sem impacto'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Technical Audit & 6-Tier Inventory */}
      <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-white">Auditoria Técnica &amp; Inventário de Funcionalidades (6 Níveis)</h3>
            <p className="text-[#94A3B8]">
              Classificação factual e rastreável de cada subsistema. Integrações nativas com software CAD/BIM proprietário exigem SDK externo.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#38BDF8]">{SYSTEM_AUDIT_INVENTORY.length} subsistemas</span>
        </div>
        <div className="rounded bg-[#0B0F17] border border-[#1E293B] overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
              <tr>
                <th className="px-3 py-2 font-medium">Subsistema</th>
                <th className="px-3 py-2 font-medium">Capacidade</th>
                <th className="px-3 py-2 font-medium">Classificação</th>
                <th className="px-3 py-2 font-medium">Evidência / Limite</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]">
              {SYSTEM_AUDIT_INVENTORY.map((item) => {
                const badgeClass =
                  item.classification === 'IMPLEMENTADA_TESTADA'
                    ? 'bg-[#064E3B]/70 text-[#6EE7B7]'
                    : item.classification === 'IMPLEMENTADA_PARCIAL'
                    ? 'bg-[#78350F]/60 text-[#FCD34D]'
                    : item.classification === 'SDK_EXTERNO'
                    ? 'bg-[#3B0764]/70 text-[#E9D5FF]'
                    : item.classification === 'NAO_IMPLEMENTADA'
                    ? 'bg-[#7F1D1D]/70 text-[#FECACA]'
                    : 'bg-[#1E293B] text-[#CBD5E1]';
                return (
                  <tr key={item.subsystem}>
                    <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">{item.subsystem}</td>
                    <td className="px-3 py-2 text-[#CBD5E1]">{item.capability}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded font-mono text-[10px] ${badgeClass}`}>
                        {item.classification}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[#94A3B8]">{item.evidence}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
