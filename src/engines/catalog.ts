import type { HazardClass, PipeFittingLoss, PipeMaterialId, SprinklerOrientation } from '../types/projectModel';

export interface PipeSpec {
  dn: number; // nominal diameter mm
  internalDiameterMm: number;
  outerDiameterMm: number;
  wallThicknessMm: number;
  pricePerMeterEur: number;
  weightKgPerM: number;
}

export interface PipeMaterialSpec {
  id: PipeMaterialId;
  name: string;
  standardRef: string;
  cFactor: number; // Hazen-Williams C (wet system standard)
  roughnessMm: number; // absolute roughness ε (mm)
  priceDate: string;
  priceOrigin: string;
  sizes: PipeSpec[];
}

export const PIPE_MATERIALS: Record<PipeMaterialId, PipeMaterialSpec> = {
  STEEL_SCH40: {
    id: 'STEEL_SCH40',
    name: 'Aço Carbono Schedule 40 (Ranhurado/Roscado)',
    standardRef: 'ASTM A53 / EN 10255',
    cFactor: 120,
    roughnessMm: 0.045,
    priceDate: '2026-01 (referência configurável)',
    priceOrigin: 'Tabela base interna SYGMA',
    sizes: [
      { dn: 25, internalDiameterMm: 26.64, outerDiameterMm: 33.4, wallThicknessMm: 3.38, pricePerMeterEur: 9.8, weightKgPerM: 2.5 },
      { dn: 32, internalDiameterMm: 35.05, outerDiameterMm: 42.2, wallThicknessMm: 3.56, pricePerMeterEur: 12.6, weightKgPerM: 3.39 },
      { dn: 40, internalDiameterMm: 40.89, outerDiameterMm: 48.3, wallThicknessMm: 3.68, pricePerMeterEur: 15.1, weightKgPerM: 4.05 },
      { dn: 50, internalDiameterMm: 52.5, outerDiameterMm: 60.3, wallThicknessMm: 3.91, pricePerMeterEur: 19.8, weightKgPerM: 5.44 },
      { dn: 65, internalDiameterMm: 62.71, outerDiameterMm: 73.0, wallThicknessMm: 5.16, pricePerMeterEur: 27.5, weightKgPerM: 8.63 },
      { dn: 80, internalDiameterMm: 77.93, outerDiameterMm: 88.9, wallThicknessMm: 5.49, pricePerMeterEur: 35.4, weightKgPerM: 11.29 },
      { dn: 100, internalDiameterMm: 102.26, outerDiameterMm: 114.3, wallThicknessMm: 6.02, pricePerMeterEur: 48.9, weightKgPerM: 16.07 },
      { dn: 150, internalDiameterMm: 154.05, outerDiameterMm: 168.3, wallThicknessMm: 7.11, pricePerMeterEur: 82.0, weightKgPerM: 28.26 },
      { dn: 200, internalDiameterMm: 202.72, outerDiameterMm: 219.1, wallThicknessMm: 8.18, pricePerMeterEur: 128.0, weightKgPerM: 42.55 },
    ],
  },
  STEEL_SCH10: {
    id: 'STEEL_SCH10',
    name: 'Aço Carbono Schedule 10 (Ranhurado)',
    standardRef: 'ASTM A795 / FM Approved',
    cFactor: 120,
    roughnessMm: 0.045,
    priceDate: '2026-01 (referência configurável)',
    priceOrigin: 'Tabela base interna SYGMA',
    sizes: [
      { dn: 25, internalDiameterMm: 27.86, outerDiameterMm: 33.4, wallThicknessMm: 2.77, pricePerMeterEur: 8.4, weightKgPerM: 2.09 },
      { dn: 32, internalDiameterMm: 36.62, outerDiameterMm: 42.2, wallThicknessMm: 2.77, pricePerMeterEur: 10.5, weightKgPerM: 2.69 },
      { dn: 40, internalDiameterMm: 42.72, outerDiameterMm: 48.3, wallThicknessMm: 2.77, pricePerMeterEur: 12.2, weightKgPerM: 3.11 },
      { dn: 50, internalDiameterMm: 54.79, outerDiameterMm: 60.3, wallThicknessMm: 2.77, pricePerMeterEur: 15.8, weightKgPerM: 3.93 },
      { dn: 65, internalDiameterMm: 66.93, outerDiameterMm: 73.0, wallThicknessMm: 3.05, pricePerMeterEur: 21.4, weightKgPerM: 5.26 },
      { dn: 80, internalDiameterMm: 82.8, outerDiameterMm: 88.9, wallThicknessMm: 3.05, pricePerMeterEur: 26.8, weightKgPerM: 6.45 },
      { dn: 100, internalDiameterMm: 108.2, outerDiameterMm: 114.3, wallThicknessMm: 3.05, pricePerMeterEur: 36.5, weightKgPerM: 8.36 },
      { dn: 150, internalDiameterMm: 161.47, outerDiameterMm: 168.3, wallThicknessMm: 3.4, pricePerMeterEur: 58.2, weightKgPerM: 13.84 },
      { dn: 200, internalDiameterMm: 211.56, outerDiameterMm: 219.1, wallThicknessMm: 3.76, pricePerMeterEur: 92.0, weightKgPerM: 19.96 },
    ],
  },
  GALVANIZED: {
    id: 'GALVANIZED',
    name: 'Aço Galvanizado (Sistemas Secos / Pré-Ação)',
    standardRef: 'EN 10255 M / ASTM A53 Galv',
    cFactor: 100,
    roughnessMm: 0.15,
    priceDate: '2026-01 (referência configurável)',
    priceOrigin: 'Tabela base interna SYGMA',
    sizes: [
      { dn: 25, internalDiameterMm: 27.2, outerDiameterMm: 33.7, wallThicknessMm: 3.25, pricePerMeterEur: 12.1, weightKgPerM: 2.44 },
      { dn: 32, internalDiameterMm: 35.9, outerDiameterMm: 42.4, wallThicknessMm: 3.25, pricePerMeterEur: 15.8, weightKgPerM: 3.14 },
      { dn: 40, internalDiameterMm: 41.8, outerDiameterMm: 48.3, wallThicknessMm: 3.25, pricePerMeterEur: 18.4, weightKgPerM: 3.61 },
      { dn: 50, internalDiameterMm: 53.0, outerDiameterMm: 60.3, wallThicknessMm: 3.65, pricePerMeterEur: 24.5, weightKgPerM: 5.1 },
      { dn: 65, internalDiameterMm: 68.8, outerDiameterMm: 76.1, wallThicknessMm: 3.65, pricePerMeterEur: 32.0, weightKgPerM: 6.51 },
      { dn: 80, internalDiameterMm: 80.8, outerDiameterMm: 88.9, wallThicknessMm: 4.05, pricePerMeterEur: 41.5, weightKgPerM: 8.47 },
      { dn: 100, internalDiameterMm: 105.3, outerDiameterMm: 114.3, wallThicknessMm: 4.5, pricePerMeterEur: 57.0, weightKgPerM: 12.1 },
      { dn: 150, internalDiameterMm: 155.4, outerDiameterMm: 165.1, wallThicknessMm: 4.85, pricePerMeterEur: 96.0, weightKgPerM: 19.2 },
    ],
  },
  CPVC: {
    id: 'CPVC',
    name: 'CPVC Incêndio SDR 13.5',
    standardRef: 'ASTM F442 / UL Listed LH',
    cFactor: 150,
    roughnessMm: 0.0015,
    priceDate: '2026-01 (referência configurável)',
    priceOrigin: 'Tabela base interna SYGMA',
    sizes: [
      { dn: 25, internalDiameterMm: 27.94, outerDiameterMm: 33.4, wallThicknessMm: 2.73, pricePerMeterEur: 11.2, weightKgPerM: 0.45 },
      { dn: 32, internalDiameterMm: 35.69, outerDiameterMm: 42.2, wallThicknessMm: 3.25, pricePerMeterEur: 15.6, weightKgPerM: 0.67 },
      { dn: 40, internalDiameterMm: 41.05, outerDiameterMm: 48.3, wallThicknessMm: 3.63, pricePerMeterEur: 19.4, weightKgPerM: 0.86 },
      { dn: 50, internalDiameterMm: 51.31, outerDiameterMm: 60.3, wallThicknessMm: 4.5, pricePerMeterEur: 26.8, weightKgPerM: 1.33 },
      { dn: 65, internalDiameterMm: 62.13, outerDiameterMm: 73.0, wallThicknessMm: 5.44, pricePerMeterEur: 38.0, weightKgPerM: 1.94 },
      { dn: 80, internalDiameterMm: 75.64, outerDiameterMm: 88.9, wallThicknessMm: 6.63, pricePerMeterEur: 49.5, weightKgPerM: 2.88 },
    ],
  },
};

