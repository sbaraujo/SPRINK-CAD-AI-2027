import type {
  BrazilianHydrantRiskClass,
  ControlStationConfig,
  HydrantPoint,
  HydrantSystemConfig,
  Point2D,
  PumpRoomConfig,
  SygmaProjectModel,
} from '../types/projectModel';
import { getPipeSpec } from './catalog';
import { createId, polygonBounds } from './geometry';
import { BAR_PER_METER_H2O, barToMeterH2O, GRAVITY, WATER_DENSITY_20C } from './units';

export interface HydrantRiskCriteria {
  id: BrazilianHydrantRiskClass;
  label: string;
  reference: string;
  flowPerHydrantLmin: number;
  simultaneousCount: number;
  hoseDiameterMm: number;
  hoseLengthM: number;
  nozzleDiameterMm: number;
  minNozzlePressureMca: number;
  maxTravelDistanceM: number;
  pipeDnMm: number;
  baseReserveL: number;
  extraPerHydrantAbove4L: number;
  cabinetDimensions: string;
  hydroTestKgfCm2: number;
}

export const BRAZILIAN_HYDRANT_CRITERIA: Record<BrazilianHydrantRiskClass, HydrantRiskCriteria> = {
  LEVE_1: {
    id: 'LEVE_1',
    label: 'Risco Leve — Tipo 1 (Mangotinho)',
    reference: 'ABNT NBR 13714 (Sistema Tipo 1)',
    flowPerHydrantLmin: 100,
    simultaneousCount: 2,
    hoseDiameterMm: 25,
    hoseLengthM: 30,
    nozzleDiameterMm: 10,
    minNozzlePressureMca: 40,
    maxTravelDistanceM: 30,
    pipeDnMm: 65,
    baseReserveL: 6000,
    extraPerHydrantAbove4L: 500,
    cabinetDimensions: '60 × 90 × 20 cm',
    hydroTestKgfCm2: 14,
  },
  MEDIO_2: {
    id: 'MEDIO_2',
    label: 'Risco Médio — Tipo 2 (NBR 13714)',
    reference: 'ABNT NBR 13714 (Sistema Tipo 2)',
    flowPerHydrantLmin: 150,
    simultaneousCount: 2,
    hoseDiameterMm: 38,
    hoseLengthM: 30,
    nozzleDiameterMm: 13,
    minNozzlePressureMca: 30,
    maxTravelDistanceM: 30,
    pipeDnMm: 65,
    baseReserveL: 12000,
    extraPerHydrantAbove4L: 500,
    cabinetDimensions: '60 × 90 × 25 cm',
    hydroTestKgfCm2: 15,
  },
  MEDIO_3: {
    id: 'MEDIO_3',
    label: 'Risco Médio — Tipo 3 (Duplo / 1.1/2")',
    reference: 'ABNT NBR 13714 (Sistema Tipo 3)',
    flowPerHydrantLmin: 200,
    simultaneousCount: 2,
    hoseDiameterMm: 38,
    hoseLengthM: 30,
    nozzleDiameterMm: 16,
    minNozzlePressureMca: 30,
    maxTravelDistanceM: 30,
    pipeDnMm: 65,
    baseReserveL: 18000,
    extraPerHydrantAbove4L: 500,
    cabinetDimensions: '60 × 90 × 25 cm',
    hydroTestKgfCm2: 15,
  },
  ELEVADO_4: {
    id: 'ELEVADO_4',
    label: 'Risco Elevado — Tipo 4 (2.1/2" / Duplo)',
    reference: 'ABNT NBR 13714 (Sistema Tipo 4)',
    flowPerHydrantLmin: 300,
    simultaneousCount: 2,
    hoseDiameterMm: 63,
    hoseLengthM: 30,
    nozzleDiameterMm: 25,
    minNozzlePressureMca: 30,
    maxTravelDistanceM: 30,
    pipeDnMm: 100,
    baseReserveL: 36000,
    extraPerHydrantAbove4L: 1000,
    cabinetDimensions: '70 × 100 × 30 cm',
    hydroTestKgfCm2: 15,
  },
  CLASSE_A_RJ: {
    id: 'CLASSE_A_RJ',
    label: 'Classe A — Risco Pequeno (COSCIP-RJ)',
    reference: 'COSCIP-RJ / CBMERJ',
    flowPerHydrantLmin: 100,
    simultaneousCount: 2,
    hoseDiameterMm: 38,
    hoseLengthM: 30,
    nozzleDiameterMm: 13,
    minNozzlePressureMca: 15,
    maxTravelDistanceM: 30,
    pipeDnMm: 65,
    baseReserveL: 6000,
    extraPerHydrantAbove4L: 500,
    cabinetDimensions: '70 × 50 × 25 cm',
    hydroTestKgfCm2: 14,
  },
  CLASSE_B_RJ: {
    id: 'CLASSE_B_RJ',
    label: 'Classe B — Risco Médio (COSCIP-RJ)',
    reference: 'COSCIP-RJ / CBMERJ (Canalização Preventiva)',
    flowPerHydrantLmin: 200,
    simultaneousCount: 2,
    hoseDiameterMm: 38,
    hoseLengthM: 30,
    nozzleDiameterMm: 13,
    minNozzlePressureMca: 34.14,
    maxTravelDistanceM: 30,
    pipeDnMm: 65,
    baseReserveL: 6000,
    extraPerHydrantAbove4L: 500,
    cabinetDimensions: '60 × 90 × 25 cm',
    hydroTestKgfCm2: 15,
  },
  CLASSE_C_RJ: {
    id: 'CLASSE_C_RJ',
    label: 'Classe C — Risco Grande / Shopping (COSCIP-RJ)',
    reference: 'COSCIP-RJ / CBMERJ (Hidrantes Duplos)',
    flowPerHydrantLmin: 500,
    simultaneousCount: 2,
    hoseDiameterMm: 38,
    hoseLengthM: 30,
    nozzleDiameterMm: 16,
    minNozzlePressureMca: 40,
    maxTravelDistanceM: 30,
    pipeDnMm: 100,
    baseReserveL: 36000,
    extraPerHydrantAbove4L: 1000,
    cabinetDimensions: '70 × 100 × 30 cm',
    hydroTestKgfCm2: 15,
  },
};

