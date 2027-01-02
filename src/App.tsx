import React, { useEffect, useMemo, useState } from 'react';
import {
  FolderOpen,
  PenTool,
  Building2,
  Droplets,
  Flame,
  GitBranch,
  Gauge,
  Activity,
  ShieldCheck,
  Box,
  AlertOctagon,
  Package,
  FileText,
  Bot,
  Settings2,
  Undo2,
  Redo2,
  Play,
  X,
  BookOpen,
  LogOut,
  LayoutGrid,
} from 'lucide-react';
import { SplashAccessScreen, type AuthSession } from './components/SplashAccessScreen';
import { IndependentViewsPanel } from './components/IndependentViewsPanel';
import { useProjectStore } from './store/useProjectStore';
import { detectInterferences } from './engines/interferenceEngine';
import { CadCanvas2D } from './components/CadCanvas2D';
import { BimViewer3D } from './components/BimViewer3D';
import { InspectorPanel } from './components/InspectorPanel';
import { HydraulicsView } from './components/HydraulicsView';
import { NormativeAuditView, PumpsView } from './components/PumpAndNormativeView';
import { ClashDetectionView, MaterialsBoqView } from './components/ClashAndBoqView';
import {
  ArchitectureImportView,
  ManagementView,
  PipeRoutingView,
  ProjectOverviewView,
  ReportsView,
  SprinklersDesignView,
} from './components/DesignToolsViews';
import { AiCopilotView } from './components/AiCopilotView';
import { ManualView } from './components/ManualView';
import { HydrantsView } from './components/HydrantsView';
import type { ActiveWorkspaceTab } from './types/projectModel';

const NAV_ITEMS: Array<{
  id: ActiveWorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'PROJETO', label: 'Projeto', icon: FolderOpen },
  { id: 'CAD', label: 'CAD', icon: PenTool },
  { id: 'VISTAS', label: 'Vistas 2D', icon: LayoutGrid },
  { id: 'ARQUITETURA', label: 'Arquitetura', icon: Building2 },
  { id: 'SPRINKLERS', label: 'Sprinklers', icon: Droplets },
  { id: 'HIDRANTES', label: 'Hidrantes', icon: Flame },
  { id: 'TUBAGENS', label: 'Tubagens', icon: GitBranch },
  { id: 'HIDRAULICA', label: 'Hidráulica', icon: Gauge },
  { id: 'BOMBAS', label: 'Bombas', icon: Activity },
  { id: 'NORMAS', label: 'Normas', icon: ShieldCheck },
  { id: 'BIM3D', label: 'BIM 3D', icon: Box },
  { id: 'INTERFERENCIAS', label: 'Interferências', icon: AlertOctagon },
  { id: 'MATERIAIS', label: 'Materiais', icon: Package },
  { id: 'RELATORIOS', label: 'Relatórios', icon: FileText },
  { id: 'IA', label: 'IA', icon: Bot },
  { id: 'GESTAO', label: 'Gestão', icon: Settings2 },
  { id: 'MANUAL', label: 'Manual', icon: BookOpen },
];

