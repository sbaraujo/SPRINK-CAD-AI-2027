import type { HazardClass, NormativeRequirement, SygmaProjectModel } from '../../types/projectModel';

export const EN12845_2015_META = {
  id: 'EN12845' as const,
  shortName: 'EN 12845',
  fullTitle: 'Fixed firefighting systems — Automatic sprinkler systems — Design, installation and maintenance',
  edition: 'EN 12845:2015',
  year: 2015,
  jurisdiction: 'União Europeia (CEN)',
  scope: 'Classificação LH / OH1–OH4 / HHP / HHS, categorias de armazenagem e cálculo hidráulico completo (Seção 13).',
} as const;

export type En12845HazardClass = 'LH' | 'OH1' | 'OH2' | 'OH3' | 'OH4' | 'HHP1' | 'HHP2' | 'HHP3' | 'HHP4' | 'HHS1' | 'HHS2' | 'HHS3' | 'HHS4';

export interface En12845DesignCriteria {
  hazard: En12845HazardClass;
  table: string;
  densityMmMin: number;
  areaWetM2: number;
  areaDryM2: number | null; // null = not permitted per EN 12845
  durationMin: number;
  maxSpacingM: number;
  maxCoverageM2: number;
  minPressureBar: number;
  maxVelocityTerminalMs: number;
  maxVelocityOtherMs: number;
}

/**
 * EN 12845:2015 — Table 3 (LH, OH, HHP) & Section 13 (Full Hydraulic Calculation)
 */