export const DEFAULT_CONTROL_STATION: ControlStationConfig = {
  enabled: true,
  tag: 'VGA-01',
  type: 'VGA_WET',
  nominalDiameterMm: 150,
  hasButterflyValve: true,
  hasFlowSwitch: true,
  hasRetardChamber: true,
  hasMainDrain50mm: true,
  hasTestDrain: true,
  hasCheckValve: true,
  notes: 'Posto de controle completo (Válvula de Governo e Alarme) conforme NBR 10897 / NFPA 13.',
};

export const DEFAULT_PUMP_ROOM: PumpRoomConfig = {
  mainPump1Driver: 'ELECTRIC_GRID',
  mainPump2Driver: 'DIESEL',
  generatorEnabled: false,
  generatorPowerFactor: 0.8,
  generatorReservePct: 25,
  generatorStartingFactor: 1.8,
  suctionType: 'FLOODED',
  suctionDiameterMm: 150,
  suctionLengthM: 4.0,
  suctionLiftM: 2.5,
  dischargeDiameterMm: 100,
  dischargeLengthM: 8.0,
  primingTankLiters: 100,
  primingTankHeightM: 2.0,
  hasFlowMeter: true,
  hasReliefValve: true,
  hasCirculationRelief: true,
  hasFireDoorPcf: true,
  hasFloorDrain: true,
  hasCo2Extinguisher: true,
  jockeyEnabled: true,
  jockeyFlowPct: 2,
  jockeyStartDeltaBar: 0.7,
  jockeyStopDeltaBar: 0.7,
  mainStartDeltaBar: 0.3,
  backupStartDeltaBar: 0.7,
  roomWidthM: 3.5,
  roomLengthM: 4.5,
  roomHeightM: 2.8,
};

export const DEFAULT_HYDRANT_CONFIG: HydrantSystemConfig = {
  enabled: true,
  riskClass: 'CLASSE_B_RJ',
  standardRef: 'COSCIP_RJ',
  simultaneousCount: 2,
  flowPerHydrantLmin: 200,
  hoseDiameterMm: 38,
  hoseLengthM: 30,
  hoseCFactor: 140,
  nozzleDiameterMm: 13,
  nozzleType: 'REGULAVEL',
  minNozzlePressureMca: 34.14,
  distributionPipeDnMm: 65,
  distributionLengthM: 47.4,
  pipeCFactor: 120,
  includeWithSprinklers: true,
  simultaneousMode: 'COMBINADO_SIMULTANEO',
  hydrantReserveL: 12000,
};

/**
 * Hazen-Williams head loss in meters of water column (mca) for SI inputs:
 * Q in L/min, ID in mm, C dimensionless, L in m.
 */
export function hazenWilliamsLossMca(flowLmin: number, internalDiaMm: number, cFactor: number, lengthM: number): number {
  if (flowLmin <= 0 || internalDiaMm <= 0 || lengthM <= 0 || cFactor <= 0) return 0;
  const qM3s = flowLmin / 60000;
  const dM = internalDiaMm / 1000;
  const jMPerM = 10.67 * Math.pow(qM3s, 1.852) / (Math.pow(cFactor, 1.852) * Math.pow(dM, 4.8704));
  return jMPerM * lengthM;
}

export interface ControlStationLossResult {
  enabled: boolean;
  tag: string;
  type: ControlStationConfig['type'];
  nominalDiameterMm: number;
  internalDiameterMm: number;
  flowLmin: number;
  velocityMs: number;
  equivalentLengthM: number;
  headLossMca: number;
  headLossBar: number;
  headLossKpa: number;
  unitLossKpaPerM: number;
  components: Array<{ name: string; dnMm: number; eqLengthM: number; qty: number; subtotalEqM: number }>;
}

/**
 * Computes hydraulic friction loss through the Control Station (Posto de Controle / VGA).
 * Standard equivalent lengths based on NFPA 13 Table 28.2.3.1 / ABNT NBR 10897.
 */
