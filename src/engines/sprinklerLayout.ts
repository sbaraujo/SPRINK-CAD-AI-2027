import type {
  ArchitecturalElement,
  BuildingFloor,
  CompartmentZone,
  Point2D,
  SprinklerHead,
  SprinklerOrientation,
  SygmaProjectModel,
} from '../types/projectModel';
import { HAZARD_DESIGN_CRITERIA, SPRINKLER_CATALOG } from './catalog';
import {
  createId,
  dist2D,
  distancePointToPolygonEdges,
  pointInPolygon,
  pointToSegmentDistance,
  polygonArea,
  polygonBounds,
} from './geometry';

export interface AutoLayoutOptions {
  orientation: SprinklerOrientation;
  kFactorMetric?: number;
  offsetFromCeilingM?: number;
  avoidBeams?: boolean;
  beamClearanceM?: number;
  existingCountOffset?: number;
  floorRoof?: Pick<BuildingFloor, 'roofType' | 'roofSlopeDeg' | 'roofRidgeAxis'>;
}

/**
 * Computes absolute ceiling elevation z(x, y) in meters considering roof slope:
 * - FLAT: uniform floorElevation + ceilingHeight
 * - SINGLE_SLOPE (1 água): rises linearly from low eave to high eave across Y (axis='X') or X (axis='Y')
 * - GABLE (2 águas): rises symmetrically from both eaves to central ridge along chosen axis
 */
export function computeCeilingElevationAt(
  floorElevation: number,
  ceilingHeight: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  x: number,
  y: number,
  roof?: Pick<BuildingFloor, 'roofType' | 'roofSlopeDeg' | 'roofRidgeAxis'>
): number {
  const baseZ = floorElevation + ceilingHeight;
  const slopeDeg = Math.max(0, Math.min(45, roof?.roofSlopeDeg ?? 0));
  const roofType = roof?.roofType ?? (slopeDeg > 0.1 ? 'SINGLE_SLOPE' : 'FLAT');
  if (roofType === 'FLAT' || slopeDeg <= 0.1) return baseZ;

  const tanTheta = Math.tan((slopeDeg * Math.PI) / 180);
  const axis = roof?.roofRidgeAxis ?? 'X';
  if (roofType === 'SINGLE_SLOPE') {
    const riseCoord = axis === 'X' ? Math.max(0, y - bounds.minY) : Math.max(0, x - bounds.minX);
    return baseZ + riseCoord * tanTheta;
  }

  if (axis === 'X') {
    const midY = (bounds.minY + bounds.maxY) / 2;
    const halfSpan = Math.max(0.01, (bounds.maxY - bounds.minY) / 2);
    return baseZ + (halfSpan - Math.min(halfSpan, Math.abs(y - midY))) * tanTheta;
  }
  const midX = (bounds.minX + bounds.maxX) / 2;
  const halfSpan = Math.max(0.01, (bounds.maxX - bounds.minX) / 2);
  return baseZ + (halfSpan - Math.min(halfSpan, Math.abs(x - midX))) * tanTheta;
}

export interface CoverageAnalysisSummary {
  zoneId: string;
  zoneName: string;
  sprinklerCount: number;
  zoneAreaM2: number;
  protectedAreaEstM2: number;
  coverageRatioPct: number;
  maxSpacingFoundM: number;
  minSpacingFoundM: number;
  excessiveSpacingPairs: Array<{ aTag: string; bTag: string; distM: number; maxAllowedM: number }>;
  tooClosePairs: Array<{ aTag: string; bTag: string; distM: number; minAllowedM: number }>;
  wallDistViolations: Array<{ tag: string; distM: number; maxAllowedM: number }>;
  outsideZoneTags: string[];
  uncoveredWarnings: string[];
}

