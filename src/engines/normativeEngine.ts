import type {
  ComplianceCheckItem,
  ComplianceIndicator,
  NormativeRequirement,
  SygmaProjectModel,
  TrafficLightState,
} from '../types/projectModel';
import { HAZARD_DESIGN_CRITERIA } from './catalog';
import { computeFluidDeliveryTime, findDisconnectedComponents } from './hydraulicEngine';
import { detectInterferences } from './interferenceEngine';
import { analyzePumpAndSupply } from './pumpAndReservoir';
import { analyzeRemoteArea, analyzeZoneCoverage } from './sprinklerLayout';
import { evaluateStorageProtection } from './storageEngine';
import { barToMeterH2O } from './units';
import { getNormativeEditionLabel, NORMATIVE_LIBRARY } from './normativeLibrary';
import { evaluateNfpa13Requirements } from './standards/nfpa13_2019';
import { evaluateNbr10897Requirements } from './standards/nbr10897_2020';
import { evaluateEn12845Requirements } from './standards/en12845_2015';
import { evaluateLpcRequirements } from './standards/lpcRules';

function mapReqToCheck(req: NormativeRequirement): ComplianceCheckItem {
  return {
    id: req.id,
    standard: req.standard,
    edition: req.edition,
    reference: `${req.section}${req.tableOrFigure ? ` · ${req.tableOrFigure}` : ''}`,
    category: 'NORMATIVA',
    rule: req.parameter,
    parameter: req.parameter,
    measuredValue: req.evidence,
    targetValue: req.valueOrRange,
    status: req.result,
    evidence: `${req.conditions} — Exceções: ${req.exceptions}`,
    tableOrFigure: req.tableOrFigure,
    conditions: req.conditions,
    unit: req.unit,
    method: req.method,
    exceptions: req.exceptions,
  };
}

/**
 * Returns traceable normative requirements strictly from the active standard module
 * (NO cross-mixing between NFPA 13:2019, ABNT NBR 10897:2020, EN 12845:2015, LPC Rules).
 */
export function getStandardSpecificRequirements(project: SygmaProjectModel): NormativeRequirement[] {
  const std = project.metadata.standard;
  if (std === 'NFPA13') return evaluateNfpa13Requirements(project);
  if (std === 'NBR10897') return evaluateNbr10897Requirements(project);
  if (std === 'EN12845') return evaluateEn12845Requirements(project);
  if (std === 'LPC') return evaluateLpcRequirements(project);
  return [];
}

