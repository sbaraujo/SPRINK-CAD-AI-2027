import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Compass,
  Download,
  FileText,
  Flame,
  Gauge,
  Info,
  Layers,
  RotateCcw,
  ShieldAlert,
  Square,
  Warehouse,
  Wrench,
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { generateIllustratedManualPdf } from '../engines/cadIoEngine';
import { runNormativeAudit } from '../engines/normativeEngine';
import {
  exportGuideAndManualMarkdown,
  generateCompleteGuideAndManualPdf,
  type LiveProjectSnapshot,
} from '../engines/guidePdfEngine';
import {
  AUDIT_CHECKLIST_PHASES,
  BULB_TEMPERATURE_TABLE,
  FIRE_EMERGENCY_PROTOCOL,
  HEAD_LOSS_COMPONENTS,
  HIGH_PILED_CRITERIA_MATRIX,
  HIGH_PILED_STEPS,
  HYDRANT_GUIDELINES,
  HYDRANT_SYSTEM_TYPES,
  HYDRANT_TOPOLOGIES,
  INSPECTION_SCHEDULE_TABLE,
  MOST_USED_DAILY,
  NFPA20_GOLDEN_RULE,
  NFPA20_PUMP_SKID_COMPONENTS,
  OM_RESPONSIBILITIES,
  PREVENTIVE_MAINTENANCE_ITEMS,
  RACK_DATA_CHECKLIST_11,
  REQUIRED_SITE_DOCUMENTS,
  SPRINKLER_APPLICATIONS,
  SPRINKLER_ORIENTATIONS,
  SPRINKLER_RESPONSES,
  SPRINKLER_TIPS,
  DESIGNER_TIPS_LIST,
  STEP_BY_STEP_USER_MANUAL,
} from '../data/engineeringGuideData';

const IMG_CAD_IMPORT = '/src/assets/images/manual_cad_import_scale_1798712015606.jpg';
const IMG_HYDRAULICS = '/src/assets/images/manual_hydraulics_curves_1798712014929.jpg';
const IMG_MULTIFLOOR = '/src/assets/images/manual_multifloor_bim_1798712014935.jpg';

const CHECKLIST_STORAGE_KEY = 'sygma_audit_checklist_v1';

type ManualTab = 'GUIA' | 'CHECKLIST' | 'OPERACAO' | 'SOFTWARE';