export function generateSprinklersForZone(
  zone: CompartmentZone,
  floorElevation: number,
  ceilingHeight: number,
  beams: ArchitecturalElement[],
  options: AutoLayoutOptions
): SprinklerHead[] {
  const criteria = HAZARD_DESIGN_CRITERIA[zone.hazardClass];
  const bounds = polygonBounds(zone.polygon);
  const w = Math.max(0.5, bounds.maxX - bounds.minX);
  const h = Math.max(0.5, bounds.maxY - bounds.minY);

  // Determine spacing obeying both maxSpacingM and maxCoveragePerHeadM2
  const maxSideFromArea = Math.sqrt(criteria.maxCoveragePerHeadM2);
  const maxS = Math.min(criteria.maxSpacingM, maxSideFromArea * 1.15);

  let cols = Math.max(1, Math.ceil(w / maxS));
  let rows = Math.max(1, Math.ceil(h / maxS));
  while ((w / cols) * (h / rows) > criteria.maxCoveragePerHeadM2 && cols * rows < 250) {
    if (w / cols >= h / rows) cols++;
    else rows++;
  }

  const dx = w / cols;
  const dy = h / rows;
  const kMetric = options.kFactorMetric ?? criteria.defaultKMetric;
  const catalogMatch =
    SPRINKLER_CATALOG.find((c) => c.kFactorMetric === kMetric && c.orientation === options.orientation) ??
    SPRINKLER_CATALOG.find((c) => c.kFactorMetric === kMetric) ??
    SPRINKLER_CATALOG[1];

  const created: SprinklerHead[] = [];
  let seq = (options.existingCountOffset ?? 0) + 1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let x = bounds.minX + (c + 0.5) * dx;
      let y = bounds.minY + (r + 0.5) * dy;

      if (!pointInPolygon({ x, y }, zone.polygon)) continue;

      // Avoid placing head directly underneath a structural beam
      if (options.avoidBeams !== false) {
        const minClear = options.beamClearanceM ?? 0.45;
        for (const beam of beams) {
          if (beam.type !== 'BEAM' || beam.floorId !== zone.floorId) continue;
          const { distance, closest } = pointToSegmentDistance(
            { x, y },
            { x: beam.x1, y: beam.y1 },
            { x: beam.x2, y: beam.y2 }
          );
          if (distance < beam.width / 2 + minClear) {
            const vx = x - closest.x;
            const vy = y - closest.y;
            const mag = Math.hypot(vx, vy) || 1;
            const push = beam.width / 2 + minClear - distance + 0.05;
            const nx = x + (vx / mag) * push;
            const ny = y + (vy / mag) * push;
            if (pointInPolygon({ x: nx, y: ny }, zone.polygon)) {
              x = nx;
              y = ny;
            }
          }
        }
      }

      const localCeilZ = computeCeilingElevationAt(
        floorElevation,
        ceilingHeight,
        bounds,
        x,
        y,
        options.floorRoof
      );
      const localElev = Math.max(floorElevation + 1.8, localCeilZ - (options.offsetFromCeilingM ?? 0.15));

      created.push({
        id: createId('SPK'),
        tag: `SP-${String(seq).padStart(2, '0')}`,
        floorId: zone.floorId,
        zoneId: zone.id,
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        elevation: Number(localElev.toFixed(2)),
        kFactorMetric: kMetric,
        orientation: options.orientation,
        temperatureC: catalogMatch.temperatureC,
        manufacturer: catalogMatch.manufacturer,
        model: catalogMatch.model,
        connectionDn: catalogMatch.connectionDn,
        coverageAreaM2: Number((dx * dy).toFixed(2)),
        activeInRemoteArea: true,
        minPressureBar: 0.5,
        validationState: 'CONFIRMED',
      });
      seq++;
    }
  }

  return created;
}