export function calculateControlStationLoss(
  cfg: ControlStationConfig,
  flowLmin: number,
  cFactor = 120
): ControlStationLossResult {
  if (!cfg.enabled) {
    return {
      enabled: false,
      tag: cfg.tag,
      type: cfg.type,
      nominalDiameterMm: cfg.nominalDiameterMm,
      internalDiameterMm: cfg.nominalDiameterMm,
      flowLmin,
      velocityMs: 0,
      equivalentLengthM: 0,
      headLossMca: 0,
      headLossBar: 0,
      headLossKpa: 0,
      unitLossKpaPerM: 0,
      components: [],
    };
  }
  const spec = getPipeSpec('STEEL_SCH40', cfg.nominalDiameterMm);
  const dMm = spec.internalDiameterMm;
  const scale = dMm / 102.3; // scaled relative to DN100 (4")

  const vgaBaseEq =
    cfg.type === 'DRY_PIPE' ? 12.2 : cfg.type === 'PREACTION' ? 10.7 : cfg.type === 'DELUGE' ? 11.4 : 6.7;
  const components: ControlStationLossResult['components'] = [
    {
      name:
        cfg.type === 'DRY_PIPE'
          ? 'Válvula de Tubo Seco (Dry-Pipe)'
          : cfg.type === 'PREACTION'
          ? 'Válvula de Pré-Ação'
          : cfg.type === 'DELUGE'
          ? 'Válvula de Dilúvio'
          : 'Válvula de Governo e Alarme (VGA Úmida)',
      dnMm: cfg.nominalDiameterMm,
      eqLengthM: Number((vgaBaseEq * scale).toFixed(2)),
      qty: 1,
      subtotalEqM: Number((vgaBaseEq * scale).toFixed(2)),
    },
  ];
  if (cfg.hasButterflyValve) {
    const eq = Number((3.0 * scale).toFixed(2));
    components.push({ name: 'Registro Borboleta c/ supervisão', dnMm: cfg.nominalDiameterMm, eqLengthM: eq, qty: 1, subtotalEqM: eq });
  }
  if (cfg.hasCheckValve) {
    const eq = Number((6.7 * scale).toFixed(2));
    components.push({ name: 'Válvula de Retenção (Alarme)', dnMm: cfg.nominalDiameterMm, eqLengthM: eq, qty: 1, subtotalEqM: eq });
  }
  if (cfg.hasFlowSwitch) {
    const eq = Number((1.2 * scale).toFixed(2));
    components.push({ name: 'Chave de Fluxo tipo palheta + MMSU', dnMm: cfg.nominalDiameterMm, eqLengthM: eq, qty: 1, subtotalEqM: eq });
  }
  if (cfg.hasMainDrain50mm) {
    components.push({ name: 'Conjunto Dreno Principal 2" (DN50)', dnMm: 50, eqLengthM: 0, qty: 1, subtotalEqM: 0 });
  }
  if (cfg.hasRetardChamber) {
    components.push({ name: 'Câmara de Retardo + Pressostato / Gongo', dnMm: 20, eqLengthM: 0, qty: 1, subtotalEqM: 0 });
  }
  if (cfg.hasTestDrain) {
    components.push({ name: 'Válvula de Teste e Dreno + 2 Manômetros', dnMm: 25, eqLengthM: 0, qty: 1, subtotalEqM: 0 });
  }

  const eqTotal =
    cfg.equivalentLengthOverrideM !== undefined && cfg.equivalentLengthOverrideM >= 0
      ? cfg.equivalentLengthOverrideM
      : Number(components.reduce((s, c) => s + c.subtotalEqM, 0).toFixed(2));

  const headLossMca = hazenWilliamsLossMca(flowLmin, dMm, cFactor, eqTotal);
  const headLossBar = headLossMca * BAR_PER_METER_H2O;
  const headLossKpa = headLossBar * 100;
  const areaM2 = (Math.PI * Math.pow(dMm / 1000, 2)) / 4;
  const velocityMs = (flowLmin / 60000) / Math.max(1e-6, areaM2);
  const unitLossKpaPerM = eqTotal > 0 ? headLossKpa / eqTotal : 0;

  return {
    enabled: true,
    tag: cfg.tag,
    type: cfg.type,
    nominalDiameterMm: cfg.nominalDiameterMm,
    internalDiameterMm: dMm,
    flowLmin,
    velocityMs: Number(velocityMs.toFixed(2)),
    equivalentLengthM: eqTotal,
    headLossMca: Number(headLossMca.toFixed(2)),
    headLossBar: Number(headLossBar.toFixed(3)),
    headLossKpa: Number(headLossKpa.toFixed(2)),
    unitLossKpaPerM: Number(unitLossKpaPerM.toFixed(3)),
    components,
  };
}

export interface HydrantCalcResult {
  enabled: boolean;
  riskLabel: string;
  standardRef: string;
  hydrantCount: number;
  simultaneousCount: number;
  flowPerHydrantLmin: number;
  totalFlowLmin: number;
  totalFlowM3h: number;
  hoseLossMca: number;
  nozzleLossMca: number;
  nozzleKFactor: number;
  nozzleTipPressureMca: number;
  nozzleJetVelocityMs: number;
  nozzleReachTheoreticalM: number;
  angularValveEqLengthM: number;
  valveLossMca: number;
  pressureAtValveMca: number;
  branchLossMca: number;
  elevationLossMca: number;
  totalRequiredHeadMca: number;
  totalRequiredBar: number;
  mainVelocityMs: number;
  minimumReserveL: number;
  minimumReserveM3: number;
  maxCoverageRadiusM: number;
  floorsCoveredOk: boolean;
  coverageWarnings: string[];
  hydrantRows: Array<{
    tag: string;
    floorCode: string;
    kind: HydrantPoint['kind'];
    flowLmin: number;
    distToSourceM: number;
    elevationM: number;
    requiredValveMca: number;
    isMostUnfavorable: boolean;
  }>;
}

/**
 * Full Brazilian-standard Hydrant hydraulic calculation (SPM Engenharia / CBMERJ / ABNT NBR 13714).
 * Matches exact formulas from attached LDR-SPA-PIMD-001-R01 and RNR-ITP-INC-MD-R00 sheets.
 */