export const ManualView: React.FC = () => {
  const { project, setToast } = useProjectStore();
  const [activeTab, setActiveTab] = useState<ManualTab>('GUIA');
  const [exportingGuide, setExportingGuide] = useState(false);
  const [exportingSoftware, setExportingSoftware] = useState(false);
  const [checklistFilter, setChecklistFilter] = useState<'ALL' | 'PENDING' | 'CRITICAL'>('ALL');
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, boolean>;
      }
    } catch {
      // Ignore storage access errors
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checkedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [checkedIds]);

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const resetChecklist = () => {
    setCheckedIds({});
    setToast({ text: 'Checklist de auditoria reiniciado.', tone: 'info' });
  };

  const liveSnapshot: LiveProjectSnapshot = useMemo(() => {
    const nodeMap = new Map(project.nodes.map((n) => [n.id, n]));
    let nonOrthogonalPipes = 0;
    for (const p of project.pipes) {
      const a = nodeMap.get(p.startNodeId);
      const b = nodeMap.get(p.endNodeId);
      if (!a || !b) continue;
      const dx = Math.abs(b.x - a.x);
      const dy = Math.abs(b.y - a.y);
      const dz = Math.abs(b.z - a.z);
      const movingAxes = [dx > 0.01, dy > 0.01, dz > 0.01].filter(Boolean).length;
      if (movingAxes > 1) nonOrthogonalPipes++;
    }

    let auditItems: LiveProjectSnapshot['auditItems'] = [];
    try {
      auditItems = runNormativeAudit(project);
    } catch {
      auditItems = [];
    }

    return {
      totalSprinklers: project.sprinklers.length,
      totalPipes: project.pipes.length,
      nonOrthogonalPipes,
      hydraulicValid: project.hydraulicResultsValid,
      converged: Boolean(project.hydraulicResults?.converged),
      totalDemandLmin: project.hydraulicResults?.totalDemandLmin ?? null,
      maxVelocityMs: project.hydraulicResults?.maxVelocityMs ?? null,
      auditItems,
    };
  }, [project]);

  const checklistStats = useMemo(() => {
    const total = AUDIT_CHECKLIST_PHASES.reduce((acc, p) => acc + p.items.length, 0);
    const done = AUDIT_CHECKLIST_PHASES.reduce(
      (acc, p) => acc + p.items.filter((i) => Boolean(checkedIds[i.id])).length,
      0
    );
    const criticalPending = AUDIT_CHECKLIST_PHASES.reduce(
      (acc, p) => acc + p.items.filter((i) => i.critical && !checkedIds[i.id]).length,
      0
    );
    return { total, done, pct: total > 0 ? Math.round((done / total) * 100) : 0, criticalPending };
  }, [checkedIds]);

  const handleExportCompletePdf = () => {
    setExportingGuide(true);
    try {
      generateCompleteGuideAndManualPdf(project, checkedIds, liveSnapshot);
      setToast({
        text: 'Guia Orientativo + Checklist de Auditoria + Manual O&M (PDF) exportado com sucesso.',
        tone: 'success',
      });
    } catch {
      setToast({ text: 'Não foi possível gerar o PDF completo.', tone: 'error' });
    } finally {
      setExportingGuide(false);
    }
  };

  const handleExportMarkdown = () => {
    try {
      exportGuideAndManualMarkdown(project, checkedIds, liveSnapshot);
      setToast({ text: 'Documento completo exportado em Markdown (.md).', tone: 'success' });
    } catch {
      setToast({ text: 'Falha ao exportar Markdown.', tone: 'error' });
    }
  };

  const handleExportSoftwarePdf = async () => {
    setExportingSoftware(true);
    try {
      await generateIllustratedManualPdf(project, {
        cadImport: IMG_CAD_IMPORT,
        hydraulics: IMG_HYDRAULICS,
        multifloor: IMG_MULTIFLOOR,
      });
      setToast({ text: 'Manual Técnico Ilustrado do Software (PDF) exportado.', tone: 'success' });
    } catch {
      setToast({ text: 'Não foi possível gerar o manual ilustrado PDF.', tone: 'error' });
    } finally {
      setExportingSoftware(false);
    }
  };

  const TABS: Array<{
    id: ManualTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
  }> = [
    { id: 'GUIA', label: 'Guia do Projetista', icon: BookOpen },
    {
      id: 'CHECKLIST',
      label: 'Auditoria & Checklist',
      icon: ClipboardCheck,
      badge: `${checklistStats.done}/${checklistStats.total}`,
    },
    { id: 'OPERACAO', label: 'Manual O&M (Usuário)', icon: Wrench },
    { id: 'SOFTWARE', label: 'Manual do Software', icon: Compass },
  ];

  return (
    <div className="h-full flex flex-col bg-[#0B0F17]">
      {/* Sticky Header + Tabs */}
      <div className="px-5 pt-4 pb-0 bg-[#0F1623] border-b border-[#1E293B] shrink-0">
        <div className="max-w-6xl mx-auto space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[#38BDF8] text-[11px] font-mono uppercase tracking-wider">
                <BookOpen className="w-3.5 h-3.5" />
                Biblioteca Técnica & Operacional · NFPA 13 · NBR 10897 · NBR 13714 · NFPA 25
              </div>
              <h1 className="text-lg font-bold text-white">
                Guia Orientativo, Auditoria & Manual do Usuário
              </h1>
              <p className="text-xs text-[#94A3B8]">
                Referência completa de projeto (Sprinklers, High-Piled Storage e Hidrantes), revisão técnica e operação/manutenção predial.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleExportMarkdown}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] hover:bg-[#334155] border border-[#334155] text-xs font-medium text-[#E2E8F0] cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#38BDF8]" />
                Exportar .MD
              </button>
              <button
                onClick={handleExportSoftwarePdf}
                disabled={exportingSoftware}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1E293B] hover:bg-[#334155] border border-[#334155] text-xs font-medium text-[#E2E8F0] cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5 text-[#34D399]" />
                {exportingSoftware ? 'Gerando...' : 'Manual Ilustrado PDF'}
              </button>
              <button
                onClick={handleExportCompletePdf}
                disabled={exportingGuide}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                {exportingGuide ? 'Gerando PDF...' : 'Exportar Guia + Manual (PDF)'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-[#38BDF8] text-white bg-[#0B0F17]/60'
                      : 'border-transparent text-[#94A3B8] hover:text-white hover:bg-[#111824]/60'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#38BDF8]' : ''}`} />
                  {tab.label}
                  {tab.badge && (
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                        checklistStats.pct === 100
                          ? 'bg-[#064E3B] text-[#6EE7B7]'
                          : 'bg-[#1E293B] text-[#CBD5E1]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-5">
        <div className="max-w-6xl mx-auto space-y-8 pb-8">
          {/* ==================== TAB 1: GUIA DO PROJETISTA ==================== */}
          {activeTab === 'GUIA' && (
            <>
              {/* Quick Anchor Navigation */}
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
                {[
                  { href: '#guia-sprinklers', num: '01', title: 'Sprinklers', sub: 'Orientação, K e ampola', color: 'text-[#38BDF8]' },
                  { href: '#guia-highpiled', num: '02', title: 'High-Piled & Racks', sub: '11 seções NFPA 13', color: 'text-[#F59E0B]' },
                  { href: '#guia-hidrantes', num: '03', title: 'Hidrantes', sub: 'Topologias e Tipos', color: 'text-[#F87171]' },
                  { href: '#guia-perdas', num: '04', title: 'Perdas de Carga', sub: 'Memorial e NPSH', color: 'text-[#34D399]' },
                  { href: '#guia-nfpa20', num: '05', title: 'Skid NFPA 20', sub: '11 categorias CMI', color: 'text-[#FACC15]' },
                  { href: '#guia-dicas', num: '06', title: 'Dicas & Passo a Passo', sub: 'Fluxo no sistema', color: 'text-[#A78BFA]' },
                ].map((card) => (
                  <a
                    key={card.num}
                    href={card.href}
                    className="p-3 rounded-lg bg-[#0F1623] border border-[#1E293B] hover:border-[#334155] transition-colors block"
                  >
                    <div className={`font-mono text-[10px] font-bold ${card.color}`}>SEÇÃO {card.num}</div>
                    <div className="text-white font-semibold mt-0.5 text-[11px]">{card.title}</div>
                    <div className="text-[10px] text-[#94A3B8] mt-0.5">{card.sub}</div>
                  </a>
                ))}
              </div>

              {/* Section 1: Sprinklers */}
              <section id="guia-sprinklers" className="space-y-4 scroll-mt-4">
                <div className="flex items-center gap-2 border-b border-[#1E293B] pb-2">
                  <Gauge className="w-4 h-4 text-[#38BDF8]" />
                  <h2 className="text-base font-semibold text-white">
                    1. Classificação e Seleção de Sprinklers (NFPA 13 / NBR 10897)
                  </h2>
                </div>

                {/* Orientations Table */}
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#E2E8F0] uppercase tracking-wide">
                    1.1 Por Orientação
                  </h3>
                  <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Orientação</th>
                          <th className="px-3 py-2 font-medium">Posição / Defletor</th>
                          <th className="px-3 py-2 font-medium">Uso Recomendado</th>
                          <th className="px-3 py-2 font-medium">Observações Práticas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                        {SPRINKLER_ORIENTATIONS.map((row) => (
                          <tr key={row.type}>
                            <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">{row.type}</td>
                            <td className="px-3 py-2">{row.position}</td>
                            <td className="px-3 py-2">{row.recommendedUse}</td>
                            <td className="px-3 py-2 text-[#94A3B8]">{row.notes}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Response Table */}
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#E2E8F0] uppercase tracking-wide">
                    1.2 Por Resposta
                  </h3>
                  <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Tipo de Resposta</th>
                          <th className="px-3 py-2 font-medium">RTI</th>
                          <th className="px-3 py-2 font-medium">Aplicação</th>
                          <th className="px-3 py-2 font-medium">Dica de Engenharia</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                        {SPRINKLER_RESPONSES.map((row) => (
                          <tr key={row.type}>
                            <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">{row.type}</td>
                            <td className="px-3 py-2 font-mono text-[#38BDF8] whitespace-nowrap">{row.rti}</td>
                            <td className="px-3 py-2">{row.application}</td>
                            <td className="px-3 py-2 text-[#94A3B8]">{row.tip}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Applications Table */}
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#E2E8F0] uppercase tracking-wide">
                    1.3 Por Aplicação
                  </h3>
                  <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Aplicação</th>
                          <th className="px-3 py-2 font-medium">Característica</th>
                          <th className="px-3 py-2 font-medium">Fator K Típico</th>
                          <th className="px-3 py-2 font-medium">Uso Típico</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                        {SPRINKLER_APPLICATIONS.map((row) => (
                          <tr key={row.type}>
                            <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">{row.type}</td>
                            <td className="px-3 py-2">{row.characteristic}</td>
                            <td className="px-3 py-2 font-mono text-[#34D399] whitespace-nowrap">{row.typicalK}</td>
                            <td className="px-3 py-2 text-[#94A3B8]">{row.useCase}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Bulb Temperatures Table with real color swatches */}
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#E2E8F0] uppercase tracking-wide">
                    1.4 Por Temperatura de Ativação (Cor da Ampola)
                  </h3>
                  <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Temperatura Aprox.</th>
                          <th className="px-3 py-2 font-medium">Classificação</th>
                          <th className="px-3 py-2 font-medium">Cor da Ampola (Mais Comum)</th>
                          <th className="px-3 py-2 font-medium">Onde Aplicar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                        {BULB_TEMPERATURE_TABLE.map((row) => (
                          <tr key={row.tempRange}>
                            <td className="px-3 py-2 font-mono font-semibold text-white whitespace-nowrap">{row.tempRange}</td>
                            <td className="px-3 py-2 font-medium text-white">{row.classification}</td>
                            <td className="px-3 py-2">
                              <span className="inline-flex items-center gap-2">
                                <span className="inline-flex items-center gap-1">
                                  {row.hexColors.map((hex) => (
                                    <span
                                      key={hex}
                                      className="w-3 h-3 rounded-full border border-white/30 inline-block"
                                      style={{ backgroundColor: hex }}
                                    />
                                  ))}
                                </span>
                                <span>{row.colorName}</span>
                              </span>
                            </td>
                            <td className="px-3 py-2 text-[#94A3B8]">{row.typicalUse}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Most used + practical tips */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
                    <h4 className="font-semibold text-white">Mais Usados no Dia a Dia</h4>
                    <ul className="space-y-1.5 text-[#CBD5E1]">
                      {MOST_USED_DAILY.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-4 rounded-lg bg-[#064E3B]/20 border border-[#10B981]/35 space-y-2">
                    <h4 className="font-semibold text-[#6EE7B7]">Dicas Práticas de Seleção</h4>
                    <ul className="space-y-1.5 text-[#D1FAE5]">
                      {SPRINKLER_TIPS.map((tip) => (
                        <li key={tip} className="flex items-start gap-2">
                          <Info className="w-3.5 h-3.5 text-[#34D399] shrink-0 mt-0.5" />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>

              {/* Section 2: High-Piled Storage */}
              <section id="guia-highpiled" className="space-y-4 scroll-mt-4">
                <div className="flex items-center gap-2 border-b border-[#1E293B] pb-2">
                  <Warehouse className="w-4 h-4 text-[#F59E0B]" />
                  <h2 className="text-base font-semibold text-white">
                    2. Projeto de Sprinklers em Depósitos / Armazéns (High-Piled Storage)
                  </h2>
                </div>

                {/* 7-Step Flow */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[#E2E8F0] uppercase tracking-wide">
                    2.1 Ordem Prática de Projeto (7 Etapas)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    {HIGH_PILED_STEPS.map((s) => (
                      <div key={s.step} className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded bg-[#451A03] border border-[#F59E0B]/50 text-[#FBBF24] font-mono font-bold flex items-center justify-center shrink-0">
                            {s.step}
                          </span>
                          <span className="font-semibold text-white">{s.title}</span>
                        </div>
                        <p className="text-[#CBD5E1] leading-relaxed">{s.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mandatory Criteria Matrix */}
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#E2E8F0] uppercase tracking-wide">
                    2.2 Critérios Obrigatórios a Observar (NFPA 13)
                  </h3>
                  <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Critério</th>
                          <th className="px-3 py-2 font-medium">Regra Técnica</th>
                          <th className="px-3 py-2 font-medium">Alerta / Risco</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                        {HIGH_PILED_CRITERIA_MATRIX.map((row) => (
                          <tr key={row.criterion}>
                            <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">{row.criterion}</td>
                            <td className="px-3 py-2">{row.technicalRule}</td>
                            <td className="px-3 py-2 text-[#FDE68A]">{row.riskNote}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              {/* Section 3: Hydrants NBR 13714 */}
              <section id="guia-hidrantes" className="space-y-4 scroll-mt-4">
                <div className="flex items-center gap-2 border-b border-[#1E293B] pb-2">
                  <Flame className="w-4 h-4 text-[#F87171]" />
                  <h2 className="text-base font-semibold text-white">
                    3. Redes de Hidrantes e Mangotinhos (NBR 13714)
                  </h2>
                </div>

                {/* Topologies */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  {HYDRANT_TOPOLOGIES.map((t) => (
                    <div key={t.name} className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">{t.name}</span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#1E293B] text-[#FDE68A]">
                          {t.reliability}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#38BDF8] font-medium">{t.bestFor}</div>
                      <p className="text-[#CBD5E1] leading-relaxed">{t.notes}</p>
                    </div>
                  ))}
                </div>

                {/* Types Table */}
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#E2E8F0] uppercase tracking-wide">
                    3.1 Tipos de Sistema (NBR 13714)
                  </h3>
                  <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Tipo</th>
                          <th className="px-3 py-2 font-medium">Mangueira</th>
                          <th className="px-3 py-2 font-medium">Diâmetro</th>
                          <th className="px-3 py-2 font-medium">Comp. Máx.</th>
                          <th className="px-3 py-2 font-medium text-center">Saídas</th>
                          <th className="px-3 py-2 font-medium">Vazão Mín. Ponto</th>
                          <th className="px-3 py-2 font-medium">Vazão Total (2)</th>
                          <th className="px-3 py-2 font-medium">Esguicho Típico</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                        {HYDRANT_SYSTEM_TYPES.map((h) => (
                          <tr key={h.type}>
                            <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">{h.type}</td>
                            <td className="px-3 py-2">{h.hoseType}</td>
                            <td className="px-3 py-2 font-mono text-[#38BDF8] whitespace-nowrap">{h.diameter}</td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap">{h.maxLength}</td>
                            <td className="px-3 py-2 font-mono text-center">{h.simultaneous}</td>
                            <td className="px-3 py-2 font-mono text-white whitespace-nowrap">{h.minFlowPoint}</td>
                            <td className="px-3 py-2 font-mono font-semibold text-[#F87171] whitespace-nowrap">{h.totalFlow}</td>
                            <td className="px-3 py-2">{h.nozzle}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mandatory Hydrant Rules */}
                <div className="p-4 rounded-lg bg-[#450A0A]/25 border border-[#EF4444]/35 text-xs space-y-2">
                  <h4 className="font-semibold text-[#FCA5A5]">Critérios de Diâmetros, Mangueiras, Esguichos e Desempenho</h4>
                  <ul className="space-y-1.5 text-[#FECACA]">
                    {HYDRANT_GUIDELINES.map((g) => (
                      <li key={g} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#F87171] shrink-0 mt-0.5" />
                        <span>{g}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              {/* Section 4: Head Losses in Memorial */}
              <section id="guia-perdas" className="space-y-4 scroll-mt-4">
                <div className="flex items-center gap-2 border-b border-[#1E293B] pb-2">
                  <Layers className="w-4 h-4 text-[#34D399]" />
                  <h2 className="text-base font-semibold text-white">
                    4. Perdas de Carga Obrigatórias no Memorial de Cálculo
                  </h2>
                </div>
                <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Parcela de Perda</th>
                        <th className="px-3 py-2 font-medium">Equação / Método</th>
                        <th className="px-3 py-2 font-medium">Componentes a Incluir</th>
                        <th className="px-3 py-2 font-medium">Limites & Dicas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                      {HEAD_LOSS_COMPONENTS.map((c) => (
                        <tr key={c.category}>
                          <td className="px-3 py-2 font-semibold text-white">{c.category}</td>
                          <td className="px-3 py-2 font-mono text-[11px] text-[#34D399]">{c.formulaOrMethod}</td>
                          <td className="px-3 py-2">{c.elements}</td>
                          <td className="px-3 py-2 text-[#94A3B8]">{c.limitsAndTips}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Section 5: 11-Category NFPA 20 Pump Room SKID */}
              <section id="guia-nfpa20" className="space-y-4 scroll-mt-4">
                <div className="flex items-center gap-2 border-b border-[#1E293B] pb-2">
                  <Wrench className="w-4 h-4 text-[#FACC15]" />
                  <h2 className="text-base font-semibold text-white">
                    5. Casa de Bombas NFPA 20 — Skid Completo (11 Categorias)
                  </h2>
                </div>
                <div className="p-3.5 rounded-lg bg-[#450A0A]/30 border border-[#EF4444]/40 text-xs text-[#FECACA] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                  <span className="font-medium">{NFPA20_GOLDEN_RULE}</span>
                </div>
                <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                      <tr>
                        <th className="px-3 py-2 font-medium w-10 text-center">#</th>
                        <th className="px-3 py-2 font-medium">Categoria</th>
                        <th className="px-3 py-2 font-medium">Componentes Obrigatórios</th>
                        <th className="px-3 py-2 font-medium">Observação Crítica</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                      {NFPA20_PUMP_SKID_COMPONENTS.map((c) => (
                        <tr key={c.num}>
                          <td className="px-3 py-2 font-mono font-bold text-[#FACC15] text-center">{c.num}</td>
                          <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">{c.category}</td>
                          <td className="px-3 py-2">{c.components}</td>
                          <td className="px-3 py-2 text-[#FDE68A]">{c.criticalNote}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 11-Category Rack Data Table */}
                <div className="space-y-1.5 pt-2">
                  <h3 className="text-xs font-semibold text-[#E2E8F0] uppercase tracking-wide">
                    Dados Obrigatórios de Estantes / Racks (11 Seções NFPA 13)
                  </h3>
                  <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                        <tr>
                          <th className="px-3 py-2 font-medium w-10 text-center">#</th>
                          <th className="px-3 py-2 font-medium">Seção</th>
                          <th className="px-3 py-2 font-medium">Dados Necessários</th>
                          <th className="px-3 py-2 font-medium">Impacto no Projeto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                        {RACK_DATA_CHECKLIST_11.map((r) => (
                          <tr key={r.num}>
                            <td className="px-3 py-2 font-mono font-bold text-[#FB923C] text-center">{r.num}</td>
                            <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">{r.section}</td>
                            <td className="px-3 py-2">{r.requiredData}</td>
                            <td className="px-3 py-2 text-[#94A3B8]">{r.impact}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              {/* Section 6: Designer Tips & Step-by-Step Software Guide */}
              <section id="guia-dicas" className="space-y-4 scroll-mt-4">
                <div className="flex items-center gap-2 border-b border-[#1E293B] pb-2">
                  <Compass className="w-4 h-4 text-[#A78BFA]" />
                  <h2 className="text-base font-semibold text-white">
                    6. Dicas do Projetista &amp; Manual Passo a Passo no Sistema
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {DESIGNER_TIPS_LIST.map((d) => (
                    <div key={d.title} className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-1.5">
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#1E293B] text-[#38BDF8] font-bold">
                        {d.tag}
                      </span>
                      <div className="font-semibold text-white">{d.title}</div>
                      <p className="text-[#CBD5E1] leading-relaxed">{d.tip}</p>
                    </div>
                  ))}
                </div>
                <div className="space-y-2 pt-1">
                  <h3 className="text-xs font-semibold text-[#E2E8F0] uppercase tracking-wide">
                    Manual Passo a Passo — Uso do SYGMA SprinkCAD AI Pro
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {STEP_BY_STEP_USER_MANUAL.map((s) => (
                      <div key={s.step} className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B] flex items-start gap-3">
                        <span className="w-6 h-6 rounded bg-[#1E3A8A] border border-[#3B82F6]/50 text-[#93C5FD] font-mono font-bold flex items-center justify-center shrink-0">
                          {s.step}
                        </span>
                        <div className="space-y-1">
                          <div className="text-[11px] font-mono text-[#38BDF8]">{s.module}</div>
                          <div className="font-semibold text-white">{s.action}</div>
                          <p className="text-[#CBD5E1] leading-relaxed">{s.details}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </>
          )}

          {/* ==================== TAB 2: AUDITORIA & CHECKLIST ==================== */}
          {activeTab === 'CHECKLIST' && (
            <div className="space-y-6">
              {/* Live Automatic Audit Snapshot */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-white flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#38BDF8]" />
                    Auditoria Automática do Projeto Ativo ({project.metadata.name})
                  </h2>
                  <span className="font-mono text-[11px] text-[#94A3B8]">
                    Norma: {project.metadata.standard} · {project.metadata.hydraulicMethod}
                  </span>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
                    <div className="text-[#94A3B8]">Modelo CAD</div>
                    <div className="text-lg font-bold font-mono text-white mt-0.5">
                      {liveSnapshot.totalSprinklers} / {liveSnapshot.totalPipes}
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">sprinklers / trechos</div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
                    <div className="text-[#94A3B8]">Ortogonalidade 90°</div>
                    <div
                      className={`text-lg font-bold font-mono mt-0.5 ${
                        liveSnapshot.nonOrthogonalPipes === 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                      }`}
                    >
                      {liveSnapshot.nonOrthogonalPipes === 0 ? '100% OK' : `${liveSnapshot.nonOrthogonalPipes} diag.`}
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">trechos fora de ângulo reto</div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
                    <div className="text-[#94A3B8]">Cálculo Hidráulico</div>
                    <div
                      className={`text-lg font-bold font-mono mt-0.5 ${
                        liveSnapshot.hydraulicValid && liveSnapshot.converged ? 'text-[#34D399]' : 'text-[#FBBF24]'
                      }`}
                    >
                      {liveSnapshot.hydraulicValid ? (liveSnapshot.converged ? 'Convergido' : 'Falhou') : 'Pendente'}
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">
                      {liveSnapshot.totalDemandLmin != null
                        ? `Demanda: ${liveSnapshot.totalDemandLmin.toFixed(1)} L/min`
                        : 'Execute o solver hidráulico'}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B]">
                    <div className="text-[#94A3B8]">Velocidade Máxima</div>
                    <div
                      className={`text-lg font-bold font-mono mt-0.5 ${
                        liveSnapshot.maxVelocityMs == null
                          ? 'text-[#94A3B8]'
                          : liveSnapshot.maxVelocityMs <= 5.0
                            ? 'text-[#34D399]'
                            : 'text-[#F87171]'
                      }`}
                    >
                      {liveSnapshot.maxVelocityMs != null ? `${liveSnapshot.maxVelocityMs.toFixed(2)} m/s` : '—'}
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">limite rede ≤ 5,0 m/s</div>
                  </div>
                </div>

                {liveSnapshot.auditItems.length > 0 && (
                  <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Norma</th>
                          <th className="px-3 py-2 font-medium">Regra Verificada</th>
                          <th className="px-3 py-2 font-medium">Medido</th>
                          <th className="px-3 py-2 font-medium">Alvo</th>
                          <th className="px-3 py-2 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B]">
                        {liveSnapshot.auditItems.slice(0, 10).map((item) => (
                          <tr key={item.id}>
                            <td className="px-3 py-2 font-mono text-[11px] text-[#38BDF8]">{item.standard}</td>
                            <td className="px-3 py-2 text-white">{item.rule}</td>
                            <td className="px-3 py-2 font-mono text-[#CBD5E1]">{item.measuredValue}</td>
                            <td className="px-3 py-2 font-mono text-[#94A3B8]">{item.targetValue}</td>
                            <td
                              className={`px-3 py-2 font-mono text-[11px] font-semibold ${
                                item.status === 'CONFORME'
                                  ? 'text-[#34D399]'
                                  : item.status === 'NAO_CONFORME'
                                    ? 'text-[#F87171]'
                                    : 'text-[#FBBF24]'
                              }`}
                            >
                              {item.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Progress + Filters */}
              <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Checklist Completo de Auditoria e Revisão (3 Fases)
                    </h2>
                    <p className="text-xs text-[#94A3B8]">
                      Progresso salvo automaticamente no navegador. Os itens marcados entram diretamente no PDF exportado.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {(['ALL', 'PENDING', 'CRITICAL'] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setChecklistFilter(f)}
                        className={`px-2.5 py-1 rounded border cursor-pointer ${
                          checklistFilter === f
                            ? 'bg-[#2563EB] border-[#3B82F6] text-white font-semibold'
                            : 'bg-[#111824] border-[#334155] text-[#CBD5E1] hover:text-white'
                        }`}
                      >
                        {f === 'ALL' ? 'Todos' : f === 'PENDING' ? 'Pendentes' : `Críticos (${checklistStats.criticalPending})`}
                      </button>
                    ))}
                    <button
                      onClick={resetChecklist}
                      className="flex items-center gap-1 px-2.5 py-1 rounded border border-[#334155] bg-[#111824] text-[#94A3B8] hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Limpar
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1 h-2.5 rounded-full bg-[#1E293B] overflow-hidden">
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${checklistStats.pct}%`,
                        backgroundColor: checklistStats.pct === 100 ? '#10B981' : '#38BDF8',
                      }}
                    />
                  </div>
                  <span className="font-mono text-xs font-semibold text-white tabular-nums">
                    {checklistStats.done}/{checklistStats.total} ({checklistStats.pct}%)
                  </span>
                </div>
              </div>

              {/* Phases */}
              <div className="space-y-5">
                {AUDIT_CHECKLIST_PHASES.map((phase) => {
                  const phaseDone = phase.items.filter((i) => Boolean(checkedIds[i.id])).length;
                  const visibleItems = phase.items.filter((i) => {
                    if (checklistFilter === 'PENDING') return !checkedIds[i.id];
                    if (checklistFilter === 'CRITICAL') return Boolean(i.critical) && !checkedIds[i.id];
                    return true;
                  });
                  return (
                    <section key={phase.id} className="rounded-lg border border-[#1E293B] bg-[#0F1623] overflow-hidden">
                      <div className="px-4 py-3 bg-[#111824] border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-white">{phase.title}</h3>
                          <p className="text-[11px] text-[#94A3B8]">{phase.subtitle}</p>
                        </div>
                        <span className="font-mono text-xs text-[#38BDF8]">
                          {phaseDone}/{phase.items.length} OK
                        </span>
                      </div>
                      <div className="divide-y divide-[#1E293B]">
                        {visibleItems.length === 0 ? (
                          <div className="px-4 py-4 text-xs text-[#64748B]">
                            Nenhum item neste filtro — excelente progresso.
                          </div>
                        ) : (
                          visibleItems.map((item) => {
                            const checked = Boolean(checkedIds[item.id]);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => toggleCheck(item.id)}
                                className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-[#141D2E] transition-colors cursor-pointer"
                              >
                                {checked ? (
                                  <CheckSquare className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5" />
                                ) : (
                                  <Square className="w-4 h-4 text-[#64748B] shrink-0 mt-0.5" />
                                )}
                                <div className="flex-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                    <span className="font-semibold text-[#38BDF8]">{item.category}</span>
                                    <span className="font-mono text-[#94A3B8]">{item.normRef}</span>
                                    {item.critical && (
                                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#450A0A] text-[#FCA5A5] border border-[#EF4444]/40">
                                        CRÍTICO
                                      </span>
                                    )}
                                  </div>
                                  <div
                                    className={`text-xs mt-0.5 ${
                                      checked ? 'text-[#64748B] line-through' : 'text-[#E2E8F0]'
                                    }`}
                                  >
                                    {item.text}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TAB 3: MANUAL O&M (USUÁRIO) ==================== */}
          {activeTab === 'OPERACAO' && (
            <div className="space-y-8">
              {/* Responsibilities */}
              <section className="space-y-3">
                <h2 className="text-base font-semibold text-white border-b border-[#1E293B] pb-2">
                  1. Responsabilidades Legais e Operacionais
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {OM_RESPONSIBILITIES.map((r) => (
                    <div key={r.role} className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
                      <div className="font-semibold text-white text-sm">{r.role}</div>
                      <p className="text-[#94A3B8]">{r.summary}</p>
                      <ul className="space-y-1.5 text-[#CBD5E1] pt-1">
                        {r.duties.map((d) => (
                          <li key={d} className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                            <span>{d}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>

              {/* Inspection Schedule */}
              <section className="space-y-3">
                <h2 className="text-base font-semibold text-white border-b border-[#1E293B] pb-2">
                  2. Cronograma de Inspeções e Testes Periódicos (ITM — NFPA 25 / NBR 13714)
                </h2>
                <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Periodicidade</th>
                        <th className="px-3 py-2 font-medium">Subsistema</th>
                        <th className="px-3 py-2 font-medium">Atividade de Inspeção / Teste</th>
                        <th className="px-3 py-2 font-medium">Critério de Aceitação</th>
                        <th className="px-3 py-2 font-medium">Norma</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B] text-[#CBD5E1]">
                      {INSPECTION_SCHEDULE_TABLE.map((row) => (
                        <tr key={row.frequency}>
                          <td className="px-3 py-2 font-semibold text-[#34D399] whitespace-nowrap">{row.frequency}</td>
                          <td className="px-3 py-2 font-medium text-white whitespace-nowrap">{row.subsystem}</td>
                          <td className="px-3 py-2">{row.activity}</td>
                          <td className="px-3 py-2 text-[#94A3B8]">{row.criteria}</td>
                          <td className="px-3 py-2 font-mono text-[11px] text-[#38BDF8] whitespace-nowrap">{row.ref}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Preventive Maintenance */}
              <section className="space-y-3">
                <h2 className="text-base font-semibold text-white border-b border-[#1E293B] pb-2">
                  3. Manutenção Preventiva por Subsistema
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  {PREVENTIVE_MAINTENANCE_ITEMS.map((block) => (
                    <div key={block.system} className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
                      <div className="flex items-center gap-2 font-semibold text-white">
                        <Wrench className="w-3.5 h-3.5 text-[#F59E0B]" />
                        {block.system}
                      </div>
                      <ul className="space-y-1.5 text-[#CBD5E1]">
                        {block.actions.map((a) => (
                          <li key={a} className="flex items-start gap-2">
                            <span className="text-[#F59E0B] font-bold">•</span>
                            <span>{a}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>

              {/* Emergency Protocol */}
              <section className="space-y-3">
                <h2 className="text-base font-semibold text-white border-b border-[#1E293B] pb-2">
                  4. Ações em Caso de Incêndio e Recomposição do Sistema
                </h2>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                  {FIRE_EMERGENCY_PROTOCOL.map((phase) => (
                    <div
                      key={phase.phase}
                      className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2.5"
                      style={{ borderTopWidth: '3px', borderTopColor: phase.colorHex }}
                    >
                      <div className="font-semibold text-white">{phase.phase}</div>
                      <ul className="space-y-2 text-[#CBD5E1]">
                        {phase.steps.map((s) => (
                          <li key={s} className="flex items-start gap-2">
                            <span className="font-mono text-[#94A3B8] shrink-0">→</span>
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>

              {/* Required Site Documents */}
              <section className="space-y-3">
                <h2 className="text-base font-semibold text-white border-b border-[#1E293B] pb-2">
                  5. Documentação Obrigatória que Deve Permanecer na Edificação
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {REQUIRED_SITE_DOCUMENTS.map((docItem, idx) => (
                    <div
                      key={docItem}
                      className="p-3 rounded-lg bg-[#0F1623] border border-[#1E293B] flex items-start gap-3 text-[#CBD5E1]"
                    >
                      <span className="w-6 h-6 rounded bg-[#1E293B] text-[#38BDF8] font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span>{docItem}</span>
                    </div>
                  ))}
                </div>
              </section>

              <div className="p-3.5 rounded bg-[#271D0D]/50 border border-[#F59E0B]/40 text-[11px] text-[#FDE68A] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Aviso Legal: Este manual deve ser personalizado com os dados reais da edificação (nome do responsável, contatos 24h da manutenção, localização das VGAs e CMI) e validado por engenheiro habilitado junto ao Corpo de Bombeiros (AHJ) e seguradora.
                </span>
              </div>
            </div>
          )}

          {/* ==================== TAB 4: MANUAL DO SOFTWARE (ORIGINAL ILUSTRADO) ==================== */}
          {activeTab === 'SOFTWARE' && (
            <div className="space-y-8">
              {/* Chapter 1 */}
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#38BDF8]" />
                  <h2 className="text-base font-semibold text-white">1. Importação de Planta CAD, Calibração por 2 Pontos e Zonas Poligonais</h2>
                </div>
                <figure className="rounded-lg overflow-hidden border border-[#1E293B] bg-[#0F1623]">
                  <img src={IMG_CAD_IMPORT} alt="Diagrama de importação CAD, calibração por 2 pontos e zona poligonal" className="w-full h-auto block" />
                  <figcaption className="px-4 py-2.5 text-[11px] text-[#94A3B8] border-t border-[#1E293B]">
                    Figura 1 — Planta importada com calibração de escala por 2 pontos (12,50 m), região de implantação poligonal e rede ortogonal estritamente a 90°.
                  </figcaption>
                </figure>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#CBD5E1] leading-relaxed">
                  <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
                    <h3 className="font-semibold text-white">1.1 Início sem Exemplo & Escala</h3>
                    <p>O software inicia propositadamente em branco na aba <strong>Arquitetura</strong>. Importe ficheiros <strong>DXF</strong> (<code className="font-mono text-[#38BDF8]">LINE / LWPOLYLINE</code>) com seleção de unidade (<code className="font-mono">m / cm / mm</code>) ou imagens base <strong>PNG / JPEG</strong>.</p>
                    <p>Para escalar com precisão, clique em <strong>Calibrar 2 Pontos no CAD</strong>, marque dois pontos de dimensão conhecida na planta e informe a distância real em metros. O método funciona tanto para imagens quanto para DXF vetorial.</p>
                  </div>
                  <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
                    <h3 className="font-semibold text-white">1.2 Zona Retangular ou Poligonal</h3>
                    <p>Use a ferramenta <strong>Zona</strong> para retângulos rápidos ou <strong>Zona Poligonal</strong> para contornos irregulares (múltiplos cliques fechando com duplo-clique, <kbd className="px-1 rounded bg-[#1E293B]">Enter</kbd> ou clique próximo do 1.º vértice).</p>
                    <p>A distribuição automática de sprinklers respeita estritamente o interior do polígono (<code className="font-mono">pointInPolygon</code>) e realiza afastamento lateral automático de vigas estruturais.</p>
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#064E3B]/25 border border-[#10B981]/40 text-xs text-[#A7F3D0] flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <strong>Regra Estrita de 90° Ortogonal:</strong> Toda tubagem criada (automática, manual, desvios de colisões ou exportação DXF) mantém exclusivamente alinhamentos a 0°, 90° (plano XY) ou vertical pura (eixo Z). Trechos desenhados na diagonal são convertidos automaticamente em dois trechos ortogonais ligados por joelho 90°.
                  </div>
                </div>
              </section>

              {/* Chapter 2 */}
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#38BDF8]" />
                  <h2 className="text-base font-semibold text-white">2. Sobreposição de Níveis, Plantas Diferentes e Telhados Inclinados</h2>
                </div>
                <figure className="rounded-lg overflow-hidden border border-[#1E293B] bg-[#0F1623]">
                  <img src={IMG_MULTIFLOOR} alt="Vista isométrica de torre apoiada sobre pódio comercial com cobertura duas águas" className="w-full h-auto block" />
                  <figcaption className="px-4 py-2.5 text-[11px] text-[#94A3B8] border-t border-[#1E293B]">
                    Figura 2 — Modelo multipavimentos com formatos de planta distintos (pódio comercial largo + torre estreita), risers verticais alinhados e cobertura em duas águas.
                  </figcaption>
                </figure>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#CBD5E1] leading-relaxed">
                  <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-1.5">
                    <h3 className="font-semibold text-white">Plantas Diferentes por Nível</h3>
                    <p>Cada pavimento possui geometria, cota <code className="font-mono">z</code>, pé-direito, planta base e zonas independentes. No CAD 2D, use o seletor <strong>Sobreposição</strong> para projetar outro piso tracejado atrás do atual (mostrando o desnível Δz).</p>
                  </div>
                  <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-1.5">
                    <h3 className="font-semibold text-white">Telhado 1 Água / 2 Águas</h3>
                    <p>Na aba <strong>Sprinklers</strong>, configure <em>Plana</em>, <em>1 Água</em> ou <em>2 Águas</em>, inclinação em graus e eixo da cumeeira (X ou Y). Cada bico recebe a sua cota <code className="font-mono">z(x,y)</code> real acompanhando o forro, refletida no BIM 3D.</p>
                  </div>
                  <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-1.5">
                    <h3 className="font-semibold text-white">Área Remota & Regra +30%</h3>
                    <p>Utilize a ferramenta <strong>Área Remota</strong> no CAD 2D. O sistema compara a área desenhada com o requisito normativo e aplica automaticamente <strong>+30%</strong> quando a inclinação supera <code className="font-mono">9.46° (2:12)</code> conforme NFPA 13, emitindo avisos claros se subdimensionada.</p>
                  </div>
                </div>
              </section>

              {/* Chapter 3 */}
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <Gauge className="w-4 h-4 text-[#38BDF8]" />
                  <h2 className="text-base font-semibold text-white">3. Hidráulica, Curvas Características, FDT, NPSH e Dimensionamento NFPA 13</h2>
                </div>
                <figure className="rounded-lg overflow-hidden border border-[#1E293B] bg-[#0F1623]">
                  <img src={IMG_HYDRAULICS} alt="Curva característica da bomba vs curva do sistema e perfil de pressões" className="w-full h-auto block" />
                  <figcaption className="px-4 py-2.5 text-[11px] text-[#94A3B8] border-t border-[#1E293B]">
                    Figura 3 — Curva bomba × sistema (ponto de operação), perfil de pressão residual nos sprinklers e linha limite de velocidade.
                  </figcaption>
                </figure>
                <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] text-xs text-[#CBD5E1] space-y-2 leading-relaxed">
                  <p><strong>Solver Newton-Raphson Nodal + Hardy-Cross:</strong> Suporta redes em árvore (Tree), anel (Loop) e grelha (Grid) com equações <strong>Hazen-Williams (SI)</strong> e <strong>Darcy-Weisbach (Colebrook-White)</strong>. Calcula pressão dinâmica (<code className="font-mono">Pv = ρ·v²/2</code>), tempo estimado de chegada de água (<strong>FDT</strong> para sistemas Secos/Pré-Ação) e margem de cavitação (<strong>NPSHa vs. NPSHr</strong>).</p>
                  <p><strong>Fórmulas Nucleares:</strong> Descarga do sprinkler <code className="font-mono text-[#38BDF8]">Q = K·√P</code>; perda Hazen-Williams SI <code className="font-mono text-[#38BDF8]">hf = 10.674·L·Q^1.852 / (C^1.852·D^4.8704)</code>; Darcy-Weisbach <code className="font-mono text-[#38BDF8]">hf = f·(L/D)·v²/(2g)</code>; pressão dinâmica <code className="font-mono text-[#38BDF8]">Pv = ρ·v²/2</code>.</p>
                </div>
                <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Classe de Risco</th>
                        <th className="px-3 py-2 font-medium text-right">Densidade (mm/min)</th>
                        <th className="px-3 py-2 font-medium text-right">Área Base (m²)</th>
                        <th className="px-3 py-2 font-medium text-right">Espaç. Máx. (m)</th>
                        <th className="px-3 py-2 font-medium text-right">Área/Bico Máx. (m²)</th>
                        <th className="px-3 py-2 font-medium text-right">Duração</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B] font-mono">
                      {[
                        ['LH — Leve', '4.1', '139', '4.6', '20.9', '30 min'],
                        ['OH1 — Ordinário 1', '6.1', '139', '4.6', '12.1', '60 min'],
                        ['OH2 — Ordinário 2', '8.1', '139', '4.6', '12.1', '60–90 min'],
                        ['EH1 — Extra 1', '12.2', '232', '3.7', '9.3', '90 min'],
                        ['EH2 — Extra 2', '16.3', '232', '3.7', '9.3', '120 min'],
                      ].map(([cls, d, a, s, apb, dur]) => (
                        <tr key={cls}>
                          <td className="px-3 py-2 font-sans text-white">{cls}</td>
                          <td className="px-3 py-2 text-right text-[#38BDF8]">{d}</td>
                          <td className="px-3 py-2 text-right text-white">{a}</td>
                          <td className="px-3 py-2 text-right text-white">{s}</td>
                          <td className="px-3 py-2 text-right text-white">{apb}</td>
                          <td className="px-3 py-2 text-right text-[#94A3B8]">{dur}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Chapter 4: Honesty Matrix */}
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <Info className="w-4 h-4 text-[#F59E0B]" />
                  <h2 className="text-base font-semibold text-white">4. Matriz de Capacidades Reais vs. Integrações Desktop Externas</h2>
                </div>
                <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Funcionalidade</th>
                        <th className="px-3 py-2 font-medium">Execução</th>
                        <th className="px-3 py-2 font-medium">Observação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B]">
                      {[
                        ['CAD 2D (polígono, área remota, overlay pisos, 90°)', 'Completa no Browser', 'Sem plugins necessários'],
                        ['BIM 3D Three.js + coberturas inclinadas + IFC 2x3/4', 'Completa no Browser', 'Exportação IFC real'],
                        ['Solver Newton-Raphson + Hardy-Cross (HW / DW)', 'Completa no Browser', '4 benchmarks analíticos aprovados'],
                        ['Auto-sizing NFPA 13, FDT, NPSH, Pv', 'Completa no Browser', 'Cálculos determinísticos'],
                        ['Stocklisting 6 m FFD + Sísmico + Excel (.xls) / CSV', 'Completa no Browser', 'Cálculo real de sobra %'],
                        ['Relatórios PDF executivos com gráficos vetoriais', 'Completa no Browser', 'Inclui guia completo + manual O&M'],
                        ['Plugins nativos AutoCAD / Revit / Navisworks / DWG SDK', 'Requer Desktop/SDK', 'Interoperabilidade via DXF e IFC'],
                      ].map(([fn, st, note]) => (
                        <tr key={fn}>
                          <td className="px-3 py-2 text-white">{fn}</td>
                          <td className={`px-3 py-2 font-mono text-[11px] ${st.includes('Completa') ? 'text-[#34D399]' : 'text-[#F59E0B]'}`}>{st}</td>
                          <td className="px-3 py-2 text-[#94A3B8]">{note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p-3 rounded bg-[#271D0D]/50 border border-[#F59E0B]/40 text-[11px] text-[#FDE68A] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Aviso de Responsabilidade: Todos os cálculos normativos, FDT simplificado, estimativas sísmicas e custos BOQ têm caráter técnico indicativo e requerem revisão e assinatura por engenheiro habilitado e aprovação pela autoridade competente (AHJ).</span>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
