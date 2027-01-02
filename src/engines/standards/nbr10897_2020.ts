import type { HazardClass, NormativeRequirement, SygmaProjectModel } from '../../types/projectModel';

export const NBR10897_2020_META = {
  id: 'NBR10897' as const,
  shortName: 'ABNT NBR 10897',
  fullTitle: 'Sistemas de proteção contra incêndio por chuveiros automáticos — Requisitos',
  edition: '2020 (3ª edição)',
  year: 2020,
  jurisdiction: 'Brasil (ABNT + ITs estaduais)',
  scope: 'Projeto, cálculo hidráulico (§9.4), curvas da Figura 42, restrições §8.5.4, espaçamento e aceitação no Brasil.',
} as const;

export interface Nbr10897CurvePoint {
  areaM2: number;
  densityMmMin: number;
}

/**
 * ABNT NBR 10897:2020 — Figura 42 (Curvas Densidade x Área de Aplicação)
 * Strictly parameterized curve segments (NOT a single hardcoded area).
 */
export const NBR10897_FIGURA_42: Partial<Record<HazardClass, Nbr10897CurvePoint[]>> = {
  LH: [
    { areaM2: 139, densityMmMin: 4.1 },
    { areaM2: 200, densityMmMin: 3.4 },
    { areaM2: 279, densityMmMin: 2.9 },
  ],
  OH1: [
    { areaM2: 139, densityMmMin: 6.1 },
    { areaM2: 200, densityMmMin: 5.7 },
    { areaM2: 279, densityMmMin: 5.3 },
    { areaM2: 372, densityMmMin: 4.9 },
  ],
  OH2: [
    { areaM2: 139, densityMmMin: 8.1 },
    { areaM2: 200, densityMmMin: 7.7 },
    { areaM2: 279, densityMmMin: 7.3 },
    { areaM2: 372, densityMmMin: 6.9 },
  ],
  EH1: [
    { areaM2: 232, densityMmMin: 12.2 },
    { areaM2: 300, densityMmMin: 11.8 },
    { areaM2: 372, densityMmMin: 11.4 },
  ],
  EH2: [
    { areaM2: 232, densityMmMin: 16.3 },
    { areaM2: 280, densityMmMin: 14.5 },
    { areaM2: 325, densityMmMin: 13.2 },
    { areaM2: 372, densityMmMin: 12.2 },
  ],
};

export interface Nbr10897CalcParams {
  hazard: HazardClass;
  baseAreaM2: number;
  adjustedAreaM2: number;
  densityMmMin: number;
  curveInterpolated: boolean;
  outOfCurveRange: boolean;
  adjustmentsApplied: string[];
  hoseStreamLmin: number;
  durationMin: number;
  minPressureBar: number;
}

/**
 * Interpolates ABNT NBR 10897:2020 Figura 42 density/area curve and applies dynamic
 * operating area adjustments (slope, dry pipe, quick response, ceiling height).
 */