export function calculateHydrantNetwork(project: SygmaProjectModel): HydrantCalcResult {
  const cfg = project.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG;
  const crit = BRAZILIAN_HYDRANT_CRITERIA[cfg.riskClass];
  const hydrants = (project.hydrants ?? []).filter((h) => h.kind !== 'RECALQUE');
  const floorById = new Map(project.floors.map((f) => [f.id, f]));

  if (!cfg.enabled) {
    return {
      enabled: false,
      riskLabel: crit.label,
      standardRef: crit.reference,
      hydrantCount: hydrants.length,
      simultaneousCount: 0,
      flowPerHydrantLmin: 0,
      totalFlowLmin: 0,
      totalFlowM3h: 0,
      hoseLossMca: 0,
      nozzleLossMca: 0,
      nozzleKFactor: 0,
      nozzleTipPressureMca: 0,
      nozzleJetVelocityMs: 0,
      nozzleReachTheoreticalM: 0,
      angularValveEqLengthM: 0,
      valveLossMca: 0,
      pressureAtValveMca: 0,
      branchLossMca: 0,
      elevationLossMca: 0,
      totalRequiredHeadMca: 0,
      totalRequiredBar: 0,
      mainVelocityMs: 0,
      minimumReserveL: 0,
      minimumReserveM3: 0,
      maxCoverageRadiusM: crit.maxTravelDistanceM,
      floorsCoveredOk: true,
      coverageWarnings: [],
      hydrantRows: [],
    };
  }

  const q1 = Math.max(50, cfg.flowPerHydrantLmin);
  const simCount = Math.max(1, Math.min(4, cfg.simultaneousCount));
  const totalFlowLmin = q1 * simCount;
  const totalFlowM3h = totalFlowLmin * 0.06;

  // Nozzle hydraulics (conical / adjustable nozzle): k_esg = Q / sqrt(P_tip)
  const dNozzleM = Math.max(0.006, cfg.nozzleDiameterMm / 1000);
  const q1M3s = q1 / 60000;
  const areaNozzleM2 = (Math.PI * dNozzleM * dNozzleM) / 4;
  const vJetMs = q1M3s / areaNozzleM2;
  const tipPressureMca = Math.max(cfg.minNozzlePressureMca, (vJetMs * vJetMs) / (2 * GRAVITY));
  const nozzleK = q1 / Math.sqrt(Math.max(1, tipPressureMca));
  const nozzleLossMca = (0.10 * vJetMs * vJetMs) / (2 * GRAVITY);
  // Effective fire-stream reach at 45° emission angle (with empirical air-drag factor ~0.467,
  // matching LDR-SPA-PIMD-001: 29.96 m @ 25.1 m/s and RNR-ITP-INC-MD: 81.60 m @ 41.4 m/s)
  const vy = vJetMs * Math.sin(Math.PI / 4);
  const vx = vJetMs * Math.cos(Math.PI / 4);
  const reachM = ((vx * (2 * vy)) / GRAVITY) * 0.467;

  // Hose loss (C=140 typical rubber-lined hose)
  const hoseLossMca = hazenWilliamsLossMca(q1, cfg.hoseDiameterMm, cfg.hoseCFactor, cfg.hoseLengthM);

  // Angular globe valve 45° (always 65 mm, L/D = 170 => 11.05 m eq length per attached sheets)
  const angularValveEqLengthM = 11.05;
  const pipeSpec = getPipeSpec('STEEL_SCH40', cfg.distributionPipeDnMm);
  const valveLossMca = hazenWilliamsLossMca(q1, pipeSpec.internalDiameterMm, cfg.pipeCFactor, angularValveEqLengthM);
  const pressureAtValveMca = tipPressureMca + nozzleLossMca + hoseLossMca + valveLossMca;

  // Determine source reference (pump or first floor origin)
  const pumpEq = project.equipment.find((e) => e.type === 'PUMP');
  const srcX = pumpEq?.x ?? 0;
  const srcY = pumpEq?.y ?? 0;
  const srcZ = project.reservoir.waterLevelM;

  // Rank hydrants by distance + static lift
  const ranked = hydrants
    .map((h) => {
      const dist = Math.abs(h.x - srcX) + Math.abs(h.y - srcY);
      const elev = Math.max(0, h.z - srcZ);
      const fc = floorById.get(h.floorId)?.code ?? 'P0';
      return {
        tag: h.tag,
        floorCode: fc,
        kind: h.kind,
        flowLmin: q1,
        distToSourceM: Number(dist.toFixed(1)),
        elevationM: Number(h.z.toFixed(2)),
        requiredValveMca: Number(pressureAtValveMca.toFixed(2)),
        score: dist + elev * 10,
      };
    })
    .sort((a, b) => b.score - a.score);

  const worstElevM =
    ranked.length > 0
      ? Math.max(...ranked.slice(0, simCount).map((r) => Math.max(0, r.elevationM - srcZ)))
      : Math.max(0, (project.floors[project.floors.length - 1]?.elevation ?? 0) + 1.2 - srcZ);

  // Fittings equivalent length along main run (4 elbows + 1 gate valve + 2 tees lateral)
  const dM = pipeSpec.internalDiameterMm / 1000;
  const fittingsEqM = (4 * 45 + 8 + 2 * 65) * dM;
  const totalBranchLen = Math.max(10, cfg.distributionLengthM) + fittingsEqM;
  const branchLossMca = hazenWilliamsLossMca(totalFlowLmin, pipeSpec.internalDiameterMm, cfg.pipeCFactor, totalBranchLen);
  const totalRequiredHeadMca = pressureAtValveMca + branchLossMca + worstElevM;
  const mainAreaM2 = (Math.PI * dM * dM) / 4;
  const mainVelocityMs = (totalFlowLmin / 60000) / Math.max(1e-6, mainAreaM2);

  // Reserve calculation per Brazilian rule (base + extra above 4 hydrants, or user override)
  const computedReserveL =
    crit.baseReserveL + Math.max(0, hydrants.length - 4) * crit.extraPerHydrantAbove4L;
  const minimumReserveL = Math.max(computedReserveL, cfg.hydrantReserveL || 0);

  // Coverage warnings per floor
  const coverageWarnings: string[] = [];
  let floorsCoveredOk = true;
  for (const fl of project.floors) {
    const flZones = project.zones.filter((z) => z.floorId === fl.id);
    if (flZones.length === 0) continue;
    const flHyd = hydrants.filter((h) => h.floorId === fl.id);
    if (flHyd.length === 0) {
      floorsCoveredOk = false;
      coverageWarnings.push(`${fl.code}: Nenhum hidrante posicionado (use "Distribuir Hidrantes Automaticamente").`);
      continue;
    }
    for (const z of flZones) {
      const b = polygonBounds(z.polygon);
      const corners: Point2D[] = [
        { x: b.minX, y: b.minY },
        { x: b.maxX, y: b.minY },
        { x: b.maxX, y: b.maxY },
        { x: b.minX, y: b.maxY },
      ];
      let worstDist = 0;
      for (const c of corners) {
        const minD = Math.min(...flHyd.map((h) => Math.abs(h.x - c.x) + Math.abs(h.y - c.y)));
        if (minD > worstDist) worstDist = minD;
      }
      if (worstDist > crit.maxTravelDistanceM) {
        floorsCoveredOk = false;
        coverageWarnings.push(
          `${fl.code} (${z.name}): Distância máxima de caminhamento ${worstDist.toFixed(1)} m > ${crit.maxTravelDistanceM} m exigidos.`
        );
      }
    }
  }

  return {
    enabled: true,
    riskLabel: crit.label,
    standardRef: crit.reference,
    hydrantCount: hydrants.length,
    simultaneousCount: simCount,
    flowPerHydrantLmin: q1,
    totalFlowLmin,
    totalFlowM3h: Number(totalFlowM3h.toFixed(1)),
    hoseLossMca: Number(hoseLossMca.toFixed(2)),
    nozzleLossMca: Number(nozzleLossMca.toFixed(2)),
    nozzleKFactor: Number(nozzleK.toFixed(2)),
    nozzleTipPressureMca: Number(tipPressureMca.toFixed(2)),
    nozzleJetVelocityMs: Number(vJetMs.toFixed(1)),
    nozzleReachTheoreticalM: Number(reachM.toFixed(1)),
    angularValveEqLengthM,
    valveLossMca: Number(valveLossMca.toFixed(2)),
    pressureAtValveMca: Number(pressureAtValveMca.toFixed(2)),
    branchLossMca: Number(branchLossMca.toFixed(2)),
    elevationLossMca: Number(worstElevM.toFixed(2)),
    totalRequiredHeadMca: Number(totalRequiredHeadMca.toFixed(2)),
    totalRequiredBar: Number((totalRequiredHeadMca * BAR_PER_METER_H2O).toFixed(2)),
    mainVelocityMs: Number(mainVelocityMs.toFixed(2)),
    minimumReserveL,
    minimumReserveM3: Number((minimumReserveL / 1000).toFixed(1)),
    maxCoverageRadiusM: crit.maxTravelDistanceM,
    floorsCoveredOk,
    coverageWarnings,
    hydrantRows: ranked.map((r, i) => ({
      tag: r.tag,
      floorCode: r.floorCode,
      kind: r.kind,
      flowLmin: r.flowLmin,
      distToSourceM: r.distToSourceM,
      elevationM: r.elevationM,
      requiredValveMca: r.requiredValveMca,
      isMostUnfavorable: i < simCount,
    })),
  };
}