export function runNormativeAudit(project: SygmaProjectModel): ComplianceCheckItem[] {
  const std = project.metadata.standard;
  const edition = getNormativeEditionLabel(std);
  const stdEntry = NORMATIVE_LIBRARY[std];
  const items: ComplianceCheckItem[] = [];
  const res = project.hydraulicResults;

  // 1. Mathematical checks
  if (!res || !project.hydraulicResultsValid) {
    items.push({
      id: 'MAT-01',
      standard: std,
      edition,
      reference: 'Controlo interno de integridade',
      category: 'MATEMATICA',
      rule: 'Validade e atualização do cálculo hidráulico',
      parameter: 'Estado do solver',
      measuredValue: res ? 'Desatualizado (modelo alterado)' : 'Não executado',
      targetValue: 'Atualizado e convergido',
      status: 'PENDENTE',
      evidence: 'O modelo sofreu alterações ou ainda não foi executado o cálculo hidráulico.',
    });
  } else {
    const mathOk = res.converged && res.maxMassResidualLmin < 0.06;
    items.push({
      id: 'MAT-01',
      standard: std,
      edition,
      reference: 'Balanço de massa (continuidade) e fecho de energia',
      category: 'MATEMATICA',
      rule: 'Convergência numérica e conservação de massa nos nós',
      parameter: 'Resíduo máx. de caudal',
      measuredValue: `${res.maxMassResidualLmin.toFixed(4)} L/min (${res.iterations} iter. · ΔE=${res.maxEnergyResidualM.toExponential(2)} m)`,
      targetValue: '< 0.06 L/min (convergido)',
      status: mathOk ? 'CONFORME' : 'NAO_CONFORME',
      evidence: res.converged
        ? `Solver ${res.engineVersion} convergiu.${res.pumpCoupled ? ' Curva real H(Q) da bomba acoplada.' : ''}`
        : 'BLOQUEIO: Solver NÃO convergiu — resultado não pode ser aprovado.',
    });

    items.push({
      id: 'MAT-02',
      standard: std,
      edition,
      reference: 'Continuidade topológica da rede',
      category: 'MATEMATICA',
      rule: 'Ausência de nós hidráulicos desconectados',
      parameter: 'Nós isolados',
      measuredValue: `${res.disconnectedNodeIds.length} nós`,
      targetValue: '0 nós isolados',
      status: res.disconnectedNodeIds.length === 0 ? 'CONFORME' : 'NAO_CONFORME',
      evidence:
        res.disconnectedNodeIds.length === 0
          ? 'Todos os nós encontram caminho até à alimentação.'
          : `Nós isolados: ${res.disconnectedNodeIds.join(', ')}.`,
    });

    // Pressure limits using ACTIVE standard default/configured thresholds
    const minPReq = project.metadata.minSprinklerPressureBar;
    const minPStatus = res.minSprinklerPressureBar >= minPReq ? 'CONFORME' : 'NAO_CONFORME';
    items.push({
      id: 'NORM-01',
      standard: std,
      edition,
      reference:
        std === 'EN12845'
          ? 'EN 12845:2015 §13.3.1'
          : std === 'NBR10897'
            ? 'ABNT NBR 10897:2020 §9.4.4.1'
            : std === 'NFPA13'
              ? 'NFPA 13:2019 §27.2.4.1.1'
              : 'Pressão mínima de operação',
      category: 'NORMATIVA',
      rule: 'Pressão mínima no sprinkler mais desfavorável',
      parameter: 'Pressão residual mínima',
      measuredValue: `${res.minSprinklerPressureBar.toFixed(2)} bar`,
      targetValue: `≥ ${minPReq.toFixed(2)} bar`,
      status: minPStatus,
      evidence: `Nó crítico: ${res.nodeResults[res.mostRemoteNodeId]?.tag ?? res.mostRemoteNodeId}.`,
      remediationHint:
        minPStatus === 'NAO_CONFORME'
          ? 'Aumentar a altura manométrica da bomba ou otimizar diâmetros nos distribuidores/ramais.'
          : undefined,
      remediationAction:
        minPStatus === 'NAO_CONFORME'
          ? {
              type: 'SET_PUMP_HEAD',
              value: Math.ceil(barToMeterH2O(res.sourcePressureRequiredBar + 0.3)),
              label: `Ajustar bomba para ${Math.ceil(barToMeterH2O(res.sourcePressureRequiredBar + 0.3))} m.c.a.`,
            }
          : undefined,
    });

    const maxPTarget = stdEntry.defaultLimits.maxSprinklerPressureBar;
    items.push({
      id: 'NORM-02',
      standard: std,
      edition,
      reference: `${stdEntry.shortName} — limite máximo de sobrepressão`,
      category: 'NORMATIVA',
      rule: 'Pressão máxima admissível no sprinkler',
      parameter: 'Pressão máxima nos bicos',
      measuredValue: `${res.maxSprinklerPressureBar.toFixed(2)} bar`,
      targetValue: `≤ ${maxPTarget.toFixed(2)} bar`,
      status: res.maxSprinklerPressureBar <= maxPTarget ? 'CONFORME' : 'NAO_CONFORME',
      evidence: 'Avaliação da pressão residual máxima em todos os sprinklers ativos.',
    });

    const maxVel = project.metadata.maxVelocityMs;
    const velOk = res.maxVelocityMs <= maxVel;
    const worstPipe = Object.values(res.pipeResults).sort((a, b) => b.velocityMs - a.velocityMs)[0];
    items.push({
      id: 'NORM-03',
      standard: std,
      edition,
      reference:
        std === 'EN12845'
          ? 'EN 12845:2015 §13.2.2'
          : `${stdEntry.shortName} — critério de velocidade`,
      category: 'NORMATIVA',
      rule: 'Velocidade máxima em tubagens da rede',
      parameter: 'Velocidade máxima',
      measuredValue: `${res.maxVelocityMs.toFixed(2)} m/s`,
      targetValue: `≤ ${maxVel.toFixed(2)} m/s`,
      status: velOk ? 'CONFORME' : 'NAO_CONFORME',
      evidence: worstPipe
        ? `Trecho crítico: ${worstPipe.tag} (${worstPipe.flowLmin.toFixed(1)} L/min, DN int. ${worstPipe.internalDiameterMm.toFixed(1)} mm).`
        : 'Sem trechos ativos.',
      remediationHint: !velOk ? 'Aumentar o diâmetro nominal nos trechos com velocidade elevada.' : undefined,
      remediationAction:
        !velOk && worstPipe
          ? {
              type: 'UPGRADE_PIPE_DN',
              targetId: worstPipe.pipeId,
              label: `Subir diâmetro do trecho ${worstPipe.tag}`,
            }
          : undefined,
    });

    // Pump & Reservoir check — attributed strictly to the ACTIVE standard (NO forced NFPA 20 injection into EN12845/NBR10897!)
    const pumpRefStd = std === 'NFPA13' ? 'NFPA20' : std;
    const pumpRefEdition = std === 'NFPA13'
      ? getNormativeEditionLabel('NFPA20')
      : edition;
    const pumpRefLabel =
      std === 'EN12845'
        ? 'EN 12845:2015 §10 (Fontes de Água e Bombas)'
        : std === 'NBR10897'
          ? 'ABNT NBR 10897:2020 (Abastecimento e Bombas)'
          : std === 'LPC'
            ? 'LPC Rules TB 215 (Histórico — seguradora)'
            : 'Curva de bomba e reserva de água';

    const pumpAnalysis = analyzePumpAndSupply(
      project.pump,
      project.reservoir,
      res.totalDemandLmin,
      barToMeterH2O(res.sourcePressureRequiredBar),
      Math.max(0, (project.floors[project.floors.length - 1]?.elevation ?? 0) - project.reservoir.waterLevelM),
      {
        fluidTempC: project.metadata.fluidTempC ?? 20,
        altitudeM: project.metadata.altitudeM ?? 0,
        suctionPipeDnMm: project.pumpRoom?.suctionDiameterMm,
        suctionLengthM: project.pumpRoom?.suctionLengthM,
        suctionLiftM: project.pumpRoom?.suctionType === 'NEGATIVE_LIFT' ? project.pumpRoom.suctionLiftM : undefined,
      }
    );

    items.push({
      id: 'NORM-04',
      standard: pumpRefStd,
      edition: pumpRefEdition,
      reference: pumpRefLabel,
      category: 'NORMATIVA',
      rule: 'Capacidade do reservatório para autonomia mínima',
      parameter: 'Volume útil vs. requerido',
      measuredValue: `${project.reservoir.usableVolumeM3.toFixed(1)} m³`,
      targetValue: `≥ ${pumpAnalysis.reservoirRequiredM3.toFixed(1)} m³ (${project.reservoir.durationRequiredMin} min)`,
      status: project.reservoir.usableVolumeM3 >= pumpAnalysis.reservoirRequiredM3 ? 'CONFORME' : 'NAO_CONFORME',
      evidence: `Autonomia calculada: ${pumpAnalysis.reservoirAutonomyMin.toFixed(0)} min à procura total de ${res.totalDemandLmin.toFixed(0)} L/min.`,
      remediationAction:
        project.reservoir.usableVolumeM3 < pumpAnalysis.reservoirRequiredM3
          ? {
              type: 'INCREASE_RESERVOIR',
              value: Math.ceil(pumpAnalysis.reservoirRequiredM3 * 1.1),
              label: `Ajustar reservatório para ${Math.ceil(pumpAnalysis.reservoirRequiredM3 * 1.1)} m³`,
            }
          : undefined,
    });

    items.push({
      id: 'NORM-NPSH',
      standard: pumpRefStd,
      edition: pumpRefEdition,
      reference: `${pumpRefLabel} — cavitação a 150%`,
      category: 'NORMATIVA',
      rule: 'Margem NPSH disponível (T/altitude/sucção 150%) acima do requerido',
      parameter: 'NPSHa / NPSHr',
      measuredValue: `${pumpAnalysis.npshAvailableM.toFixed(2)} m / ${project.pump.npshRequiredM.toFixed(2)} m`,
      targetValue: 'Margem ≥ 0.50 m',
      status: pumpAnalysis.npshOk ? 'CONFORME' : 'NAO_CONFORME',
      evidence: `T=${pumpAnalysis.npshFluidTempC}°C, alt=${pumpAnalysis.npshAltitudeM} m, hf_suc(150%)=${pumpAnalysis.suctionLossAt150M.toFixed(2)} m, margem=${pumpAnalysis.npshMarginM.toFixed(2)} m.`,
    });

    if (pumpAnalysis.curveExtrapolated || res.pumpCurveExtrapolated) {
      items.push({
        id: 'NORM-PUMP-EXT',
        standard: pumpRefStd,
        edition: pumpRefEdition,
        reference: 'Envelope certificado da curva H(Q)',
        category: 'NORMATIVA',
        rule: 'Operação dentro da faixa da curva do fabricante (sem extrapolação)',
        parameter: 'Faixa Q da curva H(Q)',
        measuredValue: `Q=${(res.pumpOperatingFlowLmin ?? pumpAnalysis.dutyFlowLmin).toFixed(0)} L/min [EXTRAPOLADO]`,
        targetValue: 'Dentro dos pontos fornecidos',
        status: 'NAO_CONFORME',
        evidence: 'Curva da bomba extrapolada/limitada fora da faixa nominal ou CSV importado.',
      });
    }

    const fdt = computeFluidDeliveryTime(project);
    if (fdt.applicable) {
      items.push({
        id: 'NORM-FDT',
        standard: std,
        edition,
        reference: `${stdEntry.shortName} — tempo de chegada da água (ESTIMATIVA ANALÍTICA)`,
        category: 'NORMATIVA',
        rule: 'Tempo estimado de descarga (Fluid Delivery Time — não certificado UL/FM)',
        parameter: 'FDT estimado',
        measuredValue: `${fdt.tripTimeSec.toFixed(1)} s (${fdt.totalPipeVolumeL.toFixed(0)} L)`,
        targetValue: `≤ ${fdt.limitSec} s (validar com software UL/FM)`,
        status: fdt.passed ? 'REVISAO_PROFISSIONAL' : 'NAO_CONFORME',
        evidence: fdt.note,
      });
    }
  }

  // 1a. Append strict standard-specific traceable requirements
  for (const req of getStandardSpecificRequirements(project)) {
    // Avoid duplicating identical min-pressure check if already present under exact semantics
    if (items.some((it) => it.id === req.id)) continue;
    items.push(mapReqToCheck(req));
  }

  // 1b. Remote Calculation Area & sloped roof validation per floor
  for (const fl of project.floors) {
    const hasZonesOrSpk = project.zones.some((z) => z.floorId === fl.id) || project.sprinklers.some((s) => s.floorId === fl.id);
    if (!hasZonesOrSpk) continue;
    const ra = analyzeRemoteArea(project, fl.id);
    items.push({
      id: `GEO-REM-${fl.code}`,
      standard: std,
      edition,
      reference:
        ra.slopeFactorApplied > 1
          ? `${stdEntry.shortName} — Área remota (+30% inclinação > 9.46°)`
          : 'Área remota de cálculo hidráulico',
      category: 'GEOMETRICA',
      rule: `Dimensão da área remota no piso ${fl.code}`,
      parameter: 'Área remota vs. exigida',
      measuredValue: ra.hasDrawnPolygon
        ? `${ra.drawnAreaM2.toFixed(1)} m² desenhada (${ra.sprinklersInsidePolygon} SPK)`
        : `${ra.effectiveActiveAreaM2.toFixed(1)} m² ativa (${ra.activeSprinklerCount} SPK)`,
      targetValue: `≥ ${ra.requiredAreaM2.toFixed(1)} m²${ra.slopeFactorApplied > 1 ? ' (+30% incl.)' : ''}`,
      status: ra.status === 'OK' ? 'CONFORME' : ra.status === 'NAO_DEFINIDA' ? 'PENDENTE' : 'NAO_CONFORME',
      evidence: ra.warnings.length > 0 ? ra.warnings.join(' ') : 'Dimensão da área remota compatível com o projeto.',
      remediationHint: ra.status === 'INSUFICIENTE' ? 'Aumente o retângulo da área remota no CAD ou ative mais sprinklers.' : undefined,
    });
  }

  // 2. Geometric coverage checks per zone
  for (const zone of project.zones) {
    const cov = analyzeZoneCoverage(zone, project.sprinklers);
    const criteria = HAZARD_DESIGN_CRITERIA[zone.hazardClass];
    items.push({
      id: `GEO-COV-${zone.id.slice(-4)}`,
      standard: std,
      edition,
      reference: criteria.reference,
      category: 'GEOMETRICA',
      rule: `Espaçamento e cobertura no compartimento "${zone.name}"`,
      parameter: 'Cobertura / Espaçamento máx.',
      measuredValue: `${cov.sprinklerCount} SPK · ${cov.coverageRatioPct.toFixed(0)}% · S_máx=${cov.maxSpacingFoundM.toFixed(2)} m`,
      targetValue: `≥ 92% · S ≤ ${criteria.maxSpacingM.toFixed(1)} m · Parede ≤ ${criteria.maxWallDistM.toFixed(2)} m`,
      status:
        cov.sprinklerCount === 0 || cov.excessiveSpacingPairs.length > 0 || cov.wallDistViolations.length > 0
          ? 'NAO_CONFORME'
          : 'CONFORME',
      evidence: `${cov.excessiveSpacingPairs.length} par(es) acima do espaçamento; ${cov.wallDistViolations.length} bico(s) longe da parede; ${cov.tooClosePairs.length} par(es) muito próximos.`,
    });
  }

  // 3. Storage check (standard-aware — never extrapolates LH/OH/EH to HHS)
  if (project.storageConfig?.enabled) {
    const stEval = evaluateStorageProtection(project.storageConfig, std);
    items.push({
      id: 'STOR-01',
      standard: std,
      edition,
      reference: stEval.standardReference,
      category: 'NORMATIVA',
      rule: 'Armazenagem em racks — clearance, categoria e bloqueio de extrapolação',
      parameter: stEval.classificationLabel,
      measuredValue: `h=${project.storageConfig.maxStorageHeightM.toFixed(1)} m · clearance=${stEval.clearanceM.toFixed(2)} m`,
      targetValue: `Clearance ≥ ${stEval.minRequiredClearanceM.toFixed(2)} m · Sistema ${stEval.recommendedSystem}`,
      status: !stEval.clearanceOk ? 'NAO_CONFORME' : stEval.extrapolationBlocked ? 'REVISAO_PROFISSIONAL' : 'CONFORME',
      evidence: stEval.warnings.slice(0, 2).join(' ') || stEval.notes[0],
    });
  }

  // 4. Geometric clash check
  const clashes = detectInterferences(project);
  const criticalClashes = clashes.filter((c) => c.severity === 'CRITICA');
  items.push({
    id: 'GEO-CLASH-01',
    standard: std,
    edition,
    reference: 'Coordenação geométrica 3D / BIM',
    category: 'GEOMETRICA',
    rule: 'Ausência de interferências físicas entre tubagens e estrutura',
    parameter: 'Colisões críticas',
    measuredValue: `${criticalClashes.length} crítica(s) / ${clashes.length} total`,
    targetValue: '0 interferências críticas',
    status: criticalClashes.length === 0 ? 'CONFORME' : 'NAO_CONFORME',
    evidence:
      criticalClashes.length === 0
        ? 'Nenhuma interseção física detectada entre tubagens e elementos estruturais.'
        : `Colisões em: ${criticalClashes.slice(0, 4).map((c) => `${c.pipeTag}↔${c.elementName}`).join(', ')}.`,
  });

  // 5. Mandatory Professional Review disclaimer check
  items.push({
    id: 'PROF-01',
    standard: std,
    edition,
    reference: 'Responsabilidade técnica / Autoridade competente (AHJ)',
    category: 'PROFISSIONAL',
    rule: 'Revisão e assinatura por engenheiro responsável habilitado',
    parameter: 'Validação legal',
    measuredValue: project.metadata.engineerLicense ? `Resp.: ${project.metadata.engineerName} (${project.metadata.engineerLicense})` : 'Pendente',
    targetValue: 'Revisão profissional formal antes de obra',
    status: 'REVISAO_PROFISSIONAL',
    evidence:
      'A auditoria automática não constitui certificação de conformidade legal. Edições normativas, anexos nacionais e exigências da autoridade competente devem ser verificados pelo projetista.',
  });

  return items;
}