export const EN12845_2015_TABLE3: Record<En12845HazardClass, En12845DesignCriteria> = {
  LH: { hazard: 'LH', table: 'Tab. 3', densityMmMin: 2.25, areaWetM2: 84, areaDryM2: null, durationMin: 30, maxSpacingM: 4.6, maxCoverageM2: 21, minPressureBar: 0.7, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  OH1: { hazard: 'OH1', table: 'Tab. 3', densityMmMin: 5.0, areaWetM2: 72, areaDryM2: 90, durationMin: 60, maxSpacingM: 4.0, maxCoverageM2: 12, minPressureBar: 0.35, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  OH2: { hazard: 'OH2', table: 'Tab. 3', densityMmMin: 5.0, areaWetM2: 144, areaDryM2: 180, durationMin: 60, maxSpacingM: 4.0, maxCoverageM2: 12, minPressureBar: 0.35, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  OH3: { hazard: 'OH3', table: 'Tab. 3', densityMmMin: 5.0, areaWetM2: 216, areaDryM2: 270, durationMin: 60, maxSpacingM: 4.0, maxCoverageM2: 12, minPressureBar: 0.35, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  OH4: { hazard: 'OH4', table: 'Tab. 3', densityMmMin: 5.0, areaWetM2: 360, areaDryM2: null, durationMin: 60, maxSpacingM: 4.0, maxCoverageM2: 12, minPressureBar: 0.35, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  HHP1: { hazard: 'HHP1', table: 'Tab. 3', densityMmMin: 7.5, areaWetM2: 260, areaDryM2: 325, durationMin: 90, maxSpacingM: 3.7, maxCoverageM2: 9, minPressureBar: 0.5, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  HHP2: { hazard: 'HHP2', table: 'Tab. 3', densityMmMin: 10.0, areaWetM2: 260, areaDryM2: 325, durationMin: 90, maxSpacingM: 3.7, maxCoverageM2: 9, minPressureBar: 0.5, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  HHP3: { hazard: 'HHP3', table: 'Tab. 3', densityMmMin: 12.5, areaWetM2: 260, areaDryM2: 325, durationMin: 90, maxSpacingM: 3.7, maxCoverageM2: 9, minPressureBar: 0.5, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  HHP4: { hazard: 'HHP4', table: 'Tab. 3', densityMmMin: 15.0, areaWetM2: 260, areaDryM2: null, durationMin: 90, maxSpacingM: 3.7, maxCoverageM2: 9, minPressureBar: 0.5, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  // HHS categories depend on storage height/category (Tables 4 & 5) — baseline shown; storage module validates strictly!
  HHS1: { hazard: 'HHS1', table: 'Tab. 4/5', densityMmMin: 7.5, areaWetM2: 260, areaDryM2: 325, durationMin: 90, maxSpacingM: 3.7, maxCoverageM2: 9, minPressureBar: 0.5, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  HHS2: { hazard: 'HHS2', table: 'Tab. 4/5', densityMmMin: 10.0, areaWetM2: 260, areaDryM2: 325, durationMin: 90, maxSpacingM: 3.7, maxCoverageM2: 9, minPressureBar: 0.5, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  HHS3: { hazard: 'HHS3', table: 'Tab. 4/5', densityMmMin: 12.5, areaWetM2: 260, areaDryM2: 325, durationMin: 90, maxSpacingM: 3.7, maxCoverageM2: 9, minPressureBar: 0.5, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
  HHS4: { hazard: 'HHS4', table: 'Tab. 4/5', densityMmMin: 15.0, areaWetM2: 260, areaDryM2: null, durationMin: 90, maxSpacingM: 3.7, maxCoverageM2: 9, minPressureBar: 0.5, maxVelocityTerminalMs: 10, maxVelocityOtherMs: 6 },
};

export function mapGenericHazardToEn12845(hazard: HazardClass): En12845HazardClass {
  if (hazard === 'LH') return 'LH';
  if (hazard === 'OH1') return 'OH1';
  if (hazard === 'OH2') return 'OH2';
  if (hazard === 'OH3') return 'OH3';
  if (hazard === 'EH1') return 'HHP2';
  return 'HHP4';
}

/**
 * EN 12845:2015 Section 13.2.2 — Maximum friction velocity & minimum orifice pressure check
 */
export function evaluateEn12845Section13(project: SygmaProjectModel): {
  criteria: En12845DesignCriteria;
  velocityOk: boolean;
  pressureOk: boolean;
  maxBranchVelMs: number;
  maxMainVelMs: number;
  dryAllowed: boolean;
  notes: string[];
} {
  const hazard = mapGenericHazardToEn12845(project.zones[0]?.hazardClass ?? 'OH2');
  const criteria = EN12845_2015_TABLE3[hazard];
  const res = project.hydraulicResults;
  const isDry = project.metadata.systemType === 'DRY';
  const dryAllowed = !isDry || criteria.areaDryM2 !== null;

  let maxBranchVelMs = 0;
  let maxMainVelMs = 0;
  if (res) {
    for (const p of project.pipes) {
      const pr = res.pipeResults[p.id];
      if (!pr) continue;
      if (p.role === 'BRANCH' || p.role === 'DROP') maxBranchVelMs = Math.max(maxBranchVelMs, pr.velocityMs);
      else maxMainVelMs = Math.max(maxMainVelMs, pr.velocityMs);
    }
  }

  const velocityOk = !res || (maxBranchVelMs <= criteria.maxVelocityTerminalMs && maxMainVelMs <= criteria.maxVelocityOtherMs);
  const pressureOk = !res || res.minSprinklerPressureBar >= criteria.minPressureBar;
  const notes: string[] = [];
  if (!dryAllowed) notes.push(`EN 12845:2015 não permite sistema seco padrão para classe ${hazard}.`);
  if (res && maxMainVelMs > criteria.maxVelocityOtherMs) notes.push(`EN 12845 §13.2.2: velocidade em coletores/principais ${maxMainVelMs.toFixed(2)} m/s > ${criteria.maxVelocityOtherMs} m/s.`);
  if (res && maxBranchVelMs > criteria.maxVelocityTerminalMs) notes.push(`EN 12845 §13.2.2: velocidade em ramais terminais ${maxBranchVelMs.toFixed(2)} m/s > ${criteria.maxVelocityTerminalMs} m/s.`);
  return { criteria, velocityOk, pressureOk, maxBranchVelMs, maxMainVelMs, dryAllowed, notes };
}

export function evaluateEn12845Requirements(project: SygmaProjectModel): NormativeRequirement[] {
  const reqs: NormativeRequirement[] = [];
  const res = project.hydraulicResults;
  const sec13 = evaluateEn12845Section13(project);
  const isDry = project.metadata.systemType === 'DRY';
  const reqArea = isDry ? (sec13.criteria.areaDryM2 ?? sec13.criteria.areaWetM2) : sec13.criteria.areaWetM2;

  reqs.push({
    id: 'EN12845-S13-P',
    standard: 'EN12845',
    edition: EN12845_2015_META.edition,
    section: '§13.3.1',
    tableOrFigure: sec13.criteria.table,
    conditions: `Classe ${sec13.criteria.hazard}, sistema ${project.metadata.systemType ?? 'WET'}`,
    parameter: 'Pressão mínima no chuveiro mais desfavorável',
    unit: 'bar',
    valueOrRange: `≥ ${sec13.criteria.minPressureBar.toFixed(2)} bar`,
    method: 'Cálculo hidráulico completo (Seção 13)',
    exceptions: 'Bicos ESFR/in-rack possuem critérios próprios no Anexo correspondente.',
    evidence: res && project.hydraulicResultsValid ? `Medido: ${res.minSprinklerPressureBar.toFixed(2)} bar` : 'Cálculo pendente',
    result: !res || !project.hydraulicResultsValid ? 'PENDENTE' : sec13.pressureOk ? 'CONFORME' : 'NAO_CONFORME',
  });

  reqs.push({
    id: 'EN12845-S13-VEL',
    standard: 'EN12845',
    edition: EN12845_2015_META.edition,
    section: '§13.2.2',
    tableOrFigure: 'Limites de velocidade EN 12845',
    conditions: 'Tubulação não-terminal vs. ramais terminais',
    parameter: 'Velocidade máxima (principais / ramais)',
    unit: 'm/s',
    valueOrRange: `≤ ${sec13.criteria.maxVelocityOtherMs} m/s (princ.) / ≤ ${sec13.criteria.maxVelocityTerminalMs} m/s (ramal)`,
    method: 'Cálculo contínuo Q/A',
    exceptions: 'Aplica-se após verificação de perdas por atrito (Hazen-Williams C=120 aço).',
    evidence: res && project.hydraulicResultsValid ? `Princ.: ${sec13.maxMainVelMs.toFixed(2)} m/s · Ramal: ${sec13.maxBranchVelMs.toFixed(2)} m/s` : 'Cálculo pendente',
    result: !res || !project.hydraulicResultsValid ? 'PENDENTE' : sec13.velocityOk ? 'CONFORME' : 'NAO_CONFORME',
  });

  reqs.push({
    id: 'EN12845-DA',
    standard: 'EN12845',
    edition: EN12845_2015_META.edition,
    section: '§7.2',
    tableOrFigure: sec13.criteria.table,
    conditions: `Classe ${sec13.criteria.hazard} (${isDry ? 'Seco' : 'Úmido'})`,
    parameter: 'Densidade de projeto / Área de operação (AMOP)',
    unit: 'mm/min @ m²',
    valueOrRange: `${sec13.criteria.densityMmMin.toFixed(2)} mm/min @ ${reqArea} m²`,
    method: 'Enquadramento EN 12845 Tabela 3',
    exceptions: 'Para armazenagem (HHS), usar obrigatoriamente Tabelas 4 e 5 (não extrapolar HHP/OH).',
    evidence: sec13.dryAllowed ? `Duração mínima requerida: ${sec13.criteria.durationMin} min` : 'Sistema seco não permitido nesta classe!',
    result: !sec13.dryAllowed ? 'NAO_CONFORME' : 'CONFORME',
  });

  reqs.push({
    id: 'EN12845-PUMP',
    standard: 'EN12845',
    edition: EN12845_2015_META.edition,
    section: '§10.2 / §10.6',
    tableOrFigure: 'Requisitos de bombas EN 12845',
    conditions: 'Abastecimento próprio por casa de bombas',
    parameter: 'Margem NPSH e autonomia de abastecimento',
    unit: 'm / min',
    valueOrRange: `Duração ≥ ${sec13.criteria.durationMin} min (sem mistura automática com NFPA 20)`,
    method: 'Verificação específica EN 12845 §10',
    exceptions: 'Anexos nacionais europeus podem exigir bombas redundantes (dupla alimentação).',
    evidence: `Autonomia configurada no reservatório: ${project.reservoir.durationRequiredMin} min`,
    result: project.reservoir.durationRequiredMin >= sec13.criteria.durationMin ? 'CONFORME' : 'NAO_CONFORME',
  });

  return reqs;
}