/**
 * Automatically places wall/access hydrants on a floor ensuring coverage within max travel distance
 * per Brazilian standards (NBR 13714 / COSCIP-RJ). Adds a sidewalk/facade recalque hydrant on level 0.
 */
export function autoPlaceHydrantsForFloor(project: SygmaProjectModel, floorId: string): HydrantPoint[] {
  const floor = project.floors.find((f) => f.id === floorId);
  if (!floor) return [];
  const cfg = project.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG;
  const crit = BRAZILIAN_HYDRANT_CRITERIA[cfg.riskClass];
  const zones = project.zones.filter((z) => z.floorId === floorId);

  let minX = 0;
  let maxX = 24;
  let minY = 0;
  let maxY = 14;
  if (zones.length > 0) {
    const allPts = zones.flatMap((z) => z.polygon);
    minX = Math.min(...allPts.map((p) => p.x));
    maxX = Math.max(...allPts.map((p) => p.x));
    minY = Math.min(...allPts.map((p) => p.y));
    maxY = Math.max(...allPts.map((p) => p.y));
  } else {
    const els = project.archElements.filter((a) => a.floorId === floorId);
    if (els.length > 0) {
      minX = Math.min(...els.flatMap((e) => [e.x1, e.x2]));
      maxX = Math.max(...els.flatMap((e) => [e.x1, e.x2]));
      minY = Math.min(...els.flatMap((e) => [e.y1, e.y2]));
      maxY = Math.max(...els.flatMap((e) => [e.y1, e.y2]));
    }
  }

  const width = Math.max(4, maxX - minX);
  const height = Math.max(4, maxY - minY);
  const maxStep = Math.max(12, crit.maxTravelDistanceM * 0.9);
  const kind: HydrantPoint['kind'] =
    cfg.riskClass === 'ELEVADO_4' || cfg.riskClass === 'CLASSE_C_RJ' ? 'DUPLO' : 'SIMPLES';

  const result: HydrantPoint[] = [];
  const existingOnOtherFloors = (project.hydrants ?? []).filter((h) => h.floorId !== floorId && h.kind !== 'RECALQUE').length;
  let counter = existingOnOtherFloors + 1;

  // Perimeter placement strategy along Y=minY+0.4 and Y=maxY-0.4
  const cols = Math.max(1, Math.ceil(width / maxStep));
  const needsDualRows = height > maxStep * 0.85;
  const xPositions: number[] = [];
  if (cols === 1) {
    xPositions.push(minX + 0.5);
    if (width > maxStep * 0.65) xPositions.push(maxX - 0.5);
  } else {
    for (let i = 0; i <= cols; i++) {
      const px = minX + 0.5 + ((width - 1.0) * i) / cols;
      xPositions.push(px);
    }
  }

  for (let i = 0; i < xPositions.length; i++) {
    const yPos = needsDualRows ? (i % 2 === 0 ? minY + 0.45 : maxY - 0.45) : minY + 0.45;
    result.push({
      id: createId('HYD'),
      tag: `H-${String(counter++).padStart(2, '0')}`,
      floorId,
      x: Number(xPositions[i].toFixed(2)),
      y: Number(yPos.toFixed(2)),
      z: Number((floor.elevation + 1.2).toFixed(2)),
      kind,
      activeInCalc: counter <= 3,
      cabinetSpec: `Abrigo ${crit.cabinetDimensions} · 2×15 m Ø${cfg.hoseDiameterMm} mm`,
      validationState: 'CONFIRMED',
    });
  }

  // Add second opposite side if very wide/deep building
  if (needsDualRows && result.length < 4) {
    result.push({
      id: createId('HYD'),
      tag: `H-${String(counter++).padStart(2, '0')}`,
      floorId,
      x: Number((maxX - 0.5).toFixed(2)),
      y: Number((maxY - 0.45).toFixed(2)),
      z: Number((floor.elevation + 1.2).toFixed(2)),
      kind,
      activeInCalc: false,
      cabinetSpec: `Abrigo ${crit.cabinetDimensions} · 2×15 m Ø${cfg.hoseDiameterMm} mm`,
      validationState: 'CONFIRMED',
    });
  }

  // Ground-floor recalque hydrant (passeio/fachada)
  if (floor.levelIndex === 0) {
    result.push({
      id: createId('HYD-REC'),
      tag: 'HR-01',
      floorId,
      x: Number((minX + width * 0.5).toFixed(2)),
      y: Number((minY - 1.2).toFixed(2)),
      z: Number((floor.elevation + 0.25).toFixed(2)),
      kind: 'RECALQUE',
      activeInCalc: false,
      cabinetSpec: 'Hidrante de Recalque Ø63 mm (2.1/2") caixa 30×40×40 cm',
      validationState: 'CONFIRMED',
    });
  }

  return result;
}

