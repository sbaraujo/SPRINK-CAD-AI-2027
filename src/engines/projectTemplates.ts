import type { CadLayer, SygmaProjectModel } from '../types/projectModel';
import { computeEquivalentLength, getPipeSpec, HAZARD_DESIGN_CRITERIA } from './catalog';
import { polygonArea } from './geometry';
import { solveHydraulicNetwork } from './hydraulicEngine';
import { generateOrthogonalPipeNetwork } from './pipeRouting';
import { generateSprinklersForZone } from './sprinklerLayout';

export function createDefaultLayers(): CadLayer[] {
  return [
    { id: 'UNDERLAY', name: 'Planta Base (PDF/Imagem)', color: '#64748B', lineWidth: 1, visible: true, locked: false },
    { id: 'ARCH_WALLS', name: 'Paredes Arquitetónicas', color: '#94A3B8', lineWidth: 2.5, visible: true, locked: false },
    { id: 'ARCH_DOORS', name: 'Portas e Vãos', color: '#CBD5E1', lineWidth: 1.5, visible: true, locked: false },
    { id: 'STRUCT_BEAMS', name: 'Vigas Estruturais', color: '#F59E0B', lineWidth: 2, dashed: true, visible: true, locked: false },
    { id: 'STRUCT_COLUMNS', name: 'Pilares', color: '#64748B', lineWidth: 2, visible: true, locked: false },
    { id: 'ZONES', name: 'Zonas / Compartimentos', color: '#2563EB', lineWidth: 1.5, dashed: true, visible: true, locked: false },
    { id: 'PIPES_MAIN', name: 'Tubagens Principais / Risers', color: '#38BDF8', lineWidth: 3.5, visible: true, locked: false },
    { id: 'PIPES_BRANCH', name: 'Ramais de Sprinklers', color: '#0EA5E9', lineWidth: 2, visible: true, locked: false },
    { id: 'SPRINKLERS', name: 'Sprinklers', color: '#EF4444', lineWidth: 2, visible: true, locked: false },
    { id: 'EQUIPMENT', name: 'Bombas, Válvulas e Reserva', color: '#10B981', lineWidth: 2, visible: true, locked: false },
    { id: 'DIMENSIONS', name: 'Cotas', color: '#A78BFA', lineWidth: 1, visible: true, locked: false },
    { id: 'ANNOTATIONS', name: 'Anotações e Tags', color: '#E2E8F0', lineWidth: 1, visible: true, locked: false },
  ];
}