export function analyzeZoneCoverage(zone: CompartmentZone, sprinklers: SprinklerHead[]): CoverageAnalysisSummary {
  const criteria = HAZARD_DESIGN_CRITERIA[zone.hazardClass];
  const zoneHeads = sprinklers.filter((s) => s.floorId === zone.floorId && (s.zoneId === zone.id || pointInPolygon({ x: s.x, y: s.y }, zone.polygon)));
  const excessiveSpacingPairs: CoverageAnalysisSummary['excessiveSpacingPairs'] = [];
  const tooClosePairs: CoverageAnalysisSummary['tooClosePairs'] = [];
  const wallDistViolations: CoverageAnalysisSummary['wallDistViolations'] = [];
  const outsideZoneTags: string[] = [];

  let minSp = Infinity;
  let maxSp = 0;

  for (let i = 0; i < zoneHeads.length; i++) {
    const a = zoneHeads[i];
    if (!pointInPolygon({ x: a.x, y: a.y }, zone.polygon)) {
      outsideZoneTags.push(a.tag);
    }
    const wallD = distancePointToPolygonEdges({ x: a.x, y: a.y }, zone.polygon);
    if (wallD > criteria.maxWallDistM + 0.05) {
      wallDistViolations.push({
        tag: a.tag,
        distM: Number(wallD.toFixed(2)),
        maxAllowedM: criteria.maxWallDistM,
      });
    }

    let nearest = Infinity;
    for (let j = 0; j < zoneHeads.length; j++) {
      if (i === j) continue;
      const b = zoneHeads[j];
      const d = dist2D(a, b);
      if (d < nearest) nearest = d;
      if (j > i && d < criteria.minSpacingM - 0.05) {
        tooClosePairs.push({
          aTag: a.tag,
          bTag: b.tag,
          distM: Number(d.toFixed(2)),
          minAllowedM: criteria.minSpacingM,
        });
      }
      if (j > i && d > criteria.maxSpacingM + 0.05 && d < criteria.maxSpacingM * 1.45) {
        excessiveSpacingPairs.push({
          aTag: a.tag,
          bTag: b.tag,
          distM: Number(d.toFixed(2)),
          maxAllowedM: criteria.maxSpacingM,
        });
      }
    }
    if (Number.isFinite(nearest)) {
      if (nearest < minSp) minSp = nearest;
      if (nearest > maxSp) maxSp = nearest;
    }
  }

  // Grid sampling for deterministic protected area estimate (0.5m cells)
  const bounds = polygonBounds(zone.polygon);
  const step = 0.75;
  let totalPts = 0;
  let coveredPts = 0;
  const coverRadius = Math.sqrt(criteria.maxCoveragePerHeadM2 / Math.PI) * 1.12;
  for (let x = bounds.minX + step / 2; x <= bounds.maxX; x += step) {
    for (let y = bounds.minY + step / 2; y <= bounds.maxY; y += step) {
      if (!pointInPolygon({ x, y }, zone.polygon)) continue;
      totalPts++;
      if (zoneHeads.some((s) => dist2D(s, { x, y }) <= coverRadius)) {
        coveredPts++;
      }
    }
  }
  const coverageRatioPct = totalPts > 0 ? (coveredPts / totalPts) * 100 : 0;
  const uncoveredWarnings: string[] = [];
  if (zoneHeads.length === 0) uncoveredWarnings.push(`Compartimento "${zone.name}" sem sprinklers.`);
  else if (coverageRatioPct < 92) uncoveredWarnings.push(`Cobertura estimada (${coverageRatioPct.toFixed(1)}%) abaixo de 92%.`);

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    sprinklerCount: zoneHeads.length,
    zoneAreaM2: zone.areaM2,
    protectedAreaEstM2: (zone.areaM2 * coverageRatioPct) / 100,
    coverageRatioPct,
    maxSpacingFoundM: maxSp,
    minSpacingFoundM: Number.isFinite(minSp) ? minSp : 0,
    excessiveSpacingPairs,
    tooClosePairs,
    wallDistViolations,
    outsideZoneTags,
    uncoveredWarnings,
  };
}