export interface CompletePumpRoomResult {
  controlStation: ControlStationLossResult;
  hydrants: HydrantCalcResult;
  // Combined Final Calculation (Sprinklers + Hidrantes)
  sprinklerFlowLmin: number;
  sprinklerHeadMca: number;
  sprinklerHeadWithVgaMca: number;
  combinedFlowLmin: number;
  combinedFlowM3h: number;
  suctionLossMca: number;
  suctionStaticLiftMca: number;
  dischargeLossMca: number;
  combinedRequiredHmtMca: number;
  combinedRequiredBar: number;
  // Main pumps (x2)
  hydraulicPowerKw: number;
  shaftPowerKw: number;
  motorPowerCv: number;
  motorPowerHp: number;
  motorPowerKw: number;
  recommendedMotorHp: number;
  pump1Label: string;
  pump2Label: string;
  // Generator sizing (if electric + generator enabled)
  generatorRequired: boolean;
  generatorRunningKva: number;
  generatorPeakKva: number;
  generatorRecommendedKva: number;
  // Jockey Pump
  jockeyFlowLmin: number;
  jockeyHeadMca: number;
  jockeyPowerKw: number;
  jockeyPowerCv: number;
  jockeyPowerHp: number;
  // Pressure setpoints ladder (bar)
  setpointsBar: {
    jockeyStop: number;
    jockeyStart: number;
    main1Start: number;
    backup2Start: number;
  };
  // Combined RTI (Reserve)
  sprinklerReserveM3: number;
  hydrantReserveM3: number;
  totalCombinedReserveM3: number;
  // Full bill of pump room components
  components: Array<{ item: string; spec: string; qty: number; eqLengthM?: number; note: string }>;
}

const COMMERCIAL_MOTOR_HP = [3, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250];
const COMMERCIAL_GEN_KVA = [15, 25, 40, 55, 75, 100, 125, 150, 180, 225, 250, 300, 400, 500, 625, 750];

/**
 * Complete Pump Room (Casa de Bombas / CMI) engineering calculation combining:
 * - Control Station (VGA) pressure loss
 * - Hydrant network calculation (Brazilian standards)
 * - Combined Final Sprinklers + Hydrants demand & HMT
 * - Suction & discharge fitting losses (per attached CBMERJ memorials)
 * - Dual main pumps (Electric/Generator/Diesel) + Generator kVA + Jockey pump + pressure setpoints
 */