export interface SprinklerCatalogItem {
  model: string;
  manufacturer: string;
  kFactorMetric: number;
  orientation: SprinklerOrientation;
  temperatureC: number;
  connectionDn: number;
  unitPriceEur: number;
  application: string;
}

export const SPRINKLER_CATALOG: SprinklerCatalogItem[] = [
  { model: 'SYG-K57-P', manufacturer: 'SYGMA Fire', kFactorMetric: 57, orientation: 'PENDENT', temperatureC: 68, connectionDn: 15, unitPriceEur: 14.5, application: 'Risco Ligeiro (LH) / Residencial' },
  { model: 'SYG-K80-P', manufacturer: 'SYGMA Fire', kFactorMetric: 80, orientation: 'PENDENT', temperatureC: 68, connectionDn: 15, unitPriceEur: 16.0, application: 'LH / OH1 / OH2 — Padrão' },
  { model: 'SYG-K80-U', manufacturer: 'SYGMA Fire', kFactorMetric: 80, orientation: 'UPRIGHT', temperatureC: 68, connectionDn: 15, unitPriceEur: 16.5, application: 'Estacionamento / Estrutura aparente' },
  { model: 'SYG-K115-P', manufacturer: 'SYGMA Fire', kFactorMetric: 115, orientation: 'PENDENT', temperatureC: 68, connectionDn: 20, unitPriceEur: 22.0, application: 'OH2 / OH3 / Comércio e Logística' },
  { model: 'SYG-K115-U', manufacturer: 'SYGMA Fire', kFactorMetric: 115, orientation: 'UPRIGHT', temperatureC: 79, connectionDn: 20, unitPriceEur: 23.0, application: 'OH3 / Armazéns sem teto falso' },
  { model: 'SYG-K160-U', manufacturer: 'SYGMA Fire', kFactorMetric: 160, orientation: 'UPRIGHT', temperatureC: 93, connectionDn: 20, unitPriceEur: 31.0, application: 'EH1 / Alta densidade' },
  { model: 'SYG-K240-ESFR', manufacturer: 'SYGMA Fire', kFactorMetric: 240, orientation: 'ESFR', temperatureC: 74, connectionDn: 25, unitPriceEur: 68.0, application: 'Armazenagem elevada (ESFR)' },
];