export function evaluateNbr10897Figura42(
  hazard: HazardClass,
  requestedAreaM2: number,
  options?: {
    roofSlopeDeg?: number;
    systemType?: 'WET' | 'DRY' | 'PREACTION' | 'DELUGE' | 'FOAM' | 'MIXED';
    quickResponseReduction?: boolean;
    ceilingHeightM?: number;
  }
): Nbr10897CalcParams {
  const pts = NBR10897_FIGURA_42[hazard] ?? NBR10897_FIGURA_42.OH2!;
  const minA = pts[0].areaM2;
  const maxA = pts[pts.length - 1].areaM2;
  const outOfCurveRange = requestedAreaM2 < minA - 0.5 || requestedAreaM2 > maxA + 0.5;
  const clampedA = Math.max(minA, Math.min(maxA, requestedAreaM2));

  let density = pts[0].densityMmMin;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    if (clampedA >= p0.areaM2 && clampedA <= p1.areaM2) {
      const t = (clampedA - p0.areaM2) / Math.max(1e-6, p1.areaM2 - p0.areaM2);
      density = p0.densityMmMin + t * (p1.densityMmMin - p0.densityMmMin);
      break;
    }
  }

  let adjustedAreaM2 = requestedAreaM2;
  const adjustmentsApplied: string[] = [];

  // §9.4.2.3 — Inclinação > 16,7% (9,46°): aumento de 30% na área de operação
  if ((options?.roofSlopeDeg ?? 0) > 9.46) {
    adjustedAreaM2 *= 1.3;
    adjustmentsApplied.push('Inclinação > 16,7% (9,46°): área +30% (§9.4.2.3)');
  }

  // §9.4.2.2 — Sistema de tubo seco / pré-ação duplo intertravamento: +30%
  if (options?.systemType === 'DRY' || options?.systemType === 'PREACTION') {
    adjustedAreaM2 *= 1.3;
    adjustmentsApplied.push(`Sistema ${options.systemType}: área +30% (§9.4.2.2)`);
  }

  // §9.4.2.4 — Redução opcional por chuveiros de resposta rápida (QR), apenas LH/OH, pé-direito <= 6,0 m, tubo úmido
  const ceilingH = options?.ceilingHeightM ?? 3.5;
  if (
    options?.quickResponseReduction &&
    (hazard === 'LH' || hazard === 'OH1' || hazard === 'OH2') &&
    options?.systemType === 'WET' &&
    ceilingH <= 6.0 &&
    (options?.roofSlopeDeg ?? 0) <= 9.46
  ) {
    const redFactor = Math.max(0.6, 1 - 0.04 * (6.0 - Math.max(3.0, ceilingH)));
    adjustedAreaM2 *= redFactor;
    adjustmentsApplied.push(`Resposta rápida (QR): redução ${(100 * (1 - redFactor)).toFixed(0)}% (teto ≤ 6,0 m, §9.4.2.4)`);
  }

  const hoseMap: Partial<Record<HazardClass, number>> = { LH: 380, OH1: 950, OH2: 950, EH1: 1900, EH2: 1900 };
  const durMap: Partial<Record<HazardClass, number>> = { LH: 30, OH1: 60, OH2: 60, EH1: 90, EH2: 120 };

  return {
    hazard,
    baseAreaM2: requestedAreaM2,
    adjustedAreaM2: Number(adjustedAreaM2.toFixed(1)),
    densityMmMin: Number(density.toFixed(2)),
    curveInterpolated: true,
    outOfCurveRange,
    adjustmentsApplied,
    hoseStreamLmin: hoseMap[hazard] ?? 950,
    durationMin: durMap[hazard] ?? 60,
    minPressureBar: 0.5, // 50 kPa (§9.4.4.1 / §8.5)
  };
}

/**
 * ABNT NBR 10897:2020 §8.5.4 — Restrictions check for extended coverage / standard pendent/upright
 */
export function checkNbr10897Section854(project: SygmaProjectModel): {
  passed: boolean;
  notes: string;
} {
  const maxSlope = Math.max(0, ...project.floors.map((f) => f.roofSlopeDeg ?? 0));
  const obstructedCount = project.archElements.filter((a) => a.type === 'BEAM' || a.type === 'OBSTACLE').length;
  const maxFloorH = Math.max(0, ...project.floors.map((f) => f.ceilingHeight));
  const issues: string[] = [];

  if (maxSlope > 16.7) {
    issues.push(`Inclinação de ${maxSlope.toFixed(1)}° excede faixa padrão de cobertura estendida (verificar §8.5.4 / §9.4).`);
  }
  if (obstructedCount > 0 && project.sprinklers.some((s) => s.coverageAreaM2 > 18)) {
    issues.push('Cobertura estendida (>18 m²) com vigas/obstruções: confirmar restrições §8.5.4.');
  }
  if (maxFloorH > 9.1 && project.zones.some((z) => z.hazardClass === 'LH' || z.hazardClass === 'OH1')) {
    issues.push(`Pé-direito ${maxFloorH.toFixed(1)} m elevado para risco LH/OH1 — verificar enquadramento §4 / §8.5.4.`);
  }
  return {
    passed: issues.length === 0,
    notes: issues.length === 0 ? 'Sem violações detectadas nos critérios verificáveis de §8.5.4.' : issues.join(' '),
  };
}