export interface RemoteAreaAnalysis {
  floorId: string;
  hasDrawnPolygon: boolean;
  drawnAreaM2: number;
  baseDesignAreaM2: number;
  slopeFactorApplied: number; // 1.30 when roof slope > 9.46° (2:12 NFPA 13)
  requiredAreaM2: number;
  effectiveActiveAreaM2: number;
  activeSprinklerCount: number;
  sprinklersInsidePolygon: number;
  status: 'OK' | 'INSUFICIENTE' | 'EXCESSIVA' | 'NAO_DEFINIDA';
  warnings: string[];
  recommendedHeadCount: number;
}

/**
 * Validates the user-drawn remote calculation area on a floor against NFPA 13 design area criteria,
 * including the mandatory +30% area increase when ceiling slope exceeds 9.46° (2:12 pitch).
 */
export function analyzeRemoteArea(project: SygmaProjectModel, floorId: string): RemoteAreaAnalysis {
  const floor = project.floors.find((f) => f.id === floorId);
  const floorZones = project.zones.filter((z) => z.floorId === floorId);
  const floorSpks = project.sprinklers.filter((s) => s.floorId === floorId);
  const activeSpks = floorSpks.filter((s) => s.activeInRemoteArea);

  const primaryZone = floorZones.reduce<CompartmentZone | undefined>((best, z) => {
    if (!best) return z;
    return z.designAreaM2 > best.designAreaM2 ? z : best;
  }, undefined);

  const baseDesignAreaM2 = primaryZone?.designAreaM2 ?? 139;
  const maxCoverageM2 = primaryZone ? HAZARD_DESIGN_CRITERIA[primaryZone.hazardClass].maxCoveragePerHeadM2 : 12.1;
  const slopeDeg = floor?.roofSlopeDeg ?? 0;
  const slopeType = floor?.roofType ?? (slopeDeg > 0.1 ? 'SINGLE_SLOPE' : 'FLAT');
  const slopeFactorApplied = slopeType !== 'FLAT' && slopeDeg > 9.46 ? 1.3 : 1.0;
  const requiredAreaM2 = Number((baseDesignAreaM2 * slopeFactorApplied).toFixed(1));

  const poly: Point2D[] | undefined = floor?.remoteAreaPolygon;
  const hasDrawnPolygon = Boolean(poly && poly.length >= 3);
  const drawnAreaM2 = hasDrawnPolygon ? Number(polygonArea(poly!).toFixed(1)) : 0;
  const sprinklersInsidePolygon = hasDrawnPolygon
    ? floorSpks.filter((s) => pointInPolygon({ x: s.x, y: s.y }, poly!)).length
    : 0;

  const effectiveActiveAreaM2 = Number(
    activeSpks.reduce((sum, s) => sum + (s.coverageAreaM2 > 0 ? s.coverageAreaM2 : maxCoverageM2), 0).toFixed(1)
  );
  const recommendedHeadCount = Math.max(1, Math.ceil(requiredAreaM2 / Math.max(4, maxCoverageM2)));
  const warnings: string[] = [];

  if (slopeFactorApplied > 1) {
    warnings.push(
      `Telhado inclinado (${slopeDeg.toFixed(1)}° > 9.46° / 2:12): NFPA 13 exige +30% na área remota (${baseDesignAreaM2.toFixed(0)} → ${requiredAreaM2.toFixed(1)} m²).`
    );
  }

  let status: RemoteAreaAnalysis['status'] = 'NAO_DEFINIDA';
  const compareArea = hasDrawnPolygon ? drawnAreaM2 : effectiveActiveAreaM2;

  if (!hasDrawnPolygon && activeSpks.length === 0) {
    status = 'NAO_DEFINIDA';
    warnings.push('Nenhuma área remota desenhada nem sprinklers ativos neste piso.');
  } else if (compareArea < requiredAreaM2 * 0.95) {
    status = 'INSUFICIENTE';
    const deficit = (requiredAreaM2 - compareArea).toFixed(1);
    warnings.push(
      hasDrawnPolygon
        ? `Área remota desenhada (${drawnAreaM2.toFixed(1)} m²) INFERIOR ao exigido (${requiredAreaM2.toFixed(1)} m²). Défice: ${deficit} m².`
        : `Área coberta pelos ${activeSpks.length} sprinklers ativos (${effectiveActiveAreaM2.toFixed(1)} m²) INFERIOR ao exigido (${requiredAreaM2.toFixed(1)} m²). Défice: ${deficit} m².`
    );
  } else if (compareArea > requiredAreaM2 * 1.45 && floorZones.some((z) => z.areaM2 > requiredAreaM2 * 1.3)) {
    status = 'EXCESSIVA';
    warnings.push(
      `Área remota (${compareArea.toFixed(1)} m²) supera em >45% o requisito (${requiredAreaM2.toFixed(1)} m²), podendo sobredimensionar bomba e reservatório.`
    );
  } else {
    status = 'OK';
  }

  if (hasDrawnPolygon && sprinklersInsidePolygon === 0) {
    warnings.push('A área remota desenhada não abrange nenhum sprinkler neste piso.');
  }

  return {
    floorId,
    hasDrawnPolygon,
    drawnAreaM2,
    baseDesignAreaM2,
    slopeFactorApplied,
    requiredAreaM2,
    effectiveActiveAreaM2,
    activeSprinklerCount: activeSpks.length,
    sprinklersInsidePolygon,
    status,
    warnings,
    recommendedHeadCount,
  };
}

