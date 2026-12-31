import type { ComplianceCheckItem, NormativeStandardId, SygmaProjectModel } from '../types/projectModel';
import { HAZARD_DESIGN_CRITERIA } from './catalog';
import { computeFluidDeliveryTime } from './hydraulicEngine';
import { detectInterferences } from './interferenceEngine';
import { analyzePumpAndSupply } from './pumpAndReservoir';
import { analyzeRemoteArea, analyzeZoneCoverage } from './sprinklerLayout';
import { barToMeterH2O } from './units';

const STANDARD_EDITIONS: Record<NormativeStandardId, string> = {
  NFPA13: 'Referência indicativa (NFPA 13 — edição configurável)',
  NFPA20: 'Referência indicativa (NFPA 20 — edição configurável)',
  NBR10897: 'Referência indicativa (ABNT NBR 10897 — edição configurável)',
  EN12845: 'Referência indicativa (EN 12845 — edição configurável)',
  UNI10779: 'Referência indicativa (UNI 10779 — redes de hidrantes)',
  CUSTOM: 'Critério personalizado definido pelo projetista',
};

export function runNormativeAudit(project: SygmaProjectModel): ComplianceCheckItem[] {
  const std = project.metadata.standard;
  const edition = STANDARD_EDITIONS[std];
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
    items.push({
      id: 'MAT-01',
      standard: std,
      edition,
      reference: 'Balanço de massa (continuidade)',
      category: 'MATEMATICA',
      rule: 'Convergência numérica e conservação de massa nos nós',
      parameter: 'Resíduo máx. de caudal',
      measuredValue: `${res.maxMassResidualLmin.toFixed(4)} L/min (${res.iterations} iter.)`,
      targetValue: '< 0.06 L/min (convergido)',
      status: res.converged && res.maxMassResidualLmin < 0.06 ? 'CONFORME' : 'NAO_CONFORME',
      evidence: res.converged ? `Solver ${res.engineVersion} convergiu.` : 'Solver não convergiu.',
    });

    items.push({
      id: 'MAT-02',
      standard: std,
      edition,
      reference: 'Continuidade da rede',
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

    // Pressure limits
    const minPReq = project.metadata.minSprinklerPressureBar;
    const minPStatus = res.minSprinklerPressureBar >= minPReq ? 'CONFORME' : 'NAO_CONFORME';
    items.push({
      id: 'NORM-01',
      standard: std,
      edition,
      reference: std === 'EN12845' ? 'Critério de pressão mínima no sprinkler' : 'Pressão mínima de descarga (0.5 bar / 7 psi mín. usual)',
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

    items.push({
      id: 'NORM-02',
      standard: std,
      edition,
      reference: 'Limite de sobrepressão nos bicos',
      category: 'NORMATIVA',
      rule: 'Pressão máxima admissível no sprinkler',
      parameter: 'Pressão máxima nos bicos',
      measuredValue: `${res.maxSprinklerPressureBar.toFixed(2)} bar`,
      targetValue: '≤ 12.10 bar (175 psi típico)',
      status: res.maxSprinklerPressureBar <= 12.1 ? 'CONFORME' : 'NAO_CONFORME',
      evidence: 'Avaliação da pressão residual máxima em todos os sprinklers ativos.',
    });

    const maxVel = project.metadata.maxVelocityMs;
    const velOk = res.maxVelocityMs <= maxVel;
    const worstPipe = Object.values(res.pipeResults).sort((a, b) => b.velocityMs - a.velocityMs)[0];
    items.push({
      id: 'NORM-03',
      standard: std,
      edition,
      reference: std === 'EN12845' ? 'Critério de velocidade em condutas' : 'Boa prática de velocidade (limitação de perdas e golpe de aríete)',
      category: 'NORMATIVA',
      rule: 'Velocidade máxima em tubagens da rede',
      parameter: 'Velocidade máxima',
      measuredValue: `${res.maxVelocityMs.toFixed(2)} m/s`,
      targetValue: `≤ ${maxVel.toFixed(2)} m/s`,
      status: velOk ? 'CONFORME' : 'NAO_CONFORME',
      evidence: worstPipe ? `Trecho crítico: ${worstPipe.tag} (${worstPipe.flowLmin.toFixed(1)} L/min, DN int. ${worstPipe.internalDiameterMm.toFixed(1)} mm).` : 'Sem trechos ativos.',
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

    // Pump & Reservoir check
    const pumpAnalysis = analyzePumpAndSupply(
      project.pump,
      project.reservoir,
      res.totalDemandLmin,
      barToMeterH2O(res.sourcePressureRequiredBar),
      Math.max(0, (project.floors[project.floors.length - 1]?.elevation ?? 0) - project.reservoir.waterLevelM)
    );

    items.push({
      id: 'NORM-04',
      standard: 'NFPA20',
      edition: STANDARD_EDITIONS.NFPA20,
      reference: 'Curva de bomba e reserva de água',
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
      standard: 'NFPA20',
      edition: STANDARD_EDITIONS.NFPA20,
      reference: 'Verificação de cavitação (NPSHa vs. NPSHr)',
      category: 'NORMATIVA',
      rule: 'Margem NPSH disponível acima do requerido pela bomba',
      parameter: 'NPSHa / NPSHr',
      measuredValue: `${pumpAnalysis.npshAvailableM.toFixed(2)} m / ${project.pump.npshRequiredM.toFixed(2)} m`,
      targetValue: 'Margem ≥ 0.50 m',
      status: pumpAnalysis.npshOk ? 'CONFORME' : 'NAO_CONFORME',
      evidence: `Margem líquida estimada: ${pumpAnalysis.npshMarginM.toFixed(2)} m (água a 20°C).`,
    });

    const fdt = computeFluidDeliveryTime(project);
    if (fdt.applicable) {
      items.push({
        id: 'NORM-FDT',
        standard: std,
        edition,
        reference: 'Tempo de chegada da água (Dry / Preaction)',
        category: 'NORMATIVA',
        rule: 'Tempo estimado de descarga (Fluid Delivery Time)',
        parameter: 'FDT estimado',
        measuredValue: `${fdt.tripTimeSec.toFixed(1)} s (${fdt.totalPipeVolumeL.toFixed(0)} L)`,
        targetValue: `≤ ${fdt.limitSec} s`,
        status: fdt.passed ? 'CONFORME' : 'NAO_CONFORME',
        evidence: fdt.note,
      });
    }
  }

  // 1b. Remote Calculation Area & sloped roof (+30% NFPA 13) validation per floor
  for (const fl of project.floors) {
    const hasZonesOrSpk = project.zones.some((z) => z.floorId === fl.id) || project.sprinklers.some((s) => s.floorId === fl.id);
    if (!hasZonesOrSpk) continue;
    const ra = analyzeRemoteArea(project, fl.id);
    items.push({
      id: `GEO-REM-${fl.code}`,
      standard: std,
      edition,
      reference: ra.slopeFactorApplied > 1 ? 'NFPA 13 — Área remota (+30% inclinação > 9.46°)' : 'Área remota de cálculo hidráulico',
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

  // 3. Geometric clash check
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

  // 4. Mandatory Professional Review disclaimer check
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