export function calculateCompletePumpRoom(project: SygmaProjectModel): CompletePumpRoomResult {
  const csCfg = project.controlStation ?? DEFAULT_CONTROL_STATION;
  const prCfg = project.pumpRoom ?? DEFAULT_PUMP_ROOM;
  const hCfg = project.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG;
  const hydro = project.hydraulicResults;

  const sprinklerFlowLmin = hydro?.sprinklerDemandLmin || project.pump.ratedFlowLmin * 0.7;
  const sprinklerHeadMca = hydro ? barToMeterH2O(hydro.sourcePressureRequiredBar) : project.pump.ratedHeadM * 0.85;
  const controlStation = calculateControlStationLoss(csCfg, sprinklerFlowLmin, 120);
  const sprinklerHeadWithVgaMca = sprinklerHeadMca + controlStation.headLossMca;

  const hydrants = calculateHydrantNetwork(project);

  // Combined demand mode
  let combinedFlowLmin = sprinklerFlowLmin;
  let baseRequiredHeadMca = sprinklerHeadWithVgaMca;
  if (hCfg.enabled && hCfg.includeWithSprinklers) {
    if (hCfg.simultaneousMode === 'COMBINADO_SIMULTANEO') {
      combinedFlowLmin = sprinklerFlowLmin + hydrants.totalFlowLmin;
      baseRequiredHeadMca = Math.max(sprinklerHeadWithVgaMca, hydrants.totalRequiredHeadMca);
    } else {
      if (hydrants.totalFlowLmin > sprinklerFlowLmin) {
        combinedFlowLmin = hydrants.totalFlowLmin;
        baseRequiredHeadMca = hydrants.totalRequiredHeadMca;
      } else {
        combinedFlowLmin = sprinklerFlowLmin;
        baseRequiredHeadMca = sprinklerHeadWithVgaMca;
      }
    }
  }
  const combinedFlowM3h = combinedFlowLmin * 0.06;

  // Suction losses (per attached memorial: foot valve w/ strainer = 39m, tee = 3.4m, elbow = 4.9m, gate = 0.7-1.1m)
  const sucSpec = getPipeSpec('STEEL_SCH40', prCfg.suctionDiameterMm);
  const sucScale = sucSpec.internalDiameterMm / 154.1; // scaled to DN150
  const sucFittingsEq =
    (prCfg.suctionType === 'NEGATIVE_LIFT' ? 39.0 : 0) * sucScale +
    3.4 * sucScale + // tee
    4.9 * sucScale + // elbow 90°
    0.9 * sucScale; // open gate valve
  const sucTotalLen = prCfg.suctionLengthM + sucFittingsEq;
  const suctionLossMca = hazenWilliamsLossMca(combinedFlowLmin, sucSpec.internalDiameterMm, 120, sucTotalLen);
  const suctionStaticLiftMca = prCfg.suctionType === 'NEGATIVE_LIFT' ? Math.max(0, prCfg.suctionLiftM) : 0;

  // Discharge manifold losses (gate valve, side-outlet tee, vertical check valve 12.9m, flow meter)
  const disSpec = getPipeSpec('STEEL_SCH40', prCfg.dischargeDiameterMm);
  const disScale = disSpec.internalDiameterMm / 102.3; // scaled to DN100
  const disFittingsEq = 0.7 * disScale + 6.7 * disScale + 12.9 * disScale + (prCfg.hasFlowMeter ? 3.5 * disScale : 0);
  const disTotalLen = prCfg.dischargeLengthM + disFittingsEq;
  const dischargeLossMca = hazenWilliamsLossMca(combinedFlowLmin, disSpec.internalDiameterMm, 120, disTotalLen);

  const combinedRequiredHmtMca = baseRequiredHeadMca + suctionLossMca + suctionStaticLiftMca + dischargeLossMca;
  const combinedRequiredBar = combinedRequiredHmtMca * BAR_PER_METER_H2O;

  // Motor power (matches attached Brazilian memorial formula: P_cv = (1000 * HMT * Q_m3h) / (76 * eta * 3600))
  const eff = Math.max(0.35, Math.min(0.92, (project.pump.efficiencyPct || 65) / 100));
  const qM3s = combinedFlowLmin / 60000;
  const hydraulicPowerKw = (WATER_DENSITY_20C * GRAVITY * qM3s * combinedRequiredHmtMca) / 1000;
  const shaftPowerKw = hydraulicPowerKw / eff;
  const motorPowerCv = (1000 * combinedRequiredHmtMca * combinedFlowM3h) / (76 * eff * 3600);
  const motorPowerHp = shaftPowerKw / 0.7457;
  const motorPowerKw = shaftPowerKw;
  const recommendedMotorHp =
    COMMERCIAL_MOTOR_HP.find((hp) => hp >= motorPowerHp * 1.1) ?? Math.ceil((motorPowerHp * 1.1) / 25) * 25;

  const driverLabel = (d: PumpRoomConfig['mainPump1Driver'] | PumpRoomConfig['mainPump2Driver']) =>
    d === 'DIESEL'
      ? 'Motor Diesel Estacionário'
      : d === 'ELECTRIC_GENERATOR'
      ? 'Motor Elétrico + Grupo Gerador'
      : 'Motor Elétrico (Rede Independente)';

  // Generator sizing when either main pump runs on generator
  const generatorRequired =
    prCfg.generatorEnabled ||
    prCfg.mainPump1Driver === 'ELECTRIC_GENERATOR' ||
    prCfg.mainPump2Driver === 'ELECTRIC_GENERATOR';
  const genPf = Math.max(0.7, Math.min(0.95, prCfg.generatorPowerFactor || 0.8));
  const motorInputKw = (recommendedMotorHp * 0.7457) / 0.9;
  const jockeyFlowLmin = Math.max(30, Math.round((combinedFlowLmin * (prCfg.jockeyFlowPct || 2)) / 100));
  const jockeyHeadMca = Number((combinedRequiredHmtMca + 8).toFixed(1));
  const jockeyPowerKw = ((WATER_DENSITY_20C * GRAVITY * (jockeyFlowLmin / 60000) * jockeyHeadMca) / 1000) / 0.55;
  const jockeyPowerCv = jockeyPowerKw / 0.7355;
  const jockeyPowerHp = jockeyPowerKw / 0.7457;

  const auxKw = generatorRequired ? jockeyPowerKw + 3.0 : 0; // panel + lighting + alarm
  const generatorRunningKva = generatorRequired
    ? ((motorInputKw + auxKw) / genPf) * (1 + (prCfg.generatorReservePct || 25) / 100)
    : 0;
  const generatorPeakKva = generatorRequired
    ? ((motorInputKw * (prCfg.generatorStartingFactor || 1.8) + auxKw) / genPf)
    : 0;
  const genTarget = Math.max(generatorRunningKva, generatorPeakKva * 0.85);
  const generatorRecommendedKva = generatorRequired
    ? COMMERCIAL_GEN_KVA.find((k) => k >= genTarget) ?? Math.ceil(genTarget / 50) * 50
    : 0;

  // Pressure setpoints ladder (NFPA 20 §14.2.6)
  const mainStart = Number(Math.max(1.5, combinedRequiredBar + prCfg.mainStartDeltaBar).toFixed(2));
  const jockeyStart = Number((mainStart + prCfg.jockeyStartDeltaBar).toFixed(2));
  const jockeyStop = Number((jockeyStart + prCfg.jockeyStopDeltaBar).toFixed(2));
  const backupStart = Number(Math.max(0.5, mainStart - prCfg.backupStartDeltaBar).toFixed(2));

  // Combined Reserve (RTI)
  const durMin = Math.max(30, project.reservoir.durationRequiredMin || 60);
  const sprinklerReserveM3 = Number(((sprinklerFlowLmin * durMin) / 1000).toFixed(1));
  const hydrantReserveM3 = hydrants.enabled ? hydrants.minimumReserveM3 : 0;
  const totalCombinedReserveM3 =
    hCfg.enabled && hCfg.includeWithSprinklers && hCfg.simultaneousMode === 'COMBINADO_SIMULTANEO'
      ? Number((sprinklerReserveM3 + hydrantReserveM3).toFixed(1))
      : Number(Math.max(sprinklerReserveM3, hydrantReserveM3).toFixed(1));

  // Complete component checklist (NBR 13714 / COSCIP-RJ / NFPA 20)
  const components: CompletePumpRoomResult['components'] = [
    { item: 'Bomba Principal 01', spec: `${driverLabel(prCfg.mainPump1Driver)} · ${recommendedMotorHp} HP · ${combinedFlowLmin.toFixed(0)} L/min @ ${combinedRequiredHmtMca.toFixed(1)} mca`, qty: 1, note: 'Partida automática por pressostato' },
    { item: 'Bomba Principal 02 (Reserva)', spec: `${driverLabel(prCfg.mainPump2Driver)} · ${recommendedMotorHp} HP · ${combinedFlowLmin.toFixed(0)} L/min @ ${combinedRequiredHmtMca.toFixed(1)} mca`, qty: 1, note: 'Acionamento independente (100% backup)' },
    { item: 'Bomba Jockey (Pressurização)', spec: `Multistágio elétrica · ${jockeyFlowLmin} L/min @ ${jockeyHeadMca.toFixed(1)} mca · ${Math.max(1.5, jockeyPowerHp).toFixed(1)} HP`, qty: 1, note: `Liga ${jockeyStart} bar / Desliga ${jockeyStop} bar` },
    { item: 'Quadros de Comando NFPA 20', spec: '2 quadros principais (1+1) + 1 quadro Jockey + supervisão remota', qty: 3, note: 'Circuito elétrico independente' },
    { item: 'Válvulas de Retenção Vertical/Portinhola', spec: `DN${prCfg.dischargeDiameterMm} classe 150 lb`, qty: 2, eqLengthM: Number((12.9 * disScale).toFixed(1)), note: 'Uma por bomba principal no recalque' },
    { item: 'Registros Gaveta OS&Y / Borboleta', spec: `Sucção DN${prCfg.suctionDiameterMm} + Recalque DN${prCfg.dischargeDiameterMm} (supervisionados)`, qty: 4, eqLengthM: Number((1.6 * disScale).toFixed(1)), note: 'Com chave tamper monitorada' },
    { item: 'Juntas Flexíveis Antivibração', spec: `Sucção DN${prCfg.suctionDiameterMm} / Recalque DN${prCfg.dischargeDiameterMm}`, qty: 4, note: 'Elimina transmissão mecânica' },
    { item: 'Reduções Excêntrica (Sucção) / Concêntrica (Recalque)', spec: `Aço carbono ASTM A234 WPB`, qty: 4, note: 'Topo plano na sucção para evitar bolhas de ar' },
    { item: 'Manômetros e Vacuômetros c/ glicerina', spec: 'Escala 0–16 kgf/cm² + registro esfera', qty: 4, note: 'Sucção e recalque de cada bomba' },
    { item: 'Pressostatos de Partida / Alarme', spec: 'Bomba 1, Bomba 2 (Reserva) e Jockey', qty: 3, note: `Ajustados: ${backupStart} / ${mainStart} / ${jockeyStart}-${jockeyStop} bar` },
  ];
  if (prCfg.suctionType === 'NEGATIVE_LIFT') {
    components.push({
      item: 'Válvula de Pé com Crivo',
      spec: `DN${prCfg.suctionDiameterMm} latão/ferro fundido`,
      qty: 2,
      eqLengthM: Number((39.0 * sucScale).toFixed(1)),
      note: 'Sucção negativa — verificar escorva',
    });
    components.push({
      item: 'Caixa de Escorva Automática',
      spec: `${prCfg.primingTankLiters} L a +${prCfg.primingTankHeightM.toFixed(1)} m sobre o eixo`,
      qty: 1,
      note: 'Abastecimento permanente conforme CBMERJ',
    });
  }
  if (prCfg.hasFlowMeter) {
    components.push({ item: 'Medidor de Vazão / Coletor de Teste', spec: `Venturi/Placa de orifício DN${prCfg.dischargeDiameterMm} c/ retorno ao reservatório`, qty: 1, eqLengthM: Number((3.5 * disScale).toFixed(1)), note: 'Ensaio anual de aceitação NFPA 20' });
  }
  if (prCfg.hasReliefValve) {
    components.push({ item: 'Válvula de Alívio de Pressão Principal', spec: `DN${Math.min(100, prCfg.dischargeDiameterMm)} piloto-operada`, qty: 1, note: 'Proteção contra sobrepressão' });
  }
  if (prCfg.hasCirculationRelief) {
    components.push({ item: 'Válvula de Alívio de Circulação (Casing Relief)', spec: 'DN25/DN32 para resfriamento em shutoff', qty: 2, note: 'Bombas elétricas' });
  }
  if (generatorRequired) {
    components.push({
      item: 'Grupo Gerador de Emergência (Diesel)',
      spec: `${generatorRecommendedKva} kVA · QTA automático < 10 s`,
      qty: 1,
      note: `FP ${genPf} · fator partida ${prCfg.generatorStartingFactor}×`,
    });
  }
  if (prCfg.hasFireDoorPcf) {
    components.push({ item: 'Porta Corta-Fogo (PCF) P-90', spec: '0,60 × 1,80 m mín. (padrão CBMERJ) + placa "CASA DE MÁQUINAS DE INCÊNDIO"', qty: 1, note: 'Alvenaria 15 cm, pintura PVA branca, piso antiderrapante' });
  }
  if (prCfg.hasFloorDrain) {
    components.push({ item: 'Ralo de Drenagem de Piso', spec: '10 × 10 cm mín.', qty: 1, note: 'Escoamento de vazamentos/testes' });
  }
  if (prCfg.hasCo2Extinguisher) {
    components.push({ item: 'Extintor CO₂ 4 kg / 6 kg', spec: 'Selo INMETRO, fixado h ≤ 1,60 m', qty: 1, note: 'Obrigatório na CMI' });
  }

  return {
    controlStation,
    hydrants,
    sprinklerFlowLmin: Number(sprinklerFlowLmin.toFixed(1)),
    sprinklerHeadMca: Number(sprinklerHeadMca.toFixed(2)),
    sprinklerHeadWithVgaMca: Number(sprinklerHeadWithVgaMca.toFixed(2)),
    combinedFlowLmin: Number(combinedFlowLmin.toFixed(1)),
    combinedFlowM3h: Number(combinedFlowM3h.toFixed(1)),
    suctionLossMca: Number(suctionLossMca.toFixed(2)),
    suctionStaticLiftMca: Number(suctionStaticLiftMca.toFixed(2)),
    dischargeLossMca: Number(dischargeLossMca.toFixed(2)),
    combinedRequiredHmtMca: Number(combinedRequiredHmtMca.toFixed(2)),
    combinedRequiredBar: Number(combinedRequiredBar.toFixed(2)),
    hydraulicPowerKw: Number(hydraulicPowerKw.toFixed(2)),
    shaftPowerKw: Number(shaftPowerKw.toFixed(2)),
    motorPowerCv: Number(motorPowerCv.toFixed(2)),
    motorPowerHp: Number(motorPowerHp.toFixed(2)),
    motorPowerKw: Number(motorPowerKw.toFixed(2)),
    recommendedMotorHp,
    pump1Label: driverLabel(prCfg.mainPump1Driver),
    pump2Label: driverLabel(prCfg.mainPump2Driver),
    generatorRequired,
    generatorRunningKva: Number(generatorRunningKva.toFixed(1)),
    generatorPeakKva: Number(generatorPeakKva.toFixed(1)),
    generatorRecommendedKva,
    jockeyFlowLmin,
    jockeyHeadMca,
    jockeyPowerKw: Number(jockeyPowerKw.toFixed(2)),
    jockeyPowerCv: Number(jockeyPowerCv.toFixed(2)),
    jockeyPowerHp: Number(jockeyPowerHp.toFixed(2)),
    setpointsBar: {
      jockeyStop,
      jockeyStart,
      main1Start: mainStart,
      backup2Start: backupStart,
    },
    sprinklerReserveM3,
    hydrantReserveM3,
    totalCombinedReserveM3,
    components,
  };
}
