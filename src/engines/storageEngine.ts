import type { NormativeStandardId, StorageRackConfig } from '../types/projectModel';

export const DEFAULT_STORAGE_CONFIG: StorageRackConfig = {
  enabled: false,
  commodityClass: 'CLASSE_IV',
  plasticPercent: 10,
  packaging: 'PAPELAO',
  palletType: 'MADEIRA',
  palletWidthM: 1.0,
  palletDepthM: 1.2,
  palletOrientation: 'TRANSVERSAL',
  maxStorageHeightM: 6.0,
  rackStructureHeightM: 5.5,
  ceilingHeightM: 9.0,
  installationDropM: 0.35,
  arrangement: 'DOUBLE_ROW_RACK',
  rackDepthM: 2.6,
  rackWidthM: 12.0,
  tierCount: 4,
  tierSpacingM: 1.5,
  firstTierHeightM: 1.5,
  mainAisleWidthM: 2.8,
  crossAisleWidthM: 3.0,
  minRackGapM: 1.2,
  hasLongitudinalFlue: true,
  longitudinalFlueMm: 150,
  hasTransverseFlue: true,
  transverseFlueMm: 75,
  transverseFlueSpacingM: 2.4,
  fluesVerticallyAligned: true,
  shelfType: 'OPEN',
  solidShelfAreaM2: 0,
  shelfMaterial: 'METAL',
  hasIntermediateDecking: false,
  encapsulation: 'NONE',
  encapsulationMaterial: 'FILME_PLASTICO',
  protectionSystem: 'ESFR',
  pipeSystemType: 'WET',
  designDensityMmMin: 12.2,
  designAreaM2: 232,
  simultaneousHeads: 12,
  minOperatingPressureBar: 3.5,
  kFactorMetric: 242, // K16.8
  activationTempC: 74,
  responseType: 'ESFR',
  inRackRequired: false,
  inRackLevels: 1,
  inRackHorizontalSpacingM: 2.4,
  inRackVerticalSpacingM: 3.0,
  hasHorizontalBarriers: false,
  inRackRemoteHeads: 8,
  hoseStreamGpm: 250,
  durationMin: 60,
  hasObstructions: false,
  obstructionNotes: '',
  hasMezzanines: false,
  specialCommodities: '',
  roofSlopeDeg: 0,
  hasSmokeVenting: false,
  ahjNotes: '',
};

export interface StorageEvaluation {
  standardUsed: NormativeStandardId;
  standardReference: string;
  en12845Category?: 'I' | 'II' | 'III' | 'IV';
  extrapolationBlocked: boolean;
  isHighPiled: boolean;
  classificationLabel: string;
  sprinklerDeflectorHeightM: number;
  clearanceM: number;
  minRequiredClearanceM: number;
  clearanceOk: boolean;
  recommendedSystem: 'CMDA' | 'CMSA' | 'ESFR' | 'CMDA_IN_RACK';
  recommendedInRack: boolean;
  recommendedHoseStreamGpm: number;
  recommendedHoseStreamLmin: number;
  recommendedDurationMin: number;
  estimatedWaterReserveM3: number;
  warnings: string[];
  notes: string[];
}