export function evaluateNbr10897Requirements(project: SygmaProjectModel): NormativeRequirement[] {
  const reqs: NormativeRequirement[] = [];
  const res = project.hydraulicResults;
  const primaryZone = project.zones[0];
  const hazard = primaryZone?.hazardClass ?? 'OH2';
  const maxSlope = Math.max(0, ...project.floors.map((f) => f.roofSlopeDeg ?? 0));
  const maxCeilH = Math.max(0, ...project.floors.map((f) => f.ceilingHeight));
  const fig42 = evaluateNbr10897Figura42(hazard, primaryZone?.designAreaM2 ?? 139, {
    roofSlopeDeg: maxSlope,
    systemType: project.metadata.systemType,
    ceilingHeightM: maxCeilH,
  });

  reqs.push({
    id: 'NBR10897-FIG42',
    standard: 'NBR10897',
    edition: NBR10897_2020_META.edition,
    section: '§9.4.2',
    tableOrFigure: 'Figura 42',
    conditions: `Risco ${hazard}, inclinação máx. ${maxSlope.toFixed(1)}°, sistema ${project.metadata.systemType ?? 'WET'}`,
    parameter: 'Densidade × Área de aplicação interpolada',
    unit: 'mm/min @ m²',
    valueOrRange: `${fig42.densityMmMin.toFixed(2)} mm/min @ ${fig42.adjustedAreaM2.toFixed(1)} m²`,
    method: 'Interpolação linear na Figura 42 + ajustes dinâmicos',
    exceptions: 'Armazenagem elevada segue seções específicas de armazenagem (não extrapolar LH/OH).',
    evidence: fig42.outOfCurveRange
      ? `ATENÇÃO: área solicitada fora da faixa padrão da Figura 42 (${fig42.adjustmentsApplied.join('; ') || 'sem ajustes'}).`
      : fig42.adjustmentsApplied.length > 0
        ? fig42.adjustmentsApplied.join(' | ')
        : 'Dentro da faixa da Figura 42.',
    result: fig42.outOfCurveRange ? 'REVISAO_PROFISSIONAL' : 'CONFORME',
  });

  const sec854 = checkNbr10897Section854(project);
  reqs.push({
    id: 'NBR10897-854',
    standard: 'NBR10897',
    edition: NBR10897_2020_META.edition,
    section: '§8.5.4',
    tableOrFigure: 'Restrições de cobertura/instalação',
    conditions: `Pé-direito máx. ${maxCeilH.toFixed(1)} m, inclinação ${maxSlope.toFixed(1)}°`,
    parameter: 'Restrições de posicionamento e cobertura estendida',
    unit: 'check',
    valueOrRange: 'Atender limitações de obstrução e inclinação',
    method: 'Verificação geométrica e de parâmetro',
    exceptions: 'Condições especiais exigem listagem específica do fabricante e aprovação do Corpo de Bombeiros.',
    evidence: sec854.notes,
    result: sec854.passed ? 'CONFORME' : 'REVISAO_PROFISSIONAL',
  });

  reqs.push({
    id: 'NBR10897-94-MINP',
    standard: 'NBR10897',
    edition: NBR10897_2020_META.edition,
    section: '§9.4.4.1',
    tableOrFigure: 'Procedimento de cálculo hidráulico',
    conditions: 'Todos os chuveiros ativos na área de operação',
    parameter: 'Pressão mínima de operação',
    unit: 'bar',
    valueOrRange: '≥ 0.50 bar (50 kPa)',
    method: 'Hazen-Williams / Darcy-Weisbach (§9.4)',
    exceptions: 'Chuveiros ESFR/CMSA seguem pressão mínima de ensaio/listagem.',
    evidence: res && project.hydraulicResultsValid ? `Pressão mín. calculada: ${res.minSprinklerPressureBar.toFixed(2)} bar` : 'Cálculo pendente',
    result: !res || !project.hydraulicResultsValid ? 'PENDENTE' : res.minSprinklerPressureBar >= 0.5 ? 'CONFORME' : 'NAO_CONFORME',
  });

  reqs.push({
    id: 'NBR10897-94-VEL',
    standard: 'NBR10897',
    edition: NBR10897_2020_META.edition,
    section: '§9.4 (boas práticas BR)',
    tableOrFigure: 'Limitação de velocidade',
    conditions: 'Tubulações de distribuição e ramais',
    parameter: 'Velocidade máxima',
    unit: 'm/s',
    valueOrRange: `≤ ${project.metadata.maxVelocityMs.toFixed(1)} m/s`,
    method: 'Continuidade Q / A',
    exceptions: 'Confirmar Instrução Técnica estadual aplicável (IT-23 SP / COSCIP-RJ).',
    evidence: res && project.hydraulicResultsValid ? `Máx. calculada: ${res.maxVelocityMs.toFixed(2)} m/s` : 'Cálculo pendente',
    result: !res || !project.hydraulicResultsValid ? 'PENDENTE' : res.maxVelocityMs <= project.metadata.maxVelocityMs ? 'CONFORME' : 'NAO_CONFORME',
  });

  return reqs;
}