export function createBlankProject(projectName = 'Novo Projeto — Importação CAD'): SygmaProjectModel {
  const now = new Date().toISOString();
  const f0Id = 'FL-00';
  return {
    schemaVersion: '2027.1',
    metadata: {
      id: `SYG-${Date.now().toString(36).toUpperCase()}`,
      name: projectName,
      code: 'SYG-PCI-001',
      client: '',
      company: 'SYGMA AIS — ARTIFICIAL INTELLIGENCE SYSTEMS',
      engineerName: 'Prof. Sérgio Araújo',
      engineerLicense: '',
      location: '',
      revision: '0',
      createdAt: now,
      updatedAt: now,
      standard: 'NFPA13',
      jurisdiction: 'NFPA 13 / Referência Internacional',
      unitSystem: 'SI',
      currency: 'EUR',
      wasteFactorPct: 7,
      laborCostPct: 28,
      hydraulicMethod: 'HAZEN_WILLIAMS',
      fluidTempC: 20,
      minSprinklerPressureBar: 0.5,
      maxVelocityMs: 6.0,
      hoseAllowanceLmin: 950,
      topologyType: 'GRID',
      notes: 'Projeto iniciado em branco. Importe uma planta CAD (DXF) ou imagem base (PNG/JPEG) e calibre a escala antes de lançar zonas, sprinklers e tubagens.',
    },
    layers: createDefaultLayers(),
    floors: [
      { id: f0Id, name: 'Piso 0 — Principal', code: 'P0', levelIndex: 0, elevation: 0, height: 4.0, ceilingHeight: 3.6, roofSlopeDeg: 0 },
    ],
    zones: [],
    archElements: [],
    sprinklers: [],
    nodes: [],
    pipes: [],
    equipment: [],
    annotations: [],
    pump: {
      id: 'PUMP-01',
      name: 'Bomba Principal Incêndio (A configurar)',
      manufacturer: '—',
      model: '—',
      ratedFlowLmin: 2000,
      ratedHeadM: 60,
      shutoffHeadM: 72,
      overloadHeadM: 45,
      efficiencyPct: 75,
      suctionPressureBar: 0.2,
      driverType: 'ELECTRIC',
      jockeyFlowLmin: 30,
      jockeyHeadM: 68,
      npshRequiredM: 3.2,
    },
    reservoir: {
      id: 'RES-01',
      name: 'Reservatório de Incêndio (A configurar)',
      type: 'GROUND_TANK',
      usableVolumeM3: 150,
      waterLevelM: 2.0,
      bottomElevationM: -0.5,
      durationRequiredMin: 60,
      refillRateLmin: 0,
    },
    modelRevision: 1,
    hydraulicResults: null,
    hydraulicResultsRevision: 0,
    hydraulicResultsValid: false,
    changeLog: [
      {
        id: 'CHG-INIT',
        timestamp: now,
        author: 'SYGMA AIS',
        objectType: 'PROJECT',
        objectId: 'INIT',
        field: 'CREATE_BLANK',
        previousValue: '—',
        newValue: 'Projeto iniciado em branco para importação e calibração de planta CAD',
        invalidatedHydraulics: false,
      },
    ],
    snapshots: [],
    aiHistory: [],
  };
}

