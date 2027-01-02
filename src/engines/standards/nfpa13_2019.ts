import type { HazardClass, NormativeRequirement, SygmaProjectModel } from '../../types/projectModel';

export const NFPA13_2019_META = {
  id: 'NFPA13' as const,
  shortName: 'NFPA 13',
  fullTitle: 'Standard for the Installation of Sprinkler Systems',
  edition: '2019 Edition',
  year: 2019,
  jurisdiction: 'EUA / Internacional (AHJ)',
  scope: 'Projeto, espaçamento, áreas/densidades, armazenamento e critérios hidráulicos para sistemas de sprinklers.',
} as const;

export interface Nfpa13DensityArea {
  hazard: HazardClass;
  section: string;
  tableOrFigure: string;
  densityMinMmMin: number;
  areaMinM2: number;
  densityMaxMmMin: number;
  areaMaxM2: number;
  hoseStreamLmin: number;
  durationMin: number;
  maxSpacingM: number;
  maxCoverageM2: number;
  maxWallDistM: number;
}

/**
 * NFPA 13:2019 — Figure 19.3.3.1.1 / Table 19.3.3.1.2 (Density/Area Curves)
 * Metric conversions: 1 gpm/ft² = 40.746 mm/min ; 100 ft² = 9.2903 m²
 */
export const NFPA13_2019_CURVES: Partial<Record<HazardClass, Nfpa13DensityArea>> = {
  LH: {
    hazard: 'LH',
    section: '§19.3.3.1.1',
    tableOrFigure: 'Fig. 19.3.3.1.1 / Tab. 19.3.3.1.2',
    densityMinMmMin: 2.9, // 0.07 gpm/ft² @ 3000 ft²
    areaMinM2: 139.4, // 1500 ft²
    densityMaxMmMin: 4.1, // 0.10 gpm/ft² @ 1500 ft²
    areaMaxM2: 278.7, // 3000 ft²
    hoseStreamLmin: 378.5, // 100 gpm
    durationMin: 30,
    maxSpacingM: 4.6,
    maxCoverageM2: 20.9,
    maxWallDistM: 2.3,
  },
  OH1: {
    hazard: 'OH1',
    section: '§19.3.3.1.1',
    tableOrFigure: 'Fig. 19.3.3.1.1 / Tab. 19.3.3.1.2',
    densityMinMmMin: 4.9, // 0.12 gpm/ft² @ 4000 ft²
    areaMinM2: 139.4, // 1500 ft²
    densityMaxMmMin: 6.1, // 0.15 gpm/ft² @ 1500 ft²
    areaMaxM2: 371.6, // 4000 ft²
    hoseStreamLmin: 946.4, // 250 gpm
    durationMin: 60,
    maxSpacingM: 4.6,
    maxCoverageM2: 12.1,
    maxWallDistM: 2.3,
  },
  OH2: {
    hazard: 'OH2',
    section: '§19.3.3.1.1',
    tableOrFigure: 'Fig. 19.3.3.1.1 / Tab. 19.3.3.1.2',
    densityMinMmMin: 6.9, // 0.17 gpm/ft² @ 4000 ft²
    areaMinM2: 139.4, // 1500 ft²
    densityMaxMmMin: 8.1, // 0.20 gpm/ft² @ 1500 ft²
    areaMaxM2: 371.6, // 4000 ft²
    hoseStreamLmin: 946.4, // 250 gpm
    durationMin: 60,
    maxSpacingM: 4.6,
    maxCoverageM2: 12.1,
    maxWallDistM: 2.3,
  },
  EH1: {
    hazard: 'EH1',
    section: '§19.3.3.1.1',
    tableOrFigure: 'Fig. 19.3.3.1.1 / Tab. 19.3.3.1.2',
    densityMinMmMin: 11.4, // 0.28 gpm/ft² @ 4000 ft²
    areaMinM2: 232.3, // 2500 ft²
    densityMaxMmMin: 12.2, // 0.30 gpm/ft² @ 2500 ft²
    areaMaxM2: 371.6, // 4000 ft²
    hoseStreamLmin: 1892.7, // 500 gpm
    durationMin: 90,
    maxSpacingM: 3.7,
    maxCoverageM2: 9.3,
    maxWallDistM: 1.8,
  },
  EH2: {
    hazard: 'EH2',
    section: '§19.3.3.1.1',
    tableOrFigure: 'Fig. 19.3.3.1.1 / Tab. 19.3.3.1.2',
    densityMinMmMin: 12.2, // 0.30 gpm/ft² @ 4000 ft²
    areaMinM2: 232.3, // 2500 ft²
    densityMaxMmMin: 16.3, // 0.40 gpm/ft² @ 2500 ft²
    areaMaxM2: 371.6, // 4000 ft²
    hoseStreamLmin: 1892.7, // 500 gpm
    durationMin: 120,
    maxSpacingM: 3.7,
    maxCoverageM2: 9.3,
    maxWallDistM: 1.8,
  },
};

export function interpolateNfpa13DensityMmMin(hazard: HazardClass, areaM2: number): {
  densityMmMin: number;
  clamped: boolean;
  curve: Nfpa13DensityArea;
} {
  const curve = NFPA13_2019_CURVES[hazard] ?? NFPA13_2019_CURVES.OH2!;
  const clamped = areaM2 < curve.areaMinM2 - 0.5 || areaM2 > curve.areaMaxM2 + 0.5;
  const a = Math.max(curve.areaMinM2, Math.min(curve.areaMaxM2, areaM2));
  const t = (a - curve.areaMinM2) / Math.max(1e-6, curve.areaMaxM2 - curve.areaMinM2);
  const densityMmMin = curve.densityMaxMmMin + t * (curve.densityMinMmMin - curve.densityMaxMmMin);
  return { densityMmMin: Number(densityMmMin.toFixed(2)), clamped, curve };
}