export const HAZARD_DESIGN_CRITERIA: Record<
  HazardClass,
  {
    label: string;
    densityMmMin: number;
    designAreaM2: number;
    maxCoveragePerHeadM2: number;
    maxSpacingM: number;
    minSpacingM: number;
    maxWallDistM: number;
    hoseAllowanceLmin: number;
    durationMin: number;
    defaultKMetric: number;
    reference: string;
  }
> = {
  LH: {
    label: 'Risco Ligeiro (LH)',
    densityMmMin: 4.1,
    designAreaM2: 139,
    maxCoveragePerHeadM2: 20.9,
    maxSpacingM: 4.6,
    minSpacingM: 1.8,
    maxWallDistM: 2.3,
    hoseAllowanceLmin: 380,
    durationMin: 30,
    defaultKMetric: 80,
    reference: 'Referência indicativa (NFPA 13 / NBR 10897)',
  },
  OH1: {
    label: 'Risco Ordinário Grupo 1 (OH1)',
    densityMmMin: 6.1,
    designAreaM2: 139,
    maxCoveragePerHeadM2: 12.1,
    maxSpacingM: 4.6,
    minSpacingM: 1.8,
    maxWallDistM: 2.3,
    hoseAllowanceLmin: 950,
    durationMin: 60,
    defaultKMetric: 80,
    reference: 'Referência indicativa (NFPA 13 / NBR 10897)',
  },
  OH2: {
    label: 'Risco Ordinário Grupo 2 (OH2)',
    densityMmMin: 8.1,
    designAreaM2: 139,
    maxCoveragePerHeadM2: 12.1,
    maxSpacingM: 4.6,
    minSpacingM: 1.8,
    maxWallDistM: 2.3,
    hoseAllowanceLmin: 950,
    durationMin: 60,
    defaultKMetric: 115,
    reference: 'Referência indicativa (NFPA 13 / NBR 10897)',
  },
  OH3: {
    label: 'Risco Ordinário Grupo 3 (OH3 / EN)',
    densityMmMin: 5.0,
    designAreaM2: 216,
    maxCoveragePerHeadM2: 12.0,
    maxSpacingM: 4.0,
    minSpacingM: 2.0,
    maxWallDistM: 2.0,
    hoseAllowanceLmin: 950,
    durationMin: 60,
    defaultKMetric: 115,
    reference: 'Referência indicativa (EN 12845)',
  },
  EH1: {
    label: 'Risco Extra Grupo 1 (EH1)',
    densityMmMin: 12.2,
    designAreaM2: 232,
    maxCoveragePerHeadM2: 9.3,
    maxSpacingM: 3.7,
    minSpacingM: 1.8,
    maxWallDistM: 1.85,
    hoseAllowanceLmin: 1900,
    durationMin: 90,
    defaultKMetric: 160,
    reference: 'Referência indicativa (NFPA 13 / NBR 10897)',
  },
  EH2: {
    label: 'Risco Extra Grupo 2 (EH2)',
    densityMmMin: 16.3,
    designAreaM2: 232,
    maxCoveragePerHeadM2: 9.3,
    maxSpacingM: 3.7,
    minSpacingM: 1.8,
    maxWallDistM: 1.85,
    hoseAllowanceLmin: 1900,
    durationMin: 120,
    defaultKMetric: 160,
    reference: 'Referência indicativa (NFPA 13 / NBR 10897)',
  },
};