export function evaluateStorageProtection(
  cfg: StorageRackConfig,
  standard: NormativeStandardId = 'NFPA13'
): StorageEvaluation {
  const warnings: string[] = [];
  const notes: string[] = [];

  const isGroupA =
    cfg.commodityClass === 'PLASTICO_A_NAO_EXPANDIDO' ||
    cfg.commodityClass === 'PLASTICO_A_EXPANDIDO';
  const isExpandedA = cfg.commodityClass === 'PLASTICO_A_EXPANDIDO';

  const standardReference =
    standard === 'EN12845'
      ? 'EN 12845:2015 (§7.3 / Tab. 4 e 5 — HHS)'
      : standard === 'NBR10897'
        ? 'ABNT NBR 10897:2020 (Seções de Armazenagem / Não extrapolar Risco Leve/Ordinário)'
        : standard === 'LPC'
          ? 'LPC Rules — TB 203 / TB 221 (Histórico — exige confirmação da seguradora)'
          : 'NFPA 13:2019 (Capítulos 20–25 — High-Piled Storage)';

  // EN 12845 storage category mapping (I..IV)
  let en12845Category: StorageEvaluation['en12845Category'];
  if (standard === 'EN12845' || standard === 'LPC') {
    if (cfg.commodityClass === 'CLASSE_I' || cfg.commodityClass === 'CLASSE_II') en12845Category = 'I';
    else if (cfg.commodityClass === 'CLASSE_III') en12845Category = 'II';
    else if (cfg.commodityClass === 'CLASSE_IV' || cfg.commodityClass === 'PLASTICO_B' || cfg.commodityClass === 'PLASTICO_C') en12845Category = 'III';
    else en12845Category = 'IV';
  }

  // Standard-specific High-Piled / HHS threshold
  const lowPiledLimitM =
    standard === 'EN12845' || standard === 'LPC'
      ? en12845Category === 'IV'
        ? 1.2
        : en12845Category === 'III'
          ? 2.1
          : en12845Category === 'II'
            ? 3.0
            : 4.0
      : isGroupA
        ? 1.5
        : 3.7;
  const isHighPiled = cfg.maxStorageHeightM > lowPiledLimitM;

  // Hard block against blind extrapolation from LH/OH/EH occupancy tables to HHS/high-piled storage
  const extrapolationBlocked = isHighPiled && (standard === 'EN12845' || standard === 'NBR10897' || standard === 'LPC');
  if (isHighPiled) {
    warnings.push(
      `BLOQUEIO DE EXTRAPOLAÇÃO (${standardReference}): Armazenagem de ${cfg.maxStorageHeightM.toFixed(1)} m NÃO pode utilizar curvas simples de ocupação (LH/OH/EH) — aplicar tabelas específicas de armazenagem (HHS / High-Piled).`
    );
  }

  // Deflector & clearance calculation
  const sprinklerDeflectorHeightM = Number(Math.max(1.5, cfg.ceilingHeightM - cfg.installationDropM).toFixed(2));
  const clearanceM = Number((sprinklerDeflectorHeightM - cfg.maxStorageHeightM).toFixed(2));
  const minRequiredClearanceM =
    cfg.protectionSystem === 'ESFR'
      ? 0.9
      : standard === 'EN12845' && (en12845Category === 'III' || en12845Category === 'IV')
        ? 1.0
        : 0.45;
  const clearanceOk = clearanceM >= minRequiredClearanceM;

  if (!clearanceOk) {
    warnings.push(
      `Clearance insuficiente: ${clearanceM.toFixed(2)} m (mínimo ${(minRequiredClearanceM * 1000).toFixed(0)} mm para ${cfg.protectionSystem} / ${standard}).`,
    );
  }
  if (cfg.installationDropM > 0.6 && cfg.protectionSystem === 'ESFR') {
    warnings.push(
      `Diferença teto–defletor elevada (${(cfg.installationDropM * 1000).toFixed(0)} mm). Para ESFR, verificar limite máximo de distância do defletor ao teto (${standardReference}).`,
    );
  }

  // Pallet & encapsulation warnings
  if (cfg.palletType === 'PLASTICO') {
    warnings.push(`Pallet de plástico eleva a severidade da mercadoria em 1 a 2 classes (${standardReference}) — verificar aumento de densidade ou ESFR de maior K.`);
  }
  if (cfg.encapsulation !== 'NONE') {
    warnings.push(
      `Encapsulamento ${cfg.encapsulation === 'FULL' ? 'COMPLETO' : 'PARCIAL'} detectado — requer acréscimo de densidade e avaliação de In-Rack.`,
    );
  }
  if (cfg.plasticPercent > 15 && !isGroupA) {
    warnings.push(`Percentual de plástico de ${cfg.plasticPercent}% (>15%): considerar reclassificação como ${standard === 'EN12845' ? 'Categoria IV (HHS4)' : 'Plástico Grupo A'}.`);
  }

  // Solid shelves & open-top containers
  const solidShelfNeedsInRack = cfg.shelfType === 'SOLID' && cfg.solidShelfAreaM2 > 1.85;
  if (solidShelfNeedsInRack) {
    warnings.push(
      `Prateleira sólida (${cfg.solidShelfAreaM2.toFixed(1)} m²) bloqueia penetração de água — ${standardReference} exige sprinklers In-Rack e barreiras horizontais.`,
    );
  }
  if (cfg.arrangement === 'OPEN_TOP_CONTAINERS') {
    warnings.push('Contentores abertos no topo (open-top containers) retêm água e podem impedir controle apenas pelo teto — validar In-Rack.');
  }

  // Flues & aisles
  if (cfg.arrangement.includes('RACK') && (!cfg.hasLongitudinalFlue || !cfg.hasTransverseFlue)) {
    warnings.push('Estantes (racks) sem flues longitudinais ou transversais alinhados prejudicam a supressão e podem exigir In-Rack.');
  }
  if (cfg.mainAisleWidthM < (standard === 'EN12845' ? 1.5 : 1.2)) {
    warnings.push(`Corredor principal estreito (${cfg.mainAisleWidthM.toFixed(2)} m) eleva risco de propagação cruzada (${standard}).`);
  }

  // Dry / pre-action restrictions
  if (cfg.pipeSystemType !== 'WET' && cfg.protectionSystem === 'ESFR') {
    warnings.push(`RESTRIÇÃO CRÍTICA (${standard}): Sistemas ESFR não são normalmente admitidos em rede seca/pré-ação — adotar sistema MOLHADO (Wet Pipe).`);
  }
  if (cfg.roofSlopeDeg > 9.46 && cfg.protectionSystem === 'ESFR') {
    warnings.push(`Inclinação do teto (${cfg.roofSlopeDeg.toFixed(1)}° > 9,46°): ESFR exige medidas especiais, forro horizontal ou mudança para CMDA (+30% área).`);
  }
  if (cfg.hasObstructions) {
    warnings.push('Obstruções declaradas: verificar necessidade de sprinklers adicionais sob dutos (>1,2 m), passarelas e mezaninos.');
  }
  if (cfg.specialCommodities.trim()) {
    warnings.push(`Materiais especiais (${cfg.specialCommodities.trim()}): aplicar capítulos específicos / AHJ.`);
  }
  if (standard === 'LPC') {
    warnings.push('LPC Rules: confirmar aplicabilidade dos boletins históricos TB 203 (racks) e TB 221 (mezaninos/prateleiras sólidas) junto à seguradora.');
  }

  // Determine recommended system
  let recommendedSystem: StorageEvaluation['recommendedSystem'] = 'CMDA';
  let recommendedInRack = false;
  if (solidShelfNeedsInRack || cfg.maxStorageHeightM > 12.2 || (isExpandedA && cfg.maxStorageHeightM > 7.6)) {
    recommendedSystem = 'CMDA_IN_RACK';
    recommendedInRack = true;
  } else if (isHighPiled && cfg.pipeSystemType === 'WET' && cfg.roofSlopeDeg <= 9.46 && cfg.ceilingHeightM <= 13.7 && clearanceOk) {
    recommendedSystem = 'ESFR';
  } else if (isHighPiled && cfg.ceilingHeightM <= 10.5) {
    recommendedSystem = 'CMSA';
  }

  // Hose stream allowance & duration (standard-specific baseline)
  const recommendedHoseStreamGpm =
    standard === 'EN12845'
      ? 0 // EN 12845 treats hydrant supplies separately unless required by national annex
      : isExpandedA || cfg.maxStorageHeightM > 9
        ? 500
        : isHighPiled
          ? 250
          : 100;
  const recommendedHoseStreamLmin = Math.round(recommendedHoseStreamGpm * 3.78541);
  const recommendedDurationMin =
    standard === 'EN12845'
      ? 90
      : isExpandedA || cfg.maxStorageHeightM > 9.1
        ? 120
        : isHighPiled
          ? 90
          : 60;

  // Approximate water demand estimate
  const estSpkFlowLmin =
    cfg.protectionSystem === 'ESFR'
      ? cfg.simultaneousHeads * cfg.kFactorMetric * Math.sqrt(Math.max(1.0, cfg.minOperatingPressureBar))
      : cfg.designDensityMmMin * cfg.designAreaM2;
  const estimatedWaterReserveM3 = Number(
    (((estSpkFlowLmin + recommendedHoseStreamLmin) * recommendedDurationMin) / 1000).toFixed(1),
  );

  notes.push(
    `Norma aplicada: ${standardReference}${en12845Category ? ` · Categoria ${en12845Category}` : ''}.`,
    `Cota do defletor: ${sprinklerDeflectorHeightM.toFixed(2)} m (Teto ${cfg.ceilingHeightM.toFixed(2)} m − Δh ${cfg.installationDropM.toFixed(2)} m).`,
    `Clearance efetivo até topo da carga (${cfg.maxStorageHeightM.toFixed(2)} m): ${clearanceM.toFixed(2)} m.`,
    `Estimativa preliminar de demanda (${cfg.protectionSystem}): ~${Math.round(estSpkFlowLmin)} L/min + Hose Stream ${recommendedHoseStreamLmin} L/min × ${recommendedDurationMin} min.`,
  );

  return {
    standardUsed: standard,
    standardReference,
    en12845Category,
    extrapolationBlocked,
    isHighPiled,
    classificationLabel: isHighPiled
      ? standard === 'EN12845'
        ? `HHS — Categoria ${en12845Category} (>${lowPiledLimitM.toFixed(1)} m)`
        : `HIGH-PILED STORAGE (>${lowPiledLimitM.toFixed(1)} m)`
      : `LOW-PILED STORAGE (≤${lowPiledLimitM.toFixed(1)} m)`,
    sprinklerDeflectorHeightM,
    clearanceM,
    minRequiredClearanceM,
    clearanceOk,
    recommendedSystem,
    recommendedInRack,
    recommendedHoseStreamGpm,
    recommendedHoseStreamLmin,
    recommendedDurationMin,
    estimatedWaterReserveM3,
    warnings,
    notes,
  };
}