export default function App() {
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const {
    project,
    activeTab,
    activeFloorId,
    undoStack,
    redoStack,
    toastMessage,
    isCalculating,
    setActiveTab,
    setActiveFloorId,
    undo,
    redo,
    runHydraulics,
    setToast,
  } = useProjectStore();

  const handleLogout = async () => {
    const token = authSession?.token;
    setAuthSession(null);
    if (token) {
      try {
        await fetch('/api/access/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Session already cleared in memory
      }
    }
  };

  const criticalClashCount = useMemo(
    () => detectInterferences(project).filter((c) => c.severity === 'CRITICA').length,
    [project]
  );

  // Auto-dismiss toast
  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [toastMessage, setToast]);

  // Global Undo/Redo shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  if (!authSession) {
    return <SplashAccessScreen onAuthenticated={setAuthSession} />;
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0F17] text-[#E6ECF4] overflow-hidden">
      {/* Top Bar — Clean 3-zone layout */}
      <header className="h-12 shrink-0 flex items-center justify-between gap-6 px-4 bg-[#0F1623] border-b border-[#1E293B]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-[family-name:var(--font-display)] font-bold text-sm tracking-tight text-white whitespace-nowrap shrink-0">
            SYGMA SprinkCAD AI
          </span>
          <span className="hidden md:inline text-[#334155]">·</span>
          <span className="hidden md:inline text-xs text-[#94A3B8] truncate max-w-[260px]">
            {project.metadata.name}
          </span>
        </div>

        {/* Center floor selector & history */}
        <div className="flex items-center gap-2 shrink-0">
          <select
            value={activeFloorId}
            onChange={(e) => setActiveFloorId(e.target.value)}
            aria-label="Selecionar pavimento"
            className="px-2.5 py-1 rounded bg-[#0B0F17] border border-[#263142] text-xs font-mono text-white cursor-pointer"
          >
            {project.floors.map((fl) => (
              <option key={fl.id} value={fl.id}>
                {fl.code} — {fl.name} ({fl.elevation.toFixed(1)} m)
              </option>
            ))}
          </select>

          <button
            onClick={undo}
            disabled={undoStack.length === 0}
            title="Desfazer (Ctrl+Z)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#1E293B] disabled:opacity-30 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={redo}
            disabled={redoStack.length === 0}
            title="Refazer (Ctrl+Y)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#1E293B] disabled:opacity-30 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-[11px] font-mono text-[#94A3B8] whitespace-nowrap">
            {project.hydraulicResultsValid && project.hydraulicResults
              ? `Pmin ${project.hydraulicResults.minSprinklerPressureBar.toFixed(2)} bar · ${project.hydraulicResults.totalDemandLmin.toFixed(0)} L/min`
              : 'Recálculo pendente'}
          </span>
          <span className="hidden lg:inline text-[11px] font-mono text-[#CBD5E1] px-2 py-1 rounded bg-[#0B0F17] border border-[#1E293B] truncate max-w-[180px]" title={`${authSession.name} · ${authSession.maskedCpf}`}>
            {authSession.name.split(' ')[0]} · {authSession.maskedCpf}
          </span>
          <button
            onClick={runHydraulics}
            disabled={isCalculating}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {isCalculating ? 'A calcular...' : 'Calcular'}
          </button>
          <button
            onClick={handleLogout}
            title="Bloquear e sair da sessão"
            className="p-1.5 rounded text-[#94A3B8] hover:text-[#FCA5A5] hover:bg-[#2A1215] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Navigation Rail */}
        <nav className="w-40 lg:w-44 shrink-0 bg-[#0D131F] border-r border-[#1E293B] overflow-y-auto py-2 px-1.5 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const showClashCount = item.id === 'INTERFERENCIAS' && criticalClashCount > 0;
            const showHydroWarn = item.id === 'HIDRAULICA' && !project.hydraulicResultsValid;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2563EB]/20 text-white border border-[#2563EB]/50'
                    : 'text-[#94A3B8] hover:text-white hover:bg-[#162032] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {showClashCount && (
                  <span className="font-mono text-[10px] text-[#F87171]">{criticalClashCount}</span>
                )}
                {showHydroWarn && (
                  <span className="font-mono text-[10px] text-[#F59E0B]">!</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Central Viewport */}
        <main className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
          <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
            {activeTab === 'PROJETO' && <ProjectOverviewView />}
            {activeTab === 'CAD' && <CadCanvas2D />}
            {activeTab === 'VISTAS' && <IndependentViewsPanel />}
            {activeTab === 'ARQUITETURA' && <ArchitectureImportView />}
            {activeTab === 'SPRINKLERS' && <SprinklersDesignView />}
            {activeTab === 'HIDRANTES' && <HydrantsView />}
            {activeTab === 'TUBAGENS' && <PipeRoutingView />}
            {activeTab === 'HIDRAULICA' && <HydraulicsView />}
            {activeTab === 'BOMBAS' && <PumpsView />}
            {activeTab === 'NORMAS' && <NormativeAuditView />}
            {activeTab === 'BIM3D' && <BimViewer3D />}
            {activeTab === 'INTERFERENCIAS' && <ClashDetectionView />}
            {activeTab === 'MATERIAIS' && <MaterialsBoqView />}
            {activeTab === 'RELATORIOS' && <ReportsView />}
            {activeTab === 'IA' && <AiCopilotView authToken={authSession.token} />}
            {activeTab === 'GESTAO' && <ManagementView />}
            {activeTab === 'MANUAL' && <ManualView />}
          </div>

          {activeTab === 'CAD' && <InspectorPanel />}
        </main>
      </div>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-3 px-4 py-2.5 rounded-lg border text-xs shadow-lg max-w-md ${
            toastMessage.tone === 'error'
              ? 'bg-[#2A1215] border-[#EF4444]/60 text-[#FECACA]'
              : toastMessage.tone === 'warning'
                ? 'bg-[#271D0D] border-[#F59E0B]/60 text-[#FDE68A]'
                : toastMessage.tone === 'success'
                  ? 'bg-[#0D261D] border-[#10B981]/60 text-[#A7F3D0]'
                  : 'bg-[#111824] border-[#38BDF8]/50 text-[#E0F2FE]'
          }`}
        >
          <span>{toastMessage.text}</span>
          <button onClick={() => setToast(null)} className="text-current opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