// Equivalent pipe lengths in meters for Sch 40 steel (C=120) — NFPA 13 Table 27.2.3.1.1 indicative values
export const FITTING_EQUIV_LENGTH_BASE_M: Record<PipeFittingLoss['type'], Record<number, number>> = {
  ELBOW_90: { 25: 0.6, 32: 0.9, 40: 1.2, 50: 1.5, 65: 1.8, 80: 2.1, 100: 3.0, 150: 4.3, 200: 5.5 },
  ELBOW_45: { 25: 0.3, 32: 0.3, 40: 0.6, 50: 0.6, 65: 0.9, 80: 0.9, 100: 1.2, 150: 2.1, 200: 2.7 },
  TEE_BRANCH: { 25: 1.5, 32: 1.8, 40: 2.4, 50: 3.0, 65: 3.7, 80: 4.6, 100: 6.1, 150: 9.1, 200: 10.7 },
  TEE_RUN: { 25: 0.3, 32: 0.4, 40: 0.5, 50: 0.6, 65: 0.8, 80: 0.9, 100: 1.2, 150: 1.8, 200: 2.4 },
  GATE_VALVE: { 25: 0.2, 32: 0.2, 40: 0.3, 50: 0.3, 65: 0.4, 80: 0.4, 100: 0.6, 150: 0.9, 200: 1.2 },
  CHECK_VALVE: { 25: 1.5, 32: 2.1, 40: 2.7, 50: 3.4, 65: 4.3, 80: 4.9, 100: 6.7, 150: 9.8, 200: 13.7 },
  ALARM_VALVE: { 25: 2.0, 32: 2.6, 40: 3.2, 50: 4.0, 65: 5.0, 80: 6.0, 100: 8.5, 150: 12.2, 200: 16.5 },
  REDUCER: { 25: 0.3, 32: 0.3, 40: 0.4, 50: 0.5, 65: 0.6, 80: 0.8, 100: 1.0, 150: 1.4, 200: 1.8 },
};

export const FITTING_UNIT_PRICE_EUR: Record<PipeFittingLoss['type'], number> = {
  ELBOW_90: 8.5,
  ELBOW_45: 7.8,
  TEE_BRANCH: 14.2,
  TEE_RUN: 14.2,
  GATE_VALVE: 165.0,
  CHECK_VALVE: 195.0,
  ALARM_VALVE: 1450.0,
  REDUCER: 11.5,
};

export function getPipeSpec(material: PipeMaterialId, dn: number): PipeSpec {
  const mat = PIPE_MATERIALS[material] ?? PIPE_MATERIALS.STEEL_SCH40;
  const exact = mat.sizes.find((s) => s.dn === dn);
  if (exact) return exact;
  let closest = mat.sizes[0];
  let best = Math.abs(closest.dn - dn);
  for (const s of mat.sizes) {
    const diff = Math.abs(s.dn - dn);
    if (diff < best) {
      best = diff;
      closest = s;
    }
  }
  return closest;
}

export function computeEquivalentLength(fittings: PipeFittingLoss[], dn: number, cFactor = 120): number {
  let total = 0;
  const cMultiplier = Math.pow(cFactor / 120, 1.85);
  for (const f of fittings) {
    const table = FITTING_EQUIV_LENGTH_BASE_M[f.type];
    if (!table) continue;
    const keys = Object.keys(table).map(Number);
    let bestDn = keys[0];
    for (const k of keys) {
      if (Math.abs(k - dn) < Math.abs(bestDn - dn)) bestDn = k;
    }
    total += (table[bestDn] ?? 0) * f.count * cMultiplier;
  }
  return total;
}

export function getAvailableDns(material: PipeMaterialId): number[] {
  return (PIPE_MATERIALS[material] ?? PIPE_MATERIALS.STEEL_SCH40).sizes.map((s) => s.dn);
}