function resolveState(failed: number, pendingOrReview: number, applicable: boolean, hasData: boolean): TrafficLightState {
  if (!applicable) return 'CINZA';
  if (failed > 0) return 'VERMELHO';
  if (!hasData || pendingOrReview > 0) return 'AMARELO';
  return 'VERDE';
}

/**
 * Painel Final de Conformidade — 10 separate domain indicators (NO single misleading global %).
 * Traffic light: VERDE (ok) | AMARELO (pendente/revisão) | VERMELHO (falha bloqueante) | CINZA (não aplicável).
 */
export function buildCompliancePanel(project: SygmaProjectModel): ComplianceIndicator[] {
  const checks = runNormativeAudit(project);
  const res = project.hydraulicResults;
  const conn = findDisconnectedComponents(project);
  const clashes = detectInterferences(project);
  const criticalClashes = clashes.filter((c) => c.severity === 'CRITICA');
  const validHyd = Boolean(res && project.hydraulicResultsValid);

  const pick = (ids: string[]) => checks.filter((c) => ids.some((prefix) => c.id.startsWith(prefix)));
  const count = (list: ComplianceCheckItem[]) => ({
    failed: list.filter((c) => c.status === 'NAO_CONFORME').length,
    pending: list.filter((c) => c.status === 'PENDENTE' || c.status === 'REVISAO_PROFISSIONAL').length,
    blockers: list.filter((c) => c.status === 'NAO_CONFORME').map((c) => `${c.id}: ${c.rule}`),
  });

  const geoList = pick(['GEO-']);
  const geoC = count(geoList);

  const hydChecks = pick(['NORM-01', 'NORM-02', 'NORM-03']);
  const hydC = count(hydChecks);

  const mathList = pick(['MAT-']);
  const mathC = count(mathList);

  const stdList = checks.filter(
    (c) =>
      c.category === 'NORMATIVA' &&
      !c.id.startsWith('NORM-04') &&
      !c.id.startsWith('NORM-NPSH') &&
      !c.id.startsWith('NORM-PUMP-EXT') &&
      !c.id.startsWith('STOR-')
  );
  const stdC = count(stdList);

  const hasSupply = project.nodes.some((n) => n.nodeType === 'SOURCE' || n.nodeType === 'RESERVOIR');
  const pumpChecks = pick(['NORM-NPSH', 'NORM-PUMP-EXT']);
  const pumpC = count(pumpChecks);

  const resChecks = pick(['NORM-04']);
  const resC = count(resChecks);

  const storageOn = Boolean(project.storageConfig?.enabled);
  const storChecks = pick(['STOR-']);
  const storC = count(storChecks);

  const has3dGeo = project.pipes.length > 0 || project.sprinklers.length > 0;
  const docReady = Boolean(project.metadata.engineerName && project.metadata.engineerLicense && project.metadata.client);

  return [
    {
      domain: 'INTEGRIDADE_GEOMETRICA',
      label: 'Integridade Geométrica',
      state: resolveState(geoC.failed + (conn.orphanSprinklers.length > 0 ? 1 : 0), geoC.pending, true, project.zones.length > 0),
      summary: `${conn.orphanSprinklers.length} bico(s) órfão(s) · ${criticalClashes.length} colisão(ões) crítica(s)`,
      blockers: [...geoC.blockers, ...(conn.orphanSprinklers.length > 0 ? [`${conn.orphanSprinklers.length} sprinkler(s) desconectado(s)`] : [])],
      checkedCount: geoList.length,
      failedCount: geoC.failed,
    },
    {
      domain: 'INTEGRIDADE_HIDRAULICA',
      label: 'Integridade Hidráulica',
      state: resolveState(hydC.failed + (conn.disconnectedNodes.length > 0 ? 1 : 0), hydC.pending, true, validHyd),
      summary: validHyd && res ? `Pmin=${res.minSprinklerPressureBar.toFixed(2)} bar · Vmáx=${res.maxVelocityMs.toFixed(2)} m/s` : 'Aguardando cálculo hidráulico válido',
      blockers: hydC.blockers,
      checkedCount: hydChecks.length,
      failedCount: hydC.failed,
    },
    {
      domain: 'CONVERGENCIA_MATEMATICA',
      label: 'Convergência Matemática',
      state: resolveState(mathC.failed, mathC.pending, true, validHyd),
      summary: validHyd && res ? `${res.converged ? 'Convergido' : 'NÃO convergido'} · Resíduo ${res.maxMassResidualLmin.toFixed(4)} L/min` : 'Cálculo não executado',
      blockers: mathC.blockers,
      checkedCount: mathList.length,
      failedCount: mathC.failed,
    },
    {
      domain: 'ATENDIMENTO_NORMATIVO',
      label: `Atendimento Normativo (${NORMATIVE_LIBRARY[project.metadata.standard].shortName})`,
      state: resolveState(stdC.failed, stdC.pending, true, stdList.length > 0),
      summary: `${stdList.length} requisito(s) rastreável(is) · ${stdC.failed} falha(s)`,
      blockers: stdC.blockers,
      checkedCount: stdList.length,
      failedCount: stdC.failed,
    },
    {
      domain: 'ABASTECIMENTO',
      label: 'Abastecimento',
      state: resolveState(hasSupply ? 0 : 1, validHyd ? 0 : 1, true, hasSupply),
      summary: hasSupply ? `${conn.sourceCount} fonte(s) conectada(s) ao modelo` : 'Nenhuma fonte/reservatório definido no grafo',
      blockers: hasSupply ? [] : ['Defina ao menos 1 nó SOURCE ou RESERVOIR conectado à rede'],
      checkedCount: 1,
      failedCount: hasSupply ? 0 : 1,
    },
    {
      domain: 'BOMBAS',
      label: 'Bombas e NPSH (150%)',
      state: resolveState(pumpC.failed, validHyd ? pumpC.pending : 1, true, validHyd),
      summary: validHyd && res
        ? `Curva ${res.pumpCoupled ? 'acoplada' : 'fixa'} · ${res.pumpCurveExtrapolated ? 'EXTRAPOLADA' : 'na faixa'}`
        : 'Validar após cálculo hidráulico',
      blockers: pumpC.blockers,
      checkedCount: pumpChecks.length,
      failedCount: pumpC.failed,
    },
    {
      domain: 'RESERVATORIOS',
      label: 'Reservatórios e Autonomia',
      state: resolveState(resC.failed, validHyd ? resC.pending : 1, true, validHyd),
      summary: `${project.reservoir.usableVolumeM3.toFixed(1)} m³ (${project.reservoir.durationRequiredMin} min req.)`,
      blockers: resC.blockers,
      checkedCount: resChecks.length,
      failedCount: resC.failed,
    },
    {
      domain: 'ARMAZENAGEM',
      label: 'Armazenagem / Racks (HHS)',
      state: resolveState(storC.failed, storC.pending, storageOn, storageOn),
      summary: storageOn ? `Configurado (${project.storageConfig?.commodityClass})` : 'Não aplicável (sem racks ativos)',
      blockers: storC.blockers,
      checkedCount: storChecks.length,
      failedCount: storC.failed,
    },
    {
      domain: 'BIM',
      label: 'Coordenação BIM / 3D',
      state: resolveState(criticalClashes.length > 0 ? 1 : 0, clashes.length > criticalClashes.length ? 1 : 0, true, has3dGeo),
      summary: `${criticalClashes.length} crítica(s) · ${clashes.length} total · IFC2x3/IFC4`,
      blockers: criticalClashes.length > 0 ? [`${criticalClashes.length} interferência(s) física(s) crítica(s) ativa(s)`] : [],
      checkedCount: 1,
      failedCount: criticalClashes.length > 0 ? 1 : 0,
    },
    {
      domain: 'DOCUMENTACAO',
      label: 'Documentação e ART/AHJ',
      state: docReady ? 'AMARELO' : 'VERMELHO',
      summary: docReady ? `Resp.: ${project.metadata.engineerName} (exige assinatura/AHJ)` : 'Faltam dados de responsável técnico/cliente',
      blockers: docReady ? [] : ['Preencha Nome, Registro Profissional e Cliente na ficha do projeto'],
      checkedCount: 1,
      failedCount: docReady ? 0 : 1,
    },
  ];
}