export interface RemoteAreaCandidateResult {
  floorId: string;
  geometricFarthestIds: string[];
  hydraulicWorstIds: string[];
  differsFromGeometric: boolean;
  headCountTarget: number;
  note: string;
}

/**
 * Compares geometrically farthest sprinkler cluster vs. hydraulically worst cluster
 * (using solved nodal pressures when valid, otherwise source-path distance).
 */
export function findWorstCaseRemoteArea(project: SygmaProjectModel, floorId: string): RemoteAreaCandidateResult {
  const floorSpks = project.sprinklers.filter((s) => s.floorId === floorId);
  const analysis = analyzeRemoteArea(project, floorId);
  const targetN = Math.min(floorSpks.length, Math.max(1, analysis.recommendedHeadCount));
  const sources = project.nodes.filter((n) => n.nodeType === 'SOURCE' || n.nodeType === 'RESERVOIR');
  const refX = sources[0]?.x ?? 0;
  const refY = sources[0]?.y ?? 0;

  const byGeoDist = [...floorSpks].sort(
    (a, b) => Math.hypot(b.x - refX, b.y - refY) - Math.hypot(a.x - refX, a.y - refY)
  );
  const geometricFarthestIds = byGeoDist.slice(0, targetN).map((s) => s.id);

  let hydraulicWorstIds = geometricFarthestIds;
  let note = 'Sem resultado hidráulico válido; seleção preliminar por distância geométrica à fonte.';
  if (project.hydraulicResults && project.hydraulicResultsValid) {
    const res = project.hydraulicResults;
    const nodeBySpr = new Map<string, string>();
    for (const n of project.nodes) {
      if (n.sprinklerId) nodeBySpr.set(n.sprinklerId, n.id);
    }
    const byPressure = [...floorSpks].sort((a, b) => {
      const pa = res.nodeResults[nodeBySpr.get(a.id) ?? '']?.pressureBar ?? 999;
      const pb = res.nodeResults[nodeBySpr.get(b.id) ?? '']?.pressureBar ?? 999;
      return pa - pb;
    });
    hydraulicWorstIds = byPressure.slice(0, targetN).map((s) => s.id);
    note = 'Área remota selecionada por menor pressão residual nodal (critério hidráulico real).';
  }

  const geoSet = new Set(geometricFarthestIds);
  const differsFromGeometric = hydraulicWorstIds.some((id) => !geoSet.has(id));
  if (differsFromGeometric) {
    note += ' ATENÇÃO: posição hidraulicamente mais desfavorável DIFERE da geometricamente mais distante!';
  }
  return {
    floorId,
    geometricFarthestIds,
    hydraulicWorstIds,
    differsFromGeometric,
    headCountTarget: targetN,
    note,
  };
}