export function evaluateNfpa13SlopeAdjustment(
  baseAreaM2: number,
  roofSlopeDeg: number
): { adjustedAreaM2: number; factor: number; section: string; applied: boolean } {
  // NFPA 13:2019 §19.3.3.2.4 — Slope > 2:12 (9.46°) increases remote area by 30%
  if (roofSlopeDeg > 9.46) {
    return {
      adjustedAreaM2: Number((baseAreaM2 * 1.3).toFixed(1)),
      factor: 1.3,
      section: '§19.3.3.2.4',
      applied: true,
    };
  }
  return { adjustedAreaM2: baseAreaM2, factor: 1.0, section: '§19.3.3.2.4', applied: false };
}

export function evaluateNfpa13Requirements(project: SygmaProjectModel): NormativeRequirement[] {
  const reqs: NormativeRequirement[] = [];
  const res = project.hydraulicResults;
  const primaryZone = project.zones[0];
  const hazard = primaryZone?.hazardClass ?? 'OH2';
  const curve = NFPA13_2019_CURVES[hazard] ?? NFPA13_2019_CURVES.OH2!;

  reqs.push({
    id: 'NFPA13-MINP',
    standard: 'NFPA13',
    edition: NFPA13_2019_META.edition,
    section: '§27.2.4.1.1',
    tableOrFigure: 'Tab. 19.3.3.1.2',
    conditions: `Sistema ${project.metadata.systemType ?? 'WET'}, risco ${hazard}`,
    parameter: 'Pressão mínima no sprinkler remoto',
    unit: 'bar',
    valueOrRange: '≥ 0.48 bar (7 psi)',
    method: 'Cálculo hidráulico nodal',
    exceptions: 'Bicos ESFR/CMSA exigem pressões listadas próprias.',
    evidence: res && project.hydraulicResultsValid ? `Medido: ${res.minSprinklerPressureBar.toFixed(2)} bar` : 'Cálculo hidráulico pendente',
    result: !res || !project.hydraulicResultsValid ? 'PENDENTE' : res.minSprinklerPressureBar >= 0.48 ? 'CONFORME' : 'NAO_CONFORME',
  });

  reqs.push({
    id: 'NFPA13-MAXP',
    standard: 'NFPA13',
    edition: NFPA13_2019_META.edition,
    section: '§7.1.1 / §16.1',
    tableOrFigure: 'Pressão de trabalho do sistema',
    conditions: 'Componentes listados até 175 psi',
    parameter: 'Pressão máxima admissível no bico',
    unit: 'bar',
    valueOrRange: '≤ 12.10 bar (175 psi)',
    method: 'Verificação envelope de pressão',
    exceptions: 'Acima de 175 psi somente com componentes listados para alta pressão.',
    evidence: res && project.hydraulicResultsValid ? `Máx. medido: ${res.maxSprinklerPressureBar.toFixed(2)} bar` : 'Cálculo hidráulico pendente',
    result: !res || !project.hydraulicResultsValid ? 'PENDENTE' : res.maxSprinklerPressureBar <= 12.1 ? 'CONFORME' : 'NAO_CONFORME',
  });

  const maxSlope = Math.max(0, ...project.floors.map((f) => f.roofSlopeDeg ?? 0));
  const slopeAdj = evaluateNfpa13SlopeAdjustment(curve.areaMinM2, maxSlope);
  const measuredArea = primaryZone?.designAreaM2 ?? 0;
  reqs.push({
    id: 'NFPA13-DA',
    standard: 'NFPA13',
    edition: NFPA13_2019_META.edition,
    section: slopeAdj.applied ? '§19.3.3.1.1 + §19.3.3.2.4' : '§19.3.3.1.1',
    tableOrFigure: 'Fig. 19.3.3.1.1',
    conditions: `Inclinação máx. cobertura: ${maxSlope.toFixed(1)}°`,
    parameter: 'Área de operação (mínima ajustada)',
    unit: 'm²',
    valueOrRange: `≥ ${slopeAdj.adjustedAreaM2.toFixed(1)} m²`,
    method: 'Curva Densidade/Área + ajuste +30% (>9.46°)',
    exceptions: 'Reduções para resposta rápida (§19.3.3.2.3) requerem verificação de teto plano ≤6.1 m.',
    evidence: `Área configurada na zona principal: ${measuredArea.toFixed(1)} m²`,
    result: measuredArea <= 0 ? 'PENDENTE' : measuredArea >= slopeAdj.adjustedAreaM2 - 0.5 ? 'CONFORME' : 'NAO_CONFORME',
  });

  if (project.metadata.systemType === 'DRY' || project.metadata.systemType === 'PREACTION') {
    reqs.push({
      id: 'NFPA13-DRY30',
      standard: 'NFPA13',
      edition: NFPA13_2019_META.edition,
      section: '§19.3.3.2.5',
      tableOrFigure: 'N/A',
      conditions: `Sistema ${project.metadata.systemType}`,
      parameter: 'Majoração da área de operação (sistema seco)',
      unit: '%',
      valueOrRange: '+30% sobre área úmida',
      method: 'Fator multiplicativo normativo',
      exceptions: 'Não aplicável a sistemas úmidos.',
      evidence: `Área úmida base: ${curve.areaMinM2.toFixed(1)} m² → seco: ${(curve.areaMinM2 * 1.3).toFixed(1)} m²`,
      result: measuredArea >= curve.areaMinM2 * 1.3 - 0.5 ? 'CONFORME' : 'NAO_CONFORME',
    });
  }

  return reqs;
}