export function createCommercialMultiFloorTemplate(): SygmaProjectModel {
  const now = new Date().toISOString();
  const f0Id = 'FL-00';
  const f1Id = 'FL-01';

  const z0Poly = [
    { x: 0, y: 0 },
    { x: 24, y: 0 },
    { x: 24, y: 14 },
    { x: 0, y: 14 },
  ];
  const z1Poly = [
    { x: 0, y: 0 },
    { x: 24, y: 0 },
    { x: 24, y: 14 },
    { x: 0, y: 14 },
  ];

  const cOH1 = HAZARD_DESIGN_CRITERIA.OH1;
  const cOH2 = HAZARD_DESIGN_CRITERIA.OH2;

  const zone0 = {
    id: 'ZN-00-A',
    floorId: f0Id,
    name: 'Nave Logística / Expedição',
    hazardClass: 'OH2' as const,
    polygon: z0Poly,
    areaM2: polygonArea(z0Poly),
    designDensityMmMin: cOH2.densityMmMin,
    designAreaM2: cOH2.designAreaM2,
    hoseAllowanceLmin: cOH2.hoseAllowanceLmin,
    durationMin: cOH2.durationMin,
    color: '#2563EB',
    validationState: 'CONFIRMED' as const,
    origin: 'MANUAL' as const,
  };

  const zone1 = {
    id: 'ZN-01-A',
    floorId: f1Id,
    name: 'Escritórios e Área Técnica P1',
    hazardClass: 'OH1' as const,
    polygon: z1Poly,
    areaM2: polygonArea(z1Poly),
    designDensityMmMin: cOH1.densityMmMin,
    designAreaM2: cOH1.designAreaM2,
    hoseAllowanceLmin: cOH1.hoseAllowanceLmin,
    durationMin: cOH1.durationMin,
    color: '#0EA5E9',
    validationState: 'CONFIRMED' as const,
    origin: 'MANUAL' as const,
  };

  const archElements: SygmaProjectModel['archElements'] = [
    // Floor 0 perimeter walls
    { id: 'W-01', floorId: f0Id, type: 'WALL', layerId: 'ARCH_WALLS', name: 'Parede Sul P0', x1: 0, y1: 0, x2: 24, y2: 0, width: 0.25, height: 4.5, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'W-02', floorId: f0Id, type: 'WALL', layerId: 'ARCH_WALLS', name: 'Parede Este P0', x1: 24, y1: 0, x2: 24, y2: 14, width: 0.25, height: 4.5, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'W-03', floorId: f0Id, type: 'WALL', layerId: 'ARCH_WALLS', name: 'Parede Norte P0', x1: 24, y1: 14, x2: 0, y2: 14, width: 0.25, height: 4.5, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'W-04', floorId: f0Id, type: 'WALL', layerId: 'ARCH_WALLS', name: 'Parede Oeste P0', x1: 0, y1: 14, x2: 0, y2: 0, width: 0.25, height: 4.5, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    // Interior partition + Door
    { id: 'D-01', floorId: f0Id, type: 'DOOR', layerId: 'ARCH_DOORS', name: 'Portão Expedição', x1: 10.5, y1: 0, x2: 13.5, y2: 0, width: 0.28, height: 3.2, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    // Structural columns P0
    { id: 'COL-01', floorId: f0Id, type: 'COLUMN', layerId: 'STRUCT_COLUMNS', name: 'Pilar P1', x1: 8, y1: 7, x2: 8, y2: 7, width: 0.45, height: 4.5, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'COL-02', floorId: f0Id, type: 'COLUMN', layerId: 'STRUCT_COLUMNS', name: 'Pilar P2', x1: 16, y1: 7, x2: 16, y2: 7, width: 0.45, height: 4.5, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    // Beams P0 (positioned deliberately so V-101 intersects main/branch pipe elevation for real clash detection demo!)
    { id: 'BM-01', floorId: f0Id, type: 'BEAM', layerId: 'STRUCT_BEAMS', name: 'Viga Metálica V-101', x1: 8, y1: 0, x2: 8, y2: 14, width: 0.3, height: 0.55, elevationBase: 3.65, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'BM-02', floorId: f0Id, type: 'BEAM', layerId: 'STRUCT_BEAMS', name: 'Viga Metálica V-102', x1: 16, y1: 0, x2: 16, y2: 14, width: 0.3, height: 0.55, elevationBase: 3.7, validationState: 'CONFIRMED', origin: 'MANUAL' },
    // Floor 1 perimeter walls & beam
    { id: 'W-11', floorId: f1Id, type: 'WALL', layerId: 'ARCH_WALLS', name: 'Parede Sul P1', x1: 0, y1: 0, x2: 24, y2: 0, width: 0.22, height: 3.4, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'W-12', floorId: f1Id, type: 'WALL', layerId: 'ARCH_WALLS', name: 'Parede Este P1', x1: 24, y1: 0, x2: 24, y2: 14, width: 0.22, height: 3.4, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'W-13', floorId: f1Id, type: 'WALL', layerId: 'ARCH_WALLS', name: 'Parede Norte P1', x1: 24, y1: 14, x2: 0, y2: 14, width: 0.22, height: 3.4, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'W-14', floorId: f1Id, type: 'WALL', layerId: 'ARCH_WALLS', name: 'Parede Oeste P1', x1: 0, y1: 14, x2: 0, y2: 0, width: 0.22, height: 3.4, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'COL-11', floorId: f1Id, type: 'COLUMN', layerId: 'STRUCT_COLUMNS', name: 'Pilar P1 (Piso 1)', x1: 8, y1: 7, x2: 8, y2: 7, width: 0.4, height: 3.4, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'COL-12', floorId: f1Id, type: 'COLUMN', layerId: 'STRUCT_COLUMNS', name: 'Pilar P2 (Piso 1)', x1: 16, y1: 7, x2: 16, y2: 7, width: 0.4, height: 3.4, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
    { id: 'BM-11', floorId: f1Id, type: 'BEAM', layerId: 'STRUCT_BEAMS', name: 'Viga Betão V-201', x1: 0, y1: 7, x2: 24, y2: 7, width: 0.3, height: 0.45, elevationBase: 2.95, validationState: 'CONFIRMED', origin: 'MANUAL' },
  ];

  // Auto-generate sprinklers for both floors
  const spk0 = generateSprinklersForZone(zone0, 0, 4.2, archElements, {
    orientation: 'UPRIGHT',
    kFactorMetric: 115,
    offsetFromCeilingM: 0.2,
    avoidBeams: true,
    existingCountOffset: 0,
  });
  const spk1 = generateSprinklersForZone(zone1, 4.5, 3.2, archElements, {
    orientation: 'PENDENT',
    kFactorMetric: 80,
    offsetFromCeilingM: 0.15,
    avoidBeams: true,
    existingCountOffset: spk0.length,
  });

  // Only keep a realistic remote operating group active in Floor 0 (e.g., 12 sprinklers) so hydraulic demand is realistic OH2
  spk0.forEach((s, idx) => {
    s.activeInRemoteArea = idx >= Math.max(0, spk0.length - 12);
  });
  spk1.forEach((s) => {
    s.activeInRemoteArea = false;
  });

  const net0 = generateOrthogonalPipeNetwork(f0Id, spk0, 0.8, 0.8, 0, 3.9, 'GRID', 'STEEL_SCH40', true, 6.4);
  const net1 = generateOrthogonalPipeNetwork(f1Id, spk1, 0.8, 0.8, 4.5, 2.95, 'TREE', 'STEEL_SCH40', false, 6.4);

  // Connect Floor 1 riser base vertically to Floor 0 source riser node
  const source0 = net0.nodes.find((n) => n.nodeType === 'SOURCE');
  const riserBase1 = net1.nodes.find((n) => n.nodeType === 'RISER_BASE');
  const spec100 = getPipeSpec('STEEL_SCH40', 100);
  const interFloorPipes =
    source0 && riserBase1
      ? [
          {
            id: 'P-RISER-INT',
            tag: 'RISER-P0-P1',
            floorId: f1Id,
            startNodeId: source0.id,
            endNodeId: riserBase1.id,
            nominalDiameterMm: 100,
            internalDiameterMm: spec100.internalDiameterMm,
            material: 'STEEL_SCH40' as const,
            role: 'RISER' as const,
            cFactor: 120,
            roughnessMm: 0.045,
            lengthM: 4.5,
            equivalentLengthM: Number(computeEquivalentLength([{ type: 'GATE_VALVE', count: 1 }], 100, 120).toFixed(2)),
            fittings: [{ type: 'GATE_VALVE' as const, count: 1 }],
          },
        ]
      : [];

  const model: SygmaProjectModel = {
    schemaVersion: '2027.1',
    metadata: {
      id: 'SYG-2027-TEJO',
      name: 'Centro Logístico & Escritórios Tejo',
      code: 'SYG-PCI-024',
      client: 'Logística Atlântico S.A.',
      company: 'SYGMA AIS Engineering',
      engineerName: 'Eng.º Carlos Mendes',
      engineerLicense: 'OE-84219',
      location: 'Lisboa, Portugal',
      revision: 'A',
      createdAt: now,
      updatedAt: now,
      standard: 'NFPA13',
      jurisdiction: 'Portugal / EN-NFPA referência',
      unitSystem: 'SI',
      currency: 'EUR',
      wasteFactorPct: 7,
      laborCostPct: 28,
      hydraulicMethod: 'HAZEN_WILLIAMS',
      fluidTempC: 20,
      minSprinklerPressureBar: 0.5,
      maxVelocityMs: 6.0,
      hoseAllowanceLmin: 950,
      topologyType: 'GRID',
      notes: 'Modelo de referência multipavimentos com rede em grelha (P0), ramificada (P1), vigas metálicas e casa de bombas NFPA 20.',
    },
    layers: createDefaultLayers(),
    floors: [
      { id: f0Id, name: 'Piso 0 — Nave Logística', code: 'P0', levelIndex: 0, elevation: 0, height: 4.5, ceilingHeight: 4.2, roofSlopeDeg: 0 },
      { id: f1Id, name: 'Piso 1 — Escritórios', code: 'P1', levelIndex: 1, elevation: 4.5, height: 3.4, ceilingHeight: 3.2, roofSlopeDeg: 0 },
    ],
    zones: [zone0, zone1],
    archElements,
    sprinklers: [...spk0, ...spk1],
    nodes: [...net0.nodes, ...net1.nodes],
    pipes: [...net0.pipes, ...net1.pipes, ...interFloorPipes],
    equipment: [
      {
        id: 'EQ-PUMP-01',
        tag: 'BC-01',
        floorId: f0Id,
        type: 'PUMP',
        name: 'Bomba Principal Incêndio',
        x: 0.8,
        y: 0.8,
        elevation: 0.2,
        specs: { caudal: '2500 L/min', hmt: '65 m.c.a.', tipo: 'Elétrica NFPA 20' },
      },
      {
        id: 'EQ-RES-01',
        tag: 'RI-01',
        floorId: f0Id,
        type: 'RESERVOIR',
        name: 'Reservatório Enterrado',
        x: -2.0,
        y: 0.8,
        elevation: 0,
        specs: { volume: '180 m³', autonomia: '60 min' },
      },
      {
        id: 'EQ-AV-01',
        tag: 'VCA-01',
        floorId: f0Id,
        type: 'ALARM_VALVE',
        name: 'Válvula de Alarme & Governo',
        x: 0.8,
        y: 1.9,
        elevation: 1.4,
        specs: { dn: '100 mm', tipo: 'Sistema Húmido' },
      },
      {
        id: 'EQ-HYD-01',
        tag: 'H-01',
        floorId: f0Id,
        type: 'HYDRANT',
        name: 'Boca-de-Incêndio Armada',
        x: 23.2,
        y: 1.2,
        elevation: 1.2,
        specs: { dn: '45 mm', caudal: '150 L/min' },
      },
    ],
    annotations: [
      { id: 'AN-01', floorId: f0Id, layerId: 'ANNOTATIONS', type: 'TEXT', x1: 12, y1: 13.0, text: 'REDE EM GRELHA (P0) — OH2' },
      { id: 'AN-02', floorId: f1Id, layerId: 'ANNOTATIONS', type: 'TEXT', x1: 12, y1: 13.0, text: 'REDE RAMIFICADA (P1) — OH1' },
    ],
    pump: {
      id: 'PUMP-01',
      name: 'Bomba Centrífuga Horizontal Bip. NFPA 20',
      manufacturer: 'SYGMA Hydro',
      model: 'SH-2500-65',
      ratedFlowLmin: 2500,
      ratedHeadM: 65,
      shutoffHeadM: 78,
      overloadHeadM: 49,
      efficiencyPct: 76,
      suctionPressureBar: 0.25,
      driverType: 'ELECTRIC',
      jockeyFlowLmin: 30,
      jockeyHeadM: 72,
      npshRequiredM: 3.4,
    },
    reservoir: {
      id: 'RES-01',
      name: 'Reservatório Apoiado em Betão Armado',
      type: 'GROUND_TANK',
      usableVolumeM3: 180,
      waterLevelM: 2.2,
      bottomElevationM: -0.5,
      durationRequiredMin: 60,
      refillRateLmin: 180,
    },
    modelRevision: 1,
    hydraulicResults: null,
    hydraulicResultsRevision: 0,
    hydraulicResultsValid: false,
    changeLog: [
      {
        id: 'CHG-INIT',
        timestamp: now,
        author: 'Sistema SYGMA',
        objectType: 'PROJECT',
        objectId: 'SYG-2027-TEJO',
        field: 'INIT',
        previousValue: '—',
        newValue: 'Modelo base multipavimentos carregado',
        invalidatedHydraulics: false,
      },
    ],
    snapshots: [],
    aiHistory: [],
  };

  // Run initial real deterministic calculation so the app boots with verified data
  const initialHydro = solveHydraulicNetwork(model, { version: model.modelRevision });
  model.hydraulicResults = initialHydro;
  model.hydraulicResultsRevision = model.modelRevision;
  model.hydraulicResultsValid = true;
  return model;
}

export function createSimpleWarehouseTemplate(): SygmaProjectModel {
  const base = createCommercialMultiFloorTemplate();
  const f0 = base.floors[0];
  const zone = {
    ...base.zones[0],
    name: 'Armazém Único Rede Loop',
    hazardClass: 'OH2' as const,
  };
  const arch = base.archElements.filter((e) => e.floorId === f0.id);
  const spks = generateSprinklersForZone(zone, 0, 4.2, arch, {
    orientation: 'UPRIGHT',
    kFactorMetric: 115,
    avoidBeams: true,
  });
  spks.forEach((s, i) => {
    s.activeInRemoteArea = i >= Math.max(0, spks.length - 10);
  });
  const net = generateOrthogonalPipeNetwork(f0.id, spks, 0.8, 0.8, 0, 3.9, 'LOOP', 'STEEL_SCH10', true, 6.2);
  const model: SygmaProjectModel = {
    ...base,
    metadata: {
      ...base.metadata,
      id: 'SYG-2027-LOOP',
      name: 'Armazém Industrial — Anel Perimetral',
      code: 'SYG-PCI-LOOP',
      topologyType: 'LOOP',
      updatedAt: new Date().toISOString(),
    },
    floors: [f0],
    zones: [zone],
    archElements: arch,
    sprinklers: spks,
    nodes: net.nodes,
    pipes: net.pipes,
    equipment: base.equipment.filter((e) => e.floorId === f0.id),
    annotations: [{ id: 'AN-L1', floorId: f0.id, layerId: 'ANNOTATIONS', type: 'TEXT', x1: 12, y1: 13.0, text: 'REDE EM ANEL (LOOP) — SCH10' }],
    modelRevision: 1,
    hydraulicResults: null,
    hydraulicResultsRevision: 0,
    hydraulicResultsValid: false,
  };
  model.hydraulicResults = solveHydraulicNetwork(model, { version: 1 });
  model.hydraulicResultsRevision = 1;
  model.hydraulicResultsValid = true;
  return model;
}

/**
 * Optional reference template illustrating multi-level superposition with DIFFERENT footprints:
 * Wide shopping center podium (P0/P1: 42×28 m) + narrow tower floors (P2–P4: 18×14 m) + gable roof on top level.
 */
export function createTowerOnPodiumTemplate(): SygmaProjectModel {
  const now = new Date().toISOString();
  const base = createBlankProject('Torre sobre Shopping Center (Multi-Piso / Plantas Diferentes)');
  const podiumPoly = [
    { x: 0, y: 0 },
    { x: 42, y: 0 },
    { x: 42, y: 28 },
    { x: 0, y: 28 },
  ];
  const towerPoly = [
    { x: 12, y: 7 },
    { x: 30, y: 7 },
    { x: 30, y: 21 },
    { x: 12, y: 21 },
  ];

  const floors: SygmaProjectModel['floors'] = [
    { id: 'TP-P0', name: 'Shopping — Pódio P0', code: 'P0', levelIndex: 0, elevation: 0, height: 5.0, ceilingHeight: 4.4, roofSlopeDeg: 0, roofType: 'FLAT' },
    { id: 'TP-P1', name: 'Shopping — Pódio P1', code: 'P1', levelIndex: 1, elevation: 5.0, height: 4.5, ceilingHeight: 3.9, roofSlopeDeg: 0, roofType: 'FLAT' },
    { id: 'TP-P2', name: 'Torre — Escritórios P2', code: 'P2', levelIndex: 2, elevation: 9.5, height: 3.5, ceilingHeight: 3.0, roofSlopeDeg: 0, roofType: 'FLAT' },
    { id: 'TP-P3', name: 'Torre — Escritórios P3', code: 'P3', levelIndex: 3, elevation: 13.0, height: 3.5, ceilingHeight: 3.0, roofSlopeDeg: 0, roofType: 'FLAT' },
    { id: 'TP-P4', name: 'Torre — Cobertura 2 Águas P4', code: 'P4', levelIndex: 4, elevation: 16.5, height: 4.2, ceilingHeight: 3.2, roofSlopeDeg: 14, roofType: 'GABLE', roofRidgeAxis: 'X' },
  ];

  const archElements: SygmaProjectModel['archElements'] = [];
  const zones: SygmaProjectModel['zones'] = [];
  const sprinklers: SygmaProjectModel['sprinklers'] = [];
  const nodes: SygmaProjectModel['nodes'] = [];
  const pipes: SygmaProjectModel['pipes'] = [];
  const risersByFloor: Record<string, string> = {};
  let spkOffset = 0;

  for (const fl of floors) {
    const isPodium = fl.levelIndex <= 1;
    const poly = isPodium ? podiumPoly : towerPoly;
    const minX = isPodium ? 0 : 12;
    const maxX = isPodium ? 42 : 30;
    const minY = isPodium ? 0 : 7;
    const maxY = isPodium ? 28 : 21;

    archElements.push(
      { id: `W-${fl.code}-1`, floorId: fl.id, type: 'WALL', layerId: 'ARCH_WALLS', name: `Parede Sul ${fl.code}`, x1: minX, y1: minY, x2: maxX, y2: minY, width: 0.25, height: fl.height, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
      { id: `W-${fl.code}-2`, floorId: fl.id, type: 'WALL', layerId: 'ARCH_WALLS', name: `Parede Este ${fl.code}`, x1: maxX, y1: minY, x2: maxX, y2: maxY, width: 0.25, height: fl.height, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
      { id: `W-${fl.code}-3`, floorId: fl.id, type: 'WALL', layerId: 'ARCH_WALLS', name: `Parede Norte ${fl.code}`, x1: maxX, y1: maxY, x2: minX, y2: maxY, width: 0.25, height: fl.height, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' },
      { id: `W-${fl.code}-4`, floorId: fl.id, type: 'WALL', layerId: 'ARCH_WALLS', name: `Parede Oeste ${fl.code}`, x1: minX, y1: maxY, x2: minX, y2: minY, width: 0.25, height: fl.height, elevationBase: 0, validationState: 'CONFIRMED', origin: 'MANUAL' }
    );

    const hc = isPodium ? 'OH2' : 'OH1';
    const crit = HAZARD_DESIGN_CRITERIA[hc];
    const zone = {
      id: `ZN-${fl.code}`,
      floorId: fl.id,
      name: isPodium ? `Galeria Comercial ${fl.code}` : `Piso Torre ${fl.code}`,
      hazardClass: hc as 'OH1' | 'OH2',
      polygon: poly,
      areaM2: polygonArea(poly),
      designDensityMmMin: crit.densityMmMin,
      designAreaM2: crit.designAreaM2,
      hoseAllowanceLmin: crit.hoseAllowanceLmin,
      durationMin: crit.durationMin,
      color: isPodium ? '#2563EB' : '#0EA5E9',
      validationState: 'CONFIRMED' as const,
      origin: 'MANUAL' as const,
    };
    zones.push(zone);

    // Only generate sprinklers densely on P0 and P4 to keep demo nimble & legible; tower mid-floors have light OH1 layout
    const spks = generateSprinklersForZone(zone, fl.elevation, fl.ceilingHeight, archElements, {
      orientation: fl.levelIndex === 4 ? 'UPRIGHT' : 'PENDENT',
      kFactorMetric: isPodium ? 115 : 80,
      offsetFromCeilingM: 0.18,
      avoidBeams: false,
      existingCountOffset: spkOffset,
      floorRoof: fl,
    });
    spkOffset += spks.length;

    // Activate remote area on top floor P4 (most hydraulically demanding + sloped roof +30%)
    spks.forEach((s, idx) => {
      s.activeInRemoteArea = fl.levelIndex === 4 && idx >= Math.max(0, spks.length - 16);
    });
    sprinklers.push(...spks);

    // Shared riser X/Y core inside tower footprint so all vertical risers are strictly plumb (0° diagonal)
    const riserX = 14.0;
    const riserY = 9.0;
    const net = generateOrthogonalPipeNetwork(
      fl.id,
      spks,
      riserX,
      riserY,
      fl.elevation,
      Math.max(2.4, fl.ceilingHeight - 0.35),
      isPodium ? 'GRID' : 'TREE',
      'STEEL_SCH40',
      fl.levelIndex === 0,
      8.0
    );
    nodes.push(...net.nodes);
    pipes.push(...net.pipes);

    const anchorNode = net.nodes.find((n) => n.nodeType === 'SOURCE' || n.nodeType === 'RISER_BASE');
    if (anchorNode) risersByFloor[fl.id] = anchorNode.id;

    // Set sample remote calculation area on top sloped floor
    if (fl.levelIndex === 4) {
      fl.remoteAreaPolygon = [
        { x: 16, y: 7.5 },
        { x: 29.5, y: 7.5 },
        { x: 29.5, y: 20.5 },
        { x: 16, y: 20.5 },
      ];
    }
  }

  // Strictly vertical inter-floor riser segments connecting core floor to floor
  const spec100 = getPipeSpec('STEEL_SCH40', 100);
  for (let i = 0; i < floors.length - 1; i++) {
    const low = floors[i];
    const high = floors[i + 1];
    const aId = risersByFloor[low.id];
    const bId = risersByFloor[high.id];
    if (!aId || !bId) continue;
    pipes.push({
      id: `P-CORE-${low.code}-${high.code}`,
      tag: `R-${low.code}-${high.code}`,
      floorId: high.id,
      startNodeId: aId,
      endNodeId: bId,
      nominalDiameterMm: 100,
      internalDiameterMm: spec100.internalDiameterMm,
      material: 'STEEL_SCH40',
      role: 'RISER',
      cFactor: 120,
      roughnessMm: 0.045,
      lengthM: Number((high.elevation - low.elevation).toFixed(2)),
      equivalentLengthM: Number(computeEquivalentLength([{ type: 'GATE_VALVE', count: 1 }], 100, 120).toFixed(2)),
      fittings: [{ type: 'GATE_VALVE', count: 1 }],
    });
  }

  const model: SygmaProjectModel = {
    ...base,
    metadata: {
      ...base.metadata,
      id: 'SYG-2027-TOWER-PODIUM',
      name: 'Complexo Shopping + Torre (Plantas Diferentes)',
      code: 'SYG-TP-050',
      systemType: 'WET',
      hydraulicMethod: 'HAZEN_WILLIAMS',
      updatedAt: now,
      notes: 'Exemplo multipavimentos demonstrando sobreposição de plantas diferentes (pódio comercial largo + torre estreita) e cobertura de 2 águas (14° > 9.46° NFPA 13).',
    },
    floors,
    zones,
    archElements,
    sprinklers,
    nodes,
    pipes,
    equipment: [
      { id: 'EQ-TP-PUMP', tag: 'BC-01', floorId: 'TP-P0', type: 'PUMP', name: 'Bomba Principal Alta Pressão', x: 14, y: 9, elevation: 0.2, specs: { caudal: '3000 L/min', hmt: '85 m.c.a.' } },
      { id: 'EQ-TP-RES', tag: 'RI-01', floorId: 'TP-P0', type: 'RESERVOIR', name: 'Reservatório Principal', x: 10, y: 9, elevation: 0, specs: { volume: '250 m³' } },
    ],
    pump: {
      ...base.pump,
      name: 'Bomba Principal Torre NFPA 20',
      ratedFlowLmin: 3000,
      ratedHeadM: 85,
      shutoffHeadM: 102,
      overloadHeadM: 64,
      suctionPressureBar: 0.4,
      npshRequiredM: 3.5,
    },
    reservoir: {
      ...base.reservoir,
      name: 'Reservatório Apoiado Shopping',
      usableVolumeM3: 250,
      durationRequiredMin: 60,
    },
  };

  model.hydraulicResults = solveHydraulicNetwork(model, { version: 1 });
  model.hydraulicResultsRevision = 1;
  model.hydraulicResultsValid = true;
  return model;
}
