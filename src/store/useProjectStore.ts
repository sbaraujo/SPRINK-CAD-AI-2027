import { create } from 'zustand';
import type {
  ActiveWorkspaceTab,
  AiRecommendation,
  ArchitecturalElement,
  BlueprintUnderlay,
  BuildingFloor,
  CadAnnotation,
  CadLayerId,
  CadTool,
  ClashItem,
  CompartmentZone,
  ControlStationConfig,
  HydrantPoint,
  HydrantSystemConfig,
  NetworkTopologyType,
  PipeMaterialId,
  PipeNode,
  PipeSegment,
  Point2D,
  PumpConfiguration,
  PumpRoomConfig,
  ReservoirConfiguration,
  SprinklerHead,
  SprinklerOrientation,
  StorageRackConfig,
  SygmaProjectMetadata,
  SygmaProjectModel,
} from '../types/projectModel';
import { computeEquivalentLength, getAvailableDns, getPipeSpec, HAZARD_DESIGN_CRITERIA, PIPE_MATERIALS } from '../engines/catalog';
import { createId, dist3D, pointInPolygon, polygonArea } from '../engines/geometry';
import { autoRenumberNetwork, solveHydraulicNetwork } from '../engines/hydraulicEngine';
import {
  autoSizePipesNfpa13,
  enforceOrthogonal90Pipes,
  generateOrthogonalHydrantNetwork,
  generateOrthogonalPipeNetwork,
  optimizePipeDiameters,
  type Nfpa13SizingOptions,
  type Nfpa13SizingReport,
} from '../engines/pipeRouting';
import {
  createBlankProject,
  createCommercialMultiFloorTemplate,
  createSimpleWarehouseTemplate,
  createTowerOnPodiumTemplate,
} from '../engines/projectTemplates';
import { analyzeRemoteArea, generateSprinklersForZone } from '../engines/sprinklerLayout';
import {
  autoPlaceHydrantsForFloor,
  BRAZILIAN_HYDRANT_CRITERIA,
  DEFAULT_CONTROL_STATION,
  DEFAULT_HYDRANT_CONFIG,
  DEFAULT_PUMP_ROOM,
} from '../engines/fireProtectionExtras';
import type { IfcImportResult } from '../engines/bimIfcEngine';
import { validateImportFile } from '../engines/cadIoEngine';
import { DEFAULT_STORAGE_CONFIG } from '../engines/storageEngine';

const STORAGE_KEY = 'sygma_sprinkcad_pro_2027_v2';

export interface SelectedEntity {
  kind: 'SPRINKLER' | 'PIPE' | 'ARCH' | 'ZONE' | 'EQUIPMENT' | 'NODE';
  id: string;
}

interface StoreState {
  project: SygmaProjectModel;
  activeTab: ActiveWorkspaceTab;
  activeFloorId: string;
  overlayFloorId: string | null;
  activeTool: CadTool;
  selected: SelectedEntity | null;
  gridVisible: boolean;
  snapEnabled: boolean;
  orthoEnabled: boolean;
  osnapEnabled: boolean;
  gridStepM: number;
  isCalculating: boolean;
  toastMessage: { text: string; tone: 'info' | 'success' | 'warning' | 'error' } | null;
  undoStack: SygmaProjectModel[];
  redoStack: SygmaProjectModel[];
  showAllFloorsIn3D: boolean;
  floorCutOffsetM: number;
  highlightedClashId: string | null;
  lastSizingReport: Nfpa13SizingReport | null;

  // Navigation & UI
  setActiveTab: (tab: ActiveWorkspaceTab) => void;
  setActiveFloorId: (id: string) => void;
  setOverlayFloorId: (id: string | null) => void;
  setActiveTool: (tool: CadTool) => void;
  setSelected: (sel: SelectedEntity | null) => void;
  toggleGrid: () => void;
  toggleSnap: () => void;
  toggleOrtho: () => void;
  toggleOsnap: () => void;
  setGridStepM: (step: number) => void;
  setToast: (toast: StoreState['toastMessage']) => void;
  setShowAllFloorsIn3D: (v: boolean) => void;
  setFloorCutOffsetM: (v: number) => void;
  setHighlightedClashId: (id: string | null) => void;

  // History
  undo: () => void;
  redo: () => void;

  // Project Management
  startBlankProject: () => void;
  loadTemplate: (kind: 'MULTIFLOOR' | 'LOOP' | 'TOWER_PODIUM') => void;
  importProjectJson: (jsonText: string) => void;
  importIfcModel: (res: IfcImportResult) => void;
  updateMetadata: (patch: Partial<SygmaProjectMetadata>, invalidateHydro?: boolean) => void;
  createSnapshot: (label: string, summary?: string) => void;
  restoreSnapshot: (snapshotId: string) => void;
  resetLocalStorage: () => void;

  // Layers
  toggleLayerVisibility: (id: CadLayerId) => void;
  toggleLayerLock: (id: CadLayerId) => void;

  // Floors
  addFloor: (name: string, height: number) => void;
  duplicateFloor: (floorId: string) => void;
  updateFloor: (floorId: string, patch: Partial<BuildingFloor>) => void;
  setFloorUnderlay: (floorId: string, underlay: BlueprintUnderlay | undefined) => void;
  setFloorRemoteArea: (floorId: string, polygon: Array<{ x: number; y: number }> | undefined) => void;
  autoSelectRemoteArea: (floorId: string) => void;

  // CAD Elements
  addArchElement: (el: Omit<ArchitecturalElement, 'id'>) => void;
  importArchElements: (els: ArchitecturalElement[]) => void;
  scaleFloorArchElements: (floorId: string, scaleFactor: number, markConfirmed?: boolean) => void;
  updateArchElement: (id: string, patch: Partial<ArchitecturalElement>) => void;
  addZone: (zone: Omit<CompartmentZone, 'id' | 'areaM2'>) => void;
  updateZone: (id: string, patch: Partial<CompartmentZone>) => void;
  addAnnotation: (ann: Omit<CadAnnotation, 'id'>) => void;
  deleteSelected: () => void;

  // Sprinklers & Routing
  addSprinkler: (x: number, y: number, floorId: string, orientation?: SprinklerOrientation, kMetric?: number) => void;
  updateSprinkler: (id: string, patch: Partial<SprinklerHead>) => void;
  moveSprinkler: (id: string, x: number, y: number) => void;
  autoGenerateSprinklersForFloor: (floorId: string, orientation?: SprinklerOrientation, kMetric?: number) => void;
  addPipeBetweenPoints: (x1: number, y1: number, x2: number, y2: number, floorId: string, dn?: number, mat?: PipeMaterialId) => void;
  updatePipe: (id: string, patch: Partial<PipeSegment>) => void;
  upgradePipeDn: (pipeId: string) => void;
  autoRouteFloorNetwork: (floorId: string, topology: NetworkTopologyType, material: PipeMaterialId) => void;
  enforceOrthogonal90: (floorId?: string, silentIfClean?: boolean) => void;
  runTidyPipeRenumber: () => void;
  addWizardPreset: (kind: 'IN_RACK' | 'HYDRANT_COLUMN' | 'DROP_ARMOVER') => void;

  // Hydraulics, Pump & Reservoir
  runHydraulics: () => void;
  applyPipeOptimization: () => void;
  runNfpa13AutoSizing: (options?: Partial<Nfpa13SizingOptions>) => void;
  updatePump: (patch: Partial<PumpConfiguration>) => void;
  updateReservoir: (patch: Partial<ReservoirConfiguration>) => void;

  // Clash Remediation
  resolveClash: (clash: ClashItem) => void;
  resolveAllCriticalClashes: (clashes: ClashItem[]) => void;

  // AI Copilot History
  addAiEntry: (entry: Omit<AiRecommendation, 'id' | 'createdAt'>) => void;
  approveAiAction: (id: string) => void;
  rejectAiAction: (id: string) => void;

  // FX Daily Rate, Control Station (VGA), Pump Room (CMI) & Hydrants (NBR 13714 / COSCIP-RJ)
  fetchLiveEurBrlRate: () => Promise<void>;
  updateControlStation: (patch: Partial<ControlStationConfig>) => void;
  updatePumpRoom: (patch: Partial<PumpRoomConfig>) => void;
  updateHydrantConfig: (patch: Partial<HydrantSystemConfig>) => void;
  addHydrant: (x: number, y: number, floorId: string, kind?: HydrantPoint['kind']) => void;
  autoPlaceHydrants: (floorId?: string) => void;
  clearFloorHydrants: (floorId: string) => void;
  removeHydrant: (id: string) => void;
  updateZonePolygon: (zoneId: string, polygon: Point2D[]) => void;
  updateStorageConfig: (patch: Partial<StorageRackConfig>) => void;
  autoRouteHydrantsForFloor: (floorId: string, topology?: NetworkTopologyType) => void;
  autoRouteCompleteNetwork: (
    floorId: string,
    opts?: {
      ceilingHeightM?: number;
      installationDropM?: number;
      orientation?: SprinklerOrientation;
      kMetric?: number;
      sprinklerTopology?: NetworkTopologyType;
      hydrantTopology?: NetworkTopologyType;
      material?: PipeMaterialId;
    }
  ) => void;
}

function loadInitialProject(): SygmaProjectModel {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SygmaProjectModel;
      if (parsed && parsed.schemaVersion && Array.isArray(parsed.floors) && parsed.floors.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore corrupted storage and start blank for CAD import
  }
  return createBlankProject();
}

function persistProject(project: SygmaProjectModel): void {
  try {
    const copy = {
      ...project,
      // Keep snapshots compact in localStorage
      snapshots: project.snapshots.slice(0, 8),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
  } catch {
    // Quota exceeded or private mode — silent safe fallback
  }
}

function appendLog(
  project: SygmaProjectModel,
  objectType: string,
  objectId: string,
  field: string,
  previousValue: string,
  newValue: string,
  invalidatedHydraulics: boolean,
  reason?: string
): SygmaProjectModel['changeLog'] {
  const entry = {
    id: createId('LOG'),
    timestamp: new Date().toISOString(),
    author: project.metadata.engineerName || 'Utilizador',
    objectType,
    objectId,
    field,
    previousValue,
    newValue,
    reason,
    invalidatedHydraulics,
  };
  return [entry, ...project.changeLog].slice(0, 100);
}

const initialProject = loadInitialProject();
const initialFloorHasGeometry =
  initialProject.archElements.length > 0 ||
  initialProject.sprinklers.length > 0 ||
  initialProject.floors.some((f) => Boolean(f.underlay));

export const useProjectStore = create<StoreState>((set, get) => {
  const commit = (
    updater: (prev: SygmaProjectModel) => SygmaProjectModel,
    invalidateHydraulics: boolean,
    logMeta?: { objectType: string; objectId: string; field: string; prevVal: string; newVal: string; reason?: string },
    toast?: StoreState['toastMessage']
  ) => {
    const prev = get().project;
    let next = updater(prev);
    const rev = invalidateHydraulics ? prev.modelRevision + 1 : prev.modelRevision;
    next = {
      ...next,
      modelRevision: rev,
      hydraulicResultsValid: invalidateHydraulics ? false : next.hydraulicResultsValid,
      metadata: {
        ...next.metadata,
        updatedAt: new Date().toISOString(),
      },
      changeLog: logMeta
        ? appendLog(next, logMeta.objectType, logMeta.objectId, logMeta.field, logMeta.prevVal, logMeta.newVal, invalidateHydraulics, logMeta.reason)
        : next.changeLog,
    };
    persistProject(next);
    set((s) => ({
      project: next,
      undoStack: [...s.undoStack.slice(-19), prev],
      redoStack: [],
      toastMessage: toast ?? s.toastMessage,
    }));
  };

  return {
    project: initialProject,
    activeTab: initialFloorHasGeometry ? 'CAD' : 'ARQUITETURA',
    activeFloorId: initialProject.floors[0]?.id ?? 'FL-00',
    overlayFloorId: null,
    activeTool: 'SELECT',
    selected: null,
    gridVisible: true,
    snapEnabled: true,
    orthoEnabled: true,
    osnapEnabled: true,
    gridStepM: 0.5,
    isCalculating: false,
    toastMessage: null,
    undoStack: [],
    redoStack: [],
    showAllFloorsIn3D: true,
    floorCutOffsetM: 0,
    highlightedClashId: null,
    lastSizingReport: null,

    setActiveTab: (tab) => set({ activeTab: tab }),
    setActiveFloorId: (id) => set({ activeFloorId: id, selected: null }),
    setOverlayFloorId: (id) => set({ overlayFloorId: id }),
    setActiveTool: (tool) => set({ activeTool: tool }),
    setSelected: (sel) => set({ selected: sel }),
    toggleGrid: () => set((s) => ({ gridVisible: !s.gridVisible })),
    toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
    toggleOrtho: () => set((s) => ({ orthoEnabled: !s.orthoEnabled })),
    toggleOsnap: () => set((s) => ({ osnapEnabled: !s.osnapEnabled })),
    setGridStepM: (step) => set({ gridStepM: Math.max(0.1, step) }),
    setToast: (toast) => set({ toastMessage: toast }),
    setShowAllFloorsIn3D: (v) => set({ showAllFloorsIn3D: v }),
    setFloorCutOffsetM: (v) => set({ floorCutOffsetM: v }),
    setHighlightedClashId: (id) => set({ highlightedClashId: id }),

    undo: () => {
      const { undoStack, project } = get();
      if (undoStack.length === 0) return;
      const previous = undoStack[undoStack.length - 1];
      persistProject(previous);
      set((s) => ({
        project: previous,
        undoStack: s.undoStack.slice(0, -1),
        redoStack: [...s.redoStack, project],
        selected: null,
        toastMessage: { text: 'Alteração desfeita (Undo).', tone: 'info' },
      }));
    },

    redo: () => {
      const { redoStack, project } = get();
      if (redoStack.length === 0) return;
      const next = redoStack[redoStack.length - 1];
      persistProject(next);
      set((s) => ({
        project: next,
        redoStack: s.redoStack.slice(0, -1),
        undoStack: [...s.undoStack, project],
        selected: null,
        toastMessage: { text: 'Alteração refeita (Redo).', tone: 'info' },
      }));
    },

    startBlankProject: () => {
      const blank = createBlankProject();
      persistProject(blank);
      set({
        project: blank,
        activeFloorId: blank.floors[0].id,
        activeTab: 'ARQUITETURA',
        selected: null,
        undoStack: [],
        redoStack: [],
        lastSizingReport: null,
        toastMessage: { text: 'Novo projeto em branco pronto. Importe uma planta CAD ou imagem base e calibre a escala.', tone: 'info' },
      });
    },

    loadTemplate: (kind) => {
      const model =
        kind === 'LOOP'
          ? createSimpleWarehouseTemplate()
          : kind === 'TOWER_PODIUM'
            ? createTowerOnPodiumTemplate()
            : createCommercialMultiFloorTemplate();
      persistProject(model);
      set({
        project: model,
        activeFloorId: model.floors[0].id,
        overlayFloorId: model.floors.length > 2 ? model.floors[model.floors.length - 1].id : null,
        selected: null,
        undoStack: [],
        redoStack: [],
        lastSizingReport: null,
        toastMessage: { text: `Projeto modelo "${model.metadata.name}" carregado e calculado.`, tone: 'success' },
      });
    },

    importProjectJson: (jsonText) => {
      const check = validateImportFile(jsonText, 'JSON');
      if (!check.valid) {
        set({ toastMessage: { text: check.error ?? 'Ficheiro JSON inválido.', tone: 'error' } });
        return;
      }
      try {
        const parsed = JSON.parse(jsonText) as SygmaProjectModel;
        if (!parsed.schemaVersion || !Array.isArray(parsed.floors) || !Array.isArray(parsed.pipes)) {
          throw new Error('Estrutura de projeto inválida.');
        }
        persistProject(parsed);
        set({
          project: parsed,
          activeFloorId: parsed.floors[0]?.id ?? 'FL-00',
          selected: null,
          undoStack: [],
          redoStack: [],
          toastMessage: { text: `Projeto "${parsed.metadata.name}" importado.`, tone: 'success' },
        });
      } catch (e) {
        set({
          toastMessage: { text: `Erro ao importar projeto: ${e instanceof Error ? e.message : 'JSON inválido'}.`, tone: 'error' },
        });
      }
    },

    importIfcModel: (res) => {
      if (!res.ok) {
        set({ toastMessage: { text: res.error ?? 'Falha ao importar ficheiro IFC.', tone: 'error' } });
        return;
      }
      if (
        res.floorsImported === 0 &&
        res.pipesImported === 0 &&
        res.sprinklersImported === 0 &&
        res.hydrantsImported === 0 &&
        res.archImported === 0
      ) {
        set({
          toastMessage: {
            text: res.warnings[0] ?? 'Nenhuma entidade compatível encontrada no IFC.',
            tone: 'warning',
          },
        });
        return;
      }
      commit(
        (prev) => {
          const nextFloors = res.floors.length > 0 ? res.floors : prev.floors;
          const validFloorIds = new Set(nextFloors.map((f) => f.id));
          const fallbackFloorId = nextFloors[0]?.id ?? 'FL-00';
          const remapFloor = (fid: string) => (validFloorIds.has(fid) ? fid : fallbackFloorId);
          return {
            ...prev,
            floors: nextFloors,
            archElements: res.archElements.map((a) => ({ ...a, floorId: remapFloor(a.floorId) })),
            nodes: res.nodes.map((n) => ({ ...n, floorId: remapFloor(n.floorId) })),
            pipes: res.pipes.map((p) => ({ ...p, floorId: remapFloor(p.floorId) })),
            sprinklers: res.sprinklers.map((s) => ({ ...s, floorId: remapFloor(s.floorId) })),
            hydrants: res.hydrants.map((h) => ({ ...h, floorId: remapFloor(h.floorId) })),
          };
        },
        true,
        {
          objectType: 'IMPORT',
          objectId: res.schema,
          field: 'IFC_ROUNDTRIP',
          prevVal: '—',
          newVal: `${res.floorsImported} pisos / ${res.pipesImported} tubos / ${res.sprinklersImported} SPK / ${res.hydrantsImported} HID`,
        },
        {
          text:
            `IFC (${res.schema}) importado: ${res.floorsImported} pisos, ${res.pipesImported} tubos, ${res.sprinklersImported} SPK, ${res.hydrantsImported} HID` +
            (res.warnings.length > 0 ? ` · ${res.warnings.length} aviso(s).` : '.'),
          tone: res.warnings.length > 0 ? 'warning' : 'success',
        }
      );
      if (res.floors.length > 0) {
        set({ activeFloorId: res.floors[0].id, selected: null });
      }
    },

    updateMetadata: (patch, invalidateHydro = false) =>
      commit(
        (prev) => ({
          ...prev,
          metadata: { ...prev.metadata, ...patch },
        }),
        invalidateHydro,
        {
          objectType: 'METADATA',
          objectId: get().project.metadata.code,
          field: Object.keys(patch).join(', '),
          prevVal: '—',
          newVal: JSON.stringify(patch).slice(0, 80),
        }
      ),

    createSnapshot: (label, summary = 'Versão guardada manualmente') => {
      const { project } = get();
      const serial = JSON.stringify({ ...project, snapshots: [] });
      const snap = {
        id: createId('VER'),
        label,
        createdAt: new Date().toISOString(),
        author: project.metadata.engineerName,
        summary,
        modelDigest: `Rev.${project.modelRevision} · ${project.sprinklers.length}SPK/${project.pipes.length}TUB`,
        sprinklerCount: project.sprinklers.length,
        pipeCount: project.pipes.length,
        totalDemandLmin: project.hydraulicResults?.totalDemandLmin,
        serializedState: serial,
      };
      const next = { ...project, snapshots: [snap, ...project.snapshots].slice(0, 10) };
      persistProject(next);
      set({
        project: next,
        toastMessage: { text: `Versão "${label}" registada com sucesso.`, tone: 'success' },
      });
    },

    restoreSnapshot: (snapshotId) => {
      const snap = get().project.snapshots.find((s) => s.id === snapshotId);
      if (!snap) return;
      try {
        const restored = JSON.parse(snap.serializedState) as SygmaProjectModel;
        restored.snapshots = get().project.snapshots;
        persistProject(restored);
        set({
          project: restored,
          activeFloorId: restored.floors[0]?.id ?? 'FL-00',
          selected: null,
          toastMessage: { text: `Versão "${snap.label}" restaurada.`, tone: 'success' },
        });
      } catch {
        set({ toastMessage: { text: 'Não foi possível restaurar a versão selecionada.', tone: 'error' } });
      }
    },

    resetLocalStorage: () => {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem('sygma_sprinkcad_pro_2027_v1');
      const fresh = createBlankProject();
      persistProject(fresh);
      set({
        project: fresh,
        activeFloorId: fresh.floors[0].id,
        activeTab: 'ARQUITETURA',
        selected: null,
        undoStack: [],
        redoStack: [],
        lastSizingReport: null,
        toastMessage: { text: 'Projeto reiniciado em branco. Importe a sua planta CAD para começar.', tone: 'info' },
      });
    },

    toggleLayerVisibility: (id) =>
      set((s) => {
        const next = {
          ...s.project,
          layers: s.project.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
        };
        persistProject(next);
        return { project: next };
      }),

    toggleLayerLock: (id) =>
      set((s) => {
        const next = {
          ...s.project,
          layers: s.project.layers.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l)),
        };
        persistProject(next);
        return { project: next };
      }),

    addFloor: (name, height) => {
      const prev = get().project;
      const topFloor = prev.floors[prev.floors.length - 1];
      const elev = topFloor ? topFloor.elevation + topFloor.height : 0;
      const newFloor: BuildingFloor = {
        id: createId('FL'),
        name,
        code: `P${prev.floors.length}`,
        levelIndex: prev.floors.length,
        elevation: Number(elev.toFixed(2)),
        height,
        ceilingHeight: Math.max(2.4, height - 0.3),
        roofSlopeDeg: 0,
      };
      commit(
        (p) => ({ ...p, floors: [...p.floors, newFloor] }),
        false,
        { objectType: 'FLOOR', objectId: newFloor.id, field: 'ADD', prevVal: '—', newVal: `${name} (${elev} m)` },
        { text: `Pavimento "${name}" criado.`, tone: 'success' }
      );
      set({ activeFloorId: newFloor.id });
    },

    duplicateFloor: (floorId) => {
      const prev = get().project;
      const src = prev.floors.find((f) => f.id === floorId);
      if (!src) return;
      const topFloor = prev.floors[prev.floors.length - 1];
      const newElev = topFloor.elevation + topFloor.height;
      const dz = newElev - src.elevation;
      const newFloorId = createId('FL');
      const newFloor: BuildingFloor = {
        ...src,
        id: newFloorId,
        name: `${src.name} (Cópia)`,
        code: `P${prev.floors.length}`,
        levelIndex: prev.floors.length,
        elevation: Number(newElev.toFixed(2)),
      };

      const zoneMap = new Map<string, string>();
      const newZones = prev.zones
        .filter((z) => z.floorId === floorId)
        .map((z) => {
          const nid = createId('ZN');
          zoneMap.set(z.id, nid);
          return { ...z, id: nid, floorId: newFloorId };
        });

      const newArch = prev.archElements
        .filter((a) => a.floorId === floorId)
        .map((a) => ({ ...a, id: createId('AR'), floorId: newFloorId }));

      const spkMap = new Map<string, string>();
      const newSpr = prev.sprinklers
        .filter((s) => s.floorId === floorId)
        .map((s) => {
          const nid = createId('SPK');
          spkMap.set(s.id, nid);
          return {
            ...s,
            id: nid,
            floorId: newFloorId,
            zoneId: s.zoneId ? zoneMap.get(s.zoneId) : undefined,
            elevation: Number((s.elevation + dz).toFixed(2)),
            activeInRemoteArea: false,
          };
        });

      const nodeMap = new Map<string, string>();
      const newNodes = prev.nodes
        .filter((n) => n.floorId === floorId)
        .map((n) => {
          const nid = createId('N');
          nodeMap.set(n.id, nid);
          return {
            ...n,
            id: nid,
            floorId: newFloorId,
            z: Number((n.z + dz).toFixed(2)),
            nodeType: n.nodeType === 'SOURCE' ? ('RISER_BASE' as const) : n.nodeType,
            fixedPressureBar: undefined,
            sprinklerId: n.sprinklerId ? spkMap.get(n.sprinklerId) : undefined,
          };
        });

      const newPipes = prev.pipes
        .filter((p) => p.floorId === floorId && nodeMap.has(p.startNodeId) && nodeMap.has(p.endNodeId))
        .map((p) => ({
          ...p,
          id: createId('P'),
          floorId: newFloorId,
          startNodeId: nodeMap.get(p.startNodeId)!,
          endNodeId: nodeMap.get(p.endNodeId)!,
        }));

      commit(
        (p) => ({
          ...p,
          floors: [...p.floors, newFloor],
          zones: [...p.zones, ...newZones],
          archElements: [...p.archElements, ...newArch],
          sprinklers: [...p.sprinklers, ...newSpr],
          nodes: [...p.nodes, ...newNodes],
          pipes: [...p.pipes, ...newPipes],
        }),
        true,
        { objectType: 'FLOOR', objectId: newFloorId, field: 'DUPLICATE', prevVal: src.code, newVal: newFloor.code },
        { text: `Pavimento duplicado como ${newFloor.code}.`, tone: 'success' }
      );
      set({ activeFloorId: newFloorId });
    },

    updateFloor: (floorId, patch) =>
      commit(
        (p) => ({ ...p, floors: p.floors.map((f) => (f.id === floorId ? { ...f, ...patch } : f)) }),
        Boolean(patch.elevation !== undefined || patch.height !== undefined),
        { objectType: 'FLOOR', objectId: floorId, field: Object.keys(patch).join(','), prevVal: '—', newVal: JSON.stringify(patch) }
      ),

    setFloorUnderlay: (floorId, underlay) =>
      commit(
        (p) => ({
          ...p,
          floors: p.floors.map((f) => (f.id === floorId ? { ...f, underlay } : f)),
        }),
        false,
        { objectType: 'UNDERLAY', objectId: floorId, field: 'BLUEPRINT', prevVal: '—', newVal: underlay?.fileName ?? 'Removido' }
      ),

    setFloorRemoteArea: (floorId, polygon) => {
      const prev = get().project;
      const hasPoly = Boolean(polygon && polygon.length >= 3);
      commit(
        (p) => {
          const nextFloors = p.floors.map((f) => (f.id === floorId ? { ...f, remoteAreaPolygon: polygon } : f));
          const nextSpks = hasPoly
            ? p.sprinklers.map((s) =>
                s.floorId === floorId ? { ...s, activeInRemoteArea: pointInPolygon({ x: s.x, y: s.y }, polygon!) } : s
              )
            : p.sprinklers;
          return { ...p, floors: nextFloors, sprinklers: nextSpks };
        },
        true,
        {
          objectType: 'REMOTE_AREA',
          objectId: floorId,
          field: 'POLYGON',
          prevVal: '—',
          newVal: hasPoly ? `${polygonArea(polygon!).toFixed(1)} m²` : 'Removida',
        }
      );
      if (hasPoly) {
        const ra = analyzeRemoteArea(get().project, floorId);
        set({
          toastMessage: {
            text:
              ra.status === 'OK'
                ? `Área remota definida (${ra.drawnAreaM2.toFixed(1)} m² · ${ra.sprinklersInsidePolygon} SPK ativos) — OK.`
                : ra.warnings[0] ?? `Atenção na área remota (${ra.drawnAreaM2.toFixed(1)} m² vs ${ra.requiredAreaM2.toFixed(1)} m² req.).`,
            tone: ra.status === 'OK' ? 'success' : 'warning',
          },
        });
      } else if (prev.floors.find((f) => f.id === floorId)?.remoteAreaPolygon) {
        set({ toastMessage: { text: 'Área remota removida.', tone: 'info' } });
      }
    },

    autoSelectRemoteArea: (floorId) => {
      const prev = get().project;
      const floorSpks = prev.sprinklers.filter((s) => s.floorId === floorId);
      if (floorSpks.length === 0) {
        set({ toastMessage: { text: 'Não há sprinklers neste pavimento.', tone: 'warning' } });
        return;
      }
      const ra = analyzeRemoteArea(prev, floorId);
      const srcNode = prev.nodes.find((n) => n.nodeType === 'SOURCE' || n.nodeType === 'RESERVOIR');
      const refX = srcNode?.x ?? 0;
      const refY = srcNode?.y ?? 0;
      // Pick the N sprinklers farthest from supply (most hydraulically remote)
      const farthest = [...floorSpks]
        .sort((a, b) => Math.hypot(b.x - refX, b.y - refY) - Math.hypot(a.x - refX, a.y - refY))
        .slice(0, ra.recommendedHeadCount);
      const activeIds = new Set(farthest.map((s) => s.id));
      const pad = 1.6;
      const poly = [
        { x: Number((Math.min(...farthest.map((s) => s.x)) - pad).toFixed(2)), y: Number((Math.min(...farthest.map((s) => s.y)) - pad).toFixed(2)) },
        { x: Number((Math.max(...farthest.map((s) => s.x)) + pad).toFixed(2)), y: Number((Math.min(...farthest.map((s) => s.y)) - pad).toFixed(2)) },
        { x: Number((Math.max(...farthest.map((s) => s.x)) + pad).toFixed(2)), y: Number((Math.max(...farthest.map((s) => s.y)) + pad).toFixed(2)) },
        { x: Number((Math.min(...farthest.map((s) => s.x)) - pad).toFixed(2)), y: Number((Math.max(...farthest.map((s) => s.y)) + pad).toFixed(2)) },
      ];
      commit(
        (p) => ({
          ...p,
          floors: p.floors.map((f) => (f.id === floorId ? { ...f, remoteAreaPolygon: poly } : f)),
          sprinklers: p.sprinklers.map((s) => (s.floorId === floorId ? { ...s, activeInRemoteArea: activeIds.has(s.id) } : s)),
        }),
        true,
        { objectType: 'REMOTE_AREA', objectId: floorId, field: 'AUTO_SELECT', prevVal: '—', newVal: `${farthest.length} SPK (${polygonArea(poly).toFixed(1)} m²)` },
        { text: `Área remota automática posicionada sobre ${farthest.length} bicos mais distantes (${polygonArea(poly).toFixed(1)} m²).`, tone: 'success' }
      );
    },

    addArchElement: (el) => {
      const id = createId('AR');
      commit(
        (p) => ({ ...p, archElements: [...p.archElements, { ...el, id }] }),
        false,
        { objectType: 'ARCH', objectId: id, field: el.type, prevVal: '—', newVal: el.name }
      );
    },

    importArchElements: (els) => {
      if (els.length === 0) return;
      commit(
        (p) => ({ ...p, archElements: [...p.archElements, ...els] }),
        false,
        { objectType: 'IMPORT', objectId: 'DXF', field: 'ELEMENTS', prevVal: '0', newVal: `${els.length} elementos` },
        { text: `${els.length} elementos importados para a planta.`, tone: 'success' }
      );
    },

    scaleFloorArchElements: (floorId, scaleFactor, markConfirmed = true) => {
      if (!Number.isFinite(scaleFactor) || scaleFactor <= 0) return;
      const floorEls = get().project.archElements.filter((a) => a.floorId === floorId);
      if (floorEls.length === 0) return;
      const minX = Math.min(...floorEls.flatMap((a) => [a.x1, a.x2]));
      const minY = Math.min(...floorEls.flatMap((a) => [a.y1, a.y2]));
      commit(
        (p) => ({
          ...p,
          archElements: p.archElements.map((a) => {
            if (a.floorId !== floorId) return a;
            return {
              ...a,
              x1: Number(((a.x1 - minX) * scaleFactor).toFixed(3)),
              y1: Number(((a.y1 - minY) * scaleFactor).toFixed(3)),
              x2: Number(((a.x2 - minX) * scaleFactor).toFixed(3)),
              y2: Number(((a.y2 - minY) * scaleFactor).toFixed(3)),
              validationState: markConfirmed ? 'CONFIRMED' : a.validationState,
            };
          }),
        }),
        false,
        {
          objectType: 'CALIBRATION',
          objectId: floorId,
          field: 'SCALE_VECTOR',
          prevVal: '1.000×',
          newVal: `${scaleFactor.toFixed(4)}×`,
          reason: 'Calibração de escala da planta CAD vetorial',
        },
        { text: `Planta vetorial reescalada (fator ${scaleFactor.toFixed(4)}×) e normalizada na origem.`, tone: 'success' }
      );
    },

    updateArchElement: (id, patch) =>
      commit(
        (p) => ({
          ...p,
          archElements: p.archElements.map((a) => (a.id === id ? { ...a, ...patch } : a)),
        }),
        false
      ),

    addZone: (zone) => {
      const id = createId('ZN');
      const areaM2 = Number(polygonArea(zone.polygon).toFixed(2));
      commit(
        (p) => ({ ...p, zones: [...p.zones, { ...zone, id, areaM2 }] }),
        false,
        { objectType: 'ZONE', objectId: id, field: 'CREATE', prevVal: '—', newVal: `${zone.name} (${areaM2} m²)` },
        { text: `Compartimento "${zone.name}" (${areaM2} m²) criado.`, tone: 'success' }
      );
    },

    updateZone: (id, patch) =>
      commit(
        (p) => ({
          ...p,
          zones: p.zones.map((z) => {
            if (z.id !== id) return z;
            const hazard = patch.hazardClass ?? z.hazardClass;
            const c = patch.hazardClass ? HAZARD_DESIGN_CRITERIA[hazard] : null;
            return {
              ...z,
              ...patch,
              designDensityMmMin: c ? c.densityMmMin : patch.designDensityMmMin ?? z.designDensityMmMin,
              designAreaM2: c ? c.designAreaM2 : patch.designAreaM2 ?? z.designAreaM2,
              hoseAllowanceLmin: c ? c.hoseAllowanceLmin : patch.hoseAllowanceLmin ?? z.hoseAllowanceLmin,
              durationMin: c ? c.durationMin : patch.durationMin ?? z.durationMin,
              areaM2: patch.polygon ? Number(polygonArea(patch.polygon).toFixed(2)) : z.areaM2,
            };
          }),
        }),
        true
      ),

    addAnnotation: (ann) => {
      const id = createId('AN');
      commit((p) => ({ ...p, annotations: [...p.annotations, { ...ann, id }] }), false);
    },

    deleteSelected: () => {
      const { selected } = get();
      if (!selected) return;
      if (selected.kind === 'SPRINKLER') {
        commit(
          (p) => ({
            ...p,
            sprinklers: p.sprinklers.filter((s) => s.id !== selected.id),
            nodes: p.nodes.map((n) => (n.sprinklerId === selected.id ? { ...n, sprinklerId: undefined } : n)),
          }),
          true,
          { objectType: 'SPRINKLER', objectId: selected.id, field: 'DELETE', prevVal: 'ativo', newVal: 'removido' }
        );
      } else if (selected.kind === 'PIPE') {
        commit(
          (p) => ({ ...p, pipes: p.pipes.filter((pi) => pi.id !== selected.id) }),
          true,
          { objectType: 'PIPE', objectId: selected.id, field: 'DELETE', prevVal: 'ativo', newVal: 'removido' }
        );
      } else if (selected.kind === 'ARCH') {
        commit(
          (p) => ({ ...p, archElements: p.archElements.filter((a) => a.id !== selected.id) }),
          false,
          { objectType: 'ARCH', objectId: selected.id, field: 'DELETE', prevVal: 'ativo', newVal: 'removido' }
        );
      } else if (selected.kind === 'ZONE') {
        commit(
          (p) => ({ ...p, zones: p.zones.filter((z) => z.id !== selected.id) }),
          false
        );
      }
      set({ selected: null });
    },

    addSprinkler: (x, y, floorId, orientation = 'PENDENT', kMetric = 80) => {
      const p = get().project;
      const floor = p.floors.find((f) => f.id === floorId);
      const zone = p.zones.find((z) => z.floorId === floorId);
      const elev = (floor?.elevation ?? 0) + (floor?.ceilingHeight ?? 3.2) - 0.15;
      const tag = `SP-${String(p.sprinklers.length + 1).padStart(2, '0')}`;
      const spk: SprinklerHead = {
        id: createId('SPK'),
        tag,
        floorId,
        zoneId: zone?.id,
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        elevation: Number(elev.toFixed(2)),
        kFactorMetric: kMetric,
        orientation,
        temperatureC: 68,
        manufacturer: 'SYGMA Fire',
        model: `SYG-K${kMetric}-${orientation[0]}`,
        connectionDn: kMetric >= 115 ? 20 : 15,
        coverageAreaM2: 12,
        activeInRemoteArea: true,
        minPressureBar: 0.5,
        validationState: 'CONFIRMED',
      };
      commit(
        (prev) => ({ ...prev, sprinklers: [...prev.sprinklers, spk] }),
        true,
        { objectType: 'SPRINKLER', objectId: spk.id, field: 'ADD', prevVal: '—', newVal: `${tag} (${spk.x}, ${spk.y})` }
      );
    },

    updateSprinkler: (id, patch) =>
      commit(
        (prev) => ({
          ...prev,
          sprinklers: prev.sprinklers.map((s) => (s.id === id ? { ...s, ...patch } : s)),
        }),
        true,
        { objectType: 'SPRINKLER', objectId: id, field: Object.keys(patch).join(','), prevVal: '—', newVal: JSON.stringify(patch) }
      ),

    moveSprinkler: (id, x, y) =>
      commit(
        (prev) => ({
          ...prev,
          sprinklers: prev.sprinklers.map((s) => (s.id === id ? { ...s, x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) } : s)),
          nodes: prev.nodes.map((n) => (n.sprinklerId === id ? { ...n, x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) } : n)),
          pipes: prev.pipes.map((pi) => {
            const sn = prev.nodes.find((n) => n.id === pi.startNodeId);
            const en = prev.nodes.find((n) => n.id === pi.endNodeId);
            if (!sn || !en || (sn.sprinklerId !== id && en.sprinklerId !== id)) return pi;
            const ns = sn.sprinklerId === id ? { ...sn, x, y } : sn;
            const ne = en.sprinklerId === id ? { ...en, x, y } : en;
            return { ...pi, lengthM: Number(Math.max(0.1, dist3D(ns, ne)).toFixed(2)) };
          }),
        }),
        true
      ),

    autoGenerateSprinklersForFloor: (floorId, orientation = 'UPRIGHT', kMetric) => {
      const prev = get().project;
      const floor = prev.floors.find((f) => f.id === floorId);
      const zones = prev.zones.filter((z) => z.floorId === floorId);
      if (!floor || zones.length === 0) {
        set({ toastMessage: { text: 'Crie pelo menos um compartimento (zona) neste pavimento primeiro.', tone: 'warning' } });
        return;
      }
      const generated: SprinklerHead[] = [];
      let offset = 0;
      for (const z of zones) {
        const heads = generateSprinklersForZone(z, floor.elevation, floor.ceilingHeight, prev.archElements, {
          orientation,
          kFactorMetric: kMetric,
          avoidBeams: true,
          existingCountOffset: offset,
          floorRoof: floor,
        });
        heads.forEach((h, i) => {
          h.activeInRemoteArea = i >= Math.max(0, heads.length - 12);
        });
        generated.push(...heads);
        offset += heads.length;
      }

      commit(
        (p) => ({
          ...p,
          sprinklers: [...p.sprinklers.filter((s) => s.floorId !== floorId), ...generated],
        }),
        true,
        { objectType: 'SPRINKLERS', objectId: floorId, field: 'AUTO_LAYOUT', prevVal: '—', newVal: `${generated.length} bicos` },
        { text: `${generated.length} sprinklers posicionados automaticamente (execute o traçado de tubagens).`, tone: 'success' }
      );
    },

    addPipeBetweenPoints: (x1, y1, x2, y2, floorId, dn = 50, material = 'STEEL_SCH40') => {
      const prev = get().project;
      const floor = prev.floors.find((f) => f.id === floorId);
      const z = (floor?.elevation ?? 0) + (floor?.ceilingHeight ?? 3.2) - 0.3;
      const findOrCreateNode = (x: number, y: number, list: PipeNode[]): PipeNode => {
        const near = list.find((n) => n.floorId === floorId && Math.hypot(n.x - x, n.y - y) < 0.45);
        if (near) return near;
        const created: PipeNode = {
          id: createId('N'),
          tag: `N-${prev.nodes.length + list.length - prev.nodes.length + 1}`,
          floorId,
          x: Number(x.toFixed(2)),
          y: Number(y.toFixed(2)),
          z: Number(z.toFixed(2)),
          nodeType: 'JUNCTION',
        };
        list.push(created);
        return created;
      };
      const nodeList = [...prev.nodes];
      const a = findOrCreateNode(x1, y1, nodeList);
      const b = findOrCreateNode(x2, y2, nodeList);
      if (a.id === b.id) return;
      const mat = PIPE_MATERIALS[material];
      const spec = getPipeSpec(material, dn);
      const draftPipe: PipeSegment = {
        id: createId('P'),
        tag: `T-${prev.pipes.length + 1}`,
        floorId,
        startNodeId: a.id,
        endNodeId: b.id,
        nominalDiameterMm: dn,
        internalDiameterMm: spec.internalDiameterMm,
        material,
        role: dn >= 80 ? 'MAIN' : 'BRANCH',
        cFactor: mat.cFactor,
        roughnessMm: mat.roughnessMm,
        lengthM: Number(Math.max(0.15, dist3D(a, b)).toFixed(2)),
        equivalentLengthM: 0,
        fittings: [],
      };
      // Strictly enforce 90° axis-aligned segments (auto-inserts ELBOW_90 corner node if diagonal)
      const ortho = enforceOrthogonal90Pipes(nodeList, [draftPipe], floorId);
      const addedLen = ortho.pipes.reduce((s, x) => s + x.lengthM, 0);
      const label =
        ortho.fixedCount > 0
          ? `${draftPipe.tag} (90° em ${ortho.pipes.length} trechos, ${addedLen.toFixed(2)} m)`
          : `${draftPipe.tag} DN${dn} (${draftPipe.lengthM.toFixed(2)} m)`;
      commit(
        (p) => ({ ...p, nodes: ortho.nodes, pipes: [...p.pipes, ...ortho.pipes] }),
        true,
        { objectType: 'PIPE', objectId: draftPipe.id, field: 'ADD', prevVal: '—', newVal: label },
        ortho.fixedCount > 0
          ? { text: 'Tubagem inserida automaticamente em ângulo reto (90°).', tone: 'info' }
          : undefined
      );
    },

    updatePipe: (id, patch) =>
      commit(
        (prev) => ({
          ...prev,
          pipes: prev.pipes.map((pi) => {
            if (pi.id !== id) return pi;
            const mat = patch.material ?? pi.material;
            const dn = patch.nominalDiameterMm ?? pi.nominalDiameterMm;
            const spec = getPipeSpec(mat, dn);
            const matInfo = PIPE_MATERIALS[mat];
            const fittings = patch.fittings ?? pi.fittings;
            return {
              ...pi,
              ...patch,
              material: mat,
              nominalDiameterMm: dn,
              internalDiameterMm: spec.internalDiameterMm,
              cFactor: patch.cFactor ?? matInfo.cFactor,
              roughnessMm: patch.roughnessMm ?? matInfo.roughnessMm,
              equivalentLengthM: Number(computeEquivalentLength(fittings, dn, patch.cFactor ?? matInfo.cFactor).toFixed(2)),
            };
          }),
        }),
        true,
        { objectType: 'PIPE', objectId: id, field: Object.keys(patch).join(','), prevVal: '—', newVal: JSON.stringify(patch) }
      ),

    upgradePipeDn: (pipeId) => {
      const pi = get().project.pipes.find((x) => x.id === pipeId);
      if (!pi) return;
      const dns = getAvailableDns(pi.material);
      const idx = dns.findIndex((d) => d >= pi.nominalDiameterMm);
      if (idx < 0 || idx >= dns.length - 1) return;
      get().updatePipe(pipeId, { nominalDiameterMm: dns[idx + 1] });
      get().runHydraulics();
    },

    autoRouteFloorNetwork: (floorId, topology, material) => {
      const prev = get().project;
      const floor = prev.floors.find((f) => f.id === floorId);
      if (!floor) return;
      const hasSourceOnOtherFloor = prev.nodes.some((n) => n.floorId !== floorId && n.nodeType === 'SOURCE');
      const dropM = Math.max(0.05, floor.installationDropM ?? 0.3);
      const net = generateOrthogonalPipeNetwork(
        floorId,
        prev.sprinklers,
        0.8,
        0.8,
        floor.elevation,
        Math.max(1.8, floor.ceilingHeight - dropM),
        topology,
        material,
        !hasSourceOnOtherFloor,
        6.4
      );
      if (net.pipes.length === 0) {
        set({ toastMessage: { text: 'Posicione sprinklers neste pavimento antes de gerar a tubagem.', tone: 'warning' } });
        return;
      }

      // If another floor owns the source, connect vertical riser
      const extraPipes: PipeSegment[] = [];
      if (hasSourceOnOtherFloor) {
        const src = prev.nodes.find((n) => n.nodeType === 'SOURCE');
        const riser = net.nodes.find((n) => n.nodeType === 'RISER_BASE');
        if (src && riser) {
          const spec = getPipeSpec(material, 100);
          extraPipes.push({
            id: createId('P-RISER'),
            tag: `RISER-${floor.code}`,
            floorId,
            startNodeId: src.id,
            endNodeId: riser.id,
            nominalDiameterMm: 100,
            internalDiameterMm: spec.internalDiameterMm,
            material,
            role: 'RISER',
            cFactor: PIPE_MATERIALS[material].cFactor,
            roughnessMm: PIPE_MATERIALS[material].roughnessMm,
            lengthM: Number(Math.max(0.5, dist3D(src, riser)).toFixed(2)),
            equivalentLengthM: Number(computeEquivalentLength([{ type: 'GATE_VALVE', count: 1 }], 100, 120).toFixed(2)),
            fittings: [{ type: 'GATE_VALVE', count: 1 }],
          });
        }
      }

      const keptHydrantPipes = prev.pipes.filter((pi) => pi.floorId === floorId && pi.networkKind === 'HYDRANT');
      const keptHydrantNodeIds = new Set<string>();
      keptHydrantPipes.forEach((hp) => {
        keptHydrantNodeIds.add(hp.startNodeId);
        keptHydrantNodeIds.add(hp.endNodeId);
      });
      const keptNodes = prev.nodes.filter((n) => n.floorId !== floorId || keptHydrantNodeIds.has(n.id));
      const keptPipes = [...prev.pipes.filter((pi) => pi.floorId !== floorId), ...keptHydrantPipes];

      const ortho = enforceOrthogonal90Pipes([...keptNodes, ...net.nodes], [...keptPipes, ...net.pipes, ...extraPipes]);

      commit(
        (p) => ({
          ...p,
          metadata: { ...p.metadata, topologyType: topology },
          nodes: ortho.nodes,
          pipes: ortho.pipes,
        }),
        true,
        { objectType: 'NETWORK', objectId: floorId, field: 'AUTO_ROUTE', prevVal: '—', newVal: `${topology} (${net.pipes.length} trechos · 90°)` },
        { text: `Rede ${topology} gerada em ângulos retos (90°) com ${net.pipes.length} tubagens.`, tone: 'success' }
      );
    },

    enforceOrthogonal90: (floorId, silentIfClean = false) => {
      const prev = get().project;
      const ortho = enforceOrthogonal90Pipes(prev.nodes, prev.pipes, floorId);
      if (ortho.fixedCount === 0) {
        if (!silentIfClean) {
          set({ toastMessage: { text: 'Verificação 90° concluída: nenhum trecho inclinado encontrado.', tone: 'success' } });
        }
        return;
      }
      commit(
        (p) => ({ ...p, nodes: ortho.nodes, pipes: ortho.pipes }),
        true,
        {
          objectType: 'GEOMETRY',
          objectId: floorId ?? 'ALL',
          field: 'ORTHOGONAL_90',
          prevVal: `${ortho.fixedCount} trecho(s) inclinado(s)`,
          newVal: '0 inclinados (100% ortogonal 90°)',
        },
        { text: `${ortho.fixedCount} trecho(s) corrigido(s) para ângulos retos de 90°. Recalcule a rede hidráulica.`, tone: 'success' }
      );
    },

    runTidyPipeRenumber: () => {
      const prev = get().project;
      const renum = autoRenumberNetwork(prev);
      commit(
        (p) => ({ ...p, sprinklers: renum.sprinklers, nodes: renum.nodes, pipes: renum.pipes }),
        false,
        { objectType: 'TIDYPIPE', objectId: 'ALL', field: 'RENUMBER', prevVal: '—', newVal: `${renum.sprinklers.length} SPK / ${renum.pipes.length} trechos` },
        { text: `TidyPipe concluído: ${renum.sprinklers.length} sprinklers e ${renum.pipes.length} trechos renumerados.`, tone: 'success' }
      );
    },

    addWizardPreset: (kind) => {
      const prev = get().project;
      const floorId = get().activeFloorId;
      const floor = prev.floors.find((f) => f.id === floorId);
      if (!floor) return;

      if (kind === 'DROP_ARMOVER') {
        const floorSpks = prev.sprinklers.filter((s) => s.floorId === floorId);
        if (floorSpks.length === 0) {
          set({ toastMessage: { text: 'Posicione sprinklers neste pavimento primeiro.', tone: 'warning' } });
          return;
        }
        const spec25 = getPipeSpec('STEEL_SCH40', 25);
        const newNodes: PipeNode[] = [];
        const newPipes: PipeSegment[] = [];
        let created = 0;
        for (const s of floorSpks.slice(0, 12)) {
          const baseNode = prev.nodes.find((n) => n.sprinklerId === s.id);
          if (!baseNode) continue;
          const dropTop: PipeNode = {
            id: createId('NDROP'),
            tag: `DR-${s.tag}`,
            floorId,
            x: baseNode.x,
            y: baseNode.y,
            z: Number((baseNode.z + 0.45).toFixed(2)),
            nodeType: 'JUNCTION',
          };
          newNodes.push(dropTop);
          newPipes.push({
            id: createId('PDROP'),
            tag: `DROP-${s.tag}`,
            floorId,
            startNodeId: dropTop.id,
            endNodeId: baseNode.id,
            nominalDiameterMm: 25,
            internalDiameterMm: spec25.internalDiameterMm,
            material: 'STEEL_SCH40',
            role: 'DROP',
            cFactor: 120,
            roughnessMm: 0.045,
            lengthM: 0.45,
            equivalentLengthM: 0.6,
            fittings: [{ type: 'ELBOW_90', count: 1 }],
          });
          created++;
        }
        commit(
          (p) => ({ ...p, nodes: [...p.nodes, ...newNodes], pipes: [...p.pipes, ...newPipes] }),
          true,
          { objectType: 'WIZARD', objectId: floorId, field: 'DROP_ARMOVER', prevVal: '—', newVal: `${created} descida(s)` },
          { text: `${created} descida(s) vertical(is) / drop DN25 adicionada(s) em ângulo reto.`, tone: 'success' }
        );
        return;
      }

      if (kind === 'HYDRANT_COLUMN') {
        const spec65 = getPipeSpec('STEEL_SCH40', 65);
        const x = 1.5;
        const y = 1.5;
        const nBase: PipeNode = { id: createId('NH'), tag: `COL-H-B`, floorId, x, y, z: floor.elevation, nodeType: 'JUNCTION' };
        const nTop: PipeNode = { id: createId('NH'), tag: `COL-H-T`, floorId, x, y, z: Number((floor.elevation + 1.5).toFixed(2)), nodeType: 'JUNCTION', demandLmin: 150 };
        const pCol: PipeSegment = {
          id: createId('PH'),
          tag: `COL-HID-${floor.code}`,
          floorId,
          startNodeId: nBase.id,
          endNodeId: nTop.id,
          nominalDiameterMm: 65,
          internalDiameterMm: spec65.internalDiameterMm,
          material: 'STEEL_SCH40',
          role: 'RISER',
          cFactor: 120,
          roughnessMm: 0.045,
          lengthM: 1.5,
          equivalentLengthM: 1.8,
          fittings: [{ type: 'GATE_VALVE', count: 1 }],
        };
        const eq = {
          id: createId('EQH'),
          tag: `H-${prev.equipment.filter((e) => e.type === 'HYDRANT').length + 1}`,
          floorId,
          type: 'HYDRANT' as const,
          name: 'Coluna de Hidrante / BIE DN65',
          x,
          y,
          elevation: Number((floor.elevation + 1.5).toFixed(2)),
          specs: { dn: '65 mm', caudal: '150 L/min' },
        };
        commit(
          (p) => ({ ...p, nodes: [...p.nodes, nBase, nTop], pipes: [...p.pipes, pCol], equipment: [...p.equipment, eq] }),
          true,
          { objectType: 'WIZARD', objectId: floorId, field: 'HYDRANT_COLUMN', prevVal: '—', newVal: eq.tag },
          { text: `Coluna de hidrante ${eq.tag} inserida no piso ${floor.code}.`, tone: 'success' }
        );
        return;
      }

      // IN_RACK: orthogonal 2-level rack line with K115 upright heads
      const zRack = Number((floor.elevation + Math.min(2.2, floor.ceilingHeight * 0.55)).toFixed(2));
      const rackSpks: SprinklerHead[] = [0, 1, 2, 3].map((i) => ({
        id: createId('SPRACK'),
        tag: `IR-${i + 1}`,
        floorId,
        x: Number((3 + i * 2.4).toFixed(2)),
        y: 3.0,
        elevation: zRack,
        kFactorMetric: 115,
        orientation: 'UPRIGHT',
        temperatureC: 68,
        manufacturer: 'SYGMA Fire',
        model: 'IN-RACK-K115',
        connectionDn: 20,
        coverageAreaM2: 7.2,
        activeInRemoteArea: false,
        minPressureBar: 0.5,
        validationState: 'CONFIRMED',
      }));
      const net = generateOrthogonalPipeNetwork(floorId, rackSpks, 2.0, 3.0, floor.elevation, Math.min(2.2, floor.ceilingHeight * 0.55), 'TREE', 'STEEL_SCH40', false, 6.0);
      commit(
        (p) => ({
          ...p,
          sprinklers: [...p.sprinklers, ...rackSpks],
          nodes: [...p.nodes, ...net.nodes],
          pipes: [...p.pipes, ...net.pipes],
        }),
        true,
        { objectType: 'WIZARD', objectId: floorId, field: 'IN_RACK', prevVal: '—', newVal: `${rackSpks.length} bicos In-Rack` },
        { text: `Linha In-Rack (${rackSpks.length} bicos K115 a z=${zRack} m) gerada a 90° no piso ${floor.code}.`, tone: 'success' }
      );
    },

    runHydraulics: () => {
      set({ isCalculating: true });
      const prev = get().project;
      const result = solveHydraulicNetwork(prev, { version: prev.modelRevision });
      const next: SygmaProjectModel = {
        ...prev,
        hydraulicResults: result,
        hydraulicResultsRevision: prev.modelRevision,
        hydraulicResultsValid: true,
        changeLog: appendLog(
          prev,
          'HYDRAULICS',
          result.engineVersion,
          'SOLVE',
          '—',
          `${result.method} | Q=${result.totalDemandLmin.toFixed(1)} L/min | Pmin=${result.minSprinklerPressureBar.toFixed(2)} bar | ${result.converged ? 'Convergiu' : 'Não convergiu'}`,
          false
        ),
      };
      persistProject(next);
      set({
        project: next,
        isCalculating: false,
        toastMessage: {
          text: result.converged
            ? `Cálculo concluído (${result.iterations} iter., resíduo ${result.maxMassResidualLmin.toFixed(4)} L/min).`
            : 'Atenção: o solver não convergiu totalmente. Verifique os avisos.',
          tone: result.converged ? 'success' : 'warning',
        },
      });
    },

    applyPipeOptimization: () => {
      const prev = get().project;
      const report = optimizePipeDiameters(prev);
      if (report.upgradedCount === 0) {
        set({ toastMessage: { text: 'Nenhum trecho necessita de redimensionamento neste momento.', tone: 'info' } });
        return;
      }
      commit(
        (p) => ({ ...p, pipes: report.updatedPipes }),
        true,
        {
          objectType: 'OPTIMIZER',
          objectId: 'PIPES',
          field: 'DIAMETERS',
          prevVal: `v_max=${report.oldMaxVelocityMs.toFixed(2)} m/s`,
          newVal: `${report.upgradedCount} trechos (+${report.costDeltaEur.toFixed(0)} EUR ref.)`,
        },
        { text: `${report.upgradedCount} tubagem(ns) otimizada(s). A recalcular hidráulica...`, tone: 'success' }
      );
      get().runHydraulics();
    },

    runNfpa13AutoSizing: (options) => {
      const prev = get().project;
      if (prev.pipes.length === 0) {
        set({ toastMessage: { text: 'Nenhuma tubagem na rede para dimensionar. Crie ou gere o traçado primeiro.', tone: 'warning' } });
        return;
      }
      const report = autoSizePipesNfpa13(prev, options);
      set({ lastSizingReport: report });
      if (report.changedCount > 0) {
        commit(
          (p) => ({ ...p, pipes: report.updatedPipes }),
          true,
          {
            objectType: 'NFPA13_SIZING',
            objectId: report.method,
            field: 'DIAMETERS',
            prevVal: `v_max=${report.baseline.maxVelocityMs.toFixed(2)} m/s | J_max=${report.baseline.maxFrictionBarPerM.toFixed(3)} bar/m`,
            newVal: `${report.changedCount} ajustado(s) (${report.upgradedCount}↑ / ${report.downsizedCount}↓) · ${report.costDeltaEur >= 0 ? '+' : ''}${report.costDeltaEur.toFixed(0)} EUR`,
            reason: 'Dimensionamento automático por perda de carga e velocidade (NFPA 13)',
          },
          {
            text: `NFPA 13: ${report.changedCount} trecho(s) dimensionado(s) (${report.upgradedCount}↑, ${report.downsizedCount}↓) em ${report.iterations} iter.`,
            tone: report.remainingViolations.length === 0 ? 'success' : 'warning',
          }
        );
        get().runHydraulics();
      } else {
        get().runHydraulics();
        set({
          toastMessage: {
            text:
              report.remainingViolations.length === 0
                ? 'Todos os trechos com caudal já cumprem os limites NFPA 13 configurados.'
                : `Sem novos ajustes possíveis. ${report.remainingViolations.length} trecho(s) permanecem no DN máximo do catálogo.`,
            tone: report.remainingViolations.length === 0 ? 'success' : 'warning',
          },
        });
      }
    },

    updatePump: (patch) =>
      commit(
        (p) => ({ ...p, pump: { ...p.pump, ...patch } }),
        true,
        { objectType: 'PUMP', objectId: get().project.pump.id, field: Object.keys(patch).join(','), prevVal: '—', newVal: JSON.stringify(patch) }
      ),

    updateReservoir: (patch) =>
      commit(
        (p) => ({ ...p, reservoir: { ...p.reservoir, ...patch } }),
        false,
        { objectType: 'RESERVOIR', objectId: get().project.reservoir.id, field: Object.keys(patch).join(','), prevVal: '—', newVal: JSON.stringify(patch) }
      ),

    resolveClash: (clash) => {
      const prev = get().project;
      const pipe = prev.pipes.find((p) => p.id === clash.pipeId);
      if (!pipe) return;
      const affectedNodes = new Set([pipe.startNodeId, pipe.endNodeId]);
      const shiftedNodes = prev.nodes.map((n) =>
        affectedNodes.has(n.id) && n.nodeType !== 'SOURCE' && n.nodeType !== 'RISER_BASE'
          ? { ...n, z: Number((n.z + clash.proposedElevationOffsetM).toFixed(2)) }
          : n
      );
      const ortho = enforceOrthogonal90Pipes(shiftedNodes, prev.pipes);
      commit(
        (p) => ({
          ...p,
          nodes: ortho.nodes,
          pipes: ortho.pipes,
        }),
        true,
        {
          objectType: 'CLASH',
          objectId: clash.pipeTag,
          field: 'ELEVATION',
          prevVal: `${clash.location.z} m`,
          newVal: `Desvio ${clash.proposedElevationOffsetM.toFixed(2)} m (90°)`,
          reason: `Resolução de interferência com ${clash.elementName}`,
        },
        { text: `Desvio vertical (90°) aplicado em ${clash.pipeTag}. Recalcule a rede hidráulica.`, tone: 'success' }
      );
    },

    resolveAllCriticalClashes: (clashes) => {
      const crit = clashes.filter((c) => c.severity === 'CRITICA');
      if (crit.length === 0) return;
      const nodeOffsets = new Map<string, number>();
      const prev = get().project;
      for (const c of crit) {
        const pipe = prev.pipes.find((p) => p.id === c.pipeId);
        if (!pipe) continue;
        for (const nid of [pipe.startNodeId, pipe.endNodeId]) {
          const cur = nodeOffsets.get(nid) ?? 0;
          if (c.proposedElevationOffsetM < cur) nodeOffsets.set(nid, c.proposedElevationOffsetM);
        }
      }
      const shiftedNodes = prev.nodes.map((n) => {
        const off = nodeOffsets.get(n.id);
        if (off && n.nodeType !== 'SOURCE' && n.nodeType !== 'RISER_BASE') {
          return { ...n, z: Number((n.z + off).toFixed(2)) };
        }
        return n;
      });
      const ortho = enforceOrthogonal90Pipes(shiftedNodes, prev.pipes);
      commit(
        (p) => ({
          ...p,
          nodes: ortho.nodes,
          pipes: ortho.pipes,
        }),
        true,
        { objectType: 'CLASH', objectId: 'BATCH', field: 'RESOLVE_ALL', prevVal: `${crit.length} críticas`, newVal: 'Desviadas (90°)' },
        { text: `Desvios verticais (90°) aplicados para ${crit.length} interferência(s) crítica(s). Recalcule a rede.`, tone: 'success' }
      );
    },

    addAiEntry: (entry) => {
      const item: AiRecommendation = {
        ...entry,
        id: createId('AI'),
        createdAt: new Date().toISOString(),
      };
      set((s) => {
        const next = { ...s.project, aiHistory: [item, ...s.project.aiHistory].slice(0, 30) };
        persistProject(next);
        return { project: next };
      });
    },

    approveAiAction: (id) => {
      const entry = get().project.aiHistory.find((a) => a.id === id);
      if (!entry || !entry.proposedAction) return;
      const actionType = entry.proposedAction.type;
      if (actionType === 'RUN_HYDRAULICS') get().runHydraulics();
      else if (actionType === 'OPTIMIZE_PIPES') get().applyPipeOptimization();
      else if (actionType === 'AUTO_SPRINKLERS') get().autoGenerateSprinklersForFloor(get().activeFloorId, 'UPRIGHT');
      else if (actionType === 'RESOLVE_CLASHES') {
        import('../engines/interferenceEngine').then(({ detectInterferences }) => {
          get().resolveAllCriticalClashes(detectInterferences(get().project));
        });
      }
      set((s) => {
        const next = {
          ...s.project,
          aiHistory: s.project.aiHistory.map((a) => (a.id === id ? { ...a, status: 'APROVADA' as const } : a)),
        };
        persistProject(next);
        return { project: next };
      });
    },

    rejectAiAction: (id) => {
      set((s) => {
        const next = {
          ...s.project,
          aiHistory: s.project.aiHistory.map((a) => (a.id === id ? { ...a, status: 'REJEITADA' as const } : a)),
        };
        persistProject(next);
        return { project: next };
      });
    },

    fetchLiveEurBrlRate: async () => {
      try {
        const resp = await fetch('/api/fx/eur-brl');
        const isJson = (resp.headers.get('content-type') || '').toLowerCase().includes('application/json');
        if (!isJson) {
          set({
            toastMessage: {
              text: 'Serviço de câmbio automático indisponível em hospedagem estática. Informe a taxa EUR/BRL manualmente.',
              tone: 'warning',
            },
          });
          return;
        }
        if (!resp.ok) {
          const err = (await resp.json().catch(() => ({}))) as { error?: string };
          set({
            toastMessage: {
              text: err.error || 'Falha ao consultar câmbio do dia EUR/BRL. Edite a taxa manualmente.',
              tone: 'warning',
            },
          });
          return;
        }
        const data = (await resp.json()) as { rate: number; source: string; updatedAt: string };
        set((s) => {
          const next: SygmaProjectModel = {
            ...s.project,
            metadata: {
              ...s.project.metadata,
              currency: 'BRL',
              eurToBrlRate: data.rate,
              fxRateDate: data.updatedAt,
              fxRateSource: data.source,
            },
          };
          persistProject(next);
          return {
            project: next,
            toastMessage: {
              text: `Câmbio do dia aplicado: 1 EUR = R$ ${data.rate.toFixed(4)} (${data.source}).`,
              tone: 'success',
            },
          };
        });
      } catch {
        set({
          toastMessage: {
            text: 'Sem ligação ao servidor de câmbio. Informe a taxa EUR/BRL manualmente.',
            tone: 'warning',
          },
        });
      }
    },

    updateControlStation: (patch) => {
      set((s) => {
        const curr = s.project.controlStation ?? DEFAULT_CONTROL_STATION;
        const next: SygmaProjectModel = {
          ...s.project,
          controlStation: { ...curr, ...patch },
          modelRevision: s.project.modelRevision + 1,
        };
        persistProject(next);
        return { project: next };
      });
    },

    updatePumpRoom: (patch) => {
      set((s) => {
        const curr = s.project.pumpRoom ?? DEFAULT_PUMP_ROOM;
        const next: SygmaProjectModel = {
          ...s.project,
          pumpRoom: { ...curr, ...patch },
          modelRevision: s.project.modelRevision + 1,
        };
        persistProject(next);
        return { project: next };
      });
    },

    updateHydrantConfig: (patch) => {
      set((s) => {
        const curr = s.project.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG;
        const merged = { ...curr, ...patch };
        // If user switched riskClass without explicitly overriding flow/hose/nozzle, apply Brazilian standard values
        if (patch.riskClass && patch.flowPerHydrantLmin === undefined) {
          const c = BRAZILIAN_HYDRANT_CRITERIA[patch.riskClass];
          merged.flowPerHydrantLmin = c.flowPerHydrantLmin;
          merged.simultaneousCount = c.simultaneousCount;
          merged.hoseDiameterMm = c.hoseDiameterMm;
          merged.hoseLengthM = c.hoseLengthM;
          merged.nozzleDiameterMm = c.nozzleDiameterMm;
          merged.minNozzlePressureMca = c.minNozzlePressureMca;
          merged.distributionPipeDnMm = c.pipeDnMm;
          merged.hydrantReserveL = c.baseReserveL;
        }
        const next: SygmaProjectModel = {
          ...s.project,
          hydrantConfig: merged,
          modelRevision: s.project.modelRevision + 1,
        };
        persistProject(next);
        return { project: next };
      });
    },

    addHydrant: (x, y, floorId, kind = 'SIMPLES') => {
      const s = get();
      const floor = s.project.floors.find((f) => f.id === floorId) ?? s.project.floors[0];
      const cfg = s.project.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG;
      const crit = BRAZILIAN_HYDRANT_CRITERIA[cfg.riskClass];
      const existing = s.project.hydrants ?? [];
      const count = existing.filter((h) => h.kind !== 'RECALQUE').length;
      const pt: HydrantPoint = {
        id: createId('HYD'),
        tag: kind === 'RECALQUE' ? `HR-${existing.filter((h) => h.kind === 'RECALQUE').length + 1}` : `H-${String(count + 1).padStart(2, '0')}`,
        floorId,
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        z: Number((floor.elevation + (kind === 'RECALQUE' ? 0.25 : 1.2)).toFixed(2)),
        kind,
        activeInCalc: false,
        cabinetSpec: kind === 'RECALQUE' ? 'Hidrante de Recalque Ø63 mm (2.1/2")' : `Abrigo ${crit.cabinetDimensions} · 2×15 m Ø${cfg.hoseDiameterMm} mm`,
        validationState: 'CONFIRMED',
      };
      set((state) => {
        const next: SygmaProjectModel = {
          ...state.project,
          hydrants: [...(state.project.hydrants ?? []), pt],
          modelRevision: state.project.modelRevision + 1,
        };
        persistProject(next);
        return {
          project: next,
          toastMessage: { text: `Hidrante ${pt.tag} inserido em (${pt.x}, ${pt.y}).`, tone: 'success' },
        };
      });
    },

    autoPlaceHydrants: (floorId) => {
      const s = get();
      const targets = floorId ? [floorId] : s.project.floors.map((f) => f.id);
      let nextHydrants = [...(s.project.hydrants ?? [])];
      let added = 0;
      for (const fid of targets) {
        nextHydrants = nextHydrants.filter((h) => h.floorId !== fid);
        const placed = autoPlaceHydrantsForFloor({ ...s.project, hydrants: nextHydrants }, fid);
        nextHydrants.push(...placed);
        added += placed.length;
      }
      set((state) => {
        const next: SygmaProjectModel = {
          ...state.project,
          hydrants: nextHydrants,
          hydrantConfig: { ...(state.project.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG), enabled: true },
          modelRevision: state.project.modelRevision + 1,
        };
        persistProject(next);
        return {
          project: next,
          toastMessage: {
            text: `${added} hidrante(s) distribuído(s) conforme distância máx. de caminhamento (${BRAZILIAN_HYDRANT_CRITERIA[(next.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG).riskClass].maxTravelDistanceM} m).`,
            tone: 'success',
          },
        };
      });
    },

    clearFloorHydrants: (floorId) => {
      set((state) => {
        const next: SygmaProjectModel = {
          ...state.project,
          hydrants: (state.project.hydrants ?? []).filter((h) => h.floorId !== floorId),
          modelRevision: state.project.modelRevision + 1,
        };
        persistProject(next);
        return { project: next };
      });
    },

    removeHydrant: (id) => {
      set((state) => {
        const next: SygmaProjectModel = {
          ...state.project,
          hydrants: (state.project.hydrants ?? []).filter((h) => h.id !== id),
          modelRevision: state.project.modelRevision + 1,
        };
        persistProject(next);
        return { project: next };
      });
    },

    updateZonePolygon: (zoneId, polygon) => {
      if (polygon.length < 3) return;
      const area = Number(polygonArea(polygon).toFixed(2));
      commit(
        (prev) => ({
          ...prev,
          zones: prev.zones.map((z) => (z.id === zoneId ? { ...z, polygon, areaM2: area } : z)),
        }),
        true,
        { objectType: 'ZONE', objectId: zoneId, field: 'RESIZE', prevVal: '—', newVal: `${area.toFixed(1)} m²` }
      );
    },

    updateStorageConfig: (patch) => {
      set((state) => {
        const current = state.project.storageConfig ?? DEFAULT_STORAGE_CONFIG;
        const nextCfg: StorageRackConfig = { ...current, ...patch };
        const next: SygmaProjectModel = {
          ...state.project,
          storageConfig: nextCfg,
          modelRevision: state.project.modelRevision + 1,
        };
        persistProject(next);
        return { project: next };
      });
    },

    autoRouteHydrantsForFloor: (floorId, topology) => {
      const prev = get().project;
      const floor = prev.floors.find((f) => f.id === floorId);
      if (!floor) return;
      const hCfg = prev.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG;
      const topo = topology ?? hCfg.topology ?? 'LOOP';

      let floorHydrants = (prev.hydrants ?? []).filter((h) => h.floorId === floorId);
      let nextHydrants = [...(prev.hydrants ?? [])];
      if (floorHydrants.length === 0) {
        const placed = autoPlaceHydrantsForFloor(prev, floorId);
        floorHydrants = placed;
        nextHydrants = [...nextHydrants, ...placed];
      }
      if (floorHydrants.length === 0) {
        set({
          toastMessage: {
            text: 'Desenhe uma zona ou importe a planta antes de traçar a rede de hidrantes.',
            tone: 'warning',
          },
        });
        return;
      }

      const net = generateOrthogonalHydrantNetwork(
        floorId,
        floorHydrants,
        0.8,
        0.8,
        floor.elevation,
        floor.ceilingHeight,
        topo,
        Math.max(65, hCfg.distributionPipeDnMm || 80),
        65,
        'STEEL_SCH40'
      );

      // Remove only prior hydrant pipes & orphan hydrant nodes on this floor
      const remainingPipes = prev.pipes.filter((p) => !(p.floorId === floorId && p.networkKind === 'HYDRANT'));
      const remainingNodeIds = new Set<string>();
      remainingPipes.forEach((p) => {
        remainingNodeIds.add(p.startNodeId);
        remainingNodeIds.add(p.endNodeId);
      });
      const remainingNodes = prev.nodes.filter(
        (n) => n.floorId !== floorId || remainingNodeIds.has(n.id) || n.nodeType === 'SOURCE' || n.nodeType === 'SPRINKLER'
      );

      const ortho = enforceOrthogonal90Pipes([...remainingNodes, ...net.nodes], [...remainingPipes, ...net.pipes]);

      commit(
        (p) => ({
          ...p,
          hydrants: nextHydrants,
          hydrantConfig: { ...(p.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG), enabled: true, topology: topo },
          nodes: ortho.nodes,
          pipes: ortho.pipes,
        }),
        true,
        { objectType: 'HYDRANTS', objectId: floorId, field: 'AUTO_ROUTE', prevVal: '—', newVal: `${topo} (${net.pipes.length} trechos · 90°)` },
        {
          text: `Rede de hidrantes (${topo === 'LOOP' ? 'Anel' : topo === 'GRID' ? 'Malha' : 'Árvore'}) traçada a 90° com ${net.pipes.length} trechos.`,
          tone: 'success',
        }
      );
    },

    autoRouteCompleteNetwork: (floorId, opts) => {
      const state = get();
      const floor = state.project.floors.find((f) => f.id === floorId);
      if (!floor) return;
      const zones = state.project.zones.filter((z) => z.floorId === floorId);
      if (zones.length === 0) {
        set({
          toastMessage: {
            text: 'Desenhe pelo menos um retângulo/zona antes de traçar a rede automática.',
            tone: 'warning',
          },
        });
        return;
      }

      // 1. Apply requested ceiling height and ceiling-to-installation drop Δh
      if (opts?.ceilingHeightM !== undefined || opts?.installationDropM !== undefined) {
        const nextCeiling = Math.max(2.2, opts.ceilingHeightM ?? floor.ceilingHeight);
        const nextDrop = Math.max(0.05, Math.min(nextCeiling - 1.8, opts.installationDropM ?? floor.installationDropM ?? 0.3));
        state.updateFloor(floorId, {
          ceilingHeight: Number(nextCeiling.toFixed(2)),
          height: Number(Math.max(nextCeiling + 0.25, floor.height).toFixed(2)),
          installationDropM: Number(nextDrop.toFixed(2)),
        });
        if (state.project.storageConfig) {
          state.updateStorageConfig({ ceilingHeightM: Number(nextCeiling.toFixed(2)), installationDropM: Number(nextDrop.toFixed(2)) });
        }
      }

      // 2. Auto-distribute sprinklers across all zones
      state.autoGenerateSprinklersForFloor(floorId, opts?.orientation ?? 'UPRIGHT', opts?.kMetric);
      // 3. Auto-route orthogonal 90° sprinkler pipe network
      state.autoRouteFloorNetwork(
        floorId,
        opts?.sprinklerTopology ?? state.project.metadata.topologyType ?? 'GRID',
        opts?.material ?? 'STEEL_SCH40'
      );
      // 4. Auto-place hydrants (if missing) & route orthogonal 90° hydrant pipe network
      state.autoRouteHydrantsForFloor(floorId, opts?.hydrantTopology ?? state.project.hydrantConfig?.topology ?? 'LOOP');
    },
  };
});

